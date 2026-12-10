import {
  cached,
  cacheKeys,
  psnCacheSubject,
  wantsFresh,
} from "../../utils/cache";
import {
  fetchPsnPlayed,
  psnError,
  readPsnTokensFromBody,
} from "../../utils/psnApi";

const TTL_SEC = 600; // 10 dk

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    onlineId?: string | null;
    accountId?: string | null;
    limit?: number;
    offset?: number;
    lang?: string | null;
    fresh?: boolean | string | number;
  }>(event);

  const tokens = readPsnTokensFromBody(body);
  if (!tokens.accessToken) throw psnError("accessToken gerekli", 401);

  const limit = Math.min(200, Math.max(1, Number(body?.limit) || 50));
  const offset = Math.max(0, Number(body?.offset) || 0);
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
      cacheKeys.psnPlayed(subject, lang, limit, offset),
      TTL_SEC,
      async () => {
        const res = await fetchPsnPlayed(tokens, { limit, offset, lang });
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
      error?.message || "PSN oynanan oyunlar alınamadı",
      502,
      error
    );
  }
});
