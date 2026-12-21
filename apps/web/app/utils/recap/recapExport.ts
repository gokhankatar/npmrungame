/**
 * Yıl özeti videosunu MP4 (H.264 + AAC) olarak üretir; Instagram, WhatsApp ve X yalnızca bunu sorunsuz alır.
 *
 * 1) WebCodecs (Chrome, Edge, masaüstü uygulaması, yeni Safari): ses OfflineAudioContext'te önceden üretilir,
 *    kareler tek tek çizilip kodlanır. Gerçek zamandan hızlıdır; sabit 30 fps, "faststart" MP4 çıkar.
 * 2) Olmazsa MediaRecorder ile gerçek zamanlı kayıt; yalnızca tarayıcı MP4 kaydedebiliyorsa.
 * İkisi de yoksa hata: WebM üretilmez, çünkü paylaşım sitelerinin çoğu kabul etmiyor.
 */
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { ArrayBufferTarget as WebmTarget, Muxer as WebmMuxer } from "webm-muxer";
import type { MusicFn } from "~/utils/recap/recapTrack";

export const RECAP_FPS = 30;
const SAMPLE_RATE = 48_000;
const AUDIO_CODEC = "mp4a.40.2";
const VIDEO_CODECS = ["avc1.640028", "avc1.4d0028", "avc1.42e028"];
const WEBM_CODECS = ["vp09.00.40.08", "vp8"];

/** mp4: H.264 + AAC (paylaşım için). webm: VP9 + Opus (daha küçük, web / Discord) */
export type ExportContainer = "mp4" | "webm";

export type ExportStage = "audio" | "frames" | "pack";
export type ExportOptions = {
  width: number;
  height: number;
  duration: number;
  /** t saniyesini çizer, kodlanacak tuvali döner */
  render: (t: number) => HTMLCanvasElement;
  onProgress: (stage: ExportStage, pct: number) => void;
  signal: AbortSignal;
  container?: ExportContainer;
  /** Videonun müziği (parça ya da üretilen) */
  music: MusicFn;
};

export class ExportUnsupported extends Error {}
const abortError = () => new DOMException("İptal edildi", "AbortError");
const pause = () => new Promise((r) => setTimeout(r, 0));

async function pickVideoConfig(width: number, height: number, container: ExportContainer): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined") return null;
  // ~8 Mbit/sn 1080p'de; küçük çözünürlükte orantılı
  // VP9 aynı görüntüyü daha az veriyle verir: WebM %60 bit hızıyla daha küçük çıkar
  const bitrate = Math.round(8_000_000 * (container === "webm" ? 0.6 : 1) * Math.min(1, (width * height) / (1920 * 1080)) ** 0.8);
  for (const codec of container === "webm" ? WEBM_CODECS : VIDEO_CODECS) {
    const cfg: VideoEncoderConfig = { codec, width, height, bitrate, framerate: RECAP_FPS, ...(container === "mp4" ? { avc: { format: "avc" as const } } : {}) };
    try {
      if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg;
    } catch {
      /* sıradaki */
    }
  }
  return null;
}

async function pickAudioConfig(container: ExportContainer): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === "undefined") return null;
  const cfg: AudioEncoderConfig = { codec: container === "webm" ? "opus" : AUDIO_CODEC, sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 160_000 };
  try {
    return (await AudioEncoder.isConfigSupported(cfg)).supported ? cfg : null;
  } catch {
    return null;
  }
}

/** Müziği gerçek zamanı beklemeden üretir */
async function renderMusic(duration: number, music: MusicFn) {
  const off = new OfflineAudioContext(2, Math.ceil(SAMPLE_RATE * duration), SAMPLE_RATE);
  music(off, [off.destination], 0, 0);
  return off.startRendering();
}

