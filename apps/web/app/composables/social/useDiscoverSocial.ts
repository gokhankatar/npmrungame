import {
  collection,
  getDocs,
  limit,
  query,
  type Firestore,
} from "firebase/firestore";
import { gamesCollection } from "~/utils/games/channelOwnerGames";
import { type DiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import {
  friendProfileLabel,
  friendProfilePhoto,
  writeFriendAccept,
  writeFriendRemove,
  writeFriendRequest,
} from "~/utils/social/friendSocial";
import store from "~/store/store";
import { getGameTimestampMs } from "~/utils/games/gameYear";
import { useAuthReady } from "~/composables/auth/useAuthReady";
import {
  resolveGameCardImage,
  resolveGameCardImageCandidates,
} from "~/composables/data/handleData";
import { canAccessAdminArea } from "~/utils/admin/userRoles";
import type { DiscoverModSettings } from "~/utils/admin/managerOps";
import { type LivePresencePlatform } from "~/utils/social/livePresence";
import { type LibraryValueParts } from "~/utils/platforms/libraryValuePublic";
import {
  type LastAchievement,
  type PsnTrophyType,
} from "~/utils/games/lastAchievement";

/** "En İyi Oyuncular" sıralama puanı (rankScore.ts) */
export type DiscoverRank = {
  rankPoints: number | null;
  /** Eski kart puanından tahmin — kartı yenileyince kesinleşir */
  rankEstimated: boolean;
  rankPlatinum: number | null;
  rankAchievements: number | null;
  rankPlatforms: number | null;
  /** "En Zengin Kütüphane" — tahmini toplam değer (TRY kuruş) */
  libraryValueCents: number | null;
  libraryValueParts: LibraryValueParts;
};

export type DiscoverMeCard = DiscoverRank & {
  uid: string;
  displayName: string;
  photoURL: string | null;
  playerCardScore: number | null;
  playerCardGrade: string | null;
  playerCardYear: number | null;
  badgeTop?: { id: string; t: number }[];
  badgeLevel?: number | null;
  badgeCount?: number;
};

export type DiscoverFriendStatus = "none" | "pending_out" | "pending_in" | "friends";

export type DiscoverPlayer = DiscoverRank & {
  uid: string;
  displayName: string;
  username: string;
  photoURL: string | null;
  steamId: string | null;
  psnOnlineId: string | null;
  youtubeChannelId: string | null;
  isOwner: boolean;
  /** Sadece Steam GetPlayerSummaries · gameextrainfo (liste fallback yok) */
  playingNow: string | null;
  /** Steam app id — canlı kapak için */
  playingAppId: string | null;
  /** Canlı kaynağı: Steam (herkese açık) ya da PSN/Xbox (kullanıcı siteye girili iken yazar) */
  playingPlatform: "steam" | LivePresencePlatform | null;
  /** Konsol oyun görseli (PSN/Xbox canlı) */
  playingIcon: string | null;
  steamAvatar: string | null;
  currentGames: DiscoverGame[];
  completedGames: DiscoverGame[];
  radarGames: DiscoverGame[];
  lastAchievement: LastAchievement | null;
  /** Son kazanılan başarımlar (çoklu akış kartı) */
  recentAchievements: LastAchievement[];
  friendStatus: DiscoverFriendStatus;
  privacy: DiscoverPrivacy;
  psnTrophyLevel: number | null;
  psnTrophyTotal: number | null;
  psnLastGame?: { name: string; icon: string | null } | null;
  badgeTop?: { id: string; t: number }[];
  badgeLevel?: number | null;
  badgeCount?: number;
  /** Oyuncu skor kartından — Keşfet sıralaması */
  playerCardScore: number | null;
  playerCardGrade: string | null;
  playerCardYear: number | null;
  modHidden: boolean;
  modReported: boolean;
  isFeatured: boolean;
  isWeekScore: boolean;
};

export type DiscoverFeedPlatform =
  | "steam"
  | "psn"
  | "xbox"
  | "nintendo"
  | "epic";

export type DiscoverGame = {
  id: string;
  name: string;
  cover: string;
  /** Kırık kapak olursa sırayla denenecek adaylar */
  coverCandidates: string[];
  /** Listeye eklenme / bitirme zamanı (ms) */
  atMs: number | null;
  /** Gerçek bitirme tarihi (completed_at) — yoksa null */
  finishedMs: number | null;
  /** Biliniyorsa kaynak platform (bitirme / radar satırı) */
  platform: DiscoverFeedPlatform | null;
};

/** Akışta gösterilecek en eski bitirme */
const FEED_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Sekme görünürken sessiz soft refresh aralığı */
const FEED_SOFT_REFRESH_MS = 300_000;
/** Focus’ta hemen yenilemeden önce minimum boşluk (çift istek önleme) */
const FEED_FOCUS_MIN_GAP_MS = 60_000;

export type DiscoverFeedItem = {
  id: string;
  type: "playing" | "steam_live" | "completed" | "radar" | "achievement";
  uid: string;
  displayName: string;
  photoURL: string | null;
  gameName: string;
  /** type === "steam_live" için kaynak platform (varsayılan steam) */
  livePlatform?: "steam" | LivePresencePlatform;
  /** Başarım / bitirme / canlı — platform etiketi */
  platform?: DiscoverFeedPlatform | null;
  /** Başarım adı — type === "achievement" */
  achievementName?: string | null;
  /** Başarım açıklaması */
  achievementDescription?: string | null;
  /** PSN kupa tipi */
  trophyType?: PsnTrophyType | null;
  /** Nadirlik % (Steam / Xbox / PSN) */
  rarityPercent?: number | null;
  /** Xbox GS */
  gamerscore?: number | null;
  /** Epic XP */
  xp?: number | null;
  cover: string | null;
  coverCandidates: string[];
  atMs: number;
};

function inferDiscoverPlatform(
  data: Record<string, any>,
  id: string
): DiscoverFeedPlatform | null {
  const blob = [
    id,
    data.sourcePlatform,
    data.importPlatform,
    data.platform,
    data.source,
    data.store,
  ]
    .map((x) => String(x || "").toLowerCase())
    .join(" ");
  if (blob.includes("nintendo") || blob.includes("switch")) return "nintendo";
  if (blob.includes("epic")) return "epic";
  if (
    blob.includes("playstation") ||
    blob.includes("psn") ||
    /(^|[^a-z])ps[345]([^a-z]|$)/.test(blob)
  ) {
    return "psn";
  }
  if (blob.includes("xbox") || blob.includes("gamepass")) return "xbox";
  if (blob.includes("steam")) return "steam";
  const plats = Array.isArray(data.platforms) ? data.platforms : [];
  for (const p of plats) {
    const n = String(
      (p && typeof p === "object" && ((p as any).name || (p as any).platform?.name)) ||
        p ||
        ""
    ).toLowerCase();
    if (n.includes("nintendo") || n.includes("switch")) return "nintendo";
    if (n.includes("playstation") || n.includes("ps5") || n.includes("ps4"))
      return "psn";
    if (n.includes("xbox")) return "xbox";
    if (n.includes("pc") || n.includes("steam")) return "steam";
    if (n.includes("epic")) return "epic";
  }
  return null;
}

/** Akış: başarım > bitirme (radar / liste / canlı yok) */
function feedTypeRank(type: DiscoverFeedItem["type"]) {
  if (type === "achievement") return 0;
  if (type === "completed") return 1;
  return 9;
}

/** Keşfet başarımlar panosu — bitirme + PSN kupa seviyesi */
export type DiscoverAchievement = {
  id: string;
  kind: "completed" | "psn_level";
  uid: string;
  displayName: string;
  photoURL: string | null;
  title: string;
  subtitle: string;
  cover: string | null;
  coverCandidates: string[];
  level: number | null;
  total: number | null;
};

function psnTrophyTotalFrom(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const sum =
    Number(t.bronze || 0) +
    Number(t.silver || 0) +
    Number(t.gold || 0) +
    Number(t.platinum || 0);
  return Number.isFinite(sum) && sum > 0 ? sum : null;
}

type SocialDoc = {
  status?: string;
  initiatedBy?: string;
};

function mapGame(d: { id: string; data: () => Record<string, any> }): DiscoverGame {
  const data = { id: d.id, ...d.data() };
  const coverCandidates = resolveGameCardImageCandidates(data);
  return {
    id: d.id,
    name: String(data.name || tt("İsimsiz oyun")),
    cover: coverCandidates[0] || resolveGameCardImage(data),
    coverCandidates,
    atMs: getGameTimestampMs(data),
    finishedMs: (() => {
      if (typeof data.completed_at !== "string") return null;
      const t = Date.parse(data.completed_at);
      return Number.isNaN(t) ? null : t;
    })(),
    platform: inferDiscoverPlatform(data, d.id),
  };
}

async function loadSampleGames(
  firestore: Firestore,
  uid: string,
  listKey: "current_games" | "completed_games" | "upcoming_games",
  max = 3
): Promise<DiscoverGame[]> {
  try {
    const snap = await getDocs(
      query(gamesCollection(firestore, uid, listKey), limit(max))
    );
    return snap.docs.map((d) => mapGame(d));
  } catch {
    return [];
  }
}

async function mapChunk<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    const slice = items.slice(i, i + size);
    out.push(...(await Promise.all(slice.map(fn))));
  }
  return out;
}

