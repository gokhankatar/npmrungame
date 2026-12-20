import {
  getXboxOAuthConfig,
  refreshXboxAccessToken,
} from "./xboxOAuth";

/**
 * Xbox Live / XSTS zaman zaman geçici 5xx, 429 ya da bağlantı hatası döner;
 * POST dahil kısa aralıkla birkaç kez dene (4xx kimlik hataları denenmez).
 */
const xfetch = $fetch.create({
  retry: 3,
  retryDelay: 900,
  retryStatusCodes: [408, 425, 429, 500, 502, 503, 504],
  timeout: 22_000,
});

export type XboxSession = {
  xuid: string;
  userHash: string;
  xstsToken: string;
  authorization: string;
};

export type XboxProfile = {
  xuid: string;
  gamertag: string;
  gamerpic: string | null;
  gamerscore: number | null;
};

export type XboxTitleRow = {
  titleId: string;
  name: string;
  displayImage: string | null;
  type: string | null;
  devices: string[];
  lastPlayed: string | null;
  /** Dakika — API vermezse null (PC Game Pass’te sık eksik) */
  minutesPlayed: number | null;
  achievement: {
    currentAchievements: number;
    totalAchievements: number;
    currentGamerscore: number;
    totalGamerscore: number;
    progressPercentage: number;
  } | null;
};

export type XboxAchievementRow = {
  id: string;
  name: string;
  description: string;
  lockedDescription: string;
  isSecret: boolean;
  unlocked: boolean;
  unlockedAt: string | null;
  gamerscore: number;
  rarityPercent: number | null;
  iconUrl: string | null;
};

type XboxAuthTokens = {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: number | null;
};

function rpsTicket(msaAccessToken: string) {
  const t = String(msaAccessToken || "").trim();
  if (!t) return "";
  if (t.startsWith("d=") || t.startsWith("t=")) return t;
  return `d=${t}`;
}

export async function authenticateXboxLive(
  msaAccessToken: string
): Promise<XboxSession> {
  const userAuth = await xfetch<{
    Token?: string;
    DisplayClaims?: { xui?: Array<{ uhs?: string }> };
  }>("https://user.auth.xboxlive.com/user/authenticate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-xbl-contract-version": "1",
    },
    body: {
      RelyingParty: "http://auth.xboxlive.com",
      TokenType: "JWT",
      Properties: {
        AuthMethod: "RPS",
        SiteName: "user.auth.xboxlive.com",
        RpsTicket: rpsTicket(msaAccessToken),
      },
    },
  });

  const userToken = String(userAuth.Token || "").trim();
  const userHash = String(userAuth.DisplayClaims?.xui?.[0]?.uhs || "").trim();
  if (!userToken || !userHash) {
    throw createError({
      statusCode: 502,
      statusMessage: "Xbox User Token alınamadı",
    });
  }

  const xsts = await xfetch<{
    Token?: string;
    DisplayClaims?: { xui?: Array<{ uhs?: string; xid?: string; gtg?: string }> };
  }>("https://xsts.auth.xboxlive.com/xsts/authorize", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-xbl-contract-version": "1",
    },
    body: {
      RelyingParty: "http://xboxlive.com",
      TokenType: "JWT",
      Properties: {
        UserTokens: [userToken],
        SandboxId: "RETAIL",
      },
    },
  });

  const xstsToken = String(xsts.Token || "").trim();
  const xuid = String(xsts.DisplayClaims?.xui?.[0]?.xid || "").trim();
  const xstsHash = String(xsts.DisplayClaims?.xui?.[0]?.uhs || userHash).trim();
  if (!xstsToken || !xuid) {
    throw createError({
      statusCode: 502,
      statusMessage: "Xbox XSTS token alınamadı",
    });
  }

  return {
    xuid,
    userHash: xstsHash,
    xstsToken,
    authorization: `XBL3.0 x=${xstsHash};${xstsToken}`,
  };
}

