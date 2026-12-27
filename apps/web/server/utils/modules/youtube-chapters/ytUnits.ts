/**
 * YouTube Data API kota koruması (bölümleme modülü için).
 *
 * Neden: altyazı çekmek pahalı — captions.download ~200 birim, captions.list ~50. Günlük tavan 10.000
 * birim (Google, Pasifik gününe göre sıfırlar). Bir yığın video arka arkaya işlenince tavan patlar ve
 * sonrasında her çağrı 403 "quota" alır. Bu modül üç şey yapar:
 *   1) Harcadığımız birimi Pasifik gününe göre sayar (dashboard'daki global sayaç $fetch'i kaçırıyor).
 *   2) Güvenli bir günlük BÜTÇE eşiği (tavanın altında) — toplu üretim duvara toslamadan durur.
 *   3) Gerçek bir 403 "quota" görülünce günü "blok" işaretler; Pasifik gece yarısına dek yeni çağrı denenmez.
 * Sayaç kritik değil (Redis yoksa sessiz) — bütçe bir koruma, Google'ın gerçek sayacı nihai mercidir.
 */
import { cacheGet, cacheHgetall, cacheHincr, cacheSet } from "../../infra/cache";

const TZ = "America/Los_Angeles"; // Google YouTube kotası bu dilimde (gece yarısı) sıfırlanır
/** Google günlük YouTube Data API tavanı (varsayılan). */
export const YT_DAILY_LIMIT = 10_000;
/** Günlük tavan 10.000; 9.000'de dur → diğer tüketiciler (channel/insights) ve pay için ~1.000 tampon. */
export const YT_DAILY_BUDGET = 9_000;

/** Pasifik saat parçaları (yıl/ay/gün/saat/dakika/saniye). */
function pacificParts(d = new Date()): Record<string, string> {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(d)) if (p.type !== "literal") out[p.type] = p.value;
  return out;
}

/** Pasifik günü, YYYY-MM-DD (Google kota penceresiyle hizalı). */
export function ytDayKey(d = new Date()): string {
  const p = pacificParts(d);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Bir sonraki Pasifik gece yarısına kalan saniye (blok bayrağı TTL'i için). */
function secsUntilPacificMidnight(d = new Date()): number {
  const p = pacificParts(d);
  const h = Number(p.hour) % 24; // bazı ortamlar gece yarısında '24' verir
  const used = h * 3600 + Number(p.minute) * 60 + Number(p.second);
  return Math.max(60, 86_400 - used);
}

const unitsKey = () => `yt:units:v1:${ytDayKey()}`;
const blockKey = () => `yt:quota-blocked:v1:${ytDayKey()}`;

/** Harcanan birimi (Pasifik günü) sayaca ekler. Hata yutulur. */
export async function spendYtUnits(n: number): Promise<void> {
  if (n > 0) await cacheHincr(unitsKey(), [["u", n]], 2 * 86_400);
}

/** Bugün (Pasifik) şimdiye dek saydığımız birim. */
export async function ytUnitsToday(): Promise<number> {
  const h = await cacheHgetall(unitsKey());
  return Number(h.u || 0);
}

/** Verilen maliyet eklenince günlük bütçe aşılır mı? (çağıran işi durdurur) */
export async function ytBudgetExceeded(cost = 0): Promise<boolean> {
  return (await ytUnitsToday()) + Math.max(0, cost) > YT_DAILY_BUDGET;
}

/** Gerçek 403 "quota" görüldü: günü Pasifik gece yarısına dek blokla. */
export async function markYtQuotaBlocked(): Promise<void> {
  await cacheSet(blockKey(), 1, secsUntilPacificMidnight());
}

/** Bugün kota blokta mı (gerçek 403 görülmüş)? */
export async function ytQuotaBlocked(): Promise<boolean> {
  return (await cacheGet<number>(blockKey())) === 1;
}

export type YtQuotaStatus = {
  used: number; // bizim saydığımız birim (bölümleme için gerçeğe yakın; Google'ın tam sayısı değil)
  budget: number; // güvenli günlük bütçe eşiği
  limit: number; // Google tavanı
  blocked: boolean; // gerçek 403 görülmüş mü
  day: string; // Pasifik günü (YYYY-MM-DD)
};

/** Panelde göstermek için günlük YouTube kota durumu (owner). */
export async function ytQuotaStatus(): Promise<YtQuotaStatus> {
  const [used, blocked] = await Promise.all([ytUnitsToday(), ytQuotaBlocked()]);
  return { used, budget: YT_DAILY_BUDGET, limit: YT_DAILY_LIMIT, blocked, day: ytDayKey() };
}
