import { fetchXboxProfile, xboxSessionFromMsa } from "../../utils/integrations/xbox/xboxApi";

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
    const { session, refreshed } = await xboxSessionFromMsa({
      accessToken,
      refreshToken: body?.refreshToken,
      expiresAt: body?.expiresAt,
    });
    const profile = await fetchXboxProfile(session);

    return {
      success: true,
      profile,
      refreshed: refreshed
        ? {
            accessToken: refreshed.accessToken,
            refreshToken: refreshed.refreshToken,
            expiresAt: refreshed.expiresAt,
          }
        : null,
    };
  } catch (e: any) {
    throw createError({
      statusCode: e?.statusCode || 502,
      statusMessage: e?.statusMessage || "Xbox profili alınamadı",
      data: {
        message:
          e?.data?.message ||
          e?.statusMessage ||
          e?.message ||
          "Xbox profili alınamadı",
      },
    });
  }
});
