import {
  exchangeAccessCodeForAuthTokens,
  exchangeNpssoForAccessCode,
  exchangeRefreshTokenForAuthTokens,
  getBasicPresence,
  getProfileFromAccountId,
  getProfileFromUserName,
  getTitleTrophies,
  getUserPlayedGames,
  getUserTrophiesEarnedForTitle,
  getUserTrophyProfileSummary,
  type AuthTokensResponse,
} from "psn-api";

const PSN_TROPHY_API = "https://m.np.playstation.com/api/trophy";

export type PsnStoredTokens = {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: number | null;
};

/** Panel dili → PSN Accept-Language (resmi kupa lokalizasyonu) */
export function psnAcceptLanguage(lang?: string | null) {
  const l = String(lang || "").trim().toLowerCase();
  if (l === "en" || l.startsWith("en-")) return "en-US";
  if (l === "tr" || l.startsWith("tr-")) return "tr-TR";
  return "tr-TR";
}

function psnLangHeaders(lang?: string | null) {
  return { "Accept-Language": psnAcceptLanguage(lang) } as const;
}

export type PsnAuthBundle = {
  accessToken: string;
  refreshed: {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    refreshTokenExpiresAt: number;
  } | null;
};

export function psnError(message: string, statusCode = 400, cause?: unknown) {
  return createError({
    statusCode,
    statusMessage: message,
    data: {
      message,
      cause:
        cause instanceof Error
          ? cause.message
          : typeof cause === "string"
            ? cause
            : undefined,
    },
  });
}

/** Eski psn-api `.json()` SyntaxError’ları (geçiş / diğer çağrılar). */
export function isPsnUpstreamHtmlError(err: unknown) {
  const msg = String(
    (err as { message?: unknown })?.message ?? err ?? ""
  );
  return (
    /Unexpected token\s*'<'/i.test(msg) ||
    (/is not valid JSON/i.test(msg) && /<\s*html/i.test(msg)) ||
    /"<HTML><HEA/i.test(msg) ||
    /PSN_NON_JSON/i.test(msg)
  );
}

export function mapPsnUpstreamFailure(
  err: unknown,
  fallback = "PlayStation Network isteği başarısız"
) {
  if (err && typeof err === "object" && "statusCode" in err) {
    return err as ReturnType<typeof createError>;
  }
  if (isPsnUpstreamHtmlError(err)) {
    // Yutma yok: Sentry’de görünsün; mesaj anlaşılır olsun (ham SyntaxError değil)
    return psnError(
      "PlayStation Network şu an düzgün yanıt vermiyor — biraz sonra tekrar dene",
      502,
      err
    );
  }
  const msg = String(
    (err as { message?: unknown })?.message || fallback
  ).trim();
  return psnError(msg || fallback, 502, err);
}

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

/**
 * psn-api kör `.json()` kullanıyor; Sony HTML/WAF dönünce SyntaxError oluyor.
 * Status + content-type kontrolü ile gerçek hatayı yüzeye çıkarırız.
 */
async function psnFetchJson<T>(
  url: string,
  accessToken: string,
  headerOverrides?: Record<string, string>
): Promise<T> {
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...headerOverrides,
    },
  });

  const ct = String(res.headers.get("content-type") || "");
  const body = await res.text();
  const preview = body.replace(/\s+/g, " ").slice(0, 160);
  const looksHtml =
    /^\s*</.test(body) || /html/i.test(ct) || /<\s*html/i.test(body);

  if (res.status === 401 || res.status === 403) {
    throw psnError(
      "PSN oturumu geçersiz veya süresi dolmuş — Hesap’tan yeniden bağla",
      401,
      `HTTP ${res.status}`
    );
  }
  if (res.status === 429) {
    throw psnError(
      "PlayStation Network rate limit — biraz sonra tekrar dene",
      429,
      preview
    );
  }
  if (!res.ok) {
    console.warn(`[psn] upstream ${res.status} ${ct} :: ${preview}`);
    throw psnError(
      `PlayStation Network hata verdi (${res.status})`,
      502,
      preview
    );
  }
  if (looksHtml || (!/json/i.test(ct) && /^\s*</.test(body))) {
    console.warn(`[psn] non-json ${res.status} ${ct} :: ${preview}`);
    throw new Error(
      `PSN_NON_JSON status=${res.status} ct=${ct || "?"} body=${preview}`
    );
  }

  try {
    return JSON.parse(body) as T;
  } catch (e) {
    console.warn(`[psn] json-parse fail ${ct} :: ${preview}`);
    throw e;
  }
}

