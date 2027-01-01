import { fillAchievements, steamAchNumbers, type UbisoftAchMeta } from "../../../../shared/platforms/ubisoft";
import type { ProviderGame } from "../../../../shared/platforms/types";
import { cacheGet, cacheSet } from "../../infra/cache";
import { requireSteamApiKey, searchSteamStoreAppId } from "../../integrations/steam/steamApi";
import { resolveSteamAchievementIcon } from "../../integrations/steam/steamAchievementIcon";

/**
 * Ubisoft başarım adları: Ubisoft'un herkese açık listesi yok. Oyunlar Steam'de başarımları AYNI numarayla
 * yayımladığı için ad, ikon ve toplam Steam'in açık listesinden alınır (adı birebir tutan oyun, numara düzeni tutarsa).
 */
const LIST_TTL = 7 * 86_400;
const MISS_TTL = 86_400;
/** Eşitleme isteği bekliyor: yetişmeyen oyunun adları sonraki eşitlemede gelir */
const BUDGET_MS = 12_000;

/** Oyunun tam listesi; Steam'de yoksa boş, sorulamadıysa null */
async function gameList(title: string): Promise<UbisoftAchMeta[] | null> {
  const key = `ubi:ach:v1:${title.toLowerCase().replace(/[^\p{L}\d]+/gu, "_").slice(0, 120)}`;
  const hit = await cacheGet<UbisoftAchMeta[]>(key).catch(() => null);
  if (hit) return hit;
  const appId = await searchSteamStoreAppId(title, { strict: true });
  let list: UbisoftAchMeta[] = [];
  if (appId) {
    const r = await $fetch<any>("https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/", {
      query: { key: requireSteamApiKey(), appid: appId, l: "turkish" },
      timeout: 8_000,
    }).catch(() => null);
    if (!r) return null;
    const rows: any[] = r.game?.availableGameStats?.achievements || [];
    const ids = steamAchNumbers(rows.map((a) => String(a.name)));
    if (ids) {
      list = rows.map((a, i) => ({
        id: String(ids[i]),
        name: String(a.displayName || "").trim().slice(0, 200),
        description: String(a.description || "").trim().slice(0, 500) || null,
        hidden: Number(a.hidden) === 1,
        iconUrl: resolveSteamAchievementIcon(appId, a.icon),
      }));
    }
  }
  await cacheSet(key, list, list.length ? LIST_TTL : MISS_TTL);
  return list;
}

export async function fillUbisoftAchievements(records: ProviderGame[]) {
  const until = Date.now() + BUDGET_MS;
  const todo = records.filter((g) => g.achievements?.unlocked);
  for (let i = 0; i < todo.length && Date.now() < until; i += 4) {
    await Promise.all(
      todo.slice(i, i + 4).map(async (g) => {
        const list = await gameList(g.title).catch(() => null);
        if (list?.length) g.achievements = fillAchievements(g.achievements!, list);
      })
    );
  }
}
