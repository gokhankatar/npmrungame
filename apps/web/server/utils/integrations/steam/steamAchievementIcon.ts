import { fixSteamCommunityIcon } from "../../../../app/utils/games/lastAchievement";

/**
 * Steam GetSchemaForGame icon URL’lerini normalize eder.
 * Yayıncı genelde 64–256px yükler; API ayrı “hi-res” boyutu vermez —
 * schema’daki dosya zaten eldeki en iyi çözünürlük.
 *
 * Eski `cdn.*.steamstatic.com/steamcommunity/public/images/apps/` yolu yeni
 * oyunlarda 404 döner; `shared.cloudflare.steamstatic.com/community_assets/`
 * hem eski hem yeni oyunlarda çalışır.
 */
const COMMUNITY_ASSETS =
  "https://shared.cloudflare.steamstatic.com/community_assets/images/apps";

export function resolveSteamAchievementIcon(
  appId: string | number,
  rawIcon?: string | null
): string | null {
  const v = String(rawIcon || "").trim();
  if (!v) return null;

  if (/^https?:\/\//i.test(v)) return fixSteamCommunityIcon(v);

  const id = String(appId || "").trim();
  if (!/^\d+$/.test(id)) return null;
  return `${COMMUNITY_ASSETS}/${id}/${v}`;
}
