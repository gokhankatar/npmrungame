/**
 * Keşfet Akış — arka plan başarım taraması.
 * Kayıtlı oyuncuları cursor ile tur tur gezer; Steam / PSN / Xbox son unlock’ları
 * `recentAchievements` alanına yazar. Dış cron her ~15 dk bir batch çalıştırır.
 */
import {
  FEED_ACH_MAX_AGE_MS,
  RECENT_ACH_STORE_MAX,
  type LastAchievement,
  type PsnTrophyType,
} from "~/utils/lastAchievement";
import { cacheDel, cacheKeys } from "./cache";
import {
  adminConfig,
  firestoreAdminConfigured,
  fsCommit,
  fsGet,
  fsList,
} from "./firestoreAdmin";
import { exchangeRefreshTokenForAuthTokens } from "psn-api";
import {
  fetchPsnTitleTrophies,
  fetchPsnTitles,
  type PsnStoredTokens,
} from "./psnApi";
import { resolveSteamAchievementIcon } from "./steamAchievementIcon";
import { requireSteamApiKey, steamGet, steamHeaderUrl } from "./steamApi";
import {
  fetchXboxAchievements,
  fetchXboxTitleHistory,
  xboxSessionFromMsa,
} from "./xboxApi";

const CRON_STATE_PATH = "ops/discover_ach_cron";
const BATCH_SIZE = 6;
const STEAM_GAMES_PER_USER = 5;
const PSN_TITLES_PER_USER = 6;
const XBOX_TITLES_PER_USER = 6;

export type DiscoverAchCronResult = {
  ok: boolean;
  scanned: number;
  withPlatform: number;
  unlockedFound: number;
  usersUpdated: number;
  nextCursor: string | null;
  errors: string[];
  durationMs: number;
};

type AchRow = LastAchievement & { ms: number };

type SteamRecentRes = {
  response?: {
    games?: Array<{ appid?: number; name?: string }>;
  };
};

type SteamAchRes = {
  playerstats?: {
    gameName?: string;
    success?: boolean;
    achievements?: Array<{
      apiname: string;
      achieved: number;
      unlocktime: number;
    }>;
  };
};

type SteamSchemaRes = {
  game?: {
    gameName?: string;
    availableGameStats?: {
      achievements?: Array<{
        name: string;
        displayName?: string;
        description?: string;
        icon?: string;
      }>;
    };
  };
};

function withinWindow(ms: number, now = Date.now()) {
  return (
    Number.isFinite(ms) &&
    ms <= now + 60_000 &&
    now - ms <= FEED_ACH_MAX_AGE_MS
  );
}

function achKey(a: Pick<LastAchievement, "platform" | "gameId" | "name" | "unlockedAt">) {
  return `${a.platform}|${a.gameId}|${a.name}|${a.unlockedAt}`;
}

function mergeAchievements(
  existing: unknown,
  incoming: AchRow[]
): LastAchievement[] {
  const map = new Map<string, AchRow>();
  const push = (raw: unknown) => {
    if (!raw || typeof raw !== "object") return;
    const o = raw as Record<string, unknown>;
    const platform = String(o.platform || "");
    if (
      platform !== "steam" &&
      platform !== "psn" &&
      platform !== "xbox" &&
      platform !== "epic"
    ) {
      return;
    }
    const name = String(o.name || "").trim();
    const gameName = String(o.gameName || "").trim();
    const unlockedAt = String(o.unlockedAt || "").trim();
    if (!name || !gameName || !unlockedAt) return;
    const ms = Date.parse(unlockedAt);
    if (!Number.isFinite(ms) || !withinWindow(ms)) return;
    const row: AchRow = {
      platform,
      name,
      description: o.description != null ? String(o.description) : null,
      icon: o.icon != null ? String(o.icon) : null,
      gameName,
      gameId: String(o.gameId || "").trim(),
      unlockedAt: new Date(ms).toISOString(),
      updatedAt: String(o.updatedAt || unlockedAt),
      trophyType: (o.trophyType as PsnTrophyType) || null,
      unlocked:
        o.unlocked != null && Number.isFinite(Number(o.unlocked))
          ? Number(o.unlocked)
          : null,
      total:
        o.total != null && Number.isFinite(Number(o.total))
          ? Number(o.total)
          : null,
      completionPct:
        o.completionPct != null && Number.isFinite(Number(o.completionPct))
          ? Number(o.completionPct)
          : null,
      gameIcon: o.gameIcon != null ? String(o.gameIcon) : null,
      rarityPercent:
        o.rarityPercent != null && Number.isFinite(Number(o.rarityPercent))
          ? Number(o.rarityPercent)
          : null,
      gamerscore:
        o.gamerscore != null && Number.isFinite(Number(o.gamerscore))
          ? Number(o.gamerscore)
          : null,
      xp:
        o.xp != null && Number.isFinite(Number(o.xp)) ? Number(o.xp) : null,
      ms,
    };
    map.set(achKey(row), row);
  };

  if (Array.isArray(existing)) {
    for (const item of existing) push(item);
  }
  for (const row of incoming) {
    if (!withinWindow(row.ms)) continue;
    map.set(achKey(row), row);
  }

  return [...map.values()]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, RECENT_ACH_STORE_MAX)
    .map(({ ms: _ms, ...rest }) => rest);
}

