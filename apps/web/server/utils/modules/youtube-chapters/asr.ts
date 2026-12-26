/**
 * ASR fallback — YouTube'da indirilebilir altyazı yoksa devreye girer.
 *
 * Akış: videoyu İNDİRMEDEN, Gemini'ye doğrudan YouTube URL'ini verir (fileData.fileUri) ve
 * videoMetadata.startOffset/endOffset ile ~15 dk'lık pencereler hâlinde işletir; her pencereden
 * zaman damgalı Türkçe transkript alır. Zaman damgaları videonun BAŞINDAN itibaren MUTLAK saniyedir;
 * Gemini endOffset'i gevşek yorumlayıp pencereyi aşabildiği için her pencerenin çıktısı
 * [start, start+PENCERE) aralığına filtrelenir → çakışma/boşluk olmaz.
 *
 * Neden indirme yok: yt-dlp ile ses indirme YouTube'un imza (nsig) kısıtı yüzünden 403 veriyor ya da
 * gerçek-zamanın ~2 katına kısılıyordu (2-3 sa video = ~70 dk). Gemini URL'i doğrudan işleyince
 * indirme/ffmpeg/403 tamamen ortadan kalkar. Toplam süre yalnızca yt-dlp metadata'sından (indirmesiz,
 * kısıtlanmaz) alınır.
 *
 * AĞIR iş (2-3 sa video ≈ birkaç dk, pencere başına ~15-25 sn): sadece arka planda (cron/worker)
 * çağrılmalı, istek-anında (sync) DEĞİL. Kota (429/503) gelirse AsrQuotaError fırlatır → çağıran işi
 * "kuyrukta" bırakıp sonra tekrar dener (günlük limit sıfırlanınca devam).
 *
 * SUNUCU GEREKSİNİMİ: yt-dlp (yalnızca süre için). Bayrak: YOUTUBE_ASR=1 (varsayılan kapalı) + GEMINI_API_KEY.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { TranscriptSegment } from "./chapters";

const run = promisify(execFile);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * ASR ilerleme durumu — kuyruktaki işin "çözümleme kartı" için. Her aşamada çağrılır; motor bunu
 * job dokümanına yazar, panel poll edip canlı gösterir.
 * - hazirlik: süre hesaplanıyor · cozumleme: ses pencereler hâlinde çözülüyor · bolumleme: bölümler oluşuyor
 */
export type AsrProgress = {
  stage: "hazirlik" | "cozumleme" | "bolumleme";
  window: number; // tamamlanan pencere sayısı
  windows: number; // toplam pencere
  pct: number; // 0–100
  startedAt: string; // ISO — kartın geçen süreyi göstermesi için
  etaSec: number | null; // tahmini kalan saniye (bilinmiyorsa null)
  segs: number; // o ana dek toplanan segment sayısı
};

/** Kota/yoğunluk (429/503) — iş error değil, "sonra tekrar dene" demektir. */
export class AsrQuotaError extends Error {
  constructor(message = "asr_quota") {
    super(message);
    this.name = "AsrQuotaError";
  }
}

/** ASR yalnızca bayrak açık ve Gemini anahtarı varken çalışır. */
export function asrEnabled(): boolean {
  return process.env.YOUTUBE_ASR === "1" && !!String(process.env.GEMINI_API_KEY || "").trim();
}

const WINDOW_SEC = 900; // 15 dk'lık pencereler
const MAX_WINDOWS = 24; // süre bilinmezse güvenlik tavanı (~6 saat)
const RL_RETRIES = 5; // 429 (dakikalık hız limiti) için yeniden deneme sayısı
const RL_WAIT_MS = 30_000; // her denemede bekleme (dakikalık kova resetlenince geçer)
const asrModel = () => String(process.env.GEMINI_ASR_MODEL || "gemini-3.5-flash-lite").trim();

/** Videonun toplam süresini yt-dlp metadata'sından alır (indirmesiz; nsig/403 kısıtına girmez). */
async function fetchDuration(videoId: string): Promise<number> {
  try {
    const { stdout } = await run(
      "yt-dlp",
      ["--skip-download", "--no-warnings", "--no-playlist", "--print", "duration", `https://www.youtube.com/watch?v=${videoId}`],
      { timeout: 60_000, maxBuffer: 1 << 20 }
    );
    const d = parseInt(String(stdout).trim(), 10);
    return Number.isFinite(d) && d > 0 ? d : 0;
  } catch {
    return 0;
  }
}

const SEG_SCHEMA = {
  type: "object",
  properties: {
    segments: {
      type: "array",
      items: {
        type: "object",
        properties: { t: { type: "number" }, text: { type: "string" } },
        required: ["t", "text"],
      },
    },
  },
  required: ["segments"],
};

const ASR_PROMPT =
  "Bu bir oyun videosu. İçindeki KONUŞMAYI Türkçe olarak, yaklaşık her 10-20 saniyede bir segment " +
  "olacak şekilde zaman damgalı yaz. t = segmentin VİDEONUN BAŞINDAN itibaren başlangıç saniyesi " +
  "(tam sayı). Sadece gerçek konuşmayı yaz; müzik/gürültü/sessizlik için segment açma. " +
  'Yanıtı JSON ver: {"segments":[{"t":0,"text":"..."}]}';

/**
 * Tek pencereyi (startSec–endSec) Gemini'ye doğrudan YouTube URL'iyle işletir.
 * Dönen zaman damgaları MUTLAK (video başından). Çağıran [start,end) aralığına filtreler.
 */
