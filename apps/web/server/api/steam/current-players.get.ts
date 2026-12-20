import {
  normalizeSteamSearchName,
  searchSteamStoreAppId,
  steamGet,
} from "../../utils/integrations/steam/steamApi";

/**
 * Steam'de bir (veya birkaç) oyunu şu an oynayan kişi sayısı.
 * ISteamUserStats/GetNumberOfCurrentPlayers — oyun başına 5 dk Redis önbelleği.
 * Query: appIds=730,570 (en fazla 30)
 * names=Oyun A|Oyun B (en fazla 10): PSN/Xbox gibi platformların oyunları için
 *   Steam'de birebir aynı adlı oyun aranır, bulunursa onun sayısı verilir.
 * Yanıt: { players: { "730": 1058687 }, byName: { "Oyun A": { appId, n } } }
 */
const MAX_APPS = 30;
const MAX_NAMES = 10;

/** PSN/Xbox adındaki platform ekleri Steam'de yok */
function cleanTitle(name: string) {
  return name
    .replace(/\s*[-–:(]?\s*\b(PS4|PS5|PS4\s*&\s*PS5|PS5\s*&\s*PS4|Xbox Series X\|S|Xbox One|Xbox)\b\s*(Edition|Sürümü|Version)?\)?\s*$/i, "")
    .trim();
}

async function appIdForName(name: string): Promise<number | null> {
  const key = normalizeSteamSearchName(cleanTitle(name));
  if (key.length < 2) return null;
  // Bulunan ad 7 gün; bulunamayan (ya da Steam o an yanıt vermediyse) 6 saat
  const cacheKey = `steam:appid-by-name:v3:${key}`;
  const hit = await cacheGet<{ id: number | null }>(cacheKey).catch(() => null);
  if (hit) return hit.id;
  const id = await searchSteamStoreAppId(cleanTitle(name), { strict: true });
  await cacheSet(cacheKey, { id }, id ? 7 * 24 * 3600 : 6 * 3600).catch(() => {});
  return id;
}

async function countFor(appId: number): Promise<number | null> {
  const { data } = await cached<{ n: number | null }>(
    `steam:current-players:${appId}`,
    5 * 60,
    async () => {
      try {
        const res = await steamGet<{
          response?: { player_count?: number; result?: number };
        }>("/ISteamUserStats/GetNumberOfCurrentPlayers/v1/", { appid: appId });
        const n = res?.response?.player_count;
        return {
          n: res?.response?.result === 1 && Number.isFinite(n) ? Number(n) : null,
        };
      } catch {
        return { n: null };
      }
    }
  );
  return data.n;
}

export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const raw = String(q.appIds || q.appId || "");
  const appIds = [
    ...new Set(
      raw
        .split(",")
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
    ),
  ].slice(0, MAX_APPS);
  const names = [
    ...new Set(
      String(q.names || "")
        .split("|")
        .map((x) => x.trim())
        .filter((x) => x.length >= 2 && x.length <= 120)
    ),
  ].slice(0, MAX_NAMES);
  if (!appIds.length && !names.length) {
    throw createError({ statusCode: 400, statusMessage: "Geçersiz appIds/names" });
  }

  setHeader(event, "Cache-Control", "private, max-age=120");

  const [byId, byName] = await Promise.all([
    Promise.all(appIds.map(async (id) => [String(id), await countFor(id)] as const)),
    Promise.all(
      names.map(async (name) => {
        const appId = await appIdForName(name).catch(() => null);
        const n = appId ? await countFor(appId) : null;
        return [name, { appId, n }] as const;
      })
    ),
  ]);

  return {
    players: Object.fromEntries(byId) as Record<string, number | null>,
    byName: Object.fromEntries(byName) as Record<
      string,
      { appId: number | null; n: number | null }
    >,
  };
});
