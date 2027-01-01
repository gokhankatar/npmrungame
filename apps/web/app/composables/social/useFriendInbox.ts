import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  type Db,
} from "~/data/docs";
import { recapOpen } from "~/utils/recap/recapRules";
import { liveReady, onLive, useLiveConnection } from "~/utils/live/liveSocket";
import { useAuthReady } from "~/composables/auth/useAuthReady";
import { pollChatConversations } from "~/composables/social/useChatInbox";
import store from "~/store/store";
import {
  friendNotifRef,
  friendProfileLabel,
  friendProfilePhoto,
  writeFriendAccept,
  writeFriendRemove,
  writeFriendRequest,
} from "~/utils/social/friendSocial";

export type FriendNotifType =
  | "friend_request"
  | "friend_accepted"
  | "role_manager"
  | "role_senior"
  | "role_user"
  | "friend_live"
  | "badge"
  | "quiz_invite"
  | "profile_view"
  | "suggestion_reply"
  | "finished_sync"
  | "year_recap"
  | "pixel_duel"
  | "pixel_result"
  | "gift_result"
  | "gift_invite"
  | "gift_request"
  | "gift_approved"
  | "gift_rejected"
  | "gift_warn"
  | "guide_review"
  | "guide_ready"
  | "guide_video"
  | "price_drop"
  | "release_date"
  | "tokens"
  | "link_claim"
  | "forum_review"
  | "translate_request"
  | "translate_ok"
  | "translate_no";

export type FriendNotification = {
  id: string;
  type: FriendNotifType;
  fromUid: string;
  fromName: string;
  fromPhoto: string | null;
  read: boolean;
  createdAtMs: number;
  isTest?: boolean;
  /** İstek yanıtlandıysa (kabul edildi) butonlar gösterilmez */
  resolved?: "accepted";
  /** friend_live: oynamaya başladığı oyun + platform */
  game?: string;
  platform?: "steam" | "psn" | "xbox";
  gameImage?: string | null;
  /** badge: kazanılan rozet + kademe */
  badgeId?: string;
  tier?: number;
  /** suggestion_reply: cevap metni + önerinin başı */
  message?: string;
  snippet?: string;
  /** finished_sync: listede olmayan bitirilmiş oyun sayısı + ilk birkaç ad · year_recap: yıl özetindeki oyun sayısı · tokens: gelen jeton; hesap bağlamadan geldiyse `games` platform adları */
  count?: number;
  games?: string[];
  /** pixel_duel / pixel_result: düello (sonuçta sıra `count`ta) */
  duelId?: string;
  /** guide_review (sahibe: taslak hazır) / guide_ready (oyunculara: yayında): rehberin adresi; oyun adı `game` */
  slug?: string;
  /** price_drop: Radar'daki oyun indirimde (fiyat kuruş/cent, indirim %, en düşük mü) */
  price?: number;
  /** price_drop: mağaza adı (Steam, Epic Game Store, GOG…) */
  shop?: string;
  currency?: string | null;
  cut?: number;
  low?: boolean;
  /** release_date: Radar'daki oyunun çıkış günü (YYYY-MM-DD); moved: daha önce bilinen tarih değişti */
  date?: string;
  moved?: boolean;
};

export type FriendSocialRow = {
  otherUid: string;
  status: "pending" | "accepted";
  initiatedBy: string;
  direction: "in" | "out" | "friends";
  otherName: string;
  otherPhoto: string | null;
};

/** Haber anında WebSocket'ten gelir ("inbox"); yoklama yalnızca bağlantı yokken sıktır. Sekme gizliyse durur. */
const POLL_LIVE_MS = 5 * 60_000;
const POLL_IDLE_MS = 20_000;
const POLL_OPEN_MS = 8_000;

const notifications = ref<FriendNotification[]>([]);
const socialRows = ref<FriendSocialRow[]>([]);
const loading = ref(false);
const lastPollAt = ref<number | null>(null);
const pollError = ref("");
const busyUid = ref<string | null>(null);
const open = ref(false);

