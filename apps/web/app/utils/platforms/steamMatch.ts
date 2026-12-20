/** Steam store URL → appId */
export function parseSteamAppIdFromUrl(raw: unknown): number | null {
  const s = String(raw || "");
  const m = s.match(/store\.steampowered\.com\/app\/(\d+)/i);
  if (m?.[1]) return Number(m[1]);
  const m2 = s.match(/steamcommunity\.com\/app\/(\d+)/i);
  if (m2?.[1]) return Number(m2[1]);
  return null;
}

/** Koleksiyon / IGDB dokümanından Steam appId çıkarmaya çalış */
export function extractSteamAppId(doc: Record<string, any>): number | null {
  if (typeof doc.steamAppId === "number" && doc.steamAppId > 0) {
    return doc.steamAppId;
  }
  if (typeof doc.steam_appid === "number" && doc.steam_appid > 0) {
    return doc.steam_appid;
  }
  const direct = Number(doc.steamAppId || doc.steam_appid || 0);
  if (direct > 0) return direct;

  const urlCandidates: unknown[] = [
    doc.steamUrl,
    doc.url,
    ...(Array.isArray(doc.stores) ? doc.stores.map((s: any) => s?.url) : []),
    ...(Array.isArray(doc.websites) ? doc.websites.map((w: any) => w?.url) : []),
  ];
  for (const u of urlCandidates) {
    const id = parseSteamAppIdFromUrl(u);
    if (id) return id;
  }
  return null;
}

export function normalizeGameName(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/™|®|©/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const NAME_STOP = new Set([
  "the",
  "a",
  "an",
  "of",
  "and",
  "or",
  "to",
  "edition",
  "remake",
  "remaster",
  "remastered",
  "definitive",
  "enhanced",
  "deluxe",
  "ultimate",
  "complete",
  "goty",
  "hd",
  "vr",
  "game",
  "year",
]);

/** Sayı / edition kelimeleri atılmış anlamlı tokenler */
export function significantNameTokens(name: string): string[] {
  return normalizeGameName(name)
    .split(/\s+/)
    .filter(
      (t) => t.length >= 3 && !NAME_STOP.has(t) && !/^\d+$/.test(t)
    );
}

/** Basit isim eşleşmesi (tam / içerir / alt başlık) */
export function namesLikelyMatch(a: string, b: string) {
  const na = normalizeGameName(a);
  const nb = normalizeGameName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 5 && nb.length >= 5 && (na.includes(nb) || nb.includes(na))) {
    return true;
  }

  // "Resident Evil 9: Requiem" ↔ "Resident Evil Requiem"
  const ta = significantNameTokens(a);
  const tb = significantNameTokens(b);
  if (ta.length < 2 || tb.length < 2) return false;

  const setB = new Set(tb);
  const shared = ta.filter((t) => setB.has(t));
  const unionSize = new Set([...ta, ...tb]).size;
  const jaccard = shared.length / Math.max(1, unionSize);

  const lastA = ta[ta.length - 1]!;
  const lastB = tb[tb.length - 1]!;
  // Ortak alt başlık (requiem, village, …) + en az 2 ortak token
  if (lastA === lastB && lastA.length >= 5 && shared.length >= 2) {
    return true;
  }
  // Yüksek örtüşme (franchise numarası farkı)
  if (jaccard >= 0.75 && shared.length >= 3) return true;

  return false;
}

export function normalizeMoneyCurrency(currency = "TRY") {
  const c = String(currency || "TRY").toUpperCase();
  if (c === "TR" || c === "TL" || c === "TRY") return "TRY";
  if (c === "US" || c === "USD") return "USD";
  return c;
}

/** ₺ / $ / kod — tutarın yanında gösterilecek para birimi işareti */
export function moneyCurrencyGlyph(currency = "TRY") {
  const c = normalizeMoneyCurrency(currency);
  if (c === "TRY") return "₺";
  if (c === "USD") return "$";
  if (c === "EUR") return "€";
  if (c === "GBP") return "£";
  return c;
}

export function formatSteamMoney(
  cents: number | null | undefined,
  currency = "TRY"
) {
  if (cents == null || !Number.isFinite(cents)) return "—";
  const value = cents / 100;
  const code = normalizeMoneyCurrency(currency);
  try {
    return new Intl.NumberFormat("tr-TR", {
      style: "currency",
      currency: code,
      maximumFractionDigits: value >= 100 ? 0 : 2,
    }).format(value);
  } catch {
    return `${moneyCurrencyGlyph(code)}${value.toFixed(2)}`;
  }
}
