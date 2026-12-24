/**
 * Oyun temposu: oyuncunun ne kadar, hangi günler ve hangi saatlerde oynadığı.
 *
 * Kayıt (sunucu): otomatik oyun takibi her turda (15 dk) platformlardaki toplam süreleri ölçüyor.
 * Önceki ölçümle aradaki fark "o arada oynanan dakika"dır; burada güne, saate ve oturuma dağıtılır.
 * Steam süreyi bazen oyun kapanınca yazar: 3 saatlik oturum tek turda 180 dk olarak gelebilir, bu yüzden
 * fark geriye doğru (bitiş = ölçüm anı) yayılır. Epic / Nintendo masaüstü senkronuyla gelir: saati
 * bilinmediği için yalnızca son oynanan güne yazılır, oturuma ve saat dağılımına girmez.
 *
 * Profil (sunucu ve sayfa): son 8 haftadan haftalık ortalama, gün dağılımı, oturum uzunluğu ve
 * iyimser / kötümser hafta (çeyrekler). Az veri varken Steam'in "son 2 hafta" süresiyle harmanlanır.
 *
 * Saatler Türkiye saatine göre (UTC+3, yaz saati yok). Saf dosya: sunucu ve sayfa kullanır, tt yok.
 */

export const TEMPO_OFFSET_MS = 3 * 3600_000;
export const TEMPO_KEEP_DAYS = 180;
/** İki oynama arasında bu kadar boşluk varsa yeni oturum */
export const SESSION_GAP_MS = 30 * 60_000;
/** Tek ölçümde kabul edilen en uzun oynama (bozuk / sıfırlanan süreye karşı) */
export const MAX_CHUNK_MIN = 16 * 60;
const KEEP_SESSIONS = 80;
const DAY = 86_400_000;
/** Profilin baktığı pencere */
const WINDOW_DAYS = 56;
/** Bu kadar günlük ölçümden sonra yalnızca kendi kaydımız kullanılır */
const TRUST_DAYS = 14;

export type TempoState = {
  v: 1;
  /** İlk ölçüm (ms): kayıt bundan önceki günleri bilmez */
  since: number;
  /** Gün (YYYY-AA-GG, TR) → dakika */
  days: Record<string, number>;
  /** Saat dilimi (TR, 0-23) → toplam dakika */
  hours: number[];
  /** Biten oturumlar: [başlangıç ms, dakika] */
  sessions: [number, number][];
  /** Süren oturum: [başlangıç ms, son oynama ms, dakika] */
  cur: [number, number, number] | null;
  /** Steam "son 2 hafta": [dakika, ölçüm ms] */
  steam2w?: [number, number] | null;
};

/** Bir ölçümde bir oyunda oynanan süre. live: Steam / PSN / Xbox (anlık), değilse masaüstü senkronu */
export type TempoChunk = { end: number; minutes: number; live: boolean };

const local = (ms: number) => new Date(ms + TEMPO_OFFSET_MS);
export const tempoDay = (ms: number) => local(ms).toISOString().slice(0, 10);
export const tempoHour = (ms: number) => local(ms).getUTCHours();
/** Pazartesi 0 … Pazar 6 */
export const tempoWeekday = (ms: number) => (local(ms).getUTCDay() + 6) % 7;
/** TR gününün başlangıcı (ms) */
export const tempoDayStart = (ms: number) => Math.floor((ms + TEMPO_OFFSET_MS) / DAY) * DAY - TEMPO_OFFSET_MS;

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

export function readTempo(raw: unknown): TempoState | null {
  const d = raw as Record<string, any> | null | undefined;
  if (!d || d.v !== 1 || typeof d.days !== "object") return null;
  const hours = Array.from({ length: 24 }, (_, i) => Math.max(0, num(d.hours?.[i])));
  const pair = (x: any): [number, number] | null => (Array.isArray(x) && x.length >= 2 ? [num(x[0]), num(x[1])] : null);
  return {
    v: 1,
    since: num(d.since),
    days: Object.fromEntries(Object.entries(d.days || {}).map(([k, m]) => [k, Math.max(0, num(m))])),
    hours,
    sessions: (Array.isArray(d.sessions) ? d.sessions : []).map(pair).filter((x: any): x is [number, number] => !!x),
    cur: Array.isArray(d.cur) && d.cur.length >= 3 ? [num(d.cur[0]), num(d.cur[1]), num(d.cur[2])] : null,
    steam2w: pair(d.steam2w),
  };
}

const emptyTempo = (now: number): TempoState => ({ v: 1, since: now, days: {}, hours: Array(24).fill(0), sessions: [], cur: null, steam2w: null });

