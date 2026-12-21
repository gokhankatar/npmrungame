/**
 * Yıl özeti müziği: tarayıcıda üretilir (WebAudio), telif yok, indirme yok.
 * Sinematik / epik: Re minör, 90 BPM, Dm – B♭ – F – C. Yaylı ostinato, koro, bakır vurgular, taiko davullar, yankı.
 * Sahnelere senkron: her sahne geçişinde vuruş, büyük sahnelerden önce yükselen ses ve "boom".
 * Herhangi bir saniyeden başlatılabilir (sarma, duraklatıp devam); durdurmak kısa bir kısılmayla olur, çıt sesi çıkmaz.
 * OfflineAudioContext ile de çalışır (MP4 hazırlarken ses önceden üretilir).
 */
const BPM = 90;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const S16 = BEAT / 4;
/** Akorlar (MIDI): orta ses dizilişi ve bas kökü */
const CHORDS = [
  { v: [50, 53, 57], root: 38 }, // Dm
  { v: [50, 53, 58], root: 34 }, // B♭
  { v: [48, 53, 57], root: 41 }, // F
  { v: [48, 52, 55], root: 36 }, // C
];
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
const PEAK = 0.85;
const FADE_IN = 1.5;
const FADE_OUT = 3.2;

export type MusicCue = { at: number; kind: "intro" | "month" | "stats" | "teaser" | "top" | "outro" };
export type RecapMusic = { stop: () => void };

function envelope(x: number, duration: number) {
  const inn = Math.min(1, Math.max(0, x / FADE_IN));
  const out = Math.min(1, Math.max(0, (duration - x) / FADE_OUT));
  return PEAK * Math.min(inn, out);
}

/** Yapay yankı: üstel sönen stereo gürültü */
function impulse(ctx: BaseAudioContext, seconds: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  }
  return buf;
}

/**
 * at: videonun `from` saniyesinin çalacağı ctx zamanı. outs: hoparlör ve/veya kayıt girişi.
 * cues: sahne başlangıçları (vuruşlar bunlara oturur). from > 0 ise önceki kısa notalar atlanır, uzunlar kalan süresiyle çalar.
 */
