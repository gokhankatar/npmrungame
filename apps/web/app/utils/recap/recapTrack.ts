/**
 * Yıl özeti müziği: Pixabay'den telifsiz trailer parçası (public/recap/trailer.mp3, Pixabay Content License).
 * Videonun sahneleri parçanın vuruşlarına oturur: zamanlar parçanın ses analizinden (bas vuruşları) çıkarıldı.
 *
 * Parça (65 sn): 0–18 gerilim, 18.0 ana bölüm patlar, 18–53 düzenli "dan"lar, 54–57 sessizlik, 57.3 son büyük vuruş.
 * Video parçanın 13. saniyesinden başlar. Ayı az olan kullanıcıda aylar bitince müzik bir vuruştan
 * "Yılın özeti" bölümüne atlar; böylece her kullanıcıda senkron korunur.
 * Parça yüklenemezse tarayıcıda üretilen müzik (recapMusic) aynı sahne zamanlarıyla çalar.
 */
import { playRecapMusic, type MusicCue, type RecapMusic } from "~/utils/recap/recapMusic";

export const TRACK_URL = "/recap/trailer.mp3";

/** Parçadaki önemli anlar (saniye, parçanın kendi zamanı) */
const T = {
  start: 13.0,
  drop: 18.04,
  statsAt: 46.45,
  teaserAt: 53.4,
  finalHit: 57.34,
  outroAt: 61.4,
  end: 64.9,
};
/** Ana bölümdeki vuruşlar (analizden: bas vuruşları + genel enerji sıçramaları) */
const HITS = [
  18.98, 20.27, 21.09, 21.7, 22.93, 23.34, 24.63, 25.78, 27.36, 28.99, 29.29, 30.52, 32.07, 33.36,
  34.8, 36.02, 36.43, 37.72, 39.16, 39.6, 40.46, 40.8, 42.08, 42.38, 43.41, 43.9, 45.16, 46.45,
];

/** Parçanın from–to aralığı videonun `at` saniyesinde çalar */
export type TrackSegment = { from: number; to: number; at: number };
export type Timeline = {
  intro: number;
  /** Her ayın süresi (sırayla) */
  months: number[];
  stats: number;
  /** "Ve senin için yılın oyunu…" (yılın oyunu yoksa 0) */
  teaser: number;
  top: number;
  outro: number;
  segments: TrackSegment[];
};

/** Ay sayısına göre sahne süreleri ve müzik parçaları */
export function planTimeline(monthCount: number, hasTop: boolean): Timeline {
  const M = Math.max(1, monthCount);
  const room = T.statsAt - T.drop;
  const spacing = Math.min(3.6, Math.max(2.25, room / M));
  const marks = [T.drop];
  for (let k = 1; k <= M; k++) {
    const prev = marks[k - 1]!;
    const target = Math.min(T.statsAt, T.drop + k * spacing);
    // En yakın vuruşa otur (makul uzaklıktaysa ve sahne çok kısalmıyorsa)
    let best = target;
    let gap = 0.9;
    for (const h of HITS) {
      if (h - prev < 1.5) continue;
      const d = Math.abs(h - target);
      if (d < gap) {
        gap = d;
        best = h;
      }
    }
    if (k === M && T.statsAt - best < 1.3) best = T.statsAt;
    marks.push(Math.min(T.statsAt, Math.max(prev + 1.5, best)));
  }
  const cut = marks[M]!;
  const months = marks.slice(1).map((m, i) => m - marks[i]!);
  const statsEnd = hasTop ? T.teaserAt : T.finalHit;
  const segments: TrackSegment[] =
    cut >= T.statsAt - 0.01
      ? [{ from: T.start, to: T.end, at: 0 }]
      : [
          { from: T.start, to: cut, at: 0 },
          { from: T.statsAt, to: T.end, at: cut - T.start },
        ];
  return {
    intro: T.drop - T.start,
    months,
    stats: statsEnd - T.statsAt,
    teaser: hasTop ? T.finalHit - T.teaserAt : 0,
    top: hasTop ? T.outroAt - T.finalHit : 0,
    outro: hasTop ? T.end - T.outroAt : T.end - T.finalHit,
    segments,
  };
}

/* ---- parça ---- */
let loading: Promise<AudioBuffer | null> | null = null;
/** Parça bir kez indirilir ve çözülür; olmazsa null (üretilen müzik çalar) */
export function loadRecapTrack(): Promise<AudioBuffer | null> {
  loading ||= (async () => {
    try {
      const res = await fetch(TRACK_URL);
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      return await new OfflineAudioContext(2, 1, 48_000).decodeAudioData(ab);
    } catch {
      return null;
    }
  })().then((b) => {
    if (!b) loading = null; // sonra yeniden denensin
    return b;
  });
  return loading;
}

export type MusicFn = (ctx: BaseAudioContext, outs: AudioNode[], at: number, from: number) => RecapMusic;

/** Videonun müziği: parça varsa parça, yoksa üretilen müzik */
export function recapMusic(buffer: AudioBuffer | null, segments: TrackSegment[], duration: number, cues: MusicCue[]): MusicFn {
  if (!buffer) return (ctx, outs, at, from) => playRecapMusic(ctx, outs, duration, at, from, cues);
  return (ctx, outs, at, from) => playTrack(ctx, buffer, outs, segments, at, from);
}

/** at: videonun `from` saniyesinin çalacağı ctx zamanı */
function playTrack(ctx: BaseAudioContext, buffer: AudioBuffer, outs: AudioNode[], segments: TrackSegment[], at: number, from: number): RecapMusic {
  const master = ctx.createGain();
  master.gain.value = 0.8; // parçanın tepesi ~1.3: MP4 (AAC) kırpmasın
  for (const o of outs) master.connect(o);
  const sources: AudioBufferSourceNode[] = [];
  segments.forEach((seg, i) => {
    const len = seg.to - seg.from;
    const segEnd = seg.at + len;
    if (segEnd <= from + 0.02) return;
    const into = Math.max(0, from - seg.at);
    const t = at + Math.max(0, seg.at - from);
    const dur = len - into;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    // Başta kısa açılış (çıt olmasın; videonun en başında biraz daha uzun), parça geçişinde kısa çapraz geçiş
    const fadeIn = i === 0 && into < 0.05 ? 0.35 : 0.03;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + fadeIn);
    if (i < segments.length - 1) {
      g.gain.setValueAtTime(1, t + Math.max(fadeIn, dur - 0.04));
      g.gain.linearRampToValueAtTime(0, t + dur);
    }
    src.connect(g).connect(master);
    src.start(t, seg.from + into, dur);
    sources.push(src);
  });
  return {
    stop() {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.06);
      for (const s of sources) {
        try {
          s.stop(now + 0.08);
        } catch {
          /* zaten durmuş */
        }
      }
      setTimeout(() => {
        try {
          master.disconnect();
        } catch {
          /* bağlı değil */
        }
      }, 200);
    },
  };
}
