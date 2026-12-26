/**
 * YouTube bölüm (chapter) üretimi — docs/Hltb.md benzeri izinli, kendi kanalımız için.
 *
 * Transkript segmentlerinden (zaman damgalı konuşma) videonun bölüm başlıklarını üretir.
 * Analizi Gemini yapar; zaman damgası ham segmentlere oturtulur (tam isabet).
 * Kurallar (YouTube): ilk bölüm 0:00, en az 3 bölüm, aralar >= 10 sn, artan sıra.
 */
import { askModel, geminiKey, MODELS } from "../../integrations/gemini/gemini";

/** Ham altyazı segmenti: s = başlangıç saniyesi, text = o anki konuşma. */
export type TranscriptSegment = { s: number; text: string };

/** Üretilen bölüm. */
export type Chapter = { t: number; title: string };

export type BuildChaptersOpts = {
  /** Video toplam süresi (sn) — son bölüm için üst sınır. */
  durationSec?: number;
  /** Hedef bölüm sayısı (yaklaşık). Model buna yakın üretir. */
  target?: number;
  /** Uygun yerlere emoji eklensin mi. */
  emoji?: boolean;
  /** Dil: başlıklar bu dilde. tr | en. */
  lang?: "tr" | "en";
};

const WINDOW_SEC = 60; // özet penceresi
const MIN_GAP_SEC = 10; // YouTube kuralı
const MIN_CHAPTERS = 3;
const MAX_CHAPTERS = 100; // kesin güvenlik tavanı: model saçmalayıp yüzlerce bölüm döndürse bile

/** Segmentleri pencerelere toplayıp modele verilecek sıkı zaman çizelgesini kurar. */
function timeline(segments: TranscriptSegment[], windowSec = WINDOW_SEC): string {
  const buckets = new Map<number, string>();
  for (const seg of segments) {
    if (!seg || !Number.isFinite(seg.s)) continue;
    const b = Math.floor(seg.s / windowSec);
    buckets.set(b, `${buckets.get(b) || ""} ${seg.text || ""}`);
  }
  return [...buckets.keys()]
    .sort((a, b) => a - b)
    .map((b) => `[${b * windowSec}] ${buckets.get(b)!.replace(/\s+/g, " ").trim().slice(0, 600)}`)
    .join("\n");
}

const fmt = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(ss)}` : `${m}:${pad(ss)}`;
};

const CHAPTERS_SCHEMA = {
  type: "object",
  properties: {
    chapters: {
      type: "array",
      items: {
        type: "object",
        properties: {
          t: { type: "number", description: "Bölüm başlangıcı, saniye" },
          title: { type: "string", description: "Kısa, açıklayıcı başlık" },
        },
        required: ["t", "title"],
      },
    },
  },
  required: ["chapters"],
} as const;

function prompt(tl: string, opts: BuildChaptersOpts): string {
  const lang = opts.lang === "en" ? "English" : "Türkçe";
  const target = opts.target || 15;
  const emoji = opts.emoji
    ? "Her başlığın BAŞINA o bölümdeki olaya/konuya uyan tek bir emoji koy (örn. başlangıç 🎮, boss ⚔️, keşif 🗺️, mağara ⛏️, su/ada 🌊, final 🏆). Emojiler çeşitli olsun, aynısını art arda tekrarlama; her başlıkta tam 1 emoji, başlıktan sonra bir boşluk."
    : "Emoji kullanma.";
  return [
    `Aşağıda bir oyun videosunun zaman çizelgesi var. Her satır "[saniye] o an konuşulanlar" biçiminde.`,
    `Bu videoya YouTube bölümleri (chapters) üret. Konu/olay değişimlerini yakala: yeni görev, boss/çatışma, önemli olay, bölge değişimi, mizahi an.`,
    `Kurallar:`,
    `- EN FAZLA ${target} bölüm üret; bu sayıyı KESİNLİKLE aşma. Az olabilir ama fazla olamaz. Sadece gerçekten önemli dönüm noktalarını seç; ufak anlar için bölüm açma.`,
    `- İlk bölüm t=0 olmalı.`,
    `- Başlıklar ${lang} dilinde, kısa (2-6 kelime), tıklanası ama abartısız, spoiler'ı aşırıya kaçırma.`,
    `- t değeri ilgili olayın BAŞLADIĞI saniye olsun; verilen satırların saniyelerinden birine denk getir.`,
    `- ${emoji}`,
    `- Dolgu/boş an için bölüm açma; gerçek konu değişimlerinde aç.`,
    ``,
    `ZAMAN ÇİZELGESİ:`,
    tl,
  ].join("\n");
}

