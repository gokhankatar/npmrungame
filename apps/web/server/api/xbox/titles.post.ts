import {
  fetchXboxTitleHistory,
  xboxSessionFromMsa,
} from "../../utils/integrations/xbox/xboxApi";
import { fillMissingXboxImages } from "../../utils/integrations/xbox/xboxImages";

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    maxItems?: number;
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

    const titles = await fillMissingXboxImages(await fetchXboxTitleHistory(
      session,
      Math.min(Math.max(Number(body?.maxItems || 100) || 100, 1), 200)
    ));

    return {
      success: true,
      xuid: session.xuid,
      titles,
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
      statusMessage: e?.statusMessage || "Xbox kütüphanesi alınamadı",
      data: {
        message:
          e?.data?.message ||
          e?.statusMessage ||
          e?.message ||
          "Xbox kütüphanesi alınamadı",
      },
    });
  }
});