export async function fetchXboxProfile(
  session: XboxSession
): Promise<XboxProfile> {
  const data = await xfetch<{
    profileUsers?: Array<{
      id?: string;
      settings?: Array<{ id?: string; value?: string }>;
    }>;
  }>(
    "https://profile.xboxlive.com/users/me/profile/settings",
    {
      query: {
        settings:
          "Gamertag,ModernGamertag,ModernGamertagSuffix,GameDisplayPicRaw,Gamerscore",
      },
      headers: {
        Authorization: session.authorization,
        "x-xbl-contract-version": "3",
        Accept: "application/json",
        "Accept-Language": "en-US",
      },
    }
  );

  const user = data.profileUsers?.[0];
  const map = new Map<string, string>();
  for (const s of user?.settings || []) {
    if (s?.id) map.set(s.id, String(s.value ?? ""));
  }

  const modern = String(map.get("ModernGamertag") || "").trim();
  const suffix = String(map.get("ModernGamertagSuffix") || "").trim();
  const classic = String(map.get("Gamertag") || "").trim();
  const gamertag =
    modern || classic || String(user?.id || session.xuid).trim() || "Xbox";

  let gamerpic = String(map.get("GameDisplayPicRaw") || "").trim() || null;
  if (gamerpic) {
    gamerpic = gamerpic.replace("{width}", "208").replace("{height}", "208");
  }

  const scoreRaw = String(map.get("Gamerscore") || "").trim();
  const gamerscore = scoreRaw ? Number(scoreRaw) : null;

  return {
    xuid: String(user?.id || session.xuid).trim(),
    gamertag: suffix ? `${modern || classic}${suffix}` : gamertag,
    gamerpic,
    gamerscore: Number.isFinite(gamerscore as number) ? gamerscore : null,
  };
}

function parseMinutesPlayed(raw: unknown): number | null {
  if (raw == null) return null;
  const n = typeof raw === "number" ? raw : Number(String(raw));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

async function fetchXboxMinutesPlayedMap(
  session: XboxSession,
  titleIds: string[]
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const ids = [...new Set(titleIds.map((t) => String(t || "").trim()).filter(Boolean))];
  if (!ids.length) return out;

  const chunkSize = 25;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    try {
      const data = await $fetch<{
        statlistscollection?: Array<{
          stats?: Array<{
            titleid?: string | number;
            name?: string;
            value?: string | number;
          }>;
        }>;
        groups?: Array<{
          statlistscollection?: Array<{
            stats?: Array<{
              titleid?: string | number;
              name?: string;
              value?: string | number;
            }>;
          }>;
        }>;
      }>("https://userstats.xboxlive.com/batch", {
        method: "POST",
        headers: {
          Authorization: session.authorization,
          "Content-Type": "application/json",
          "x-xbl-contract-version": "2",
          Accept: "application/json",
        },
        body: {
          arrangebyfield: "xuid",
          xuids: [session.xuid],
          stats: chunk.map((titleId) => ({
            name: "MinutesPlayed",
            titleId,
          })),
        },
      });

      const lists = [
        ...(data.statlistscollection || []),
        ...((data.groups || []).flatMap((g) => g.statlistscollection || [])),
      ];
      for (const list of lists) {
        for (const stat of list.stats || []) {
          const name = String(stat.name || "").toLowerCase();
          if (name && name !== "minutesplayed") continue;
          const tid = String(
            (stat as { titleid?: string | number; titleId?: string | number })
              .titleid ??
              (stat as { titleId?: string | number }).titleId ??
              ""
          ).trim();
          const mins = parseMinutesPlayed(stat.value);
          if (tid && mins != null && mins > 0) out.set(tid, mins);
        }
      }
    } catch {
      // bazı title’lar stats vermez / 403 — sessiz geç
    }
  }

  return out;
}

