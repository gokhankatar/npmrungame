/**
 * Keşfet home aggregate — Firestore Admin + Redis (client full-scan yok).
 */
import {
  CHANNEL_OWNER_UID,
  isChannelOwner,
} from "~/utils/games/channelOwnerGames";
import {
  hasDiscoverPlatform,
  resolveDiscoverPrivacy,
  type DiscoverPrivacy,
} from "~/utils/social/discoverPrivacy";
import {
  achievementFeedKey,
  FEED_ACH_MAX_AGE_MS,
  FEED_ACH_PER_USER,
  isAchievementFresh,
  parseLastAchievement,
  parseRecentAchievements,
  type LastAchievement,
  type PsnTrophyType,
} from "~/utils/games/lastAchievement";
import { libraryValueFromDoc } from "~/utils/platforms/libraryValuePublic";
import {
  parseDiscoverModSettings,
  type DiscoverModSettings,
} from "~/utils/admin/managerOps";
import { normalizePlayerCardGrade } from "~/utils/platforms/psnYearScore";
import { effectiveRankFromDoc } from "~/utils/ranking/rankScore";
import {
  parseLivePresence,
  type LivePresence,
  type LivePresencePlatform,
} from "~/utils/social/livePresence";
import {
  firestoreAdminConfigured,
  fsGet,
  fsList,
} from "../../infra/firestoreAdmin";
import { parseBadgeMap, topBadges } from "~/utils/badges/badges";
import { cacheGet, cacheSet } from "../../infra/cache";
import { steamGet } from "../../integrations/steam/steamApi";

/** steamId → Steam avatar URL ("" = yok); profil fotoğrafı olmayanlar için yedek. */
const STEAM_AVATARS_KEY = "discover:steam-avatars:v1";
const STEAM_AVATARS_TTL_SEC = 12 * 60 * 60;

/**
 * Avatar önceliği: profil fotoğrafı → Steam avatarı → PSN avatarı.
 * Sunucuda bir kez çözülür; istemci sonradan değiştirmez (titreme / geç yükleme yok).
 */
async function fillPlatformAvatars(
  rows: { uid: string; photoURL: string | null; steamId: string | null }[],
  psnAvatars: Map<string, string>
) {
  const need = rows.filter((r) => !r.photoURL);
  if (!need.length) return;
  const ids = [...new Set(need.map((r) => r.steamId).filter((x): x is string => !!x))];
  let steam: Record<string, string> = {};
  if (ids.length) {
    steam = { ...((await cacheGet<Record<string, string>>(STEAM_AVATARS_KEY).catch(() => null)) || {}) };
    const missing = ids.filter((id) => !(id in steam));
    for (let i = 0; i < missing.length; i += 100) {
      const chunk = missing.slice(i, i + 100);
      try {
        const res = await steamGet<{
          response?: { players?: { steamid?: string; avatarfull?: string; avatarmedium?: string }[] };
        }>("/ISteamUser/GetPlayerSummaries/v0002/", { steamids: chunk.join(",") });
        for (const id of chunk) steam[id] = "";
        for (const p of res.response?.players || []) {
          if (p.steamid) steam[p.steamid] = String(p.avatarfull || p.avatarmedium || "");
        }
      } catch {
        /* Steam yanıt vermezse PSN / baş harf yedeği kullanılır */
      }
    }
    if (missing.length) await cacheSet(STEAM_AVATARS_KEY, steam, STEAM_AVATARS_TTL_SEC).catch(() => {});
  }
  for (const r of need) {
    r.photoURL = (r.steamId && steam[r.steamId]) || psnAvatars.get(r.uid) || null;
  }
}

export type DiscoverHomePlatform =
  | "steam"
  | "psn"
  | "xbox"
  | "nintendo"
  | "epic";