async function scanSteam(steamId: string): Promise<AchRow[]> {
  const out: AchRow[] = [];
  const now = Date.now();
  try {
    const recent = await steamGet<SteamRecentRes>(
      "/IPlayerService/GetRecentlyPlayedGames/v0001/",
      { steamid: steamId, count: STEAM_GAMES_PER_USER }
    );
    const games = (recent.response?.games || [])
      .map((g) => ({
        appId: Number(g.appid || 0),
        name: String(g.name || "").trim() || "Steam",
      }))
      .filter((g) => g.appId > 0)
      .slice(0, STEAM_GAMES_PER_USER);

    for (const g of games) {
      try {
        const player = await steamGet<SteamAchRes>(
          "/ISteamUserStats/GetPlayerAchievements/v0001/",
          { steamid: steamId, appid: g.appId, l: "turkish" }
        ).catch(() => null);
        const stats = player?.playerstats;
        if (!stats || stats.success === false) continue;
        const raw = stats.achievements || [];
        const unlocked = raw.filter((a) => a.achieved === 1).length;
        const total = raw.length;
        const completionPct = total
          ? Math.round((unlocked / total) * 100)
          : 0;

        const schema = await $fetch<SteamSchemaRes>(
          "https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/",
          {
            params: {
              key: requireSteamApiKey(),
              appid: g.appId,
              l: "turkish",
            },
            timeout: 10_000,
          }
        ).catch(() => null);
        const schemaMap = new Map(
          (schema?.game?.availableGameStats?.achievements || []).map((a) => [
            a.name,
            a,
          ])
        );
        const gameName =
          stats.gameName || schema?.game?.gameName || g.name;
        const cover = steamHeaderUrl(g.appId);

        for (const a of raw) {
          if (a.achieved !== 1 || !a.unlocktime) continue;
          const ms = Number(a.unlocktime) * 1000;
          if (!withinWindow(ms, now)) continue;
          const meta = schemaMap.get(a.apiname);
          out.push({
            platform: "steam",
            name: String(meta?.displayName || a.apiname).trim(),
            description: String(meta?.description || "").trim() || null,
            icon:
              resolveSteamAchievementIcon(g.appId, meta?.icon) || cover,
            gameName,
            gameId: String(g.appId),
            unlockedAt: new Date(ms).toISOString(),
            updatedAt: new Date().toISOString(),
            unlocked: total ? unlocked : null,
            total: total || null,
            completionPct: total ? completionPct : null,
            gameIcon: cover,
            ms,
          });
        }
      } catch {
        /* tek oyun */
      }
    }
  } catch {
    /* steam user */
  }
  return out;
}

async function bootstrapPsnTokens(
  accessToken: string,
  refreshToken: string | null,
  expiresAt: number | null
): Promise<{ tokens: PsnStoredTokens; bootstrapped: boolean } | null> {
  if (accessToken) {
    return {
      tokens: { accessToken, refreshToken, expiresAt },
      bootstrapped: false,
    };
  }
  if (!refreshToken) return null;
  try {
    const raw = await exchangeRefreshTokenForAuthTokens(refreshToken);
    const now = Date.now();
    return {
      tokens: {
        accessToken: raw.accessToken,
        refreshToken: raw.refreshToken || refreshToken,
        expiresAt:
          now + Math.max(30, Number(raw.expiresIn || 3600) - 60) * 1000,
      },
      bootstrapped: true,
    };
  } catch {
    return null;
  }
}

