/**
 * ASR fallback — YouTube'da indirilebilir altyazı yoksa devreye girer.
 *
 * Akış: videonun SESİNİ indir (yt-dlp, düşük bitrate) → ffmpeg ile ~15 dk'lık dilimlere böl →
 * her dilimi Gemini'ye dinletip zaman damgalı Türkçe transkript al → dilim ofsetiyle birleştir.
 * Geçici ses dosyaları iş biter bitmez (finally) SİLİNİR; diskte kalıcı veri bırakmaz.
 *
 * AĞIR ve YAVAŞ iş (2-3 sa video ≈ birkaç dk): sadece arka planda (cron/worker) çağrılmalı,
 * istek-anında (sync) DEĞİL. Kota (429/503) gelirse AsrQuotaError fırlatır → çağıran işi
 * "kuyrukta" bırakıp sonra tekrar dener (günlük limit sıfırlanınca devam).
 *
 * SUNUCU GEREKSİNİMİ: yt-dlp + ffmpeg (Docker imajında). Bayrak: YOUTUBE_ASR=1 (varsayılan kapalı).
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { TranscriptSegment } from "./chapters";

const run = promisify(execFile);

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

const CHUNK_SEC = 900; // 15 dk'lık dilimler — inline boyut sınırına (≈20 MB) güvenli kalır
const asrModel = () => String(process.env.GEMINI_ASR_MODEL || "gemini-3.5-flash-lite").trim();

/** Sadece sesi düşük bitrate mp3 olarak indirir (küçük dosya → hızlı + ucuz). yt-dlp + ffmpeg şart. */
async function downloadAudio(videoId: string, dir: string): Promise<string> {
  await run(
    "yt-dlp",
    [
      "-f", "bestaudio/best",
      "-x", "--audio-format", "mp3", "--audio-quality", "7", // ~64-96 kbps
      "--no-playlist", "--no-progress", "--quiet", "--no-warnings",
      "-o", join(dir, "audio.%(ext)s"),
      `https://www.youtube.com/watch?v=${videoId}`,
    ],
    { timeout: 12 * 60_000, maxBuffer: 4 << 20 }
  );
  return join(dir, "audio.mp3");
}

/** Sesi CHUNK_SEC'lik dilimlere böler (yeniden kodlamadan, hızlı). */
async function splitAudio(file: string, dir: string): Promise<string[]> {
  await run(
    "ffmpeg",
    [
      "-hide_banner", "-loglevel", "error",
      "-i", file,
      "-f", "segment", "-segment_time", String(CHUNK_SEC), "-c", "copy",
      join(dir, "chunk_%03d.mp3"),
    ],
    { timeout: 5 * 60_000, maxBuffer: 4 << 20 }
  );
  const files = (await readdir(dir)).filter((f) => /^chunk_\d+\.mp3$/.test(f)).sort();
  return files.length ? files.map((f) => join(dir, f)) : [file];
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
  "Bu bir oyun videosunun ses kaydı. İçindeki KONUŞMAYI Türkçe olarak, yaklaşık her 10-20 saniyede bir " +
  "segment olacak şekilde zaman damgalı yaz. t = segmentin bu ses parçasının BAŞINDAN itibaren başlangıç " +
  "saniyesi (tam sayı). Sadece gerçek konuşmayı yaz; müzik/gürültü/sessizlik için segment açma. " +
  'Yanıtı JSON ver: {"segments":[{"t":0,"text":"..."}]}';

/** Tek ses dilimini Gemini'ye dinletip segmentlere çevirir (ofset = dilimin videodaki başlangıcı). */
async function transcribeChunk(file: string, offsetSec: number): Promise<TranscriptSegment[]> {
  const b64 = (await readFile(file)).toString("base64");
  let res: { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  try {
    res = await $fetch(`https://generativelanguage.googleapis.com/v1beta/models/${asrModel()}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": String(process.env.GEMINI_API_KEY || ""), "Content-Type": "application/json" },
      body: {
        contents: [{ parts: [{ inline_data: { mime_type: "audio/mp3", data: b64 } }, { text: ASR_PROMPT }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: SEG_SCHEMA, temperature: 0 },
      },
      timeout: 5 * 60_000,
      retry: 0,
    });
  } catch (e: any) {
    const status = Number(e?.status || e?.statusCode || e?.response?.status || 0);
    if (status === 429 || status === 503) throw new AsrQuotaError();
    console.error("[yt-asr] gemini hata", {
      status,
      msg: String(e?.message || e).slice(0, 160),
      body: JSON.stringify(e?.data || e?.response?._data || "").slice(0, 400),
    });
    throw e;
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
    .map((x) => ({ s: Math.max(0, Math.round(Number(x.t))) + offsetSec, text: String(x.text).trim() }));
}

/**
 * Uçtan uca ASR transkripti. Başarısızlıkta boş döner; kota'da AsrQuotaError fırlatır.
 * Geçici ses dosyaları her durumda silinir.
 */
export async function asrTranscript(videoId: string): Promise<TranscriptSegment[]> {
  if (!asrEnabled()) return [];
  const dir = await mkdtemp(join(tmpdir(), "ytasr-"));
  const t0 = Date.now();
  try {
    console.log("[yt-asr] indiriliyor", videoId);
    const audio = await downloadAudio(videoId, dir);
    const chunks = await splitAudio(audio, dir);
    console.log("[yt-asr] dilimlendi", { videoId, dilim: chunks.length, sn: Math.round((Date.now() - t0) / 1000) });
    const all: TranscriptSegment[] = [];
    for (let i = 0; i < chunks.length; i++) {
      try {
        const segs = await transcribeChunk(chunks[i]!, i * CHUNK_SEC);
        all.push(...segs);
        console.log("[yt-asr] dilim ok", { videoId, dilim: `${i + 1}/${chunks.length}`, seg: segs.length });
      } catch (e) {
        // Kota → tüm işi kuyruğa geri bırak; diğer hatada o dilimi atla, kalanla devam et.
        if (e instanceof AsrQuotaError) throw e;
        console.error("[yt-asr] dilim atlandi", { videoId, dilim: `${i + 1}/${chunks.length}` });
      }
    }
    all.sort((a, b) => a.s - b.s);
    console.log("[yt-asr] tamam", { videoId, seg: all.length, sn: Math.round((Date.now() - t0) / 1000) });
    return all;
  } catch (e: any) {
    console.error("[yt-asr] basarisiz", {
      videoId,
      sn: Math.round((Date.now() - t0) / 1000),
      msg: String(e?.message || e).slice(0, 160),
      stderr: String(e?.stderr || "").slice(-300),
    });
    throw e;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