/** [start, end] aralığındaki dakikaları gün ve saat dilimlerine dağıtır */
function spread(s: TempoState, start: number, end: number, minutes: number, withHours: boolean) {
  const span = Math.max(1, end - start);
  let t = start;
  while (t < end) {
    const next = Math.min(end, Math.floor((t + TEMPO_OFFSET_MS) / 3600_000 + 1) * 3600_000 - TEMPO_OFFSET_MS);
    const part = (minutes * (next - t)) / span;
    const day = tempoDay(t);
    s.days[day] = round1((s.days[day] || 0) + part);
    if (withHours) s.hours[tempoHour(t)] = round1((s.hours[tempoHour(t)] || 0) + part);
    t = next;
  }
}

/**
 * Ölçümdeki oynama farklarını tempoya işler. Saf: test edilir.
 * changed false ise yazmaya gerek yok.
 */
export function recordTempo(
  prev: TempoState | null,
  chunks: TempoChunk[],
  now: number,
  steam2wMin?: number | null
): { state: TempoState; changed: boolean } {
  const s: TempoState = prev
    ? { ...prev, days: { ...prev.days }, hours: [...prev.hours], sessions: [...prev.sessions], cur: prev.cur ? [...prev.cur] : null }
    : emptyTempo(now);
  let changed = !prev;

  const live = { start: Infinity, end: 0, minutes: 0 };
  for (const c of chunks) {
    const minutes = Math.min(MAX_CHUNK_MIN, Math.max(0, c.minutes));
    if (minutes < 1) continue;
    changed = true;
    const end = Math.min(now, c.end || now);
    if (!c.live) {
      // Saati bilinmiyor: son oynanan güne
      const day = tempoDay(end);
      s.days[day] = round1((s.days[day] || 0) + minutes);
      continue;
    }
    const start = end - minutes * 60_000;
    spread(s, start, end, minutes, true);
    live.start = Math.min(live.start, start);
    live.end = Math.max(live.end, end);
    live.minutes += minutes;
  }

  if (live.minutes > 0) {
    if (s.cur && live.start <= s.cur[1] + SESSION_GAP_MS) {
      s.cur = [Math.min(s.cur[0], live.start), Math.max(s.cur[1], live.end), round1(s.cur[2] + live.minutes)];
    } else {
      if (s.cur) s.sessions.push([s.cur[0], s.cur[2]]);
      s.cur = [live.start, live.end, round1(live.minutes)];
    }
  } else if (s.cur && now - s.cur[1] > SESSION_GAP_MS) {
    s.sessions.push([s.cur[0], s.cur[2]]);
    s.cur = null;
    changed = true;
  }
  if (s.sessions.length > KEEP_SESSIONS) s.sessions = s.sessions.slice(-KEEP_SESSIONS);

  if (steam2wMin != null && Number.isFinite(steam2wMin)) {
    const v = Math.max(0, Math.round(steam2wMin));
    // Değer aynıysa günde bir tazelenir (her tura yazma olmasın)
    if (!s.steam2w || s.steam2w[0] !== v || now - s.steam2w[1] > DAY) {
      s.steam2w = [v, now];
      changed = true;
    }
  }

  const oldest = tempoDay(now - TEMPO_KEEP_DAYS * DAY);
  for (const k of Object.keys(s.days)) {
    if (k < oldest) {
      delete s.days[k];
      changed = true;
    }
  }
  return { state: s, changed };
}

// ---------------------------------------------------------------- profil

export type TempoSource = "tracked" | "mixed" | "steam" | "default";
/** Hiç ölçüm yokken plan bu tempoyla kurulur (haftada 7 saat) */
export const DEFAULT_WEEKLY_MIN = 7 * 60;

export type TempoProfile = {
  source: TempoSource;
  /** Kaç günlük kendi ölçümümüz var (pencere içinde) */
  trackedDays: number;
  /** Beklenen haftalık oynama (dakika) */
  weeklyMin: number;
  /** Kötümser / iyimser hafta (dakika) */
  weeklyLow: number;
  weeklyHigh: number;
  /** Gün başına beklenen dakika (Pzt…Paz), toplamı weeklyMin */
  weekday: number[];
  /** Haftada ortalama kaç gün oynuyor */
  activeDaysPerWeek: number | null;
  avgSessionMin: number | null;
  sessionsPerWeek: number | null;
  /** En çok oynadığı saat (TR) */
  peakHour: number | null;
  /** Saat dağılımı (oran, toplamı 1) */
  hourShare: number[];
  /** Son 14 gün (eskiden yeniye) */
  recent: { day: string; min: number }[];
  /** Bugün şimdiye kadar */
  todayMin: number;
};

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

/**
 * Tempo profili: yalnızca oyuncunun oynama sürelerinden. Hiç veri yoksa varsayılan tempo (DEFAULT_WEEKLY_MIN),
 * gün dağılımı düz kabul edilir.
 */