async function scanPsn(
  tokens: PsnStoredTokens
): Promise<{ rows: AchRow[]; refreshed: PsnStoredTokens | null }> {
  const out: AchRow[] = [];
  let latestTokens: PsnStoredTokens | null = null;
  const now = Date.now();
  try {
    const titlesRes = await fetchPsnTitles(tokens, { limit: 40 });
    if (titlesRes.refreshed) {
      latestTokens = {
        accessToken: titlesRes.refreshed.accessToken,
        refreshToken: titlesRes.refreshed.refreshToken,
        expiresAt: titlesRes.refreshed.expiresAt,
      };
      tokens = { ...tokens, ...latestTokens };
    }
    const titles = [...(titlesRes.data?.titles || [])]
      .filter((t) => t.npCommunicationId)
      .sort(
        (a, b) =>
          Date.parse(String(b.lastUpdatedDateTime || 0)) -
          Date.parse(String(a.lastUpdatedDateTime || 0))
      )
      .slice(0, PSN_TITLES_PER_USER);

    for (const t of titles) {
      try {
        const tro = await fetchPsnTitleTrophies(
          tokens,
          String(t.npCommunicationId),
          t.npServiceName || null
        );
        if (tro.refreshed) {
          latestTokens = {
            accessToken: tro.refreshed.accessToken,
            refreshToken: tro.refreshed.refreshToken,
            expiresAt: tro.refreshed.expiresAt,
          };
          tokens = { ...tokens, ...latestTokens };
        }
        const trophies = tro.data?.trophies || [];
        const total = trophies.length;
        const unlocked = trophies.filter((x) => x.earned).length;
        const completionPct = total
          ? Math.round((unlocked / total) * 100)
          : 0;
        for (const tr of trophies) {
          if (!tr.earned || !tr.earnedDateTime) continue;
          const ms = Date.parse(tr.earnedDateTime);
          if (!withinWindow(ms, now)) continue;
          const typ = String(tr.trophyType || "")
            .toLowerCase()
            .trim();
          const rateRaw = Number(
            String(tr.trophyEarnedRate || "").replace("%", "")
          );
          out.push({
            platform: "psn",
            name: String(tr.trophyName || "Trophy").trim(),
            description: String(tr.trophyDetail || "").trim() || null,
            icon: tr.trophyIconUrl || t.iconUrl || null,
            gameName: String(t.name || "PlayStation").trim(),
            gameId: String(t.npCommunicationId),
            unlockedAt: new Date(ms).toISOString(),
            updatedAt: new Date().toISOString(),
            trophyType:
              typ === "bronze" ||
              typ === "silver" ||
              typ === "gold" ||
              typ === "platinum"
                ? typ
                : null,
            unlocked: total ? unlocked : null,
            total: total || null,
            completionPct: total ? completionPct : null,
            gameIcon: t.iconUrl || null,
            rarityPercent: Number.isFinite(rateRaw) ? rateRaw : null,
            ms,
          });
        }
      } catch {
        /* title */
      }
    }
  } catch {
    /* psn user */
  }
  return { rows: out, refreshed: latestTokens };
}

