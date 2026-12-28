/**
 * Herkese açık YouTube uçlarının kota koruması. Bu uçlar bizim API anahtarımızı harcar; sınır olmazsa
 * dışarıdan biri günlük kotayı bitirip bölüm otomasyonunu durdurabilir. İki sınır (Redis, tüm web kopyaları ortak):
 *  - ziyaretçi başına saatlik birim
 *  - bu uçların toplamına günlük birim (otomasyon 9.000'de durur, buraya kalan pay 1.000)
 * Yalnızca önbellekte olmayan istekler sayılır.
 */
import type { H3Event } from "h3";
import { cacheHgetall, cacheHincr, cacheSetNx, cacheSubjectHash } from "../../infra/cache";
import { ytDayKey } from "../../modules/youtube-chapters/ytUnits";

export const YT_PUBLIC_DAILY = 1_000;
export const YT_VISITOR_HOURLY = 200;
const FRESH_COOLDOWN_SEC = 60;

export const isYtChannelId = (id: string) => /^UC[\w-]{22}$/.test(id);

/** YouTube'a gitmeden hemen önce çağrılır; pay bittiyse 429 fırlatır. */
export async function spendPublicYt(event: H3Event, units: number): Promise<void> {
  const ip = getRequestIP(event, { xForwardedFor: true }) || "?";
  const dayKey = `yt:public:v1:${ytDayKey()}`;
  const visitorKey = `yt:visitor:v1:${cacheSubjectHash(ip)}:${Math.floor(Date.now() / 3_600_000)}`;
  // Önce ekle sonra bak: aynı anda gelen istekler sınırı birlikte aşamasın.
  await Promise.all([cacheHincr(dayKey, [["u", units]], 2 * 86_400), cacheHincr(visitorKey, [["u", units]], 3_600)]);
  const [day, visitor] = await Promise.all([cacheHgetall(dayKey), cacheHgetall(visitorKey)]);
  const overVisitor = Number(visitor.u || 0) > YT_VISITOR_HOURLY;
  if (!overVisitor && Number(day.u || 0) <= YT_PUBLIC_DAILY) return;
  // Reddedilen istek YouTube'a gitmedi: ortak paydan düşülmesin (yoksa tek kişi payı boşa tüketirdi).
  await cacheHincr(dayKey, [["u", -units]], 2 * 86_400);
  throw createError({
    statusCode: 429,
    statusMessage: "youtube_busy",
    data: { code: "youtube_busy", message: "YouTube verisi şu an alınamıyor, biraz sonra tekrar dene." },
  });
}

/** "Yenile" önbelleği atlar; aynı kanal için dakikada bir kez geçerli, arası önbellekten döner. */
export async function allowYtFresh(query: Record<string, unknown>, channelId: string): Promise<boolean> {
  const wants = query.fresh === "1" || query.fresh === "true" || query.fresh === true;
  return wants && (await cacheSetNx(`yt:fresh:v1:${channelId}`, FRESH_COOLDOWN_SEC));
}