export type DiscoverHomePlayer = {
  uid: string;
  displayName: string;
  username: string;
  photoURL: string | null;
  steamId: string | null;
  psnOnlineId: string | null;
  youtubeChannelId: string | null;
  isOwner: boolean;
  playingNow: string | null;
  playingAppId: string | null;
  playingPlatform: "steam" | LivePresencePlatform | null;
  playingIcon: string | null;
  steamAvatar: string | null;
  currentGames: [];
  completedGames: [];
  radarGames: [];
  lastAchievement: LastAchievement | null;
  recentAchievements: LastAchievement[];
  friendStatus: "none";
  privacy: DiscoverPrivacy;
  psnTrophyLevel: number | null;
  psnTrophyTotal: number | null;
  /** PSN'de son kupa alınan oyun (kart arka planı) */
  psnLastGame: { name: string; icon: string | null } | null;
  /** Rozet vitrini (en iyi 4) + rozet seviyesi */
  badgeTop: { id: string; t: number }[];
  badgeLevel: number | null;
  /** Kazanılan toplam rozet (vitrin dışı kalanlar "+N" gösterilir) */
  badgeCount: number;
  playerCardScore: number | null;
  playerCardGrade: string | null;
  playerCardYear: number | null;
  rankPoints: number | null;
  rankEstimated: boolean;
  rankPlatinum: number | null;
  rankAchievements: number | null;
  rankPlatforms: number | null;
  libraryValueCents: number | null;
  libraryValueParts: Record<string, number>;
  modHidden: boolean;
  modReported: boolean;
  isFeatured: boolean;
  isWeekScore: boolean;
};

export type DiscoverHomeFeedItem = {
  id: string;
  type: "achievement";
  uid: string;
  displayName: string;
  photoURL: string | null;
  gameName: string;
  platform?: DiscoverHomePlatform | null;
  achievementName?: string | null;
  achievementDescription?: string | null;
  trophyType?: PsnTrophyType | null;
  rarityPercent?: number | null;
  gamerscore?: number | null;
  xp?: number | null;
  cover: string | null;
  coverCandidates: string[];
  atMs: number;
};

export type DiscoverHomePayload = {
  success: true;
  generatedAt: string;
  modSettings: DiscoverModSettings;
  players: DiscoverHomePlayer[];
  liveNow: DiscoverHomePlayer[];
  feed: DiscoverHomeFeedItem[];
};

const USER_FIELDS = [
  "uid",
  "email",
  "username",
  "displayName",
  "photoURL",
  "avatarUrl",
  "psnAvatarUrl",
  "badges",
  "badgeLevel",
  "steamId",
  "psnOnlineId",
  "youtubeChannelId",
  "discoverVisible",
  "discoverShowLive",
  "discoverShowLists",
  "discoverShowPlatforms",
  "playerCardScore",
  "playerCardGrade",
  "playerCardYear",
  "psnTrophyLevel",
  "psnEarnedTrophies",
  // effectiveRankFromDoc / libraryValueFromDoc'un okuduğu GERÇEK alan adları.
  // (Maske dışı alan Firestore'dan hiç gelmez → sessizce null olur.)
  "playerRankPoints",
  "playerRankStats",
  "playerRankVersion",
  "libraryValueTryCents",
  "libraryValueParts",
  "lastAchievement",
  "recentAchievements",
  "livePresence",
  "psnLastTitle",
];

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