async function scanXbox(opts: {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
}): Promise<{
  rows: AchRow[];
  refreshed: {
    accessToken: string;
    refreshToken: string | null;
    expiresAt: number;
  } | null;
}> {
  const out: AchRow[] = [];
  let refreshed: {
    accessToken: string;
    refreshToken: string | null;
    expiresAt: number;
  } | null = null;
  const now = Date.now();
  try {
    const sessionBundle = await xboxSessionFromMsa({
      accessToken: opts.accessToken,
      refreshToken: opts.refreshToken,
      expiresAt: opts.expiresAt,
    });
    if (sessionBundle.refreshed) {
      refreshed = {
        accessToken: sessionBundle.refreshed.accessToken,
        refreshToken: sessionBundle.refreshed.refreshToken,
        expiresAt: sessionBundle.refreshed.expiresAt,
      };
    } else if (sessionBundle.accessToken !== opts.accessToken) {
      refreshed = {
        accessToken: sessionBundle.accessToken,
        refreshToken: sessionBundle.refreshToken || opts.refreshToken,
        expiresAt: sessionBundle.expiresAt || Date.now() + 3600_000,
      };
    }
    const titles = (await fetchXboxTitleHistory(
      sessionBundle.session,
      40
    ))
      .filter((t) => t.titleId && t.lastPlayed)
      .sort(
        (a, b) =>
          Date.parse(String(b.lastPlayed)) - Date.parse(String(a.lastPlayed))
      )
      .slice(0, XBOX_TITLES_PER_USER);

    for (const t of titles) {
      try {
        const list = await fetchXboxAchievements(
          sessionBundle.session,
          t.titleId
        );
        const total = list.length;
        const unlocked = list.filter((a) => a.unlocked).length;
        const completionPct = total
          ? Math.round((unlocked / total) * 100)
          : 0;
        for (const a of list) {
          if (!a.unlocked || !a.unlockedAt) continue;
          const ms = Date.parse(a.unlockedAt);
          if (!withinWindow(ms, now)) continue;
          const gs = Number(a.gamerscore || 0);
          out.push({
            platform: "xbox",
            name: String(a.name || "Achievement").trim(),
            description: String(a.description || "").trim() || null,
            icon: a.iconUrl || t.displayImage || null,
            gameName: String(t.name || "Xbox").trim(),
            gameId: String(t.titleId),
            unlockedAt: new Date(ms).toISOString(),
            updatedAt: new Date().toISOString(),
            unlocked: total ? unlocked : null,
            total: total || null,
            completionPct: total ? completionPct : null,
            gameIcon: t.displayImage || null,
            gamerscore: gs > 0 ? gs : null,
            rarityPercent:
              a.rarityPercent != null && Number.isFinite(a.rarityPercent)
                ? a.rarityPercent
                : null,
            ms,
          });
        }
      } catch {
        /* title */
      }
    }
  } catch {
    /* xbox user */
  }
  return { rows: out, refreshed };
}

function pickBatch(
  users: Array<{ id: string; data: Record<string, any> }>,
  cursor: string | null
) {
  if (!users.length) return { batch: [] as typeof users, nextCursor: null };
  let start = 0;
  if (cursor) {
    const idx = users.findIndex((u) => u.id === cursor);
    start = idx >= 0 ? idx + 1 : 0;
  }
  if (start >= users.length) start = 0;
  const batch = users.slice(start, start + BATCH_SIZE);
  const last = batch[batch.length - 1];
  const nextCursor = last ? last.id : null;
  return { batch, nextCursor };
}

