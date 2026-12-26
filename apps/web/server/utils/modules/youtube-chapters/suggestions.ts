/**
 * Otomatik BAŞLIK + AÇIKLAMA önerisi — bölüm üretimiyle aynı transkriptten, tek Gemini çağrısıyla.
 *
 * GÜVENLİK (herkese açık içerik — kanal sahibinin kendi OAuth'u):
 * - Başlık: `#sayı`, oyun adı ve `[ PLATFORM ]` etiketi ASLA değişmez; yalnızca açıklayıcı orta kısım
 *   yenilenir. Üretim sonrası korunan jetonlar hâlâ varsa kabul, yoksa öneri DÜŞER (orijinal korunur).
 * - Açıklama: kullanıcının mevcut metni (linkler, @hesaplar, sabit yazılar) OLDUĞU GİBİ KORUNUR.
 *   Yalnızca bizim işaretli bloklarımız (🎬 giriş · ⏱️ Bölümler · #hashtag) eklenir/güncellenir.
 * - Hiçbiri kendiliğinden yazılmaz; panelde önizlenip onaylanır (başlık her zaman onaylı).
 */
import { askModel, geminiKey, MODELS } from "../../integrations/gemini/gemini";
import { BLOCK_START, type TranscriptSegment } from "./chapters";

export type Suggestions = { title: string | null; description: string | null };

const INTRO_EMOJI = "🎬";
const MAX_TITLE = 100; // YouTube başlık sınırı

const SUG_SCHEMA = {
  type: "object",
  properties: {
    titleMiddle: { type: "string", description: "Başlığın açıklayıcı ORTA kısmı (oyun adı/numara/platform YOK)" },
    intro: { type: "string", description: "1-2 cümle kısa giriş özeti" },
    hashtags: { type: "array", items: { type: "string" }, description: "Anlamlı hashtag'ler (# olmadan)" },
  },
  required: ["titleMiddle", "intro", "hashtags"],
} as const;

