import {
  cached,
  cacheKeys,
  psnCacheSubject,
  wantsFresh,
} from "../../utils/cache";
import {
  fetchPsnPresence,
  psnError,
  readPsnTokensFromBody,
} from "../../utils/psnApi";

/** Presence hızlı değişir — kısa TTL */
const TTL_SEC = 45;

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    onlineId?: string | null;
    accountId?: string | null;
    fresh?: boolean | string | number;
  }>(event);

  const tokens = readPsnTokensFromBody(body);
  if (!tokens.accessToken) throw psnError("accessToken gerekli", 401);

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
      cacheKeys.psnPresence(subject),
      TTL_SEC,
      async () => {
        const res = await fetchPsnPresence(tokens, body?.accountId);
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
      error?.message || "PSN presence alınamadı",
      502,
      error
    );
  }
});
