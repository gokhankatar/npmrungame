/**
 * Boşta katalog doldurma — sunucu sakinken (dış API bütçesi uygunken) sistemde ADI GEÇEN ama
 * bitirme süresi (IGDB ttb) eksik/bayat oyunları kendi PostgreSQL'imize doldurur. Böylece bir oyunu
 * ilk görüntüleyen kullanıcı beklemez ve "miss"ler zamanla kapanır. docs/bosta-veri-doldurma-plani.md.
 *
 * Darboğaz CPU değil DIŞ API kotası: IGDB'nin günlük limiti yok ama saniyede ~4 istek (igdbQueued) +
 * canlı kullanıcılarla yarışmama. Guard: bugün IGDB 429'u yüksekse (trafik doygun) hemen çık; günlük
 * sert kayıt bütçesi; tur başına küçük parti. gameFacts zaten dedupe + freshness + miss-backoff yapıyor.
 *
 * Havuz: igdb_steam_map (kullanıcıların Steam oyunlarının gerçek IGDB kimlikleri). Dönen imleçle (cursor)
 * tüm küme zamanla taranır; yalnızca eksik/bayat olanlar çekilir. Günde bir sahibine özet mail.
 *
 * SADECE kendi veritabanımıza yazar; IGDB read-only. Lokalde cron çalıştırılmaz (CLAUDE.md).
 */
import { cacheGet, cacheHincr, cacheHgetall, cacheSet } from "../../infra/cache";
import { apiUsageDays } from "../../infra/apiUsage";
import { createAppMailer } from "../../infra/mailer";
import { docBatchGet, docList } from "../../infra/docStore";
import { factsFresh, gameFacts } from "../library/timeToBeat";

const WINDOW = 40; // tur başına taranan oyun kimliği
const DAILY_CAP = 1200; // bir günde backfill'in işleyeceği en fazla kimlik (sert bütçe)
const BUSY_429 = 25; // bugün IGDB bu kadar 429 yediyse trafik doygun → backfill bekler
const MAIL_HOUR_TR = 9; // günün ilk turunda (TR saati ≥ 9) bir önceki günün özeti postalanır

const CURSOR_KEY = "backfill:cursor:v1";
const statsKey = (day: string) => `backfill:stats:v1:${day}`;
const mailedKey = (day: string) => `backfill:mailed:v1:${day}`;
const STATS_TTL = 9 * 86_400;

const trDay = (d = new Date()) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10); // TR (UTC+3) günü
const trHour = (d = new Date()) => new Date(d.getTime() + 3 * 3600_000).getUTCHours();

export type BackfillResult = {
  ok: boolean;
  skipped?: "busy" | "budget" | "empty" | "no_igdb";
  checked?: number; // bu turda bakılan kimlik
  fetched?: number; // çekilmesi gereken (eksik/bayat) kimlik
  named?: number; // IGDB'de karşılığı bulunan (gerçek oyun)
  mailed?: boolean;
};

/** Sistemdeki tüm IGDB kimlikleri (Steam eşleşmesi çözülmüş olanlar), sıralı ve tekil. */
async function systemIgdbIds(): Promise<number[]> {
  const rows = await docList("igdb_steam_map", ["igdbId"]).catch(() => []);
  const ids = new Set<number>();
  for (const r of rows) {
    const id = Number((r.data as { igdbId?: number })?.igdbId || 0);
    if (id > 0) ids.add(id);
  }
  return [...ids].sort((a, b) => a - b);
}