/** En yakın segment saniyesine oturt (model saniyeyi kaydırmışsa düzelt). */
function snap(t: number, segS: number[]): number {
  if (!segS.length) return Math.max(0, Math.round(t));
  let best = segS[0]!;
  let bestD = Math.abs(segS[0]! - t);
  for (const s of segS) {
    const d = Math.abs(s - t);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/** Ham bölümleri YouTube kurallarına uydur: 0'dan başla, sırala, tekille, min aralık. */
function normalize(raw: Chapter[], durationSec?: number): Chapter[] {
  const seen = new Set<number>();
  let list = raw
    .filter((c) => c && Number.isFinite(c.t) && c.title && c.title.trim())
    .map((c) => ({ t: Math.max(0, Math.floor(c.t)), title: c.title.trim().replace(/\s+/g, " ").slice(0, 100) }))
    .sort((a, b) => a.t - b.t)
    .filter((c) => {
      if (durationSec && c.t > durationSec - 5) return false;
      if (seen.has(c.t)) return false;
      seen.add(c.t);
      return true;
    });
  // min aralık uygula
  const out: Chapter[] = [];
  for (const c of list) {
    if (!out.length) out.push(c);
    else if (c.t - out[out.length - 1]!.t >= MIN_GAP_SEC) out.push(c);
  }
  // ilk bölüm 0 olmalı
  if (out.length && out[0]!.t !== 0) out[0] = { t: 0, title: out[0]!.title };
  if (!out.length || out[0]!.t !== 0) out.unshift({ t: 0, title: "Başlangıç" });
  return out;
}

/**
 * Bölüm sayısı tavanı aşarsa eşit zaman aralığına göre seyreltir (model fazla üretse bile garanti).
 * 0:00 her zaman kalır; kalanlar video boyunca mümkün olduğunca eşit dağıtılır.
 */
function capCount(list: Chapter[], max: number, durationSec?: number): Chapter[] {
  if (list.length <= max) return list;
  const total = durationSec || (list[list.length - 1]?.t || 0) + 1;
  const minGap = total / max; // en az bu kadar aralıkla tut → ~max bölüm
  const out: Chapter[] = [];
  for (const c of list) {
    if (!out.length || c.t - out[out.length - 1]!.t >= minGap) out.push(c);
  }
  // hâlâ fazlaysa (nadiren) eşit örnekle
  if (out.length > max) {
    const step = out.length / max;
    const sampled: Chapter[] = [];
    for (let i = 0; i < max; i++) sampled.push(out[Math.floor(i * step)]!);
    return sampled;
  }
  return out;
}

/**
 * Transkript segmentlerinden bölümleri üretir. Gemini yoksa / hata olursa boş döner (çağıran karar verir).
 */
export async function buildChapters(segments: TranscriptSegment[], opts: BuildChaptersOpts = {}): Promise<Chapter[]> {
  const segs = (segments || []).filter((s) => s && Number.isFinite(s.s)).sort((a, b) => a.s - b.s);
  if (segs.length < 3 || !geminiKey()) return [];
  const tl = timeline(segs);
  const segS = segs.map((s) => Math.floor(s.s));
  const max = Math.min(MAX_CHAPTERS, Math.max(MIN_CHAPTERS, opts.target || MAX_CHAPTERS));
  for (const model of MODELS) {
    try {
      const out = (await askModel(model, prompt(tl, opts), 30_000, CHAPTERS_SCHEMA, "low", "other")) as {
        chapters?: Chapter[];
      };
      const raw = (out?.chapters || []).map((c) => ({ t: snap(Number(c.t), segS), title: String(c.title || "") }));
      const norm = capCount(normalize(raw, opts.durationSec), max, opts.durationSec);
      if (norm.length >= MIN_CHAPTERS) return norm;
    } catch {
      /* sıradaki modeli dene */
    }
  }
  return [];
}

/** Bölümleri açıklamaya girecek metne çevirir ("0:00 Başlık"). YouTube açıklamada < > yasak. */
export function formatChapters(chapters: Chapter[]): string {
  return chapters.map((c) => `${fmt(c.t)} ${c.title.replace(/[<>]/g, "").trim()}`).join("\n");
}

export const BLOCK_START = "⏱️ Bölümler";
/**
 * Daha önce yazdığımız bloğu bulur: "⏱️ Bölümler" başlığı + ardından gelen ardışık "m:ss …" satırları.
 * YouTube açıklamada <,> karakterlerine izin vermediği için gizli HTML işaretleri KULLANAMAYIZ.
 */
const BLOCK_RE = /⏱️ Bölümler\n(?:\d{1,2}:\d{1,2}(?::\d{1,2})?[^\n]*\n?)+/;

/**
 * Bölüm bloğunu açıklamaya işler. Daha önce bu araç bir blok yazdıysa onu değiştirir,
 * yoksa açıklamanın başına ekler. Kullanıcının kendi metnine dokunmaz.
 */
export function mergeIntoDescription(description: string, chaptersText: string): string {
  const block = `${BLOCK_START}\n${chaptersText}`;
  const desc = (description || "").replace(/[<>]/g, "");
  if (BLOCK_RE.test(desc)) {
    return desc.replace(BLOCK_RE, `${block}\n`).replace(/\n{3,}/g, "\n\n").trim();
  }
  // YouTube bölümleri açıklamanın HERHANGİ bir yerinde 0:00 ile başlayabilir; en başa koyuyoruz
  return `${block}\n\n${desc}`.trim();
}