export async function runDiscoverAchievementCron(): Promise<DiscoverAchCronResult> {
  const started = Date.now();
  const errors: string[] = [];
  if (!firestoreAdminConfigured()) {
    return {
      ok: false,
      scanned: 0,
      withPlatform: 0,
      unlockedFound: 0,
      usersUpdated: 0,
      nextCursor: null,
      errors: ["firestore_admin_not_configured"],
      durationMs: Date.now() - started,
    };
  }

  const cfg = adminConfig();
  const state = (await fsGet(CRON_STATE_PATH, cfg)) || {};
  const cursor =
    typeof state.cursor === "string" && state.cursor ? state.cursor : null;

  const users = await fsList(
    "registered_users",
    [
      "uid",
      "displayName",
      "steamId",
      "psnAccessToken",
      "psnRefreshToken",
      "psnTokenExpiresAt",
      "xboxAccessToken",
      "xboxRefreshToken",
      "xboxTokenExpiresAt",
      "recentAchievements",
      "lastAchievement",
    ],
    cfg
  );

  // Platformı olanları öne al (boş hesapları atlama)
  const eligible = users.filter((u) => {
    const d = u.data || {};
    return (
      String(d.steamId || "").trim() ||
      String(d.psnAccessToken || d.psnRefreshToken || "").trim() ||
      String(d.xboxAccessToken || d.xboxRefreshToken || "").trim()
    );
  });

  const { batch, nextCursor } = pickBatch(eligible, cursor);
  let withPlatform = 0;
  let unlockedFound = 0;
  let usersUpdated = 0;

  for (const user of batch) {
    const d = user.data || {};
    const uid = String(d.uid || user.id).trim() || user.id;
    const steamId = String(d.steamId || "").trim();
    const psnAccess = String(d.psnAccessToken || "").trim();
    const psnRefresh = String(d.psnRefreshToken || "").trim() || null;
    const xboxAccess = String(d.xboxAccessToken || "").trim();
    const xboxRefresh = String(d.xboxRefreshToken || "").trim() || null;
    const hasPlat = !!(steamId || psnAccess || psnRefresh || xboxAccess);
    if (!hasPlat) continue;
    withPlatform += 1;

    const found: AchRow[] = [];
    const patch: Record<string, unknown> = {};
    const mask = new Set<string>();

    if (steamId && /^\d{17}$/.test(steamId)) {
      try {
        const rows = await scanSteam(steamId);
        found.push(...rows);
      } catch (e: any) {
        errors.push(`steam:${uid}:${e?.message || "fail"}`);
      }
    }

    if (psnAccess || psnRefresh) {
      try {
        const boot = await bootstrapPsnTokens(
          psnAccess,
          psnRefresh,
          d.psnTokenExpiresAt != null ? Number(d.psnTokenExpiresAt) : null
        );
        if (boot) {
          if (boot.bootstrapped && boot.tokens.accessToken) {
            patch.psnAccessToken = boot.tokens.accessToken;
            mask.add("psnAccessToken");
            if (boot.tokens.refreshToken) {
              patch.psnRefreshToken = boot.tokens.refreshToken;
              mask.add("psnRefreshToken");
            }
            if (boot.tokens.expiresAt) {
              patch.psnTokenExpiresAt = boot.tokens.expiresAt;
              mask.add("psnTokenExpiresAt");
            }
          }
          const { rows, refreshed } = await scanPsn(boot.tokens);
          found.push(...rows);
          if (refreshed?.accessToken) {
            patch.psnAccessToken = refreshed.accessToken;
            mask.add("psnAccessToken");
            if (refreshed.refreshToken) {
              patch.psnRefreshToken = refreshed.refreshToken;
              mask.add("psnRefreshToken");
            }
            if (refreshed.expiresAt) {
              patch.psnTokenExpiresAt = refreshed.expiresAt;
              mask.add("psnTokenExpiresAt");
            }
          }
        }
      } catch (e: any) {
        errors.push(`psn:${uid}:${e?.message || "fail"}`);
      }
    }

    if (xboxAccess) {
      try {
        const { rows, refreshed } = await scanXbox({
          accessToken: xboxAccess,
          refreshToken: xboxRefresh,
          expiresAt:
            d.xboxTokenExpiresAt != null
              ? Number(d.xboxTokenExpiresAt)
              : null,
        });
        found.push(...rows);
        if (refreshed?.accessToken) {
          patch.xboxAccessToken = refreshed.accessToken;
          mask.add("xboxAccessToken");
          if (refreshed.refreshToken != null) {
            patch.xboxRefreshToken = refreshed.refreshToken;
            mask.add("xboxRefreshToken");
          }
          patch.xboxTokenExpiresAt = refreshed.expiresAt;
          mask.add("xboxTokenExpiresAt");
        }
      } catch (e: any) {
        errors.push(`xbox:${uid}:${e?.message || "fail"}`);
      }
    }

    unlockedFound += found.length;
    if (!found.length && !mask.size) continue;

    const existing = Array.isArray(d.recentAchievements)
      ? d.recentAchievements
      : d.lastAchievement
        ? [d.lastAchievement]
        : [];
    const merged = mergeAchievements(existing, found);
    if (merged.length) {
      patch.recentAchievements = merged;
      patch.lastAchievement = merged[0];
      mask.add("recentAchievements");
      mask.add("lastAchievement");
    }

    if (!mask.size) continue;
    try {
      await fsCommit(
        [
          {
            type: "set",
            path: `registered_users/${uid}`,
            data: patch,
            updateMask: [...mask],
            mustExist: true,
          },
        ],
        cfg
      );
      usersUpdated += 1;
    } catch (e: any) {
      errors.push(`write:${uid}:${e?.message || "fail"}`);
    }
  }

  try {
    await fsCommit(
      [
        {
          type: "set",
          path: CRON_STATE_PATH,
          data: {
            cursor: nextCursor,
            lastRunAt: new Date().toISOString(),
            lastStats: {
              scanned: batch.length,
              withPlatform,
              unlockedFound,
              usersUpdated,
              eligible: eligible.length,
            },
          },
          updateMask: ["cursor", "lastRunAt", "lastStats"],
        },
      ],
      cfg
    );
  } catch (e: any) {
    errors.push(`state:${e?.message || "fail"}`);
  }

  // Sonraki Keşfet miss'te taze recentAchievements / rank görünsün
  try {
    await cacheDel(cacheKeys.discoverHome());
  } catch (e: any) {
    errors.push(`cache:${e?.message || "fail"}`);
  }

  return {
    ok: true,
    scanned: batch.length,
    withPlatform,
    unlockedFound,
    usersUpdated,
    nextCursor,
    errors: errors.slice(0, 20),
    durationMs: Date.now() - started,
  };
}
