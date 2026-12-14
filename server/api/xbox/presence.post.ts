import { fetchXboxPresence, xboxSessionFromMsa } from "../../utils/xboxApi";

/** Şu an oynanan Xbox oyunu — Keşfet "canlı" için istemci düzenli yoklar */
export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
  }>(event);

  const accessToken = String(body?.accessToken || "").trim();
  if (!accessToken) {
    throw createError({
      statusCode: 400,
      statusMessage: "accessToken gerekli",
    });
  }

  try {
    const {
      session,
      refreshed,
      accessToken: nextAccess,
      refreshToken,
      expiresAt,
    } = await xboxSessionFromMsa({
      accessToken,
      refreshToken: body?.refreshToken,
      expiresAt: body?.expiresAt,
    });
    const presence = await fetchXboxPresence(session);
    return {
      success: true,
      data: presence,
      refreshed: refreshed
        ? {
            accessToken: refreshed.accessToken,
            refreshToken: refreshed.refreshToken,
            expiresAt: refreshed.expiresAt,
          }
        : nextAccess !== accessToken
          ? {
              accessToken: nextAccess,
              refreshToken: refreshToken || null,
              expiresAt: expiresAt || Date.now() + 3600_000,
            }
          : null,
    };
  } catch (e: any) {
    throw createError({
      statusCode: e?.statusCode || 502,
      statusMessage: e?.statusMessage || "Xbox durumu alınamadı",
    });
  }
});
