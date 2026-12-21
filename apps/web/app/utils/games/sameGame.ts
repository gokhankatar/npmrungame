/** Liste mükerrer kontrolü (saf; sunucu ve istemci ortak) */
import { extractSteamAppId } from "~/utils/platforms/steamMatch";

type AnyGame = Record<string, any>;

const ROMAN: Record<string, string> = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10", xi: "11", xii: "12", xiii: "13", xiv: "14", xv: "15", xvi: "16" };
/** Aynı oyunun mağazalara göre değişen ekleri (yalnızca adın sonunda, ":" ya da "-" sonrasında) */
const EDITION =
  /\s*[:\-–—]?\s*(?:(?:the\s+)?(?:game\s+of\s+the\s+year|goty|standard|digital|deluxe|complete|definitive|ultimate|gold|premium|launch|day\s*one|anniversary|remaster(?:ed)?)(?:\s+edition)?|(?:ps4|ps5|pc|xbox(?:\s+(?:one|series\s+x\s*\|?\s*s))?)(?:\s*(?:&|and|\/)\s*(?:ps4|ps5))?(?:\s+(?:version|edition))?|edition|director'?s\s+cut)\s*$/i;

/**
 * Karşılaştırma anahtarı: büyük/küçük harf, aksan, ™®, noktalama, Yunan harfi (Δ → delta),
 * Roma rakamı (II → 2), "&" / "and", baştaki "The" ve sondaki sürüm ekleri ("PS4 & PS5", "GOTY") farkı yok sayılır.
 * Böylece "METAL GEAR SOLID Δ: SNAKE EATER" ile "Metal Gear Solid Delta: Snake Eater", "Alan Wake II" ile "Alan Wake 2" aynı.
 */
export function gameKey(name: unknown): string {
  return keyOf(name, false);
}

/** Gevşek anahtar: alt başlıktan önceki tek sayıyı da atar ("Resident Evil 9: Requiem" → "Resident Evil Requiem") */
function looseKey(name: unknown): string {
  return keyOf(name, true);
}

function keyOf(name: unknown, loose: boolean): string {
  let s = String(name || "")
    .replace(/[™®©]/g, "")
    .replace(/[Δδ]/g, " delta ")
    .replace(/[ıİ]/g, "i")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  for (let i = 0; i < 2; i++) s = s.replace(EDITION, "");
  if (loose) s = s.replace(/\s+(?:\d{1,2}|[ivx]{1,4})\s*:/, ":");
  const words = s
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => ROMAN[w] ?? w);
  if (words[0] === "the" && words.length > 1) words.shift();
  return words.filter((w) => w !== "and").join("");
}

const igdbOf = (g: AnyGame) => Number(g.igdbId || g.igdb_id || 0) || null;

/** Aynı oyun mu? IGDB / kayıt kimliği, Steam appId, slug ya da sadeleşmiş ad. */
export function sameGame(a: AnyGame, b: AnyGame): boolean {
  if (!a || !b) return false;
  if (a.id != null && b.id != null && String(a.id) === String(b.id)) return true;
  // Eski kayıtlarda id başka kaynaktan (RAWG) olabilir; IGDB kimliği ayrı alanda durur
  const ia = igdbOf(a), ib = igdbOf(b);
  if (ia && ib) {
    if (ia === ib) return true;
  } else if ((ia && String(ia) === String(b.id)) || (ib && String(ib) === String(a.id))) return true;
  const appA = extractSteamAppId(a);
  const appB = extractSteamAppId(b);
  if (appA && appB && appA === appB) return true;
  if (a.slug && b.slug && String(a.slug) === String(b.slug)) return true;
  const na = gameKey(a.name);
  if (na.length > 1 && na === gameKey(b.name)) return true;
  const la = looseKey(a.name);
  return la.length > 3 && la === looseKey(b.name);
}

export function listHasGame(list: AnyGame[], game: AnyGame): boolean {
  return list.some((g) => sameGame(g, game));
}