async function fetchXboxMinutesByScid(
  session: XboxSession,
  rows: Array<{ titleId: string; scid: string | null }>
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const withScid = rows.filter((r) => r.scid);
  const concurrency = 6;

  for (let i = 0; i < withScid.length; i += concurrency) {
    const slice = withScid.slice(i, i + concurrency);
    await Promise.all(
      slice.map(async (row) => {
        if (out.has(row.titleId) || !row.scid) return;
        try {
          const data = await $fetch<{
            statlistscollection?: Array<{
              stats?: Array<{ name?: string; value?: string | number }>;
            }>;
            groups?: Array<{
              statlistscollection?: Array<{
                stats?: Array<{ name?: string; value?: string | number }>;
              }>;
            }>;
          }>(
            `https://userstats.xboxlive.com/users/xuid(${session.xuid})/scids/${row.scid}/stats/MinutesPlayed`,
            {
              headers: {
                Authorization: session.authorization,
                "x-xbl-contract-version": "2",
                Accept: "application/json",
              },
            }
          );
          const lists = [
            ...(data.statlistscollection || []),
            ...((data.groups || []).flatMap((g) => g.statlistscollection || [])),
          ];
          for (const list of lists) {
            for (const stat of list.stats || []) {
              const mins = parseMinutesPlayed(stat.value);
              if (mins != null && mins > 0) {
                out.set(row.titleId, mins);
                return;
              }
            }
          }
        } catch {
          // ignore
        }
      })
    );
  }

  return out;
}

/** Şu an oynanan Xbox oyunu (Home / arka plan uygulamaları hariç) */
export async function fetchXboxPresence(session: XboxSession): Promise<{
  online: boolean;
  game: { titleId: string; name: string; iconUrl: string | null } | null;
}> {
  const headers = {
    Authorization: session.authorization,
    "x-xbl-contract-version": "3",
    Accept: "application/json",
    "Accept-Language": "en-US",
  };
  const data = await xfetch<{
    state?: string;
    devices?: Array<{
      type?: string;
      titles?: Array<{
        id?: string | number;
        name?: string;
        placement?: string;
        state?: string;
      }>;
    }>;
  }>("https://presence.xboxlive.com/users/me", {
    query: { level: "all" },
    headers,
  });

  const online = String(data?.state || "").toLowerCase() === "online";
  if (!online) return { online: false, game: null };

  const ignore = new Set(["home", "online", "xbox", "xbox app", "xbox guide", "settings", "xbox store"]);
  const picks: { id: string; name: string }[] = [];
  for (const dev of data.devices || []) {
    for (const t of dev.titles || []) {
      const name = String(t.name || "").trim();
      const placement = String(t.placement || "").toLowerCase();
      if (!name || ignore.has(name.toLowerCase())) continue;
      if (placement === "background") continue;
      if (String(t.state || "").toLowerCase() === "inactive") continue;
      if (!picks.some((p) => p.id === String(t.id ?? "") && p.name === name)) picks.push({ id: String(t.id ?? ""), name });
    }
  }

  // Xbox uygulaması PC'de Steam vb. ile açılan oyunları da "Win32" diye kaydeder ve kapandığını geç fark eder:
  // bunlar Xbox oyunu sayılmaz (Steam'dekini Steam'in kendi canlı verisi gösterir).
  for (const pick of picks.slice(0, 3)) {
    let iconUrl: string | null = null;
    if (pick.id) {
      try {
        const info = await xfetch<{ titles?: Array<{ displayImage?: string; devices?: string[] }> }>(
          `https://titlehub.xboxlive.com/users/xuid(${session.xuid})/titles/titleid(${pick.id})/decoration/image`,
          {
            headers: { ...headers, "x-xbl-contract-version": "2" },
          }
        );
        const t = info?.titles?.[0];
        const devices = (t?.devices || []).map((d) => String(d).toLowerCase());
        if (devices.length && devices.every((d) => d === "win32")) continue;
        iconUrl = String(t?.displayImage || "").trim() || null;
      } catch {
        iconUrl = null;
      }
    }
    return { online: true, game: { titleId: pick.id, name: pick.name, iconUrl } };
  }
  return { online: true, game: null };
}

