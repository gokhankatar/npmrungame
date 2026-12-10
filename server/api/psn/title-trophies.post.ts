import {
  fetchPsnTitleTrophies,
  psnError,
  readPsnTokensFromBody,
} from "../../utils/psnApi";

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    npCommunicationId?: string;
    npServiceName?: string | null;
    lang?: string | null;
  }>(event);

  const tokens = readPsnTokensFromBody(body);
  if (!tokens.accessToken) throw psnError("accessToken gerekli", 401);

  try {
    const { data, refreshed } = await fetchPsnTitleTrophies(
      tokens,
      String(body?.npCommunicationId || ""),
      body?.npServiceName,
      body?.lang
    );
    return { success: true, data, refreshedToken: refreshed };
  } catch (error: any) {
    if (error?.statusCode) throw error;
    throw psnError(
      error?.message || "PSN kupaları alınamadı",
      502,
      error
    );
  }
});