export async function buildDiscoverHome(): Promise<DiscoverHomePayload> {
  if (!firestoreAdminConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "firestore_admin_not_configured",
    });
  }

  const [users, discoverRaw] = await Promise.all([
    fsList("registered_users", USER_FIELDS),
    fsGet("site_settings/discover").catch(() => null),
  ]);

  const modSettings = parseDiscoverModSettings(
    (discoverRaw || {}) as Record<string, unknown>
  );
  const hiddenSet = new Set(modSettings.hiddenUids);
  const reportedSet = new Set(modSettings.reports.map((r) => r.uid));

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
    psnLastGame: { name: string; icon: string | null } | null;
  /** Rozet vitrini (en iyi 4) + rozet seviyesi */
  badgeTop: { id: string; t: number }[];
  badgeLevel: number | null;
  /** Kazanılan toplam rozet (vitrin dışı kalanlar "+N" gösterilir) */
  badgeCount: number;
    playerCardScore: number | null;
    playerCardGrade: string | null;
    playerCardYear: number | null;
    lastAchievement: LastAchievement | null;
    recentAchievements: LastAchievement[];
    livePresence: LivePresence | null;
    rankPoints: number | null;
    rankEstimated: boolean;
    rankPlatinum: number | null;
    rankAchievements: number | null;
    rankPlatforms: number | null;
    libraryValueCents: number | null;
    libraryValueParts: Record<string, number>;
  };

  const byUid = new Map<string, Base>();
  const psnAvatars = new Map<string, string>();
  const nowMs = Date.now();

  for (const row of users) {
    const data = row.data || {};
    const rowUid = String(data.uid || row.id).trim();
    if (!rowUid) continue;

    const rawSteam = String(data.steamId || "").trim();
    const rawPsn = String(data.psnOnlineId || "").trim();
    const rawYt = String(data.youtubeChannelId || "").trim();
    const steamId = /^\d{17}$/.test(rawSteam) ? rawSteam : null;
    const psnOnlineId = rawPsn || null;
    const youtubeChannelId = rawYt.startsWith("UC") ? rawYt : null;

    if (
      !hasDiscoverPlatform({
        steamId,
        psnOnlineId,
        youtubeChannelId,
      })
    ) {
      continue;
    }

    const privacy = resolveDiscoverPrivacy(data);
    if (!privacy.visible) continue;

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
    const psnAv = String(data.psnAvatarUrl || "").trim().replace(/^http:\/\//i, "https://");
    if (psnAv) psnAvatars.set(rowUid, psnAv);

    const levelRaw = Number(data.psnTrophyLevel || 0);
    const psnTrophyLevel =
      Number.isFinite(levelRaw) && levelRaw > 0 ? levelRaw : null;
    const psnTrophyTotal = psnTrophyTotalFrom(data.psnEarnedTrophies);
    const plt = data.psnLastTitle as { name?: string; iconUrl?: string | null } | undefined;
    const psnLastGame = plt?.name
      ? { name: String(plt.name), icon: String(plt.iconUrl || "").trim() || null }
      : null;

    const list = parseRecentAchievements(data.recentAchievements).filter(
      (a) => isAchievementFresh(a.unlockedAt, nowMs, FEED_ACH_MAX_AGE_MS)
    );
    const last = parseLastAchievement(data.lastAchievement);
    let recentAchievements = list;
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
      recentAchievements = parseRecentAchievements([last, ...list]);
    }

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
      psnLastGame,
      badgeTop: topBadges(parseBadgeMap(data.badges), 4),
      badgeCount: topBadges(parseBadgeMap(data.badges), 999).length,
      badgeLevel: Number(data.badgeLevel) > 0 ? Number(data.badgeLevel) : null,
      playerCardScore,
      playerCardGrade,
      playerCardYear,
      lastAchievement: last,
      recentAchievements,
      livePresence: parseLivePresence(data.livePresence, nowMs),
      rankPoints: rk.points,
      rankEstimated: rk.estimated,
      rankPlatinum: rk.platinum,
      rankAchievements: rk.achievements,
      rankPlatforms: rk.platforms,
      libraryValueCents: lv.total,
      libraryValueParts: lv.parts || {},
    });
  }

  const baseList = [...byUid.values()].sort((a, b) => {
    const sa = a.rankPoints ?? -1;
    const sb = b.rankPoints ?? -1;
    if (sa !== sb) return sb - sa;
    if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, "tr");
  });

  const richest = [...baseList]
    .filter((r) => (r.libraryValueCents ?? 0) > 0)
    .sort((a, b) => (b.libraryValueCents ?? 0) - (a.libraryValueCents ?? 0))
    .slice(0, 20);

  const keep = new Set<string>([
    ...baseList.slice(0, 40).map((r) => r.uid),
    ...richest.map((r) => r.uid),
  ]);
  for (const r of baseList) {
    if (r.recentAchievements?.length) keep.add(r.uid);
    else if (
      r.lastAchievement &&
      isAchievementFresh(
        r.lastAchievement.unlockedAt,
        nowMs,
        FEED_ACH_MAX_AGE_MS
      )
    ) {
      keep.add(r.uid);
    }
  }

  const baseTrimmed = baseList.filter((r) => keep.has(r.uid));
  await fillPlatformAvatars(baseTrimmed, psnAvatars);

  const players: DiscoverHomePlayer[] = baseTrimmed.map((row) => {
    const priv = row.privacy;
    const consoleLive = priv.showLive ? row.livePresence : null;
    const liveName = consoleLive?.game || null;
    const showTrophy = priv.showPlatforms;
    return {
      uid: row.uid,
      displayName: row.displayName,
      username: row.username,
      photoURL: row.photoURL,
      steamId: showTrophy ? row.steamId : null,
      psnOnlineId: showTrophy ? row.psnOnlineId : null,
      youtubeChannelId: showTrophy ? row.youtubeChannelId : null,
      isOwner: row.isOwner,
      playingNow: liveName,
      playingAppId: null,
      playingPlatform: consoleLive ? consoleLive.platform : null,
      playingIcon: consoleLive?.iconUrl || null,
      steamAvatar: null,
      currentGames: [],
      completedGames: [],
      radarGames: [],
      lastAchievement:
        priv.showPlatforms || priv.showLists ? row.lastAchievement : null,
      recentAchievements:
        priv.showPlatforms || priv.showLists ? row.recentAchievements : [],
      friendStatus: "none",
      privacy: priv,
      psnTrophyLevel: showTrophy ? row.psnTrophyLevel : null,
      psnTrophyTotal: showTrophy ? row.psnTrophyTotal : null,
      psnLastGame: showTrophy ? row.psnLastGame : null,
      badgeTop: row.badgeTop,
      badgeLevel: row.badgeLevel,
      badgeCount: row.badgeCount,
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
      isFeatured: modSettings.featuredUid === row.uid,
      isWeekScore: modSettings.weekScoreUid === row.uid,
    };
  });

  // Public snapshot: gizli oyuncuları listeden çıkar (staff client’ta ayrı)
  const publicPlayers = players
    .filter((p) => !p.modHidden)
    .sort((a, b) => {
      const pin = (p: DiscoverHomePlayer) =>
        p.isFeatured ? 2 : p.isWeekScore ? 1 : 0;
      const pd = pin(b) - pin(a);
      if (pd) return pd;
      const sa = a.rankPoints ?? -1;
      const sb = b.rankPoints ?? -1;
      if (sa !== sb) return sb - sa;
      if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, "tr");
    });

  const liveNow = publicPlayers
    .filter((p) => !!p.playingNow && !!p.privacy.showLive)
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "tr"))
    .slice(0, 12);

  const feedItems: DiscoverHomeFeedItem[] = [];
  for (const p of publicPlayers) {
    if (!(p.privacy.showPlatforms || p.privacy.showLists)) continue;
    const achList = (
      p.recentAchievements?.length
        ? p.recentAchievements
        : p.lastAchievement &&
            isAchievementFresh(
              p.lastAchievement.unlockedAt,
              nowMs,
              FEED_ACH_MAX_AGE_MS
            )
          ? [p.lastAchievement]
          : []
    )
      .slice()
      .sort((a, b) => Date.parse(b.unlockedAt) - Date.parse(a.unlockedAt));

    let achPushed = 0;
    for (const ach of achList) {
      if (achPushed >= FEED_ACH_PER_USER) break;
      const achMs = Date.parse(ach.unlockedAt);
      if (
        !Number.isFinite(achMs) ||
        achMs > nowMs + 60_000 ||
        nowMs - achMs > FEED_ACH_MAX_AGE_MS
      ) {
        continue;
      }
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
          ach.rarityPercent != null && Number.isFinite(ach.rarityPercent)
            ? Number(ach.rarityPercent)
            : null,
        gamerscore:
          ach.gamerscore != null && Number.isFinite(ach.gamerscore)
            ? Number(ach.gamerscore)
            : null,
        xp: ach.xp != null && Number.isFinite(ach.xp) ? Number(ach.xp) : null,
        cover: icon,
        coverCandidates: icon ? [icon] : [],
        atMs: achMs,
      });
      achPushed += 1;
    }
  }

  const feed = feedItems
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, 240);

  return {
    success: true,
    generatedAt: new Date().toISOString(),
    modSettings,
    players: publicPlayers,
    liveNow,
    feed,
  };
}