export function useDiscoverSocial() {
  const { $firestore } = useNuxtApp();
  const { waitForAuth } = useAuthReady();
  const _store = store();

  const loading = ref(true);
  const errorMsg = ref("");
  const meUid = ref<string | null>(null);
  const meCard = ref<DiscoverMeCard | null>(null);
  const players = ref<DiscoverPlayer[]>([]);
  /** Canlı oturumlar — kendini de içerir (grid’den ayrı) */
  const liveNow = ref<DiscoverPlayer[]>([]);
  const feed = ref<DiscoverFeedItem[]>([]);
  const modSettings = ref<DiscoverModSettings | null>(null);
  const canModerate = computed(() =>
    canAccessAdminArea(_store.user?.uid, _store.user?.role)
  );

  const friendRequestsIn = computed(() =>
    players.value.filter((p) => p.friendStatus === "pending_in")
  );

  const achievements = computed(() => {
    const out: DiscoverAchievement[] = [];
    for (const p of players.value) {
      if (p.psnTrophyLevel || p.psnTrophyTotal) {
        const total = p.psnTrophyTotal;
        const g0 = p.completedGames[0];
        // Arka plan: PlayStation'da alınan son kupanın oyunu; yoksa son bitirilen oyun
        const lastPsn = [p.lastAchievement, ...(p.recentAchievements || [])].find(
          (a) => a?.platform === "psn" && !!a.gameIcon
        );
        const psnCover = lastPsn?.gameIcon || p.psnLastGame?.icon || null;
        out.push({
          id: `psn-${p.uid}`,
          kind: "psn_level",
          uid: p.uid,
          displayName: p.displayName,
          photoURL: p.photoURL,
          title: total
            ? tt(`{0} kez başarım aldı`, [total])
            : tt(`PSN seviye {0}`, [p.psnTrophyLevel]),
          subtitle: [
            p.psnTrophyLevel ? tt(`PlayStation · seviye {0}`, [p.psnTrophyLevel]) : p.psnOnlineId || tt("PlayStation kupaları"),
            (lastPsn?.gameName || p.psnLastGame?.name)
              ? tt(`Son kupa: {0}`, [lastPsn?.gameName || p.psnLastGame?.name])
              : "",
          ]
            .filter(Boolean)
            .join(" · "),
          cover: psnCover || g0?.cover || null,
          coverCandidates: psnCover
            ? [psnCover, ...(g0?.coverCandidates || [])]
            : g0?.coverCandidates || [],
          level: p.psnTrophyLevel,
          total,
        });
      }
      for (const g of p.completedGames.slice(0, 2)) {
        out.push({
          id: `ach-${p.uid}-${g.id}`,
          kind: "completed",
          uid: p.uid,
          displayName: p.displayName,
          photoURL: p.photoURL,
          title: g.name,
          subtitle: tt("Bu oyunu bitirdi"),
          cover: g.cover,
          coverCandidates: g.coverCandidates || [],
          level: null,
          total: null,
        });
      }
    }
    return out
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === "psn_level" ? -1 : 1;
        return (b.total || b.level || 0) - (a.total || a.level || 0);
      })
      .slice(0, 12);
  });

  const completedCount = computed(
    () => feed.value.filter((f) => f.type === "completed").length
  );

  async function loadMySocialMap(
    firestore: Firestore,
    uid: string
  ): Promise<Map<string, SocialDoc>> {
    const map = new Map<string, SocialDoc>();
    try {
      const snap = await getDocs(
        collection(firestore, "registered_users", uid, "social")
      );
      for (const d of snap.docs) {
        map.set(d.id, d.data() as SocialDoc);
      }
    } catch {
      /* rules / empty */
    }
    return map;
  }

  function friendStatusFrom(
    social: SocialDoc | undefined,
    myUid: string | null
  ): DiscoverFriendStatus {
    if (!social?.status || !myUid) return "none";
    if (social.status === "accepted") return "friends";
    if (social.status === "pending") {
      return social.initiatedBy === myUid ? "pending_out" : "pending_in";
    }
    return "none";
  }

  let loadInFlight = false;
  let lastFetchAt = 0;
  let softTimer: ReturnType<typeof setTimeout> | null = null;

  function clearSoftTimer() {
    if (softTimer) {
      clearTimeout(softTimer);
      softTimer = null;
    }
  }

  function scheduleSoftRefresh() {
    clearSoftTimer();
    if (!import.meta.client || document.hidden) return;
    softTimer = setTimeout(() => {
      softTimer = null;
      if (document.hidden) return;
      void loadDiscover({ silent: true }).finally(() => scheduleSoftRefresh());
    }, FEED_SOFT_REFRESH_MS);
  }

  function onDiscoverVisibility() {
    if (!import.meta.client) return;
    if (document.hidden) {
      clearSoftTimer();
      return;
    }
    const stale = Date.now() - lastFetchAt >= FEED_FOCUS_MIN_GAP_MS;
    const run = stale
      ? loadDiscover({ silent: true })
      : Promise.resolve();
    void run.finally(() => scheduleSoftRefresh());
  }

  async function loadDiscover(opts?: { silent?: boolean }) {
    const firestore = $firestore as Firestore | undefined;
    if (!firestore) {
      errorMsg.value = tt("Firestore hazır değil.");
      loading.value = false;
      return;
    }
    if (loadInFlight) return;

    const silent = !!opts?.silent;
    loadInFlight = true;
    if (!silent) {
      loading.value = true;
      errorMsg.value = "";
    }
    try {
      const uid = await waitForAuth();
      meUid.value = uid;

      const [home, socialMap] = await Promise.all([
        $fetch<{
          success?: boolean;
          modSettings?: DiscoverModSettings;
          players?: DiscoverPlayer[];
          liveNow?: DiscoverPlayer[];
          feed?: DiscoverFeedItem[];
        }>("/api/discover/home"),
        uid
          ? loadMySocialMap(firestore, uid)
          : Promise.resolve(new Map<string, SocialDoc>()),
      ]);

      modSettings.value = home.modSettings || null;

      const applyFriends = (list: DiscoverPlayer[]) =>
        list.map((p) => ({
          ...p,
          currentGames: p.currentGames || [],
          completedGames: p.completedGames || [],
          radarGames: p.radarGames || [],
          recentAchievements: p.recentAchievements || [],
          friendStatus: friendStatusFrom(socialMap.get(p.uid), uid),
        }));

      let nextPlayers = applyFriends(home.players || []).filter(
        (p) => p.uid !== uid
      );
      let nextLive = applyFriends(home.liveNow || []);
      let nextFeed = [...(home.feed || [])] as DiscoverFeedItem[];

      const selfRow = (home.players || []).find((p) => p.uid === uid);
      if (selfRow) {
        meCard.value = {
          uid: selfRow.uid,
          displayName:
            friendProfileLabel(_store.user as any, selfRow.displayName) ||
            selfRow.displayName,
          photoURL:
            friendProfilePhoto(_store.user as any) || selfRow.photoURL,
          playerCardScore: selfRow.playerCardScore,
          playerCardGrade: selfRow.playerCardGrade,
          playerCardYear: selfRow.playerCardYear,
          rankPoints: selfRow.rankPoints,
          rankEstimated: selfRow.rankEstimated,
          rankPlatinum: selfRow.rankPlatinum,
          rankAchievements: selfRow.rankAchievements,
          rankPlatforms: selfRow.rankPlatforms,
          libraryValueCents: selfRow.libraryValueCents,
          libraryValueParts: selfRow.libraryValueParts || {},
          badgeTop: selfRow.badgeTop || [],
          badgeLevel: selfRow.badgeLevel ?? null,
          badgeCount: selfRow.badgeCount,
        };
      } else if (uid && _store.user) {
        const u = _store.user as Record<string, any>;
        meCard.value = {
          uid,
          displayName: friendProfileLabel(u, "Oyuncu"),
          photoURL: friendProfilePhoto(u),
          playerCardScore: Number(u.playerCardScore) || null,
          playerCardGrade: (u.playerCardGrade as string) || null,
          playerCardYear: Number(u.playerCardYear) || null,
          rankPoints: Number(u.rankPoints) || null,
          rankEstimated: !!u.rankEstimated,
          rankPlatinum: Number(u.rankPlatinum) || null,
          rankAchievements: Number(u.rankAchievements) || null,
          rankPlatforms: Number(u.rankPlatforms) || null,
          libraryValueCents: Number(u.libraryValueCents) || null,
          libraryValueParts: (u.libraryValueParts as any) || {},
        };
      } else {
        meCard.value = null;
      }

      players.value = nextPlayers;
      liveNow.value = nextLive;
      feed.value = nextFeed;
      lastFetchAt = Date.now();
      if (!silent) loading.value = false;

      const hydrateTargets = applyFriends([...(home.players || [])]).filter(
        (p) => p.privacy?.showLists || p.uid === uid
      );

      const withGames = await mapChunk(hydrateTargets, 8, async (row) => {
        const completedGames =
          row.privacy?.showLists || row.uid === uid
            ? await loadSampleGames(
                firestore,
                row.uid,
                "completed_games",
                6
              )
            : [];
        return {
          ...row,
          completedGames,
          currentGames: [] as DiscoverGame[],
          radarGames: [] as DiscoverGame[],
        };
      });

      const byUid = new Map(withGames.map((p) => [p.uid, p]));
      nextPlayers = nextPlayers.map((p) => {
        const g = byUid.get(p.uid);
        return g
          ? {
              ...p,
              completedGames: g.completedGames,
              currentGames: [],
              radarGames: [],
            }
          : p;
      });
      nextLive = nextLive.map((p) => {
        const g = byUid.get(p.uid);
        return g ? { ...p, completedGames: g.completedGames } : p;
      });

      const now = Date.now();
      const completedFeed: DiscoverFeedItem[] = [];
      for (const p of withGames) {
        if (!p.privacy?.showLists) continue;
        for (const g of p.completedGames) {
          const at = g.finishedMs ?? g.atMs;
          if (
            at == null ||
            at > now + 60_000 ||
            now - at > FEED_MAX_AGE_MS
          ) {
            continue;
          }
          completedFeed.push({
            id: "done-" + p.uid + "-" + g.id,
            type: "completed",
            uid: p.uid,
            displayName: p.displayName,
            photoURL: p.photoURL,
            gameName: g.name,
            platform: g.platform,
            cover: g.cover,
            coverCandidates: g.coverCandidates || [],
            atMs: at,
          });
        }
      }
      nextFeed = [...nextFeed, ...completedFeed]
        .sort((a, b) => {
          const ra = feedTypeRank(a.type);
          const rb = feedTypeRank(b.type);
          if (ra !== rb) return ra - rb;
          return b.atMs - a.atMs;
        })
        .slice(0, 240);

      players.value = nextPlayers;
      liveNow.value = nextLive;
      feed.value = nextFeed;

      if (!silent) {
        const steamLive = new Map<
          string,
          {
            gameName: string | null;
            gameId: string | null;
            avatar: string | null;
          }
        >();
        await mapChunk(
          withGames.filter((r) => r.steamId && r.privacy?.showLive),
          3,
          async (row) => {
            try {
              const res = await $fetch<{
                data?: {
                  gameextrainfo?: string;
                  gameid?: string;
                  avatarfull?: string;
                  avatarmedium?: string;
                } | null;
              }>("/api/steam/player-summary", {
                query: { steamId: row.steamId! },
              });
              const rawName = String(res?.data?.gameextrainfo || "").trim();
              const rawId = String(res?.data?.gameid || "").trim();
              const inGame = !!rawName && /^[0-9]+$/.test(rawId);
              steamLive.set(row.uid, {
                gameName: inGame ? rawName : null,
                gameId: inGame ? rawId : null,
                avatar:
                  res?.data?.avatarfull ||
                  res?.data?.avatarmedium ||
                  null,
              });
            } catch {
              steamLive.set(row.uid, {
                gameName: null,
                gameId: null,
                avatar: null,
              });
            }
          }
        );
        if (steamLive.size) {
          const patch = (p: DiscoverPlayer): DiscoverPlayer => {
            const live = steamLive.get(p.uid);
            if (!live) return p;
            const steamLiveName = live.gameName || null;
            return {
              ...p,
              // Sunucu avatarı (profil → Steam → PSN) kalır; yalnızca hiç yoksa Steam'den doldur
              photoURL: p.photoURL || live.avatar,
              steamAvatar: live.avatar || p.steamAvatar,
              playingNow: steamLiveName || p.playingNow,
              playingAppId: steamLiveName ? live.gameId : p.playingAppId,
              playingPlatform: steamLiveName ? "steam" : p.playingPlatform,
              playingIcon: steamLiveName ? null : p.playingIcon,
            };
          };
          const patchedPlayers = players.value.map(patch);
          const selfPatched = withGames.find((p) => p.uid === uid);
          players.value = patchedPlayers;
          liveNow.value = [
            ...patchedPlayers.filter(
              (p) => !!p.playingNow && !!p.privacy.showLive
            ),
            ...(selfPatched
              ? [patch(selfPatched)].filter(
                  (p) => !!p.playingNow && !!p.privacy.showLive
                )
              : []),
          ]
            .filter(
              (p, i, arr) => arr.findIndex((x) => x.uid === p.uid) === i
            )
            .sort((a, b) => {
              const selfA = a.uid === uid ? 1 : 0;
              const selfB = b.uid === uid ? 1 : 0;
              if (selfA !== selfB) return selfB - selfA;
              return a.displayName.localeCompare(b.displayName, "tr");
            })
            .slice(0, 12);
        }
      }
      lastFetchAt = Date.now();
    } catch (e: any) {
      if (!silent) {
        errorMsg.value =
          e?.data?.message ||
          e?.message ||
          tt("Keşfet verisi yüklenemedi.");
        players.value = [];
        liveNow.value = [];
        feed.value = [];
        meCard.value = null;
      }
    } finally {
      loading.value = false;
      loadInFlight = false;
    }
  }

  onMounted(() => {
    if (!import.meta.client) return;
    void loadDiscover().finally(() => scheduleSoftRefresh());
    document.addEventListener("visibilitychange", onDiscoverVisibility);
  });

  onUnmounted(() => {
    clearSoftTimer();
    if (import.meta.client) {
      document.removeEventListener("visibilitychange", onDiscoverVisibility);
    }
  });

  async function sendFriendRequest(otherUid: string) {
    const firestore = $firestore as Firestore | undefined;
    const uid = meUid.value || (await waitForAuth());
    if (!firestore || !uid || uid === otherUid) return;
    meUid.value = uid;

    const me = _store.user as Record<string, any> | null;
    await writeFriendRequest(firestore, uid, otherUid, {
      name: friendProfileLabel(me, "Oyuncu"),
      photo: friendProfilePhoto(me),
    });

    const row = players.value.find((p) => p.uid === otherUid);
    if (row) row.friendStatus = "pending_out";
  }

  async function acceptFriend(otherUid: string) {
    const firestore = $firestore as Firestore | undefined;
    const uid = meUid.value || (await waitForAuth());
    if (!firestore || !uid) return;

    const me = _store.user as Record<string, any> | null;
    await writeFriendAccept(firestore, uid, otherUid, {
      name: friendProfileLabel(me, "Oyuncu"),
      photo: friendProfilePhoto(me),
    });

    const row = players.value.find((p) => p.uid === otherUid);
    if (row) row.friendStatus = "friends";
  }

  async function removeFriend(otherUid: string) {
    const firestore = $firestore as Firestore | undefined;
    const uid = meUid.value || (await waitForAuth());
    if (!firestore || !uid) return;

    await writeFriendRemove(firestore, uid, otherUid);

    const row = players.value.find((p) => p.uid === otherUid);
    if (row) row.friendStatus = "none";
  }

  return {
    loading,
    errorMsg,
    meUid,
    meCard,
    players,
    feed,
    liveNow,
    friendRequestsIn,
    achievements,
    completedCount,
    modSettings,
    canModerate,
    loadDiscover,
    sendFriendRequest,
    acceptFriend,
    removeFriend,
  };
}
