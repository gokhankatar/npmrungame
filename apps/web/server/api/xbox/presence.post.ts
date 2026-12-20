import { cached, cacheKeys, wantsFresh } from "../../utils/infra/cache";
import { fetchXboxPresence, xboxSessionFromMsa } from "../../utils/integrations/xbox/xboxApi";

/** Presence — Redis TTL; Xbox Live 502 spam olmasın */
const TTL_SEC = 180;

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    fresh?: boolean | string | number;
  }>(event);

  const accessToken = String(body?.accessToken || "").trim();
  if (!accessToken) {
    throw createError({
      statusCode: 400,
      statusMessage: "accessToken gerekli",
    });
  }

  const fresh = wantsFresh(body as Record<string, unknown>);

  try {
    let refreshedOut: {
      accessToken: string;
      refreshToken: string | null;
      expiresAt: number;
    } | null = null;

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

    if (refreshed) {
      refreshedOut = {
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        expiresAt: refreshed.expiresAt,
      };
    } else if (nextAccess !== accessToken) {
      refreshedOut = {
        accessToken: nextAccess,
        refreshToken: refreshToken || null,
        expiresAt: expiresAt || Date.now() + 3600_000,
      };
    }

    const { data, cache } = await cached(
      cacheKeys.xboxPresence(session.xuid),
      TTL_SEC,
      async () => {
        const presence = await fetchXboxPresence(session);
        return { success: true as const, data: presence };
      },
      { fresh }
    );

    setHeader(event, "X-Cache", cache);
    return {
      ...data,
      refreshed: cache === "hit" ? null : refreshedOut,
    };
  } catch (e: any) {
    const status = Number(e?.statusCode || 502);
    // Geçici Xbox / ağ — Sentry + panel konsol spam olmasın
    if (status >= 500 || status === 429 || !e?.statusCode) {
      setHeader(event, "X-Cache", "upstream-soft");
      return {
        success: false,
        data: null,
        refreshed: null,
        soft: true,
      };
    }
    throw createError({
      statusCode: status,
      statusMessage: e?.statusMessage || "Xbox durumu alınamadı",
    });
  }
});