export async function fetchXboxTitleHistory(
  session: XboxSession,
  maxItems = 100
): Promise<XboxTitleRow[]> {
  const data = await xfetch<{
    titles?: Array<{
      titleId?: string | number;
      name?: string;
      displayImage?: string;
      type?: string;
      devices?: string[];
      serviceConfigId?: string;
      minutesPlayed?: number | string;
      detail?: { minutesPlayed?: number | string };
      titleHistory?: {
        lastTimePlayed?: string;
        minutesPlayed?: number | string;
      };
      achievement?: {
        currentAchievements?: number;
        totalAchievements?: number;
        currentGamerscore?: number;
        totalGamerscore?: number;
        progressPercentage?: number;
      };
    }>;
  }>(
    `https://titlehub.xboxlive.com/users/xuid(${session.xuid})/titles/titlehistory/decoration/detail,achievement,image,scid`,
    {
      query: { maxItems },
      headers: {
        Authorization: session.authorization,
        "x-xbl-contract-version": "2",
        Accept: "application/json",
        "Accept-Language": "en-US",
      },
    }
  );

  const base = (data.titles || [])
    .map((t) => {
      const titleId = String(t.titleId ?? "").trim();
      if (!titleId) return null;
      const ach = t.achievement;
      const minutesPlayed =
        parseMinutesPlayed(t.minutesPlayed) ??
        parseMinutesPlayed(t.detail?.minutesPlayed) ??
        parseMinutesPlayed(t.titleHistory?.minutesPlayed);
      return {
        titleId,
        name: String(t.name || "Xbox title").trim(),
        displayImage: t.displayImage ? String(t.displayImage) : null,
        type: t.type ? String(t.type) : null,
        devices: Array.isArray(t.devices)
          ? t.devices.map((d) => String(d))
          : [],
        lastPlayed: t.titleHistory?.lastTimePlayed
          ? String(t.titleHistory.lastTimePlayed)
          : null,
        minutesPlayed,
        scid: t.serviceConfigId ? String(t.serviceConfigId).trim() : null,
        achievement: ach
          ? {
              currentAchievements: Number(ach.currentAchievements || 0),
              totalAchievements: Number(ach.totalAchievements || 0),
              currentGamerscore: Number(ach.currentGamerscore || 0),
              totalGamerscore: Number(ach.totalGamerscore || 0),
              progressPercentage: Number(ach.progressPercentage || 0),
            }
          : null,
      };
    })
    .filter(Boolean) as Array<
    XboxTitleRow & { scid: string | null }
  >;

  const needMinutes = base.filter((t) => t.minutesPlayed == null);
  if (needMinutes.length) {
    const byTitle = await fetchXboxMinutesPlayedMap(
      session,
      needMinutes.map((t) => t.titleId)
    );
    for (const row of base) {
      if (row.minutesPlayed == null && byTitle.has(row.titleId)) {
        row.minutesPlayed = byTitle.get(row.titleId)!;
      }
    }

    const stillMissing = base
      .filter((t) => t.minutesPlayed == null && t.scid)
      .slice(0, 40);
    if (stillMissing.length) {
      const byScid = await fetchXboxMinutesByScid(
        session,
        stillMissing.map((t) => ({ titleId: t.titleId, scid: t.scid }))
      );
      for (const row of base) {
        if (row.minutesPlayed == null && byScid.has(row.titleId)) {
          row.minutesPlayed = byScid.get(row.titleId)!;
        }
      }
    }
  }

  return base.map(({ scid: _s, ...row }) => row);
}