function mapAuth(tokens: AuthTokensResponse) {
  const now = Date.now();
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: now + Math.max(30, Number(tokens.expiresIn || 3600) - 60) * 1000,
    refreshTokenExpiresAt:
      now + Math.max(60, Number(tokens.refreshTokenExpiresIn || 0)) * 1000,
  };
}

function normalizeNpssoInput(raw: string) {
  const t = String(raw || "").trim();
  if (!t) return "";
  try {
    const j = JSON.parse(t);
    if (j?.npsso) return String(j.npsso).trim();
  } catch {
    /* plain */
  }
  const m = t.match(/"npsso"\s*:\s*"([^"]+)"/i);
  if (m?.[1]) return m[1].trim();
  return t.replace(/^["']|["']$/g, "").trim();
}

export async function exchangeNpsso(npssoRaw: string) {
  const npsso = normalizeNpssoInput(npssoRaw);
  if (npsso.length < 20) {
    throw psnError("Geçerli bir bağlantı kodu gerekli");
  }

  try {
    const accessCode = await exchangeNpssoForAccessCode(npsso);
    const tokens = await exchangeAccessCodeForAuthTokens(accessCode);
    return mapAuth(tokens);
  } catch (e: any) {
    throw psnError(
      "Bağlantı kodu geçersiz veya süresi dolmuş — kodu yeniden kopyalayıp dene",
      401,
      e
    );
  }
}

export async function resolvePsnAccessToken(
  opts: PsnStoredTokens
): Promise<PsnAuthBundle> {
  const accessToken = String(opts.accessToken || "").trim();
  const refreshToken = opts.refreshToken
    ? String(opts.refreshToken).trim()
    : "";
  if (!accessToken) throw psnError("PSN access token gerekli", 401);

  const expiresAt = Number(opts.expiresAt || 0);
  const stillFresh =
    Number.isFinite(expiresAt) && expiresAt > 0
      ? expiresAt > Date.now() + 30_000
      : true;

  if (stillFresh) {
    return { accessToken, refreshed: null };
  }

  if (!refreshToken) {
    throw psnError(
      "PSN oturumu dolmuş — Hesap’tan NPSSO ile yeniden bağla",
      401
    );
  }

  try {
    const tokens = await exchangeRefreshTokenForAuthTokens(refreshToken);
    const mapped = mapAuth(tokens);
    return {
      accessToken: mapped.accessToken,
      refreshed: mapped,
    };
  } catch (e: any) {
    throw psnError(
      e?.message || "PSN token yenilenemedi — yeniden bağlan",
      401,
      e
    );
  }
}

async function withAuthRetry<T>(
  opts: PsnStoredTokens,
  fn: (accessToken: string) => Promise<T>
): Promise<{ data: T; refreshed: PsnAuthBundle["refreshed"] }> {
  let { accessToken, refreshed } = await resolvePsnAccessToken(opts);

  const run = async (token: string) => {
    try {
      return await fn(token);
    } catch (e: any) {
      // Geçici Sony HTML / WAF — kısa bekleme sonrası bir kez daha dene
      if (isPsnUpstreamHtmlError(e)) {
        await sleep(450);
        try {
          return await fn(token);
        } catch (e2: any) {
          throw mapPsnUpstreamFailure(e2);
        }
      }
      throw e;
    }
  };

  try {
    return { data: await run(accessToken), refreshed };
  } catch (e: any) {
    if (e?.statusCode) throw e;
    const msg = String(e?.message || e || "");
    const looksExpired =
      /401|unauthorized|expired|invalid.?token|access.?token/i.test(msg);
    if (!looksExpired || !opts.refreshToken || refreshed) {
      throw mapPsnUpstreamFailure(e);
    }

    const tokens = await exchangeRefreshTokenForAuthTokens(
      String(opts.refreshToken)
    );
    const mapped = mapAuth(tokens);
    return {
      data: await run(mapped.accessToken),
      refreshed: mapped,
    };
  }
}

function ensureHttpsUrl(url: string | null | undefined) {
  const u = String(url || "").trim();
  if (!u) return null;
  if (u.startsWith("http://")) return `https://${u.slice("http://".length)}`;
  return u;
}

function pickAvatar(
  avatars?: Array<{ size?: string; url?: string }> | null
) {
  if (!avatars?.length) return null;
  const prefer = ["xl", "l", "m", "s"];
  for (const size of prefer) {
    const hit = avatars.find((a) => String(a.size || "").toLowerCase() === size);
    if (hit?.url) return ensureHttpsUrl(hit.url);
  }
  return ensureHttpsUrl(avatars[0]?.url || null);
}

/**
 * getProfileFromAccountId("me") → 400 Bad Request (path: accountId).
 * Önce trophy summary ile gerçek accountId alınır.
 */
export async function fetchPsnLinkProfile(accessToken: string) {
  const auth = { accessToken };

  let accountId = "";
  let trophySummary: {
    level: number;
    progress: number;
    earnedTrophies: {
      bronze: number;
      silver: number;
      gold: number;
      platinum: number;
    };
  } | null = null;

  try {
    const sum = await getUserTrophyProfileSummary(auth, "me");
    accountId = String(sum?.accountId || "").trim();
    trophySummary = {
      level: Number(sum?.trophyLevel || 0),
      progress: Number(sum?.progress || 0),
      earnedTrophies: {
        bronze: Number(sum?.earnedTrophies?.bronze || 0),
        silver: Number(sum?.earnedTrophies?.silver || 0),
        gold: Number(sum?.earnedTrophies?.gold || 0),
        platinum: Number(sum?.earnedTrophies?.platinum || 0),
      },
    };
  } catch (e: any) {
    throw psnError(
      e?.message || "PSN kupa profili alınamadı — kodu yenileyip tekrar dene",
      502,
      e
    );
  }

  if (!accountId) {
    throw psnError("PSN accountId alınamadı", 502);
  }

  let onlineId = "";
  let isPlus = false;
  let aboutMe = "";
  let avatarUrl: string | null = null;

  try {
    const basic = await getProfileFromAccountId(auth, accountId);
    onlineId = String(basic?.onlineId || "").trim();
    isPlus = Boolean(basic?.isPlus);
    aboutMe = String(basic?.aboutMe || "");
    avatarUrl = pickAvatar(basic?.avatars);
  } catch (e: any) {
    // Profil endpoint kırılsa bile onlineId için username API dene
    console.warn("[psn] getProfileFromAccountId failed", e?.message || e);
  }

  if (!onlineId) {
    try {
      // Son çare: bazı ortamlarda username API accountId döner ama
      // onlineId bilmiyoruz — accountId ile yetin, placeholder koy
      onlineId = `psn_${accountId.slice(-6)}`;
    } catch {
      onlineId = "PlayStation";
    }
  }

  // Daha zengin trophy / avatar (opsiyonel)
  if (onlineId && !onlineId.startsWith("psn_")) {
    try {
      const full = await getProfileFromUserName(auth, onlineId);
      if (!avatarUrl) {
        const urls = full?.profile?.avatarUrls;
        avatarUrl = ensureHttpsUrl(
          urls?.find((a) => a.size === "xl")?.avatarUrl ||
            urls?.[0]?.avatarUrl ||
            null
        );
      }
      if (full?.profile?.plus != null) isPlus = Boolean(full.profile.plus);
      if (full?.profile?.trophySummary && !trophySummary) {
        trophySummary = {
          level: Number(full.profile.trophySummary.level || 0),
          progress: Number(full.profile.trophySummary.progress || 0),
          earnedTrophies: {
            bronze: Number(full.profile.trophySummary.earnedTrophies?.bronze || 0),
            silver: Number(full.profile.trophySummary.earnedTrophies?.silver || 0),
            gold: Number(full.profile.trophySummary.earnedTrophies?.gold || 0),
            platinum: Number(
              full.profile.trophySummary.earnedTrophies?.platinum || 0
            ),
          },
        };
      }
    } catch {
      /* optional */
    }
  }

  let presence: {
    onlineStatus: string | null;
    platform: string | null;
    gameName: string | null;
    gameIcon: string | null;
  } | null = null;

  try {
    const p = await getBasicPresence(auth, accountId);
    const bp = p?.basicPresence;
    const game = bp?.gameTitleInfoList?.[0];
    presence = {
      onlineStatus:
        bp?.primaryPlatformInfo?.onlineStatus || bp?.onlineStatus || null,
      platform: bp?.primaryPlatformInfo?.platform || bp?.platform || null,
      gameName: game?.titleName || null,
      gameIcon: game?.conceptIconUrl || game?.npTitleIconUrl || null,
    };
  } catch {
    presence = null;
  }

  return {
    onlineId,
    accountId,
    isPlus,
    aboutMe,
    avatarUrl,
    trophySummary,
    presence,
  };
}

export async function fetchPsnPresence(
  opts: PsnStoredTokens,
  accountIdRaw?: string | null
) {
  return withAuthRetry(opts, async (accessToken) => {
    const auth = { accessToken };
    let accountId = String(accountIdRaw || "").trim();

    if (!accountId || accountId === "me") {
      const sum = await getUserTrophyProfileSummary(auth, "me");
      accountId = String(sum?.accountId || "").trim();
    }
    if (!accountId) {
      throw psnError("PSN accountId alınamadı", 502);
    }

    const p = await getBasicPresence(auth, accountId);
    const bp = p?.basicPresence;
    const game = bp?.gameTitleInfoList?.[0];

    return {
      accountId,
      onlineStatus:
        bp?.primaryPlatformInfo?.onlineStatus || bp?.onlineStatus || null,
      platform: bp?.primaryPlatformInfo?.platform || bp?.platform || null,
      availability: bp?.availability || null,
      game: game
        ? {
            npTitleId: String(game.npTitleId || ""),
            name: String(game.titleName || ""),
            format: String(game.format || "") || null,
            launchPlatform: String(game.launchPlatform || "") || null,
            iconUrl:
              String(game.conceptIconUrl || game.npTitleIconUrl || "") ||
              null,
          }
        : null,
    };
  });
}

export async function fetchPsnTitles(
  opts: PsnStoredTokens,
  query?: { limit?: number; offset?: number; lang?: string | null }
) {
  const limit = Math.min(800, Math.max(1, Number(query?.limit) || 100));
  const offset = Math.max(0, Number(query?.offset) || 0);
  const headerOverrides = psnLangHeaders(query?.lang);

  return withAuthRetry(opts, async (accessToken) => {
    const qs = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    const url = `${PSN_TROPHY_API}/v1/users/me/trophyTitles?${qs}`;
    const res = await psnFetchJson<{
      trophyTitles?: Array<{
        npCommunicationId: string;
        npServiceName?: string;
        trophyTitleName?: string;
        trophyTitleDetail?: string | null;
        trophyTitleIconUrl?: string | null;
        trophyTitlePlatform?: string;
        progress?: number;
        definedTrophies?: unknown;
        earnedTrophies?: unknown;
        hasTrophyGroups?: boolean;
        lastUpdatedDateTime?: string | null;
        hiddenFlag?: boolean;
      }>;
      totalItemCount?: number;
      nextOffset?: number | null;
    }>(url, accessToken, headerOverrides);

    const titles = (res?.trophyTitles || []).map((t) => ({
      npCommunicationId: t.npCommunicationId,
      npServiceName: t.npServiceName,
      name: t.trophyTitleName,
      detail: t.trophyTitleDetail || null,
      iconUrl: t.trophyTitleIconUrl || null,
      platform: t.trophyTitlePlatform,
      progress: Number(t.progress || 0),
      definedTrophies: t.definedTrophies,
      earnedTrophies: t.earnedTrophies,
      hasTrophyGroups: Boolean(t.hasTrophyGroups),
      lastUpdatedDateTime: t.lastUpdatedDateTime || null,
      hiddenFlag: Boolean(t.hiddenFlag),
    }));
    return {
      titles,
      totalItemCount: Number(res?.totalItemCount || titles.length),
      nextOffset: res?.nextOffset ?? null,
    };
  });
}

export async function fetchPsnPlayed(
  opts: PsnStoredTokens,
  query?: { limit?: number; offset?: number; lang?: string | null }
) {
  const limit = Math.min(200, Math.max(1, Number(query?.limit) || 50));
  const offset = Math.max(0, Number(query?.offset) || 0);
  const headerOverrides = psnLangHeaders(query?.lang);

  return withAuthRetry(opts, async (accessToken) => {
    const res = await getUserPlayedGames(
      { accessToken },
      "me",
      { limit, offset, headerOverrides }
    );
    const titles = (res?.titles || []).map((t: any) => ({
      titleId: String(t.titleId || ""),
      name: String(t.localizedName || t.name || ""),
      imageUrl: String(t.imageUrl || t.localizedImageUrl || "") || null,
      category: String(t.category || t.service || "") || null,
      playDuration: t.playDuration || null,
      playCount: t.playCount != null ? Number(t.playCount) : null,
      firstPlayedDateTime: t.firstPlayedDateTime || null,
      lastPlayedDateTime: t.lastPlayedDateTime || null,
      platform: t.category || null,
    }));
    return {
      titles,
      totalItemCount: Number((res as any)?.totalItemCount || titles.length),
      nextOffset: (res as any)?.nextOffset ?? null,
    };
  });
}

export async function fetchPsnTitleTrophies(
  opts: PsnStoredTokens,
  npCommunicationId: string,
  npServiceName?: string | null,
  lang?: string | null
) {
  const id = String(npCommunicationId || "").trim();
  if (!id) throw psnError("npCommunicationId gerekli");
  const headerOverrides = psnLangHeaders(lang);

  return withAuthRetry(opts, async (accessToken) => {
    const auth = { accessToken };
    const service =
      npServiceName === "trophy" || npServiceName === "trophy2"
        ? npServiceName
        : undefined;
    const baseOpts = {
      headerOverrides,
      ...(service ? { npServiceName: service } : {}),
    };

    const [defined, earned] = await Promise.all([
      getTitleTrophies(auth, id, "all", baseOpts),
      getUserTrophiesEarnedForTitle(auth, "me", id, "all", baseOpts),
    ]);

    const earnedMap = new Map(
      (earned?.trophies || []).map((t) => [t.trophyId, t])
    );

    const trophies = (defined?.trophies || []).map((t) => {
      const e = earnedMap.get(t.trophyId);
      return {
        trophyId: t.trophyId,
        trophyName: t.trophyName || null,
        trophyDetail: t.trophyDetail || null,
        trophyType: t.trophyType,
        trophyIconUrl: t.trophyIconUrl || null,
        trophyHidden: Boolean(t.trophyHidden),
        trophyGroupId: t.trophyGroupId || "default",
        earned: Boolean(e?.earned),
        earnedDateTime: e?.earnedDateTime || null,
        trophyEarnedRate: e?.trophyEarnedRate || null,
        trophyRare: e?.trophyRare ?? null,
      };
    });

    const earnedCounts = { bronze: 0, silver: 0, gold: 0, platinum: 0 };
    for (const t of trophies) {
      if (!t.earned) continue;
      if (t.trophyType === "bronze") earnedCounts.bronze += 1;
      else if (t.trophyType === "silver") earnedCounts.silver += 1;
      else if (t.trophyType === "gold") earnedCounts.gold += 1;
      else if (t.trophyType === "platinum") earnedCounts.platinum += 1;
    }

    return {
      trophySetVersion: defined?.trophySetVersion || null,
      totalItemCount: Number(defined?.totalItemCount || trophies.length),
      trophies,
      earnedCounts,
      progressPct: trophies.length
        ? Math.round(
            (trophies.filter((t) => t.earned).length / trophies.length) * 100
          )
        : 0,
    };
  });
}

export function readPsnTokensFromBody(body: any): PsnStoredTokens {
  return {
    accessToken: String(body?.accessToken || "").trim(),
    refreshToken: body?.refreshToken
      ? String(body.refreshToken).trim()
      : null,
    expiresAt: body?.expiresAt != null ? Number(body.expiresAt) : null,
  };
}

const PSN_WISHLIST_HASH =
  "571149e8aa4d76af7dd33b92e1d6f8f828ebc5fa8f0f6bf51a8324a0e6d71324";

export type PsnWishlistItem = {
  productId: string;
  name: string;
  platforms: string[];
  imageUrl: string | null;
  discountPct: number;
  basePrice: string | null;
  discountedPrice: string | null;
  classification: string | null;
};

function parseDiscountPct(raw: unknown) {
  const m = String(raw || "").match(/-?\s*(\d+)\s*%/);
  return m ? Math.max(0, Math.min(100, Number(m[1]))) : 0;
}

/**
 * PlayStation Store wishlist (yalnızca token sahibi hesap).
 * Resmi psn-api’de yok — Store GraphQL persisted query.
 */
export async function fetchPsnWishlist(
  opts: PsnStoredTokens,
  query?: { lang?: string | null; limit?: number }
) {
  const limit = Math.min(48, Math.max(1, Number(query?.limit) || 24));
  const headerOverrides = {
    ...psnLangHeaders(query?.lang),
    "apollographql-client-name": "PlayStationApp-Android",
    "content-type": "application/json",
  } as const;

  return withAuthRetry(opts, async (accessToken) => {
    const extensions = JSON.stringify({
      persistedQuery: { version: 1, sha256Hash: PSN_WISHLIST_HASH },
    });
    const res = await $fetch<{
      data?: {
        storeWishlist?: Array<{
          id?: string;
          name?: string;
          platforms?: string[];
          boxArt?: { url?: string } | null;
          price?: {
            basePrice?: string | null;
            discountedPrice?: string | null;
            discountText?: string | null;
          } | null;
          storeDisplayClassification?: string | null;
          localizedStoreDisplayClassification?: string | null;
        }>;
      };
      errors?: Array<{ message?: string }>;
    }>("https://m.np.playstation.com/api/graphql/v1/op", {
      method: "GET",
      query: {
        operationName: "metGetStoreWishlist",
        variables: "{}",
        extensions,
      },
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...headerOverrides,
      },
      timeout: 20_000,
    });

    if (res?.errors?.length) {
      throw new Error(
        res.errors.map((e) => e.message).filter(Boolean).join("; ") ||
          "PSN wishlist GraphQL hatası"
      );
    }

    const rows = res?.data?.storeWishlist || [];
    const items: PsnWishlistItem[] = rows
      .map((p) => {
        const productId = String(p?.id || "").trim();
        const name = String(p?.name || "").trim();
        if (!productId || !name) return null;
        return {
          productId,
          name,
          platforms: Array.isArray(p.platforms)
            ? p.platforms.map(String).filter(Boolean)
            : [],
          imageUrl: p.boxArt?.url ? String(p.boxArt.url) : null,
          discountPct: parseDiscountPct(p.price?.discountText),
          basePrice: p.price?.basePrice ? String(p.price.basePrice) : null,
          discountedPrice: p.price?.discountedPrice
            ? String(p.price.discountedPrice)
            : null,
          classification:
            p.localizedStoreDisplayClassification ||
            p.storeDisplayClassification ||
            null,
        } satisfies PsnWishlistItem;
      })
      .filter(Boolean) as PsnWishlistItem[];

    return { items: items.slice(0, limit), total: items.length };
  });
}
