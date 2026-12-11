import {
  fetchXboxAchievements,
  xboxSessionFromMsa,
} from "../../utils/xboxApi";

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    titleId?: string;
  }>(event);

  const accessToken = String(body?.accessToken || "").trim();
  const titleId = String(body?.titleId || "").trim();
  if (!accessToken) {
    throw createError({
      statusCode: 400,
      statusMessage: "accessToken gerekli",
    });
  }
  if (!titleId) {
    throw createError({
      statusCode: 400,
      statusMessage: "titleId gerekli",
    });
  }

  try {
    const { session, refreshed } = await xboxSessionFromMsa({
      accessToken,
      refreshToken: body?.refreshToken,
      expiresAt: body?.expiresAt,
    });
    const achievements = await fetchXboxAchievements(session, titleId);
    const unlocked = achievements.filter((a) => a.unlocked).length;

    return {
      success: true,
      titleId,
      unlocked,
      total: achievements.length,
      achievements,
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
      statusMessage: e?.statusMessage || "Xbox başarımları alınamadı",
      data: {
        message:
          e?.data?.message ||
          e?.statusMessage ||
          e?.message ||
          "Xbox başarımları alınamadı",
      },
    });
  }
});