export async function fetchXboxAchievements(
  session: XboxSession,
  titleId: string
): Promise<XboxAchievementRow[]> {
  const tid = String(titleId || "").trim();
  if (!tid) return [];

  const data = await xfetch<{
    achievements?: Array<{
      id?: string;
      name?: string;
      description?: string;
      lockedDescription?: string;
      isSecret?: boolean;
      progressState?: string;
      progression?: { timeUnlocked?: string };
      rewards?: Array<{ type?: string; value?: string | number }>;
      rarity?: { currentPercentage?: number };
      mediaAssets?: Array<{ type?: string; url?: string }>;
    }>;
  }>(`https://achievements.xboxlive.com/users/xuid(${session.xuid})/achievements`, {
    query: {
      titleId: tid,
      maxItems: 200,
    },
    headers: {
      Authorization: session.authorization,
      "x-xbl-contract-version": "4",
      Accept: "application/json",
      "Accept-Language": "en-US",
    },
  });

  return (data.achievements || []).map((a, i) => {
    const unlocked = String(a.progressState || "").toLowerCase() === "achieved";
    const gsReward = (a.rewards || []).find(
      (r) => String(r.type || "").toLowerCase() === "gamerscore"
    );
    const icon =
      (a.mediaAssets || []).find((m) =>
        String(m.type || "").toLowerCase().includes("icon")
      )?.url ||
      (a.mediaAssets || [])[0]?.url ||
      null;
    const rarity =
      a.rarity?.currentPercentage != null
        ? Number(a.rarity.currentPercentage)
        : null;

    return {
      id: String(a.id || `${tid}-${i}`),
      name: String(a.name || "Achievement").trim(),
      description: String(a.description || "").trim(),
      lockedDescription: String(a.lockedDescription || "").trim(),
      isSecret: Boolean(a.isSecret),
      unlocked,
      unlockedAt:
        unlocked && a.progression?.timeUnlocked
          ? String(a.progression.timeUnlocked)
          : null,
      gamerscore: Number(gsReward?.value || 0) || 0,
      rarityPercent: Number.isFinite(rarity as number) ? rarity : null,
      iconUrl: icon ? String(icon) : null,
    } satisfies XboxAchievementRow;
  });
}

export async function resolveXboxMsaToken(tokens: XboxAuthTokens) {
  const { clientId, clientSecret } = getXboxOAuthConfig();
  let accessToken = String(tokens.accessToken || "").trim();
  let refreshToken = tokens.refreshToken
    ? String(tokens.refreshToken).trim()
    : null;
  let expiresAt =
    tokens.expiresAt != null ? Number(tokens.expiresAt) : null;

  // Yalnız refresh token varsa (access token silinmiş/boş) yenilemeyle devam et
  if (!accessToken && !(refreshToken && clientId && clientSecret)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Xbox access token gerekli",
    });
  }

  const skewMs = 90_000;
  const needsRefresh =
    Boolean(refreshToken) &&
    clientId &&
    clientSecret &&
    (!accessToken || expiresAt == null || expiresAt - skewMs <= Date.now());

  let refreshed: {
    accessToken: string;
    refreshToken: string | null;
    expiresAt: number;
  } | null = null;

  if (needsRefresh && refreshToken) {
    const next = await refreshXboxAccessToken({
      refreshToken,
      clientId,
      clientSecret,
    });
    accessToken = next.access_token;
    if (next.refresh_token) refreshToken = next.refresh_token;
    expiresAt = Date.now() + (next.expires_in || 3600) * 1000;
    refreshed = {
      accessToken,
      refreshToken,
      expiresAt,
    };
  }

  return { accessToken, refreshToken, expiresAt, refreshed };
}

export async function xboxSessionFromMsa(tokens: XboxAuthTokens) {
  const resolved = await resolveXboxMsaToken(tokens);
  const session = await authenticateXboxLive(resolved.accessToken);
  return { session, ...resolved };
}
