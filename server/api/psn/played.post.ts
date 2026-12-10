import {
  fetchPsnPlayed,
  psnError,
  readPsnTokensFromBody,
} from "../../utils/psnApi";

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    limit?: number;
    offset?: number;
    lang?: string | null;
  }>(event);

  const tokens = readPsnTokensFromBody(body);
  if (!tokens.accessToken) throw psnError("accessToken gerekli", 401);

  try {
    const { data, refreshed } = await fetchPsnPlayed(tokens, {
      limit: body?.limit,
      offset: body?.offset,
      lang: body?.lang,
    });
    return { success: true, data, refreshedToken: refreshed };
  } catch (error: any) {
    if (error?.statusCode) throw error;
    throw psnError(
      error?.message || "PSN oynanan oyunlar alınamadı",
      502,
      error
    );
  }
});