export function tempoProfile(t: TempoState | null, now: number): TempoProfile {
  const todayStart = tempoDayStart(now);
  const todayMin = t?.days[tempoDay(now)] || 0;
  // Pencere: dünden geriye, kayıt başlangıcından eski olmayan tam günler
  const firstFull = t ? tempoDayStart(t.since) + (t.since > tempoDayStart(t.since) + 3600_000 ? DAY : 0) : todayStart;
  const windowDays = Math.max(0, Math.min(WINDOW_DAYS, Math.round((todayStart - firstFull) / DAY)));

  const daily: { ms: number; min: number }[] = [];
  for (let i = windowDays; i >= 1; i--) {
    const ms = todayStart - i * DAY;
    daily.push({ ms, min: t?.days[tempoDay(ms + 3600_000)] || 0 });
  }
  const trackedSum = daily.reduce((a, d) => a + d.min, 0);
  const trackedWeekly = windowDays ? (trackedSum / windowDays) * 7 : 0;

  // Gün dağılımı: her gün türünün ortalaması; az veride düz dağılımla karıştırılır
  const wdSum = Array(7).fill(0);
  const wdCnt = Array(7).fill(0);
  for (const d of daily) {
    const w = tempoWeekday(d.ms + 3600_000);
    wdSum[w] += d.min;
    wdCnt[w] += 1;
  }
  const wdAvg = wdSum.map((s, i) => (wdCnt[i] ? s / wdCnt[i] : 0));
  const wdTotal = wdAvg.reduce((a, b) => a + b, 0);
  const trust = Math.min(1, windowDays / TRUST_DAYS);
  const share = wdAvg.map((v) => (wdTotal > 0 ? trust * (v / wdTotal) + (1 - trust) / 7 : 1 / 7));

  const steam = t?.steam2w && now - t.steam2w[1] < 4 * DAY ? t.steam2w[0] / 2 : null;
  let source: TempoSource = "default";
  let weekly = 0;
  if (windowDays >= TRUST_DAYS) {
    source = "tracked";
    weekly = trackedWeekly;
  } else if (steam != null && windowDays > 0) {
    source = "mixed";
    weekly = trust * trackedWeekly + (1 - trust) * steam;
  } else if (steam != null) {
    source = "steam";
    weekly = steam;
  } else if (windowDays >= 3) {
    source = "tracked";
    weekly = trackedWeekly;
  }
  if (weekly <= 0) {
    source = "default";
    weekly = DEFAULT_WEEKLY_MIN;
  }

  // Haftalık oynama çeyrekleri (7 günlük bloklar, yeniden eskiye)
  const blocks: number[] = [];
  for (let end = daily.length; end - 7 >= 0; end -= 7) blocks.push(daily.slice(end - 7, end).reduce((a, d) => a + d.min, 0));
  let low = weekly * 0.7;
  let high = weekly * 1.3;
  if (source !== "default" && blocks.length >= 3 && trackedWeekly > 0) {
    const sorted = [...blocks].sort((a, b) => a - b);
    const scale = weekly / trackedWeekly;
    low = Math.min(weekly, quantile(sorted, 0.25) * scale);
    high = Math.max(weekly, quantile(sorted, 0.75) * scale);
  }
  // Hiç oynanmayan haftalar kötümser tahmini sıfıra indirmesin
  low = Math.max(low, weekly * 0.4);

  const active = daily.filter((d) => d.min >= 10).length;
  const sessions = [...(t?.sessions || []), ...(t?.cur ? [[t.cur[0], t.cur[2]] as [number, number]] : [])].filter(
    ([at, m]) => m >= 5 && now - at <= WINDOW_DAYS * DAY
  );
  const sessionDays = Math.max(1, Math.min(WINDOW_DAYS, t ? (now - t.since) / DAY : 1));
  const hoursTotal = (t?.hours || []).reduce((a, b) => a + b, 0);
  const peak = hoursTotal >= 60 ? (t!.hours.indexOf(Math.max(...t!.hours)) as number) : null;

  return {
    source,
    trackedDays: windowDays,
    weeklyMin: Math.round(weekly),
    weeklyLow: Math.round(low),
    weeklyHigh: Math.round(high),
    weekday: share.map((s) => Math.round(s * weekly * 10) / 10),
    activeDaysPerWeek: windowDays >= 7 ? round1((active / windowDays) * 7) : null,
    avgSessionMin: sessions.length >= 3 ? Math.round(sessions.reduce((a, s) => a + s[1], 0) / sessions.length) : null,
    sessionsPerWeek: sessions.length >= 3 ? round1((sessions.length / sessionDays) * 7) : null,
    peakHour: peak,
    hourShare: (t?.hours || Array(24).fill(0)).map((h) => (hoursTotal ? h / hoursTotal : 0)),
    recent: Array.from({ length: 14 }, (_, i) => {
      const ms = todayStart - (13 - i) * DAY;
      const day = tempoDay(ms + 3600_000);
      return { day, min: Math.round(t?.days[day] || 0) };
    }),
    todayMin: Math.round(todayMin),
  };
}