let timer: ReturnType<typeof setTimeout> | null = null;
let subscribers = 0;
let refreshing = false;
let again = false;
let offLive: (() => void)[] = [];
let visibilityBound = false;

function currentPollMs() {
  if (import.meta.client && document.hidden) return null;
  if (liveReady.value) return POLL_LIVE_MS;
  return open.value ? POLL_OPEN_MS : POLL_IDLE_MS;
}

function clearPollTimer() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

export function useFriendInbox() {
  const { $db } = useNuxtApp();
  const { waitForAuth } = useAuthReady();
  const _store = store();

  const unreadCount = computed(
    () => notifications.value.filter((n) => !n.read).length
  );

  const incomingRequests = computed(() =>
    socialRows.value.filter((r) => r.direction === "in")
  );

  const outgoingRequests = computed(() =>
    socialRows.value.filter((r) => r.direction === "out")
  );

  const friends = computed(() =>
    socialRows.value.filter((r) => r.direction === "friends")
  );

  async function resolveUid() {
    const fromStore = String(_store.user?.uid || "").trim();
    if (fromStore) return fromStore;
    return (await waitForAuth()) || null;
  }

  function meLabel() {
    const me = _store.user as Record<string, any> | null;
    return {
      name: friendProfileLabel(me, "Oyuncu"),
      photo: friendProfilePhoto(me),
    };
  }

  async function loadProfile(
    db: Db,
    uid: string
  ): Promise<{ name: string; photo: string | null }> {
    try {
      const snap = await getDoc(doc(db, "registered_users", uid));
      const data = snap.exists()
        ? (snap.data() as Record<string, any>)
        : undefined;
      return {
        name: friendProfileLabel(data, "Oyuncu"),
        photo: friendProfilePhoto(data),
      };
    } catch {
      return { name: "Oyuncu", photo: null };
    }
  }

  /**
   * Canlı bildirim kapakları. Eski bildirimlerde klasik Steam adresi (…/apps/{id}/header.jpg) kayıtlı;
   * yeni çıkan oyunlarda bu adres yok → gerçek (hash'li) kapakla değiştirilir. Kayıt değişmez, yalnızca gösterim.
   */
  const CLASSIC_HEADER = /steamstatic\.com\/steam\/apps\/(\d+)\/header\.jpg/;
  const realHeaderCache = new Map<number, string | null>();
  async function realHeaders(appIds: number[]) {
    const missing = [...new Set(appIds)].filter((id) => !realHeaderCache.has(id)).slice(0, 24);
    if (missing.length) {
      try {
        const r = await $fetch<{ data?: Record<string, string> }>("/api/steam/store-images", {
          query: { appIds: missing.join(",") },
        });
        for (const id of missing) realHeaderCache.set(id, r?.data?.[String(id)] || null);
      } catch {
        /* yoksa eski adres kalır */
      }
    }
  }
  async function fixClassicImages(list: FriendNotification[]) {
    const rows = list
      .filter((n) => (n.type === "friend_live" || n.type === "guide_review" || n.type === "guide_ready" || n.type === "guide_video") && n.gameImage)
      .map((n) => ({ n, id: Number(CLASSIC_HEADER.exec(n.gameImage!)?.[1] || 0) }))
      .filter((x) => x.id > 0);
    if (!rows.length) return;
    await realHeaders(rows.map((x) => x.id));
    for (const { n, id } of rows) {
      const real = realHeaderCache.get(id);
      if (real) n.gameImage = real;
    }
  }

  /** Görselsiz (eski) canlı bildirimler: Steam'de aynı adlı oyunun kapağı */
  const liveImageCache = new Map<string, string | null>();
  async function fillLiveImages(list: FriendNotification[]) {
    await fixClassicImages(list);
    const need = list.filter((n) => n.type === "friend_live" && !n.gameImage && n.game);
    if (!need.length) return;
    const missing = [
      ...new Set(need.map((n) => n.game!).filter((g) => !liveImageCache.has(g))),
    ].slice(0, 10);
    if (missing.length) {
      try {
        const res = await $fetch<{
          byName?: Record<string, { appId?: number | null }>;
        }>("/api/steam/current-players", { query: { names: missing.join("|") } });
        const appIds = missing.map((g) => Number(res?.byName?.[g]?.appId || 0));
        await realHeaders(appIds.filter((id) => id > 0));
        missing.forEach((g, i) => {
          const appId = appIds[i]!;
          liveImageCache.set(
            g,
            appId > 0
              ? realHeaderCache.get(appId) || `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`
              : null
          );
        });
      } catch {
        /* görsel yoksa ikon gösterilir */
      }
    }
    for (const n of need) {
      const img = liveImageCache.get(n.game!);
      if (img) n.gameImage = img;
    }
  }

  async function refresh() {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) {
      notifications.value = [];
      socialRows.value = [];
      return;
    }
    // Okuma sürerken yeni haber geldiyse bitince bir kez daha okunur
    if (refreshing) return void (again = true);
    refreshing = true;
    loading.value = true;
    pollError.value = "";
    try {
      const [socialSnap, notifSnap] = await Promise.all([
        getDocs(collection(db, "registered_users", uid, "social")),
        getDocs(
          collection(db, "registered_users", uid, "notifications")
        ).catch(() => null),
      ]);

      const rows: FriendSocialRow[] = [];
      for (const d of socialSnap.docs) {
        const data = d.data() as Record<string, any>;
        const status = String(data.status || "");
        if (status !== "pending" && status !== "accepted") continue;
        const initiatedBy = String(data.initiatedBy || "").trim();
        const otherUid = d.id;
        let direction: FriendSocialRow["direction"] = "friends";
        if (status === "pending") {
          direction = initiatedBy === uid ? "out" : "in";
        }
        // fromDisplayName = isteği gönderenin adı (ben olabilirim).
        // Karşı tarafın adı: peer/other alanları veya profil; from* yalnız karşı taraf gönderdiyse.
        let name = String(
          data.peerDisplayName || data.otherDisplayName || ""
        ).trim();
        let photo =
          (data.peerPhotoURL as string) ||
          (data.otherPhotoURL as string) ||
          null;
        if (initiatedBy === otherUid) {
          name =
            name ||
            String(data.fromDisplayName || "").trim();
          photo = photo || (data.fromPhotoURL as string) || null;
        }
        if (!name || !photo) {
          const p = await loadProfile(db, otherUid);
          name = name || p.name;
          photo = photo || p.photo;
        }
        rows.push({
          otherUid,
          status: status as "pending" | "accepted",
          initiatedBy,
          direction,
          otherName: name || "Oyuncu",
          otherPhoto: photo,
        });
      }
      socialRows.value = rows.sort((a, b) =>
        a.otherName.localeCompare(b.otherName, "tr")
      );

      const notifs: FriendNotification[] = [];
      if (notifSnap) {
        for (const d of notifSnap.docs) {
          const data = d.data() as Record<string, any>;
          const type = String(data.type || "") as FriendNotifType;
          if (
            type !== "friend_request" &&
            type !== "friend_accepted" &&
            type !== "role_manager" &&
            type !== "role_senior" &&
            type !== "role_user" &&
            type !== "friend_live" &&
            type !== "badge" &&
            type !== "quiz_invite" &&
            type !== "profile_view" &&
            type !== "suggestion_reply" &&
            type !== "finished_sync" &&
            // Yıl özeti kapanınca bildirimi de gösterilmez (açılacak sayfa yok)
            !(type === "year_recap" && recapOpen()) &&
            type !== "pixel_duel" &&
            type !== "pixel_result" &&
            type !== "gift_result" &&
            type !== "gift_invite" &&
            type !== "gift_request" &&
            type !== "gift_approved" &&
            type !== "gift_rejected" &&
            type !== "gift_warn" &&
            type !== "guide_review" &&
            type !== "guide_ready" &&
            type !== "guide_video" &&
            type !== "price_drop" &&
            type !== "release_date" &&
            type !== "tokens" &&
            type !== "link_claim" &&
            type !== "forum_review" &&
            type !== "translate_request" &&
            type !== "translate_ok" &&
            type !== "translate_no"
          ) {
            continue;
          }
          const createdAt = data.createdAt;
          const createdAtMs =
            typeof createdAt?.toMillis === "function"
              ? createdAt.toMillis()
              : Number(data.createdAtMs || Date.now());
          notifs.push({
            id: d.id,
            type,
            fromUid: String(data.fromUid || "").trim(),
            fromName: String(data.fromName || "Oyuncu"),
            fromPhoto: (data.fromPhoto as string) || null,
            read: Boolean(data.read),
            createdAtMs,
            isTest: Boolean(data.isTest),
            resolved: data.resolved === "accepted" ? "accepted" : undefined,
            game: data.game || data.gameName ? String(data.game || data.gameName) : undefined,
            slug: data.slug ? String(data.slug) : undefined,
            gameImage: data.gameImage
              ? String(data.gameImage)
              : (type === "guide_review" || type === "guide_ready" || type === "guide_video" || type === "price_drop" || type === "release_date") && Number(data.appId) > 0
                ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${Number(data.appId)}/header.jpg`
                : null,
            badgeId: data.badgeId ? String(data.badgeId) : undefined,
            tier: Number(data.tier) || undefined,
            message: data.message ? String(data.message) : undefined,
            snippet: data.snippet ? String(data.snippet) : undefined,
            count: Number(data.count) || undefined,
            games: Array.isArray(data.games) ? data.games.map(String).slice(0, type === "tokens" ? 6 : 3) : undefined,
            duelId: data.duelId ? String(data.duelId) : undefined,
            price: Number(data.price) > 0 ? Number(data.price) : undefined,
            currency: data.currency ? String(data.currency) : null,
            cut: Number(data.cut) || undefined,
            low: data.low === true,
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(data.date || "")) ? String(data.date) : undefined,
            moved: data.moved === true,
            shop: data.shop ? String(data.shop).slice(0, 40) : undefined,
            platform:
              data.platform === "psn" || data.platform === "xbox" || data.platform === "steam"
                ? data.platform
                : undefined,
          });
        }
      }

      for (const row of rows.filter((r) => r.direction === "in")) {
        const id = `friend_request_${row.otherUid}`;
        if (!notifs.some((n) => n.id === id || n.fromUid === row.otherUid)) {
          notifs.push({
            id,
            type: "friend_request",
            fromUid: row.otherUid,
            fromName: row.otherName,
            fromPhoto: row.otherPhoto,
            read: false,
            createdAtMs: Date.now(),
          });
        }
      }

      notifications.value = notifs.sort((a, b) => b.createdAtMs - a.createdAtMs);
      void fillLiveImages(notifications.value);
      lastPollAt.value = Date.now();
      // Mesaj kutusu aynı aralıkla yoklanır (arkadaşı olan kullanıcılar için)
      if (rows.some((r) => r.direction === "friends")) {
        await pollChatConversations(uid);
      }
    } catch (e: any) {
      pollError.value = e?.message || tt("Bildirimler alınamadı");
    } finally {
      loading.value = false;
      refreshing = false;
      if (again) {
        again = false;
        void refresh();
      }
    }
  }

  async function sendFriendRequest(otherUid: string) {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) return;
    const to = await loadProfile(db, otherUid);
    await writeFriendRequest(db, uid, otherUid, meLabel(), to);
    await refresh();
  }

  async function acceptFriend(otherUid: string) {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) return;
    busyUid.value = otherUid;
    try {
      await writeFriendAccept(db, uid, otherUid, meLabel());
      await refresh();
    } finally {
      busyUid.value = null;
    }
  }

  async function declineFriend(otherUid: string) {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) return;
    busyUid.value = otherUid;
    try {
      await writeFriendRemove(db, uid, otherUid);
      await refresh();
    } finally {
      busyUid.value = null;
    }
  }

  async function markRead(id: string) {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) return;
    const row = notifications.value.find((n) => n.id === id);
    if (row) row.read = true;
    await setDoc(
      friendNotifRef(db, uid, id),
      { read: true },
      { merge: true }
    ).catch(() => null);
  }

  async function markAllRead() {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) return;
    await Promise.all(
      notifications.value
        .filter((n) => !n.read)
        .map(async (n) => {
          n.read = true;
          await setDoc(
            friendNotifRef(db, uid, n.id),
            { read: true },
            { merge: true }
          ).catch(() => null);
        })
    );
  }

  async function createTestNotification() {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) return;
    const id = `friend_request_test_${Date.now()}`;
    await setDoc(friendNotifRef(db, uid, id), {
      type: "friend_request",
      fromUid: "test_user",
      fromName: "Test Oyuncu",
      fromPhoto: meLabel().photo,
      read: false,
      createdAt: serverTimestamp(),
      createdAtMs: Date.now(),
      isTest: true,
    });
    await refresh();
  }

  async function dismissNotification(id: string) {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) return;
    await deleteDoc(friendNotifRef(db, uid, id)).catch(() => null);
    notifications.value = notifications.value.filter((n) => n.id !== id);
  }

  async function deleteAllNotifications() {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) return;
    const ids = notifications.value.map((n) => n.id);
    await Promise.all(
      ids.map((id) =>
        deleteDoc(friendNotifRef(db, uid, id)).catch(() => null)
      )
    );
    notifications.value = [];
  }

  /** Yalnızca okunmuşları siler (okunmamışlar kalır) */
  async function deleteReadNotifications() {
    const db = $db as Db | undefined;
    const uid = await resolveUid();
    if (!db || !uid) return;
    const ids = notifications.value.filter((n) => n.read).map((n) => n.id);
    await Promise.all(
      ids.map((id) =>
        deleteDoc(friendNotifRef(db, uid, id)).catch(() => null)
      )
    );
    notifications.value = notifications.value.filter((n) => !n.read);
  }

  function scheduleNextPoll() {
    clearPollTimer();
    if (subscribers <= 0) return;
    const ms = currentPollMs();
    if (ms == null) return; // sekme gizli — visibility ile devam
    timer = setTimeout(async () => {
      timer = null;
      if (subscribers <= 0) return;
      if (!document.hidden) await refresh();
      scheduleNextPoll();
    }, ms);
  }

  function startPolling() {
    if (!import.meta.client) return;
    subscribers += 1;
    if (subscribers > 1) return;
    void refresh().finally(() => scheduleNextPoll());
    const news = () => void refresh().finally(() => scheduleNextPoll());
    offLive = [onLive("inbox", news), onLive("ready", news), useLiveConnection()];

    if (!visibilityBound) {
      visibilityBound = true;
      document.addEventListener("visibilitychange", onVisibility);
    }
  }

  function stopPolling() {
    subscribers = Math.max(0, subscribers - 1);
    if (subscribers > 0) return;
    offLive.forEach((off) => off());
    offLive = [];
    clearPollTimer();
  }

  function onVisibility() {
    if (subscribers <= 0) return;
    if (document.hidden) {
      clearPollTimer();
      return;
    }
    void refresh().finally(() => scheduleNextPoll());
  }

  onMounted(() => startPolling());
  onUnmounted(() => stopPolling());

  watch(open, () => {
    if (subscribers <= 0) return;
    clearPollTimer();
    if (open.value) void refresh();
    scheduleNextPoll();
  });

  watch(
    () => _store.user?.uid,
    (uid) => {
      if (uid) void refresh();
      else {
        notifications.value = [];
        socialRows.value = [];
      }
    }
  );

  return {
    notifications,
    socialRows,
    incomingRequests,
    outgoingRequests,
    friends,
    unreadCount,
    loading,
    lastPollAt,
    pollError,
    busyUid,
    open,
    refresh,
    sendFriendRequest,
    acceptFriend,
    declineFriend,
    markRead,
    markAllRead,
    createTestNotification,
    dismissNotification,
    deleteAllNotifications,
    deleteReadNotifications,
    startPolling,
    stopPolling,
  };
}