export function playRecapMusic(
  ctx: BaseAudioContext,
  outs: AudioNode[],
  duration: number,
  at = ctx.currentTime + 0.05,
  from = 0,
  cues: MusicCue[] = []
): RecapMusic {
  const base = at - from;
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  comp.attack.value = 0.01;
  comp.release.value = 0.25;
  // Son aşama limitleyici: boom'lar hoparlörü patlatmasın (tavan ~-1 dB)
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.12;
  const trim = ctx.createGain();
  trim.gain.value = 1.15;
  master.connect(comp).connect(limiter).connect(trim);
  for (const o of outs) trim.connect(o);

  // Yankı hattı
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx, 3.2);
  const wet = ctx.createGain();
  wet.gain.value = 0.32;
  verb.connect(wet).connect(master);
  const bus = ctx.createGain();
  bus.connect(master);
  bus.connect(verb);

  master.gain.setValueAtTime(0, at);
  master.gain.linearRampToValueAtTime(envelope(from + 0.06, duration), at + 0.06);
  if (from + 0.06 < FADE_IN) master.gain.linearRampToValueAtTime(PEAK, base + FADE_IN);
  const outAt = Math.max(from + 0.07, duration - FADE_OUT);
  master.gain.setValueAtTime(envelope(outAt, duration), base + outAt);
  master.gain.linearRampToValueAtTime(0, base + duration);

  const nodes: AudioScheduledSourceNode[] = [];
  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2.5), ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  /** e: videodaki saniye. Başlangıçtan önceyse atlanır; `long` sesler kalan kısmıyla çalar */
  const when = (e: number, len: number, long = false) => {
    if (e >= from - 0.001) return { t: base + e, len, late: false };
    if (long && e + len > from + 0.3) return { t: at, len: e + len - from, late: true };
    return null;
  };
  const track = <T extends AudioScheduledSourceNode>(n: T, t: number, end: number) => {
    n.start(t);
    n.stop(end);
    nodes.push(n);
    return n;
  };

  /** Testere / üçgen yığını: filtre ve zarfla yaylı, bakır, pad sesleri */
  type Voice = { type: OscillatorType; f: number; e: number; len: number; vol: number; attack: number; cutoff: number; q?: number; detune?: number[]; long?: boolean; swell?: number; vib?: number };
  const voice = (v: Voice) => {
    const w = when(v.e, v.len, v.long);
    if (!w) return;
    const { t, len } = w;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = v.q ?? 0.7;
    lp.frequency.setValueAtTime(v.cutoff * (v.swell ? 0.35 : 1), t);
    if (v.swell) lp.frequency.linearRampToValueAtTime(v.cutoff, t + Math.min(len * 0.6, v.swell));
    const atk = w.late ? 0.2 : v.attack;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v.vol, t + atk);
    g.gain.setValueAtTime(v.vol, t + Math.max(atk, len * 0.7));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    lp.connect(g).connect(bus);
    // Titreşim (vibrato): bütün seslerin perdesini birlikte hafifçe oynatır
    let vib: GainNode | null = null;
    if (v.vib) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.2;
      vib = ctx.createGain();
      vib.gain.value = v.vib;
      lfo.connect(vib);
      track(lfo, t, t + len + 0.05);
    }
    for (const d of v.detune || [0]) {
      const o = ctx.createOscillator();
      o.type = v.type;
      o.frequency.setValueAtTime(v.f, t);
      o.detune.value = d;
      if (vib) vib.connect(o.detune);
      o.connect(lp);
      track(o, t, t + len + 0.05);
    }
  };

  const strings = (n: number, e: number, vol = 0.045) =>
    voice({ type: "sawtooth", f: hz(n), e, len: S16 * 1.6, vol, attack: 0.006, cutoff: 2400, detune: [-6, 6] });
  const pad = (notes: number[], e: number, len: number, vol: number, cutoff: number) => {
    for (const n of notes) voice({ type: "sawtooth", f: hz(n), e, len, vol, attack: 0.7, cutoff, detune: [-9, 0, 9], long: true, vib: 4 });
  };
  const choir = (notes: number[], e: number, len: number, vol: number) => {
    for (const n of notes) voice({ type: "triangle", f: hz(n), e, len, vol, attack: 0.9, cutoff: 1800, q: 2, detune: [-12, 12], long: true, vib: 9 });
  };
  const brass = (notes: number[], e: number, len: number, vol: number) => {
    for (const n of notes) voice({ type: "sawtooth", f: hz(n), e, len, vol, attack: 0.07, cutoff: 2600, q: 1.2, detune: [-5, 5], swell: 0.35, long: len > 1 });
  };
  const bass = (n: number, e: number, len: number, vol: number) =>
    voice({ type: "sawtooth", f: hz(n), e, len, vol, attack: 0.02, cutoff: 420, detune: [0, 1200 - 3], long: len > 1 });

  const noiseHit = (e: number, len: number, vol: number, type: BiquadFilterType, freq: number, endFreq = 0) => {
    const w = when(e, len);
    if (!w) return;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, w.t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, w.t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, w.t);
    g.gain.exponentialRampToValueAtTime(0.0001, w.t + len);
    s.connect(f).connect(g).connect(bus);
    track(s, w.t, w.t + len + 0.05);
  };
  /** Taiko: derin gövde + deri sesi */
  const taiko = (e: number, vol: number, pitch = 72) => {
    const w = when(e, 0.7);
    if (!w) return;
    const t = w.t;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(pitch, t);
    o.frequency.exponentialRampToValueAtTime(pitch * 0.62, t + 0.35);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g).connect(bus);
    track(o, t, t + 0.75);
    noiseHit(e, 0.12, vol * 0.35, "bandpass", 260);
  };
  /** Sinematik "boom": alt bas düşüşü + zil */
  const boom = (e: number, vol = 0.9) => {
    const w = when(e, 2.2);
    if (!w) return;
    const t = w.t;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(62, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 1.6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    o.connect(g).connect(master); // yankısız: çamurlaşmasın
    track(o, t, t + 2.3);
    taiko(e, vol * 0.8, 58);
    noiseHit(e, 2.4, 0.11, "highpass", 4500);
    noiseHit(e, 0.9, 0.25, "lowpass", 900, 120);
  };
  /** Büyük sahneden önce yükselen hava sesi */
  const riser = (end: number, len: number, vol = 0.16) => {
    const e = end - len;
    const w = when(e, len);
    if (!w) return;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 3;
    f.frequency.setValueAtTime(300, w.t);
    f.frequency.exponentialRampToValueAtTime(7000, w.t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, w.t);
    g.gain.exponentialRampToValueAtTime(vol, w.t + len * 0.95);
    g.gain.linearRampToValueAtTime(0, w.t + len + 0.02);
    s.connect(f).connect(g).connect(bus);
    track(s, w.t, w.t + len + 0.05);
  };
  /** Timpani gürlemesi: hızlanan, büyüyen vuruşlar */
  const roll = (end: number, len: number) => {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const k = i / n;
      taiko(end - len + len * (1 - (1 - k) ** 1.6), 0.12 + 0.35 * k, 64);
    }
  };

  /* ---- bölümler ---- */
  const list = cues.length ? [...cues].sort((a, b) => a.at - b.at) : [{ at: 0, kind: "intro" as const }];
  const sectionAt = (e: number) => [...list].reverse().find((c) => c.at <= e + 0.01)?.kind || "intro";
  const cueOf = (k: MusicCue["kind"]) => list.find((c) => c.kind === k);
  const outro = cueOf("outro")?.at ?? duration;

  const bars = Math.ceil(duration / BAR);
  for (let b = 0; b < bars; b++) {
    const e0 = b * BAR;
    if (e0 + BAR * 1.5 < from) continue;
    const ch = CHORDS[b % CHORDS.length]!;
    const sec = sectionAt(e0 + 0.3);
    const big = sec === "stats" || sec === "top";
    const len = Math.min(BAR * 1.05, duration - e0);
    if (len <= 0.1) continue;

    if (sec === "outro") continue; // çıkış ayrı: büyük son akor
    // Pad ve bas her yerde; girişte karanlık
    pad(ch.v, e0, len, sec === "intro" ? 0.016 : 0.02, sec === "intro" ? 700 : big ? 2200 : 1500);
    bass(ch.root, e0, len, sec === "intro" ? 0.05 : 0.07);
    if (sec === "intro") continue;

    // Yaylı ostinato: on altılıklar
    const up = ch.v.map((n) => n + 12);
    const pat = [up[0]!, up[0]!, up[2]!, up[0]!, up[1]!, up[0]!, up[2]!, up[0]! + 12];
    for (let i = 0; i < 16; i++) {
      const e = e0 + i * S16;
      if (e >= outro) break;
      strings(pat[i % 8]!, e, i % 4 === 0 ? 0.055 : 0.038);
    }
    // Taiko deseni: 1, 2&, 3, 4 (büyük sahnede sekizlikler)
    const hits = big ? [0, 1, 1.5, 2, 2.5, 3, 3.5] : [0, 1.5, 2, 3];
    for (const h of hits) {
      const e = e0 + h * BEAT;
      if (e < outro) taiko(e, h === 0 ? 0.5 : 0.3);
    }
    // Bakır vurgular ve koro büyük sahnelerde
    if (big) {
      brass(ch.v, e0, BEAT * 1.6, 0.03);
      choir(ch.v.map((n) => n + 12), e0, len, 0.018);
    } else if (b % 2 === 1) brass(ch.v, e0, BEAT * 0.9, 0.022);
  }

  // Sahne geçişleri
  const months = list.filter((c) => c.kind === "month");
  months.forEach((c, i) => {
    if (i === 0) {
      riser(c.at, 2.2, 0.14);
      roll(c.at, 1.6);
      boom(c.at, 0.85);
    } else {
      taiko(c.at, 0.55, 66);
      noiseHit(c.at, 1.2, 0.06, "highpass", 6000);
    }
  });
  for (const k of ["stats", "top"] as const) {
    const c = cueOf(k);
    if (!c) continue;
    riser(c.at, 1.8);
    boom(c.at, 0.9);
  }
  // Çıkış: büyük, uzun son akor (Re majör: umutlu kapanış), koro ve bakır
  if (outro < duration) {
    const len = duration - outro + 0.5;
    riser(outro, 1.6, 0.12);
    boom(outro, 1);
    const fin = [50, 54, 57];
    brass(fin, outro, len, 0.03);
    choir([...fin.map((n) => n + 12), 62 + 12], outro, len, 0.022);
    pad(fin, outro, len, 0.02, 1800);
    bass(38, outro, len, 0.08);
    taiko(outro + BEAT * 2, 0.4);
    taiko(outro + BEAT * 3, 0.45);
  }

  return {
    stop() {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.06);
      for (const n of nodes) {
        try {
          n.stop(now + 0.08);
        } catch {
          /* zaten durmuş */
        }
      }
      setTimeout(() => {
        try {
          trim.disconnect();
        } catch {
          /* bağlı değil */
        }
      }, 200);
    },
  };
}