/** Bir turluk boşta doldurma. Guard'lar geçilirse WINDOW kadar kimlik için gameFacts çağırır. */
export async function runCatalogBackfill(): Promise<BackfillResult> {
  const day = trDay();

  // 1) Trafik/kota guard'ı: bugün IGDB 429'u yüksekse kullanıcılarla yarışma, bekle.
  const [today] = (await apiUsageDays(1).catch(() => [])).slice(-1);
  if (today && (today.limited.igdb || 0) >= BUSY_429) return { ok: true, skipped: "busy" };

  // 2) Günlük sert bütçe.
  const used = Number((await cacheGet<number>(statsKey(day) + ":n").catch(() => 0)) || 0);
  if (used >= DAILY_CAP) {
    await maybeMailDailySummary(day);
    return { ok: true, skipped: "budget", mailed: false };
  }

  // 3) Havuzdan dönen imleçle bir pencere seç.
  const all = await systemIgdbIds();
  if (!all.length) {
    await maybeMailDailySummary(day);
    return { ok: true, skipped: "empty" };
  }
  let cursor = Number((await cacheGet<number>(CURSOR_KEY).catch(() => 0)) || 0);
  if (cursor >= all.length) cursor = 0;
  const window = all.slice(cursor, cursor + WINDOW);
  const nextCursor = cursor + window.length >= all.length ? 0 : cursor + window.length;

  // 4) Önceden taze olanları çıkar (yalnızca gerçek boşlukları say).
  const existing = await docBatchGet(window.map((id) => `igdb_ttb/${id}`)).catch(() => new Map());
  const now = Date.now();
  const fetchTargets = window.filter((id) => {
    const d = existing.get(`igdb_ttb/${id}`) as { fetchedAt?: number } | undefined;
    return !(d && typeof d.fetchedAt === "number" && factsFresh(d as any, now));
  });

  // 5) gameFacts: eksik/bayatları IGDB'den çekip kendi depomuza yazar (rate-limited, deduped).
  const facts = await gameFacts(window).catch(() => new Map());
  // "named" = bu turda çekilmesi gerekenlerden karşılığı bulunan oyunlar (gameFacts yalnızca adı olanı döner).
  let named = 0;
  for (const id of fetchTargets) if (facts.has(id)) named++;

  // 6) İmleç + günlük istatistik.
  await cacheSet(CURSOR_KEY, nextCursor, STATS_TTL).catch(() => {});
  await cacheHincr(
    statsKey(day),
    [
      ["runs", 1],
      ["checked", window.length],
      ["fetched", fetchTargets.length],
      ["named", named],
      ["misses", fetchTargets.length - named],
    ],
    STATS_TTL
  ).catch(() => {});
  await cacheSet(statsKey(day) + ":n", used + fetchTargets.length, STATS_TTL).catch(() => {});

  const mailed = await maybeMailDailySummary(day);
  return { ok: true, checked: window.length, fetched: fetchTargets.length, named, mailed };
}

/** Günün ilk uygun turunda (TR ≥ 9) bir önceki günün özetini sahibine postalar (günde bir). */
async function maybeMailDailySummary(today: string): Promise<boolean> {
  if (trHour() < MAIL_HOUR_TR) return false;
  const yesterday = trDay(new Date(Date.now() - 24 * 3600_000));
  if (await cacheGet<number>(mailedKey(yesterday)).catch(() => 0)) return false;

  const raw = await cacheHgetall(statsKey(yesterday)).catch(() => ({}) as Record<string, string>);
  const g = (k: string) => Number(raw[k] || 0);
  const checked = g("checked");
  const fetched = g("fetched");
  const named = g("named");
  const misses = g("misses");
  // İş yapılmadıysa (hiç tur yok) posta atma — boşuna bildirim olmasın.
  if (!g("runs")) {
    await cacheSet(mailedKey(yesterday), 1, STATS_TTL).catch(() => {});
    return false;
  }

  try {
    const { transporter, from } = createAppMailer();
    await transporter.sendMail({
      from: `"npmrungame katalog" <${from}>`,
      to: from,
      subject: `🗂️ Boşta doldurma özeti (${yesterday}): ${named} oyun verisi yazıldı`,
      text: [
        `Dün (${yesterday}) sakin zamanlarda kendi sunucuna yazılan katalog verisi:`,
        ``,
        `• Bakılan oyun: ${checked}`,
        `• Eksik/bayat olup çekilen: ${fetched}`,
        `• IGDB'de karşılığı bulunup yazılan: ${named}`,
        `• Karşılığı bulunamayan (miss, sonra tekrar denenir): ${misses}`,
        ``,
        `Bunlar artık hazır: o oyunları ilk görüntüleyen kullanıcı beklemez.`,
        `Ayrıntı: https://www.npmrungame.com/dashboard/sunucu`,
      ].join("\n"),
    });
    await cacheSet(mailedKey(yesterday), 1, STATS_TTL).catch(() => {});
    return true;
  } catch (e: any) {
    console.error("[backfill] ozet mail hata", String(e?.message || e).slice(0, 160));
    return false;
  }
}
