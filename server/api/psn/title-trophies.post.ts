import {
  cached,
  cacheKeys,
  psnCacheSubject,
  wantsFresh,
} from "../../utils/cache";
import {
  fetchPsnTitleTrophies,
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
    npCommunicationId?: string;
    npServiceName?: string | null;
    lang?: string | null;
    fresh?: boolean | string | number;
  }>(event);

  const tokens = readPsnTokensFromBody(body);
  if (!tokens.accessToken) throw psnError("accessToken gerekli", 401);

  const npCommunicationId = String(body?.npCommunicationId || "").trim();
  if (!npCommunicationId) throw psnError("npCommunicationId gerekli");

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
      cacheKeys.psnTitleTrophies(subject, npCommunicationId, lang),
      TTL_SEC,
      async () => {
        const res = await fetchPsnTitleTrophies(
          tokens,
          npCommunicationId,
          body?.npServiceName,
          body?.lang
        );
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
    throw psnError(error?.message || "PSN kupaları alınamadı", 502, error);
  }
});
