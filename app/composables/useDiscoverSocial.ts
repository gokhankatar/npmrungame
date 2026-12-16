import {
  collection,
  getDocs,
  limit,
  query,
  type Firestore,
} from "firebase/firestore";
import {
  CHANNEL_OWNER_UID,
  gamesCollection,
  isChannelOwner,
} from "~/utils/channelOwnerGames";
import {
  hasDiscoverPlatform,
  resolveDiscoverPrivacy,
  type DiscoverPrivacy,
} from "~/utils/discoverPrivacy";
import {
  friendProfileLabel,
  friendProfilePhoto,
  writeFriendAccept,
  writeFriendRemove,
  writeFriendRequest,
} from "~/utils/friendSocial";
import store from "~/store/store";
import { getGameTimestampMs } from "~/utils/gameYear";
import { useAuthReady } from "~/composables/useAuthReady";
import {
  resolveGameCardImage,
  resolveGameCardImageCandidates,
} from "~/composables/data/handleData";
import { fetchDiscoverModSettings } from "~/composables/useDiscoverModeration";
import { canAccessAdminArea } from "~/utils/userRoles";
import type { DiscoverModSettings } from "~/utils/managerOps";
import { normalizePlayerCardGrade } from "~/utils/psnYearScore";
import { effectiveRankFromDoc } from "~/utils/rankScore";
import {
  parseLivePresence,
  type LivePresence,
  type LivePresencePlatform,
} from "~/utils/livePresence";
import {
  libraryValueFromDoc,
  type LibraryValueParts,
} from "~/utils/libraryValuePublic";
import {
  achievementFeedKey,
  FEED_ACH_MAX_AGE_MS,
  FEED_ACH_PER_USER,
  isAchievementFresh,
  parseLastAchievement,
  parseRecentAchievements,
  type LastAchievement,
  type PsnTrophyType,
} from "~/utils/lastAchievement";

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
    name: String(data.name || "İsimsiz oyun"),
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
        out.push({
          id: `psn-${p.uid}`,
          kind: "psn_level",
          uid: p.uid,
          displayName: p.displayName,
          photoURL: p.photoURL,
          title: total
            ? `${total} kez başarım aldı`
            : `PSN seviye ${p.psnTrophyLevel}`,
          subtitle: p.psnTrophyLevel
            ? `PlayStation · seviye ${p.psnTrophyLevel}`
            : p.psnOnlineId || "PlayStation kupaları",
          cover: g0?.cover || null,
          coverCandidates: g0?.coverCandidates || [],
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
          subtitle: "Bu oyunu bitirdi",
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
      errorMsg.value = "Firestore hazır değil.";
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

      const [usersSnap, discoverMod] = await Promise.all([
        getDocs(collection(firestore, "registered_users")),
        fetchDiscoverModSettings(firestore),
      ]);
      modSettings.value = discoverMod;
      const staffView = canAccessAdminArea(
        uid,
        _store.user?.role
      );
      const hiddenSet = new Set(discoverMod.hiddenUids);
      const reportedSet = new Set(discoverMod.reports.map((r) => r.uid));
      const socialMap = uid
        ? await loadMySocialMap(firestore, uid)
        : new Map<string, SocialDoc>();

      type Base = {
        uid: string;
        displayName: string;
        username: string;
        photoURL: string | null;
        steamId: string | null;
        psnOnlineId: string | null;
        youtubeChannelId: string | null;
        isOwner: boolean;
        privacy: DiscoverPrivacy;
        psnTrophyLevel: number | null;
        psnTrophyTotal: number | null;
        playerCardScore: number | null;
        playerCardGrade: string | null;
        playerCardYear: number | null;
        lastAchievement: LastAchievement | null;
        recentAchievements: LastAchievement[];
        livePresence: LivePresence | null;
      } & DiscoverRank;

      const byUid = new Map<string, Base>();
      meCard.value = null;
      for (const d of usersSnap.docs) {
        const data = d.data() as Record<string, any>;
        const rowUid = String(data.uid || d.id).trim();
        if (!rowUid) continue;

        const scoreRaw = Number(data.playerCardScore);
        const playerCardScore =
          Number.isFinite(scoreRaw) && scoreRaw > 0
            ? Math.min(100, Math.round(scoreRaw))
            : null;
        const playerCardGrade = normalizePlayerCardGrade(
          data.playerCardGrade,
          playerCardScore
        );
        const rk = effectiveRankFromDoc(data);
        const lv = libraryValueFromDoc(data);
        const rank: DiscoverRank = {
          rankPoints: rk.points,
          rankEstimated: rk.estimated,
          rankPlatinum: rk.platinum,
          rankAchievements: rk.achievements,
          rankPlatforms: rk.platforms,
          libraryValueCents: lv.total,
          libraryValueParts: lv.parts,
        };
        const yearRaw = Number(data.playerCardYear || 0);
        const playerCardYear =
          Number.isFinite(yearRaw) && yearRaw > 2000 ? yearRaw : null;

        const email = String(data.email || "").trim().toLowerCase();
        const username =
          String(data.username || data.displayName || "").trim() ||
          email.split("@")[0] ||
          "Oyuncu";
        const displayName = String(data.displayName || username);
        const photoURL =
          (data.photoURL as string) || (data.avatarUrl as string) || null;

        // Kendi kartın sıralamada görünsün; akışa da girsin (grid’den sonra elenir)
        const isSelf = !!(uid && rowUid === uid);
        if (isSelf) {
          meCard.value = {
            uid: rowUid,
            displayName: friendProfileLabel(data, displayName),
            photoURL: friendProfilePhoto(data) || photoURL,
            playerCardScore,
            playerCardGrade,
            playerCardYear,
            ...rank,
          };
        }

        const rawSteam = String(data.steamId || "").trim();
        const rawPsn = String(data.psnOnlineId || "").trim();
        const rawYt = String(data.youtubeChannelId || "").trim();
        const steamId = /^\d{17}$/.test(rawSteam) ? rawSteam : null;
        const psnOnlineId = rawPsn || null;
        const youtubeChannelId = rawYt.startsWith("UC") ? rawYt : null;

        // En az bir platform bağlı değilse Keşfet'te gösterme (kendi akışın hariç)
        if (
          !isSelf &&
          !hasDiscoverPlatform({
            steamId,
            psnOnlineId,
            youtubeChannelId,
          })
        ) {
          continue;
        }

        // Gizlenenler — public’te yok; yönetici/owner bayrakla görür
        if (!isSelf && hiddenSet.has(rowUid) && !staffView) continue;

        const privacy = resolveDiscoverPrivacy(data);
        // Kendi başarım/akışın her zaman; başkalarında gizlilik geçerli
        if (!isSelf && !privacy.visible) continue;

        const levelRaw = Number(data.psnTrophyLevel || 0);
        const psnTrophyLevel =
          Number.isFinite(levelRaw) && levelRaw > 0 ? levelRaw : null;
        const psnTrophyTotal = psnTrophyTotalFrom(data.psnEarnedTrophies);

        byUid.set(rowUid, {
          uid: rowUid,
          displayName,
          username,
          photoURL,
          steamId,
          psnOnlineId,
          youtubeChannelId,
          isOwner: isChannelOwner(rowUid) || rowUid === CHANNEL_OWNER_UID,
          privacy,
          psnTrophyLevel,
          psnTrophyTotal,
          playerCardScore,
          playerCardGrade,
          playerCardYear,
          ...rank,
          lastAchievement: parseLastAchievement(data.lastAchievement),
          recentAchievements: (() => {
            const nowMs = Date.now();
            // recentAchievements + taze lastAchievement (Steam/Xbox/PSN/Epic hepsi)
            const list = parseRecentAchievements(data.recentAchievements).filter(
              (a) => isAchievementFresh(a.unlockedAt, nowMs, FEED_ACH_MAX_AGE_MS)
            );
            const last = parseLastAchievement(data.lastAchievement);
            if (
              last &&
              isAchievementFresh(last.unlockedAt, nowMs, FEED_ACH_MAX_AGE_MS) &&
              !list.some(
                (a) =>
                  a.name === last.name &&
                  a.unlockedAt === last.unlockedAt &&
                  a.platform === last.platform
              )
            ) {
              return parseRecentAchievements([last, ...list]);
            }
            return list;
          })(),
          livePresence: parseLivePresence(data.livePresence),
        });
      }

      const baseList = [...byUid.values()]
        .sort((a, b) => {
          const sa = a.rankPoints ?? -1;
          const sb = b.rankPoints ?? -1;
          if (sa !== sb) return sb - sa;
          if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
          return a.displayName.localeCompare(b.displayName, "tr");
        });
      // İlk 40 (puana göre) + en zengin kütüphaneler (puanı olmasa da listeye girsin)
      const richest = [...baseList]
        .filter((r) => (r.libraryValueCents ?? 0) > 0)
        .sort((a, b) => (b.libraryValueCents ?? 0) - (a.libraryValueCents ?? 0))
        .slice(0, 20);
      const keep = new Set<string>([
        ...baseList.slice(0, 40).map((r) => r.uid),
        ...richest.map((r) => r.uid),
      ]);
      // Kendi + taze başarımı olanlar top-40 dışında da akışta kalsın
      if (uid) keep.add(uid);
      for (const r of baseList) {
        if (r.recentAchievements?.length) keep.add(r.uid);
        else if (
          r.lastAchievement &&
          isAchievementFresh(r.lastAchievement.unlockedAt, Date.now(), FEED_ACH_MAX_AGE_MS)
        ) {
          keep.add(r.uid);
        }
      }
      const baseTrimmed = baseList.filter((r) => keep.has(r.uid));

      type RowWithGames = Base & {
        currentGames: DiscoverGame[];
        completedGames: DiscoverGame[];
        radarGames: DiscoverGame[];
      };
      type SteamLiveRow = {
        gameName: string | null;
        gameId: string | null;
        avatar: string | null;
      };

      const publishDiscover = (
        withGames: RowWithGames[],
        steamLive: Map<string, SteamLiveRow>
      ) => {
        const nextPlayers: DiscoverPlayer[] = withGames.map((row) => {
          const live = steamLive.get(row.uid);
          const priv = row.privacy;
          const selfRow = !!(uid && row.uid === uid);
          const currentGames =
            selfRow || priv.showLists ? row.currentGames : [];
          const completedGames =
            selfRow || priv.showLists ? row.completedGames : [];
          const radarGames = selfRow || priv.showLists ? row.radarGames : [];
          const steamLiveName =
            selfRow || priv.showLive ? live?.gameName || null : null;
          const consoleLive =
            (selfRow || priv.showLive) && !steamLiveName
              ? row.livePresence
              : null;
          const liveName = steamLiveName || consoleLive?.game || null;
          const showTrophy = selfRow || priv.showPlatforms;
          return {
            uid: row.uid,
            displayName:
              selfRow && meCard.value
                ? meCard.value.displayName
                : row.displayName,
            username: row.username,
            photoURL: live?.avatar || row.photoURL,
            steamId: showTrophy ? row.steamId : null,
            psnOnlineId: showTrophy ? row.psnOnlineId : null,
            youtubeChannelId: showTrophy ? row.youtubeChannelId : null,
            isOwner: row.isOwner,
            playingNow: liveName,
            playingAppId:
              selfRow || priv.showLive ? live?.gameId || null : null,
            playingPlatform: steamLiveName
              ? "steam"
              : consoleLive
                ? consoleLive.platform
                : null,
            playingIcon: consoleLive?.iconUrl || null,
            steamAvatar: live?.avatar || null,
            currentGames,
            completedGames,
            radarGames,
            lastAchievement:
              selfRow || priv.showPlatforms || priv.showLists
                ? row.lastAchievement
                : null,
            recentAchievements:
              selfRow || priv.showPlatforms || priv.showLists
                ? row.recentAchievements
                : [],
            friendStatus: friendStatusFrom(socialMap.get(row.uid), uid),
            privacy: priv,
            psnTrophyLevel: showTrophy ? row.psnTrophyLevel : null,
            psnTrophyTotal: showTrophy ? row.psnTrophyTotal : null,
            playerCardScore: row.playerCardScore,
            playerCardGrade: row.playerCardGrade,
            playerCardYear: row.playerCardYear,
            rankPoints: row.rankPoints,
            rankEstimated: row.rankEstimated,
            rankPlatinum: row.rankPlatinum,
            rankAchievements: row.rankAchievements,
            rankPlatforms: row.rankPlatforms,
            libraryValueCents: priv.showPlatforms
              ? row.libraryValueCents
              : null,
            libraryValueParts: priv.showPlatforms
              ? row.libraryValueParts
              : {},
            modHidden: hiddenSet.has(row.uid),
            modReported: reportedSet.has(row.uid),
            isFeatured: discoverMod.featuredUid === row.uid,
            isWeekScore: discoverMod.weekScoreUid === row.uid,
          };
        });

        players.value = [...nextPlayers]
          .filter((p) => p.uid !== meUid.value)
          .sort((a, b) => {
            const pin = (p: DiscoverPlayer) =>
              p.isFeatured ? 2 : p.isWeekScore ? 1 : 0;
            const pd = pin(b) - pin(a);
            if (pd) return pd;
            const sa = a.rankPoints ?? -1;
            const sb = b.rankPoints ?? -1;
            if (sa !== sb) return sb - sa;
            if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
            return a.displayName.localeCompare(b.displayName, "tr");
          });

        liveNow.value = nextPlayers
          .filter((p) => !!p.playingNow && !!p.privacy.showLive)
          .sort((a, b) => {
            const selfA = a.uid === meUid.value ? 1 : 0;
            const selfB = b.uid === meUid.value ? 1 : 0;
            if (selfA !== selfB) return selfB - selfA;
            return a.displayName.localeCompare(b.displayName, "tr");
          })
          .slice(0, 12);

        const feedItems: DiscoverFeedItem[] = [];
        const now = Date.now();
        for (const p of nextPlayers) {
          const isRecent = (ms: number | null, maxAge = FEED_MAX_AGE_MS) =>
            ms != null && ms <= now + 60_000 && now - ms <= maxAge;

          const selfFeed = !!(uid && p.uid === uid);
          const achList = (
            p.recentAchievements?.length
              ? p.recentAchievements
              : p.lastAchievement &&
                  isAchievementFresh(
                    p.lastAchievement.unlockedAt,
                    Date.now(),
                    FEED_ACH_MAX_AGE_MS
                  )
                ? [p.lastAchievement]
                : []
          )
            .slice()
            .sort(
              (a, b) => Date.parse(b.unlockedAt) - Date.parse(a.unlockedAt)
            );
          let achPushed = 0;
          for (const ach of achList) {
            if (achPushed >= FEED_ACH_PER_USER) break;
            const achMs = Date.parse(ach.unlockedAt);
            if (
              !isRecent(
                Number.isFinite(achMs) ? achMs : null,
                FEED_ACH_MAX_AGE_MS
              )
            ) {
              continue;
            }
            if (
              !(selfFeed || p.privacy.showPlatforms || p.privacy.showLists)
            ) {
              continue;
            }
            const unlockedMs = Number.isFinite(achMs) ? achMs : Date.now();
            const icon = ach.icon || null;
            feedItems.push({
              id: `ach-${p.uid}-${achievementFeedKey(ach)}`,
              type: "achievement",
              uid: p.uid,
              displayName: p.displayName,
              photoURL: p.photoURL,
              gameName: ach.gameName,
              platform: ach.platform,
              achievementName: ach.name,
              achievementDescription: ach.description || null,
              trophyType: ach.trophyType || null,
              rarityPercent:
                ach.rarityPercent != null &&
                Number.isFinite(ach.rarityPercent)
                  ? Number(ach.rarityPercent)
                  : null,
              gamerscore:
                ach.gamerscore != null && Number.isFinite(ach.gamerscore)
                  ? Number(ach.gamerscore)
                  : null,
              xp:
                ach.xp != null && Number.isFinite(ach.xp)
                  ? Number(ach.xp)
                  : null,
              cover: icon,
              coverCandidates: icon ? [icon] : [],
              atMs: unlockedMs,
            });
            achPushed += 1;
          }

          if (p.privacy.showLists) {
            for (const g of p.completedGames) {
              const at = g.finishedMs ?? g.atMs;
              if (!isRecent(at)) continue;
              feedItems.push({
                id: `done-${p.uid}-${g.id}`,
                type: "completed",
                uid: p.uid,
                displayName: p.displayName,
                photoURL: p.photoURL,
                gameName: g.name,
                platform: g.platform,
                cover: g.cover,
                coverCandidates: g.coverCandidates || [],
                atMs: at as number,
              });
            }
          }
        }

        feed.value = feedItems
          .sort((a, b) => {
            const ra = feedTypeRank(a.type);
            const rb = feedTypeRank(b.type);
            if (ra !== rb) return ra - rb;
            return b.atMs - a.atMs;
          })
          .slice(0, 240);
        lastFetchAt = Date.now();
      };

      // 1) Hızlı boya: user doc’taki rank + recentAchievements (N+1 / Steam yok)
      // Sessiz yenilemede boş completed ile flash etme — eski UI kalsın
      const emptySteam = new Map<string, SteamLiveRow>();
      if (!silent) {
        const fastRows: RowWithGames[] = baseTrimmed.map((row) => ({
          ...row,
          currentGames: [] as DiscoverGame[],
          completedGames: [] as DiscoverGame[],
          radarGames: [] as DiscoverGame[],
        }));
        publishDiscover(fastRows, emptySteam);
        loading.value = false;
      }

      // 2) Oyun listeleri — sadece completed (akış + son bitirilen); current atlanır
      const withGames = await mapChunk(baseTrimmed, 8, async (row) => {
        const completedGames =
          row.privacy.showLists || (uid && row.uid === uid)
            ? await loadSampleGames(
                firestore,
                row.uid,
                "completed_games",
                6
              )
            : [];
        return {
          ...row,
          currentGames: [] as DiscoverGame[],
          completedGames,
          radarGames: [] as DiscoverGame[],
        };
      });
      publishDiscover(withGames, emptySteam);

      // 3) Steam canlı — ilk boyadan sonra, sessiz yenilemede yok (rate limit)
      const steamLive = new Map<string, SteamLiveRow>();
      if (!silent) {
        await mapChunk(
          withGames.filter((r) => r.steamId && r.privacy.showLive),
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
              const inGame = !!rawName && /^\d+$/.test(rawId);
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
        if (steamLive.size) publishDiscover(withGames, steamLive);
      }
    } catch (e: any) {
      if (!silent) {
        errorMsg.value =
          e?.message ||
          "Keşfet verisi yüklenemedi. Firestore kurallarını kontrol et.";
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