/** Kare kare: WebCodecs + mp4-muxer / webm-muxer */
export async function exportVideo(o: ExportOptions): Promise<Blob> {
  const container = o.container || "mp4";
  const [vcfg, acfg] = await Promise.all([pickVideoConfig(o.width, o.height, container), pickAudioConfig(container)]);
  if (!vcfg || !acfg) throw new ExportUnsupported();

  let addVideo: (c: EncodedVideoChunk, m?: EncodedVideoChunkMetadata) => void;
  let addAudio: (c: EncodedAudioChunk, m?: EncodedAudioChunkMetadata) => void;
  let finish: () => Blob;
  if (container === "webm") {
    const target = new WebmTarget();
    const muxer = new WebmMuxer({
      target,
      video: { codec: vcfg.codec.startsWith("vp09") ? "V_VP9" : "V_VP8", width: o.width, height: o.height, frameRate: RECAP_FPS },
      audio: { codec: "A_OPUS", numberOfChannels: 2, sampleRate: SAMPLE_RATE },
      firstTimestampBehavior: "offset",
    });
    addVideo = (c, m) => muxer.addVideoChunk(c, m);
    addAudio = (c, m) => muxer.addAudioChunk(c, m);
    finish = () => (muxer.finalize(), new Blob([target.buffer], { type: "video/webm" }));
  } else {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: "avc", width: o.width, height: o.height, frameRate: RECAP_FPS },
      audio: { codec: "aac", numberOfChannels: 2, sampleRate: SAMPLE_RATE },
      fastStart: "in-memory",
      firstTimestampBehavior: "offset",
    });
    addVideo = (c, m) => muxer.addVideoChunk(c, m);
    addAudio = (c, m) => muxer.addAudioChunk(c, m);
    finish = () => (muxer.finalize(), new Blob([target.buffer], { type: "video/mp4" }));
  }
  // Çizilen tuval istenen boyutta değilse (ör. 720p) küçültülür
  let resize: HTMLCanvasElement | null = null;
  const sized = (c: HTMLCanvasElement) => {
    if (c.width === o.width && c.height === o.height) return c;
    resize ||= Object.assign(document.createElement("canvas"), { width: o.width, height: o.height });
    const rc = resize.getContext("2d")!;
    rc.imageSmoothingQuality = "high";
    rc.drawImage(c, 0, 0, o.width, o.height);
    return resize;
  };
  let failure: unknown = null;
  const venc = new VideoEncoder({ output: (c, m) => addVideo(c, m), error: (e) => (failure = e) });
  const aenc = new AudioEncoder({ output: (c, m) => addAudio(c, m), error: (e) => (failure = e) });
  const closeAll = () => {
    for (const e of [venc, aenc]) {
      try {
        if (e.state !== "closed") e.close();
      } catch {
        /* kapalı */
      }
    }
  };

  try {
    // Ses
    o.onProgress("audio", 0);
    const buf = await renderMusic(o.duration, o.music);
    if (o.signal.aborted) throw abortError();
    aenc.configure(acfg);
    const L = buf.getChannelData(0);
    const R = buf.getChannelData(1);
    const STEP = 1024;
    for (let i = 0; i < buf.length; i += STEP) {
      const n = Math.min(STEP, buf.length - i);
      const planar = new Float32Array(n * 2);
      planar.set(L.subarray(i, i + n), 0);
      planar.set(R.subarray(i, i + n), n);
      const ad = new AudioData({ format: "f32-planar", sampleRate: SAMPLE_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SAMPLE_RATE) * 1e6), data: planar });
      aenc.encode(ad);
      ad.close();
    }
    await aenc.flush();
    o.onProgress("audio", 100);

    // Görüntü
    venc.configure(vcfg);
    const total = Math.ceil(o.duration * RECAP_FPS);
    const frameUs = 1e6 / RECAP_FPS;
    for (let i = 0; i < total; i++) {
      if (o.signal.aborted) throw abortError();
      if (failure) throw failure;
      const canvas = sized(o.render(i / RECAP_FPS));
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * frameUs), duration: Math.round(frameUs) });
      venc.encode(frame, { keyFrame: i % (RECAP_FPS * 2) === 0 });
      frame.close();
      // Kodlayıcı geride kalırsa bekle; arada ekranın ilerlemeyi çizmesine fırsat ver
      while (venc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
      if (i % 3 === 0) {
        o.onProgress("frames", Math.round((i / total) * 100));
        await pause();
      }
    }
    o.onProgress("pack", 0);
    await venc.flush();
    if (failure) throw failure;
    const blob = finish();
    o.onProgress("pack", 100);
    return blob;
  } finally {
    closeAll();
  }
}

/** Yedek yol: gerçek zamanlı kayıt, yalnızca MP4 */
export function recorderMp4Mime() {
  if (typeof MediaRecorder === "undefined") return "";
  const list = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4"];
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || "";
}

export async function recordMp4Realtime(o: ExportOptions): Promise<Blob> {
  const mime = recorderMp4Mime();
  if (!mime) throw new ExportUnsupported();
  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  const canvas = o.render(0);
  const stream = canvas.captureStream(RECAP_FPS);
  for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  const t0 = ctx.currentTime + 0.1;
  const music = o.music(ctx, [dest], t0, 0);
  rec.start(500);
  try {
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (o.signal.aborted) return reject(abortError());
        const t = Math.max(0, ctx.currentTime - t0);
        o.render(Math.min(t, o.duration - 0.001));
        o.onProgress("frames", Math.min(100, Math.round((t / o.duration) * 100)));
        if (t >= o.duration) return resolve();
        requestAnimationFrame(tick);
      };
      tick();
    });
    await new Promise((r) => setTimeout(r, 300));
  } finally {
    music.stop();
    if (rec.state !== "inactive") rec.stop();
    await done;
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
  }
  if (o.signal.aborted) throw abortError();
  return new Blob(chunks, { type: "video/mp4" });
}
