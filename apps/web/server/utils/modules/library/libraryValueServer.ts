/**
 * Keşfet "En Zengin Kütüphane" — kütüphane değerini sunucuda hesaplar.
 * Panel Özet kartlarındaki hesapla aynı örnekleme:
 *  - Steam: en çok oynanan 48 oyun → Steam TR mağaza fiyatı
 *  - PSN / Xbox / Epic: en çok oynanan 24 oyun adı → Steam'de aynı oyunun TR fiyatı
 * Fiyat ve kur istekleri panel uçlarıyla aynı Redis anahtarlarını kullanır.
 */
import { createHash } from "node:crypto";
import { cached, cacheGet, cacheKeys, cacheSet } from "../../infra/cache";
import { estimateSteamPricesByNames, fetchSteamStorePrices } from "../../integrations/steam/steamApi";

export type LibraryValueInput = {
  steam?: Array<{ appid: number; playtimeMin: number }>;
  psn?: Array<{ name: string; weight: number }>;
  xbox?: Array<{ name: string; weight: number }>;
  epic?: Array<{ name: string; weight: number }>;
};

export type LibraryValueParts = Partial<Record<"steam" | "psn" | "xbox" | "epic", number>>;

type PriceRow = { final?: number | null; initial?: number | null; currency?: string | null };

export async function usdTryRate(): Promise<number | null> {
  try {
    const { data } = await cached(cacheKeys.fxUsdTry(), 3600, async () => {
      const fx = await $fetch<{ rates?: { TRY?: number } }>(
        "https://api.frankfurter.app/latest",
        { params: { from: "USD", to: "TRY" }, timeout: 8_000 }
      );
      const rate = Number(fx?.rates?.TRY);
      if (!Number.isFinite(rate) || rate <= 0) {
        return { success: false as const, message: "Kur alınamadı", data: null };
      }
      return {
        success: true as const,
        data: { from: "USD", to: "TRY", rate, source: "frankfurter.app" },
      };
    });
    const r = Number((data as any)?.data?.rate);
    return Number.isFinite(r) && r > 0 ? r : null;
  } catch {
    return null;
  }
}

function sumTryCents(rows: PriceRow[], fallbackCur: string, usdTry: number | null) {
  let total = 0;
  for (const row of rows) {
    // Liste fiyatı: indirim dönemlerinde değer düşmesin (yoksa satış fiyatı)
    const cents = row.initial ?? row.final;
    if (cents == null) continue;
    const c = String(row.currency || fallbackCur || "TRY").toUpperCase();
    if (c === "USD" || c === "US") {
      if (!usdTry) continue;
      total += Math.round(cents * usdTry);
    } else {
      total += cents;
    }
  }
  return Math.round(total);
}

async function steamValue(
  games: NonNullable<LibraryValueInput["steam"]>,
  usdTry: number | null
) {
  const ids = [
    ...new Set(
      [...games]
        .sort((a, b) => b.playtimeMin - a.playtimeMin)
        .slice(0, 48)
        .map((g) => Number(g.appid))
        .filter((n) => n > 0)
    ),
  ].sort((a, b) => a - b);
  if (!ids.length) return 0;
  const fp = createHash("sha1").update(ids.join(",")).digest("hex").slice(0, 16);
  const { data } = await cached(cacheKeys.steamStorePrices("TR", fp), 3600, async () => {
    const items = await fetchSteamStorePrices(ids, { cc: "TR", concurrency: 5 });
    const currency = items.find((i) => i.currency)?.currency || "TR";
    return {
      success: true as const,
      data: {
        currency,
        items,
        priced: items.filter((i) => i.final != null).length,
        onSale: items.filter((i) => i.discountPct > 0).length,
      },
    };
  });
  const d = (data as any)?.data;
  // Steam mağazası boş döndüyse (rate-limit) değer yazılmasın
  if (!(Number(d?.priced) > 0)) throw new Error("steam_prices_empty");
  return sumTryCents(d.items || [], d.currency || "TRY", usdTry);
}

async function namesValue(
  rows: Array<{ name: string; weight: number }>,
  usdTry: number | null
) {
  const seen = new Set<string>();
  const names = [...rows]
    .sort((a, b) => b.weight - a.weight)
    .map((r) => String(r.name || "").trim())
    .filter((n) => {
      const k = n.toLowerCase();
      if (!n || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 24);
  if (!names.length) return 0;
  const fp = createHash("sha1")
    .update(
      [...new Set(names.map((n) => n.toLowerCase()))].sort().slice(0, 24).join("|")
    )
    .digest("hex")
    .slice(0, 16);
  // Boş sonuç (Steam o an yavaşlattıysa) önbelleğe yazılmaz; yoksa platform 6 saat 0 kalırdı
  const key = cacheKeys.steamEstimateByNames("TR", fp);
  let d = ((await cacheGet<any>(key).catch(() => null)) as any)?.data;
  if (!d) {
    d = await estimateSteamPricesByNames(names, { cc: "TR", concurrency: 3 });
    if (Number(d?.priced) > 0) {
      await cacheSet(key, { success: true, data: d }, 6 * 3600).catch(() => {});
    } else if (names.length >= 3) {
      throw new Error("names_prices_empty");
    }
  }
  return sumTryCents(d?.items || [], d?.currency || "TRY", usdTry);
}

/**
 * Verilen platformların değerini hesaplar. Bir platform hata verirse
 * tümü fırlatır (eksik toplam yazılmasın).
 */
export async function computeLibraryValue(
  input: LibraryValueInput
): Promise<{ total: number; parts: LibraryValueParts; retry: boolean }> {
  const usdTry = await usdTryRate();
  const parts: LibraryValueParts = {};
  const tasks: Promise<void>[] = [];
  if (input.steam?.length) {
    tasks.push(steamValue(input.steam, usdTry).then((v) => void (parts.steam = v)));
  }
  // İsimle fiyatlanan platformlar: biri boş dönerse diğerleri yine yazılır, kısa süre sonra yeniden denenir
  let retry = false;
  for (const k of ["psn", "xbox", "epic"] as const) {
    const rows = input[k];
    if (rows?.length) {
      tasks.push(
        namesValue(rows, usdTry)
          .then((v) => void (parts[k] = v))
          .catch(() => {
            retry = true;
          })
      );
    }
  }
  await Promise.all(tasks);
  const clean: LibraryValueParts = {};
  for (const [k, v] of Object.entries(parts)) {
    if (Number.isFinite(v) && (v as number) > 0) clean[k as keyof LibraryValueParts] = v;
  }
  const total = Object.values(clean).reduce((a, b) => a + (b || 0), 0);
  return { total, parts: clean, retry };
}
