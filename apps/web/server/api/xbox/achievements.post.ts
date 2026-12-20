import { cached, cacheGet, cacheKeys, wantsFresh } from "../../utils/infra/cache";
import {
  fetchXboxAchievements,
  xboxSessionFromMsa,
  type XboxAchievementRow,
} from "../../utils/integrations/xbox/xboxApi";

const TTL_SEC = 600; // 10 dk — Xbox Live sık 502 / timeout

type AchPayload = {
  success: true;
  titleId: string;
  unlocked: number;
  total: number;
  achievements: XboxAchievementRow[];
};

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    titleId?: string;
    fresh?: boolean | string | number;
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

  const fresh = wantsFresh(body as Record<string, unknown>);
  let refreshedOut: {
    accessToken: string;
    refreshToken: string | null;
    expiresAt: number;
  } | null = null;
  let cacheKey = "";

  try {
    const { session, refreshed } = await xboxSessionFromMsa({
      accessToken,
      refreshToken: body?.refreshToken,
      expiresAt: body?.expiresAt,
    });
    if (refreshed) {
      refreshedOut = {
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        expiresAt: refreshed.expiresAt,
      };
    }
    cacheKey = cacheKeys.xboxAchievements(session.xuid, titleId);

    const { data, cache } = await cached<AchPayload>(
      cacheKey,
      TTL_SEC,
      async () => {
        const achievements = await fetchXboxAchievements(session, titleId);
        const unlocked = achievements.filter((a) => a.unlocked).length;
        return {
          success: true as const,
          titleId,
          unlocked,
          total: achievements.length,
          achievements,
        };
      },
      { fresh }
    );

    setHeader(event, "X-Cache", cache);
    return {
      ...data,
      refreshed: cache === "hit" ? null : refreshedOut,
      soft: false,
      stale: false,
    };
  } catch (e: any) {
    // Upstream down → varsa eski Redis yanıtını ver (sayfa boş kalmasın)
    if (cacheKey) {
      const stale = await cacheGet<AchPayload>(cacheKey);
      if (stale?.achievements?.length) {
        setHeader(event, "X-Cache", "stale");
        return {
          ...stale,
          refreshed: refreshedOut,
          soft: true,
          stale: true,
        };
      }
    }
    throw createError({
      statusCode: e?.statusCode || 502,
      statusMessage: e?.statusMessage || "Xbox başarımları alınamadı",
      data: {
        message:
          e?.data?.message ||
          e?.statusMessage ||
          e?.message ||
          "Xbox Live şu an yanıt vermiyor — biraz sonra Yenile.",
      },
    });
  }
});