/** Playlist başlığından oyun adını çıkarır: "Bayonetta 2 Full Gameplay" → "Bayonetta 2". */
export function gameNameFromPlaylist(playlistTitle: string): string {
  return String(playlistTitle || "")
    .replace(/\b(full\s+)?(gameplay|walkthrough|playthrough|longplay|let'?s\s+play)\b.*$/i, "")
    .replace(/[-–—|:]\s*$/, "")
    .trim();
}

/** Modele verilecek sıkı zaman çizelgesi (ilk ~25 dk yeter: başlık/giriş için konu yakalanır). */
function brief(segments: TranscriptSegment[]): string {
  const segs = (segments || []).filter((s) => s && Number.isFinite(s.s)).sort((a, b) => a.s - b.s);
  const buckets = new Map<number, string>();
  for (const seg of segs) {
    const b = Math.floor(seg.s / 120); // 2 dk kova
    if (b > 18) break; // ~ilk 38 dk ile sınırla (token tasarrufu)
    buckets.set(b, `${buckets.get(b) || ""} ${seg.text || ""}`);
  }
  return [...buckets.keys()]
    .sort((a, b) => a - b)
    .map((b) => `[${b * 2}dk] ${buckets.get(b)!.replace(/\s+/g, " ").trim().slice(0, 400)}`)
    .join("\n");
}

function prompt(tl: string, gameName: string, origTitle: string, lang: "tr" | "en"): string {
  const L = lang === "en" ? "English" : "Türkçe";
  return [
    `Bir oyun videosunun konuşma özeti aşağıda ("[dakika] konuşulanlar").`,
    `Oyun: "${gameName}". Mevcut başlık: "${origTitle}".`,
    `Şunları ${L} dilinde üret:`,
    `1) titleMiddle: Başlığın yalnızca AÇIKLAYICI ORTA kısmı. Oyun adını, "#sayı"yı ve "[ PLATFORM ]" etiketini YAZMA (onları sistem koruyor). Kısa, merak uyandıran, abartısız; başına olaya uygun tek bir emoji koy. 3-7 kelime.`,
    `2) intro: Videoyu 1-2 cümlede özetleyen kısa giriş (açıklamanın en başına gelecek). Emoji'yi sistem ekler.`,
    `3) hashtags: 4-8 anlamlı hashtag (# İŞARETİ OLMADAN, tek kelime/birleşik): oyun adı, tür, platform, "fullgameplay" gibi. Arama/keşfe yarasın.`,
    `Sadece gerçek içeriğe dayan; uydurma.`,
    ``,
    `KONUŞMA ÖZETİ:`,
    tl,
  ].join("\n");
}

/** Başlığı güvenli kur: korunan jetonları (#sayı, oyun adı, [platform]) aynen tut, ortayı yenile. */
export function composeTitle(origTitle: string, gameName: string, titleMiddle: string): string | null {
  const orig = String(origTitle || "").trim();
  const mid = String(titleMiddle || "").replace(/[<>\n]/g, "").trim();
  const game = String(gameName || "").trim();
  if (!orig || !mid || !game) return null;

  // Korunan jetonlar: baştaki "#sayı" ve sondaki "[ ... ]" etiketi.
  const numMatch = orig.match(/^#\d+/);
  const num = numMatch ? numMatch[0] : "";
  const bracketMatch = orig.match(/\[[^\]]*\]\s*$/);
  const bracket = bracketMatch ? bracketMatch[0].trim() : "";

  // Oyun adı orijinal başlıkta (numara sonrası) başta geçmeli — yoksa güvenli değil, öneri yok.
  const afterNum = orig.replace(/^#\d+\s*/, "");
  if (!afterNum.toLowerCase().startsWith(game.toLowerCase())) return null;

  const next = [num, game, mid, bracket].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  if (next.length > MAX_TITLE) return null;

  // Çift güvenlik: korunan jetonlar çıkan başlıkta hâlâ var mı?
  if (num && !next.startsWith(num)) return null;
  if (!next.toLowerCase().includes(game.toLowerCase())) return null;
  if (bracket && !next.includes(bracket)) return null;
  // Gerçekten değişti mi? (aynıysa öneri gösterme)
  if (next === orig) return null;
  return next;
}

/**
 * Bizim sahip olduğumuz ÜST blok: (opsiyonel 🎬 giriş) + "⏱️ Bölümler" + zaman satırları + (opsiyonel #hashtag satırı).
 * Yeniden üretimde bu bölge tek parça bulunup değiştirilir; kullanıcının geri kalan metni korunur.
 */
const OWN_BLOCK_RE = new RegExp(
  `(?:${INTRO_EMOJI} [^\\n]*\\n\\n)?` + // opsiyonel giriş
    `${BLOCK_START}\\n` + // ⏱️ Bölümler
    `(?:\\d{1,2}:\\d{1,2}(?::\\d{1,2})?[^\\n]*\\n?)+` + // zaman damgası satırları
    `(?:\\n#[^\\n]*)?`, // opsiyonel hashtag satırı (bizimki, bloğun hemen ardından)
  "u"
);

/**
 * Açıklamayı güvenli kur: giriş + bölümler + (#hashtag) ÜST blok olarak, kullanıcının metni ALTTA korunarak.
 * Daha önce yazdıysak o bloğu değiştirir; yoksa en başa ekler. Kullanıcının linkleri/@hesapları silinmez.
 */
export function composeDescription(
  origDesc: string,
  chaptersText: string,
  intro: string,
  hashtags: string[]
): string {
  const clean = (s: string) => String(s || "").replace(/[<>]/g, "");
  const introLine = intro ? `${INTRO_EMOJI} ${clean(intro).replace(/\n+/g, " ").trim()}` : "";
  const tags = (hashtags || [])
    .map((h) => String(h || "").replace(/[^\p{L}\p{N}_]/gu, "").trim())
    .filter(Boolean)
    .slice(0, 8)
    .map((h) => `#${h}`)
    .join(" ");

  const block = [introLine, `${BLOCK_START}\n${clean(chaptersText)}`, tags].filter(Boolean).join("\n\n");

  const desc = clean(origDesc);
  // Kullanıcı metni = mevcut açıklamadan BİZİM eski bloğumuzu çıkar (geri kalan aynen kalır).
  const userText = desc.replace(OWN_BLOCK_RE, "").replace(/\n{3,}/g, "\n\n").trim();
  return `${block}${userText ? `\n\n${userText}` : ""}`.replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Tek Gemini çağrısıyla başlık ortası + giriş + hashtag üretir, güvenli biçimde başlık ve açıklamayı kurar.
 * Başarısızlıkta null alanlarla döner (çağıran yoksa göstermez). chaptersText zaten üretilmiş bölümlerdir.
 */
export async function buildSuggestions(
  segments: TranscriptSegment[],
  opts: { gameName: string; origTitle: string; origDesc: string; chaptersText: string; lang?: "tr" | "en" }
): Promise<Suggestions> {
  const lang = opts.lang || "tr";
  if (!geminiKey() || !segments?.length) return { title: null, description: null };
  const tl = brief(segments);
  if (!tl) return { title: null, description: null };

  for (const model of MODELS) {
    try {
      const out = (await askModel(model, prompt(tl, opts.gameName, opts.origTitle, lang), 30_000, SUG_SCHEMA, "low", "other")) as {
        titleMiddle?: string;
        intro?: string;
        hashtags?: string[];
      };
      const title = composeTitle(opts.origTitle, opts.gameName, String(out?.titleMiddle || ""));
      const description = composeDescription(
        opts.origDesc,
        opts.chaptersText,
        String(out?.intro || ""),
        Array.isArray(out?.hashtags) ? out!.hashtags! : []
      );
      return { title, description };
    } catch {
      /* sıradaki modeli dene */
    }
  }
  return { title: null, description: null };
}
