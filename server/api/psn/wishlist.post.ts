import {
  cached,
  cacheKeys,
  psnCacheSubject,
  wantsFresh,
} from "../../utils/cache";
import {
  fetchPsnWishlist,
  psnError,
  readPsnTokensFromBody,
} from "../../utils/psnApi";

const TTL_SEC = 900; // 15 dk

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    onlineId?: string | null;
    accountId?: string | null;
    lang?: string | null;
    limit?: number;
    fresh?: boolean | string | number;
  }>(event);

  const tokens = readPsnTokensFromBody(body);
  if (!tokens.accessToken) throw psnError("accessToken gerekli", 401);

  const lang = String(body?.lang || "tr");
  const subject = psnCacheSubject({
    onlineId: body?.onlineId,
    accountId: body?.accountId,
    refreshToken: tokens.refreshToken,
    accessToken: tokens.accessToken,
  });
  const fresh = wantsFresh(body as Record<string, unknown>);

  try {
    let refreshedToken: unknown = null;
    const { data, cache } = await cached(
      cacheKeys.psnWishlist(subject, lang),
      TTL_SEC,
      async () => {
        const res = await fetchPsnWishlist(tokens, {
          lang: body?.lang,
          limit: body?.limit,
        });
        refreshedToken = res.refreshed;
        return { success: true as const, data: res.data };
      },
      { fresh }
    );

    setHeader(event, "X-Cache", cache);
    return {
      ...data,
      refreshedToken: cache === "hit" ? null : refreshedToken,
    };
  } catch (error: any) {
    if (error?.statusCode) throw error;
    throw psnError(
      error?.message || "PlayStation istek listesi alınamadı",
      502,
      error
    );
  }
});
