/** Liste mükerrer kontrolü (saf; sunucu ve istemci ortak) */
import { extractSteamAppId, normalizeGameName } from "~/utils/platforms/steamMatch";

type AnyGame = Record<string, any>;

/** Aynı oyun mu? IGDB id, Steam appId veya birebir aynı isim. */
export function sameGame(a: AnyGame, b: AnyGame): boolean {
  if (!a || !b) return false;
  if (a.id != null && b.id != null && String(a.id) === String(b.id)) return true;
  const appA = extractSteamAppId(a);
  const appB = extractSteamAppId(b);
  if (appA && appB && appA === appB) return true;
  const na = normalizeGameName(String(a.name || ""));
  const nb = normalizeGameName(String(b.name || ""));
  return Boolean(na) && na === nb;
}

export function listHasGame(list: AnyGame[], game: AnyGame): boolean {
  return list.some((g) => sameGame(g, game));
}
