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
  parseLastAchievement,
  type LastAchievement,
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
};

/** Akışta gösterilecek en eski hareket (liste olayları) */
const FEED_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Başarımlar için daha geniş pencere */
const FEED_ACH_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;

export type DiscoverFeedItem = {
  id: string;
  type: "playing" | "steam_live" | "completed" | "radar" | "achievement";
  uid: string;
  displayName: string;
  photoURL: string | null;
  gameName: string;
  /** type === "steam_live" için kaynak platform (varsayılan steam) */
  livePlatform?: "steam" | LivePresencePlatform;
  /** Başarım adı — type === "achievement" */
  achievementName?: string | null;
  cover: string | null;
  coverCandidates: string[];
  atMs: number;
};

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
  const feed = ref<DiscoverFeedItem[]>([]);
  const modSettings = ref<DiscoverModSettings | null>(null);
  const canModerate = computed(() =>
    canAccessAdminArea(_store.user?.uid, _store.user?.role)
  );

  const liveNow = computed(() =>
    players.value
      .filter((p) => !!p.playingNow && !!p.privacy.showLive)
      .slice(0, 12)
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

  async function loadDiscover() {
    const firestore = $firestore as Firestore | undefined;
    if (!firestore) {
      errorMsg.value = "Firestore hazır değil.";
      loading.value = false;
      return;
    }

    loading.value = true;
    errorMsg.value = "";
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

        // Kendi kart puanın sıralamada görünsün (oyuncu grid’inde değil)
        if (uid && rowUid === uid) {
          meCard.value = {
            uid: rowUid,
            displayName: friendProfileLabel(data, displayName),
            photoURL: friendProfilePhoto(data) || photoURL,
            playerCardScore,
            playerCardGrade,
            playerCardYear,
            ...rank,
          };
          continue;
        }

        const rawSteam = String(data.steamId || "").trim();
        const rawPsn = String(data.psnOnlineId || "").trim();
        const rawYt = String(data.youtubeChannelId || "").trim();
        const steamId = /^\d{17}$/.test(rawSteam) ? rawSteam : null;
        const psnOnlineId = rawPsn || null;
        const youtubeChannelId = rawYt.startsWith("UC") ? rawYt : null;

        // En az bir platform bağlı değilse Keşfet'te gösterme
        if (
          !hasDiscoverPlatform({
            steamId,
            psnOnlineId,
            youtubeChannelId,
          })
        ) {
          continue;
        }

        // Gizlenenler — public’te yok; yönetici/owner bayrakla görür
        if (hiddenSet.has(rowUid) && !staffView) continue;

        const privacy = resolveDiscoverPrivacy(data);
        if (!privacy.visible) continue;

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
      const baseTrimmed = baseList.filter((r) => keep.has(r.uid));

      const withGames = await mapChunk(baseTrimmed, 6, async (row) => {
        const [currentGames, completedGames, radarGames] = await Promise.all([
          loadSampleGames(firestore, row.uid, "current_games", 8),
          loadSampleGames(firestore, row.uid, "completed_games", 12),
          loadSampleGames(firestore, row.uid, "upcoming_games", 10),
        ]);
        return { ...row, currentGames, completedGames, radarGames };
      });

      const steamLive = new Map<
        string,
        {
          gameName: string | null;
          gameId: string | null;
          avatar: string | null;
        }
      >();
      await mapChunk(
        withGames.filter((r) => r.steamId && r.privacy.showLive),
        5,
        async (row) => {
          try {
            const res = await $fetch<{
              data?: {
                gameextrainfo?: string;
                gameid?: string;
                avatarfull?: string;
                avatarmedium?: string;
                personastate?: number;
              } | null;
            }>("/api/steam/player-summary", {
              query: { steamId: row.steamId! },
            });
            const rawName = String(res?.data?.gameextrainfo || "").trim();
            const rawId = String(res?.data?.gameid || "").trim();
            // Steam yalnızca gerçekten oyundayken gameid + gameextrainfo verir.
            // Sadece isim / liste ile “canlı” uydurma.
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

      const nextPlayers: DiscoverPlayer[] = withGames.map((row) => {
        const live = steamLive.get(row.uid);
        const priv = row.privacy;
        const currentGames = priv.showLists ? row.currentGames : [];
        const completedGames = priv.showLists ? row.completedGames : [];
        const radarGames = priv.showLists ? row.radarGames : [];
        const steamLiveName = priv.showLive ? live?.gameName || null : null;
        // Steam yoksa konsol (PSN/Xbox) canlı kaydı
        const consoleLive =
          priv.showLive && !steamLiveName ? row.livePresence : null;
        const liveName = steamLiveName || consoleLive?.game || null;
        const showTrophy = priv.showPlatforms;
        return {
          uid: row.uid,
          displayName: row.displayName,
          username: row.username,
          photoURL: live?.avatar || row.photoURL,
          steamId: priv.showPlatforms ? row.steamId : null,
          psnOnlineId: priv.showPlatforms ? row.psnOnlineId : null,
          youtubeChannelId: priv.showPlatforms ? row.youtubeChannelId : null,
          isOwner: row.isOwner,
          playingNow: liveName,
          playingAppId: priv.showLive ? live?.gameId || null : null,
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
            priv.showPlatforms || priv.showLists ? row.lastAchievement : null,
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
          libraryValueCents: priv.showPlatforms ? row.libraryValueCents : null,
          libraryValueParts: priv.showPlatforms ? row.libraryValueParts : {},
          modHidden: hiddenSet.has(row.uid),
          modReported: reportedSet.has(row.uid),
          isFeatured: discoverMod.featuredUid === row.uid,
          isWeekScore: discoverMod.weekScoreUid === row.uid,
        };
      });

      // Pin’ler üstte, sonra skor yüksek → düşük
      players.value = [...nextPlayers].sort((a, b) => {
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

      // Yeni oyunlarda klasik header.jpg yok: canlı oyunların hash'li store görselini tek istekle al
      const liveStoreImages: Record<string, string> = {};
      const liveIds = [
        ...new Set(
          [...steamLive.values()]
            .map((l) => l.gameId)
            .filter((id): id is string => !!id)
        ),
      ].slice(0, 24);
      if (liveIds.length) {
        try {
          const r = await $fetch<{ data?: Record<string, string> }>(
            "/api/steam/store-images",
            { query: { appIds: liveIds.join(",") } }
          );
          Object.assign(liveStoreImages, r?.data || {});
        } catch {
          /* klasik adres yeter */
        }
      }

      const feedItems: DiscoverFeedItem[] = [];
      const now = Date.now();
      for (const p of nextPlayers) {
        const live = steamLive.get(p.uid);
        const steamGame = live?.gameName || null;
        if (p.privacy.showLive && steamGame) {
          const steamName = steamGame.toLowerCase();
          // Sadece gerçek isim eşleşmesi — listedeki başka oyunun kapağına düşme
          const matched = p.currentGames.find((g) => {
            const n = g.name.toLowerCase();
            return (
              n === steamName ||
              (n.length >= 4 && steamName.includes(n)) ||
              (steamName.length >= 4 && n.includes(steamName))
            );
          });
          const steamCover = live?.gameId
            ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${live.gameId}/header.jpg`
            : null;
          const storeCover = live?.gameId ? liveStoreImages[live.gameId] : "";
          const liveCandidates = [
            ...(matched?.coverCandidates || []),
            steamCover || "",
            live?.gameId
              ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${live.gameId}/header.jpg`
              : "",
            storeCover || "",
          ].filter(Boolean);
          feedItems.push({
            id: `steam-${p.uid}`,
            type: "steam_live",
            uid: p.uid,
            displayName: p.displayName,
            photoURL: p.photoURL,
            gameName: steamGame,
            cover: matched?.cover || steamCover,
            coverCandidates: liveCandidates.length
              ? [...new Set(liveCandidates)]
              : [],
            atMs: now,
          });
        }
        if (
          p.privacy.showLive &&
          !steamGame &&
          p.playingNow &&
          (p.playingPlatform === "psn" || p.playingPlatform === "xbox")
        ) {
          feedItems.push({
            id: `console-${p.uid}`,
            type: "steam_live",
            livePlatform: p.playingPlatform,
            uid: p.uid,
            displayName: p.displayName,
            photoURL: p.photoURL,
            gameName: p.playingNow,
            cover: p.playingIcon,
            coverCandidates: p.playingIcon ? [p.playingIcon] : [],
            atMs: now,
          });
        }
        // Gerçek zamanı olmayan ya da çok eski kayıtlar akışa girmez
        // (eskiden uydurma "2 dk önce" yazılıyordu).
        const isRecent = (ms: number | null, maxAge = FEED_MAX_AGE_MS) =>
          ms != null && ms <= now + 60_000 && now - ms <= maxAge;
        if (p.privacy.showLists) {
          for (const g of p.currentGames) {
            if (!isRecent(g.atMs)) continue;
            feedItems.push({
              id: `cur-${p.uid}-${g.id}`,
              type: "playing",
              uid: p.uid,
              displayName: p.displayName,
              photoURL: p.photoURL,
              gameName: g.name,
              cover: g.cover,
              coverCandidates: g.coverCandidates || [],
              atMs: g.atMs as number,
            });
          }
          for (const g of p.completedGames) {
            // Gerçek bitirme tarihi varsa onu kullan (createdAt = kayıt tarihi olabilir)
            const at = g.finishedMs ?? g.atMs;
            if (!isRecent(at)) continue;
            feedItems.push({
              id: `done-${p.uid}-${g.id}`,
              type: "completed",
              uid: p.uid,
              displayName: p.displayName,
              photoURL: p.photoURL,
              gameName: g.name,
              cover: g.cover,
              coverCandidates: g.coverCandidates || [],
              atMs: at as number,
            });
          }
          for (const g of p.radarGames) {
            if (!isRecent(g.atMs)) continue;
            feedItems.push({
              id: `radar-${p.uid}-${g.id}`,
              type: "radar",
              uid: p.uid,
              displayName: p.displayName,
              photoURL: p.photoURL,
              gameName: g.name,
              cover: g.cover,
              coverCandidates: g.coverCandidates || [],
              atMs: g.atMs as number,
            });
          }
        }
        const ach = p.lastAchievement;
        const achMs = ach ? Date.parse(ach.unlockedAt) : NaN;
        if (
          ach &&
          (p.privacy.showPlatforms || p.privacy.showLists) &&
          isRecent(Number.isFinite(achMs) ? achMs : null, FEED_ACH_MAX_AGE_MS)
        ) {
          const unlockedMs = achMs;
          const icon = ach.icon || null;
          feedItems.push({
            id: `ach-${p.uid}-${ach.platform}-${ach.gameId || ach.name}`,
            type: "achievement",
            uid: p.uid,
            displayName: p.displayName,
            photoURL: p.photoURL,
            gameName: ach.gameName,
            achievementName: ach.name,
            cover: icon,
            coverCandidates: icon ? [icon] : [],
            atMs: unlockedMs,
          });
        }
      }

      // Canlı en üstte; diğerleri zamana göre (yeni → eski)
      feed.value = feedItems
        .sort((a, b) => {
          const liveA = a.type === "steam_live" ? 1 : 0;
          const liveB = b.type === "steam_live" ? 1 : 0;
          if (liveA !== liveB) return liveB - liveA;
          return b.atMs - a.atMs;
        })
        .slice(0, 240);
    } catch (e: any) {
      errorMsg.value =
        e?.message || "Keşfet verisi yüklenemedi. Firestore kurallarını kontrol et.";
      players.value = [];
      feed.value = [];
      meCard.value = null;
    } finally {
      loading.value = false;
    }
  }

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