async function transcribeWindow(videoId: string, startSec: number, endSec: number): Promise<TranscriptSegment[]> {
  const body = {
    contents: [
      {
        parts: [
          {
            fileData: { fileUri: `https://www.youtube.com/watch?v=${videoId}` },
            videoMetadata: { startOffset: `${startSec}s`, endOffset: `${endSec}s` },
          },
          { text: ASR_PROMPT },
        ],
      },
    ],
    // mediaResolution=LOW: transkript sesten yapılır, video karelerinin çözünürlüğü önemsiz;
    // bu, pencere başına token'ı büyük ölçüde düşürüp dakikalık (TPM) hız limitini rahatlatır.
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: SEG_SCHEMA,
      temperature: 0,
      mediaResolution: "MEDIA_RESOLUTION_LOW",
    },
  };

  let res: { candidates?: { content?: { parts?: { text?: string }[] } }[] } | undefined;
  // 429/503 = dakikalık hız limiti; kova resetlenince geçer → bekle ve tekrar dene.
  for (let attempt = 0; ; attempt++) {
    try {
      res = await $fetch(`https://generativelanguage.googleapis.com/v1beta/models/${asrModel()}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": String(process.env.GEMINI_API_KEY || ""), "Content-Type": "application/json" },
        body,
        timeout: 5 * 60_000,
        retry: 0,
      });
      break;
    } catch (e: any) {
      const status = Number(e?.status || e?.statusCode || e?.response?.status || 0);
      if (status === 429 || status === 503) {
        if (attempt < RL_RETRIES) {
          console.warn("[yt-asr] hiz limiti, bekleniyor", { pencere: `${startSec}-${endSec}`, deneme: attempt + 1, bekleSn: RL_WAIT_MS / 1000 });
          await sleep(RL_WAIT_MS);
          continue;
        }
        throw new AsrQuotaError();
      }
      console.error("[yt-asr] gemini hata", {
        status,
        pencere: `${startSec}-${endSec}`,
        msg: String(e?.message || e).slice(0, 160),
        body: JSON.stringify(e?.data || e?.response?._data || "").slice(0, 400),
      });
      throw e;
    }
  }
  const text = (res?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  let parsed: { segments?: { t?: unknown; text?: unknown }[] };
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  return (parsed?.segments || [])
    .filter((x) => x && Number.isFinite(Number(x.t)) && String(x.text || "").trim())
    .map((x) => ({ s: Math.max(0, Math.round(Number(x.t))), text: String(x.text).trim() }));
}

/**
 * Uçtan uca ASR transkripti. Videoyu indirmeden Gemini'ye pencereler hâlinde işletir.
 * Başarısızlıkta boş döner; kota'da AsrQuotaError fırlatır.
 */
export async function asrTranscript(
  videoId: string,
  onProgress?: (p: AsrProgress) => void | Promise<void>
): Promise<TranscriptSegment[]> {
  if (!asrEnabled()) return [];
  const t0 = Date.now();
  const startedAt = new Date(t0).toISOString();
  console.log("[yt-asr] basliyor", videoId);
  await onProgress?.({ stage: "hazirlik", window: 0, windows: 0, pct: 3, startedAt, etaSec: null, segs: 0 });

  const dur = await fetchDuration(videoId);
  const windows = dur > 0 ? Math.min(MAX_WINDOWS, Math.ceil(dur / WINDOW_SEC)) : MAX_WINDOWS;
  console.log("[yt-asr] sure", { videoId, sn: dur, pencere: windows });
  await onProgress?.({ stage: "cozumleme", window: 0, windows, pct: 5, startedAt, etaSec: null, segs: 0 });

  const all: TranscriptSegment[] = [];
  for (let i = 0; i < windows; i++) {
    const start = i * WINDOW_SEC;
    if (dur > 0 && start >= dur) break;
    const end = dur > 0 ? Math.min(dur, start + WINDOW_SEC) : start + WINDOW_SEC;
    try {
      const segs = await transcribeWindow(videoId, start, end);
      // Gemini endOffset'i aşabilir → yalnızca bu pencereye düşenleri al (çakışma/tekrar önlenir).
      const inWin = segs.filter((s) => s.s >= start && s.s < end);
      all.push(...inWin);
      console.log("[yt-asr] pencere ok", { videoId, pencere: `${i + 1}/${windows}`, seg: inWin.length });
      // İlerleme: pencereler %5–95 aralığına yayılır; ETA = (geçen/biten)×(kalan).
      const done = i + 1;
      const elapsed = (Date.now() - t0) / 1000;
      const etaSec = done > 0 ? Math.max(0, Math.round((elapsed / done) * (windows - done))) : null;
      const pct = Math.min(95, 5 + Math.round((done / windows) * 90));
      await onProgress?.({ stage: "cozumleme", window: done, windows, pct, startedAt, etaSec, segs: all.length });
      // Süre bilinmiyorsa: boş pencere = video bitti say.
      if (dur <= 0 && !inWin.length) break;
    } catch (e) {
      if (e instanceof AsrQuotaError) throw e; // tüm işi kuyruğa geri bırak
      console.error("[yt-asr] pencere atlandi", { videoId, pencere: `${i + 1}/${windows}` });
    }
  }

  all.sort((a, b) => a.s - b.s);
  await onProgress?.({ stage: "bolumleme", window: windows, windows, pct: 97, startedAt, etaSec: 0, segs: all.length });
  console.log("[yt-asr] tamam", { videoId, seg: all.length, sn: Math.round((Date.now() - t0) / 1000) });
  return all;
}
