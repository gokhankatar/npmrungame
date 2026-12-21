/**
 * Yıl özeti müziği: tarayıcıda üretilir (WebAudio), telif yok, indirme yok.
 * 100 BPM, La minör: Am – F – C – G. Pad + arpej + bas; ikinci ölçüden davul. Başta açılır, sonda kısılır.
 */
const BPM = 100;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
/** MIDI nota numaraları: akorlar (kök, üçlü, beşli) */
const CHORDS = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [48, 52, 55], // C
  [55, 59, 62], // G
];
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

export type RecapMusic = { stop: () => void };

/** start: ctx zamanı; out: hoparlör ve/veya kayıt girişi */
export function playRecapMusic(ctx: AudioContext, outs: AudioNode[], duration: number, start = ctx.currentTime + 0.05): RecapMusic {
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 3;
  master.connect(comp);
  for (const o of outs) comp.connect(o);
  master.gain.setValueAtTime(0, start);
  master.gain.linearRampToValueAtTime(0.9, start + 1.2);
  master.gain.setValueAtTime(0.9, start + Math.max(1.3, duration - 2.8));
  master.gain.linearRampToValueAtTime(0, start + duration);

  const nodes: AudioScheduledSourceNode[] = [];
  const noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
  const ch = noise.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;

  const tone = (type: OscillatorType, f: number, t: number, len: number, vol: number, attack = 0.01, cutoff = 0) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    if (cutoff) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = cutoff;
      o.connect(lp).connect(g);
    } else o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + len + 0.05);
    nodes.push(o);
  };
  const kick = (t: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.32);
    nodes.push(o);
  };
  const hat = (t: number, vol: number) => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    s.connect(hp).connect(g).connect(master);
    s.start(t);
    s.stop(t + 0.08);
    nodes.push(s);
  };

  const bars = Math.ceil(duration / BAR);
  for (let b = 0; b < bars; b++) {
    const t0 = start + b * BAR;
    const chord = CHORDS[b % CHORDS.length]!;
    // Pad: iki hafif kaymış testere, yumuşak filtre
    for (const n of chord) {
      tone("sawtooth", hz(n), t0, BAR * 1.05, 0.03, 0.5, 1400);
      tone("sawtooth", hz(n) * 1.004, t0, BAR * 1.05, 0.03, 0.5, 1400);
    }
    // Bas: 1. ve 3. vuruş
    tone("triangle", hz(chord[0]! - 24), t0, BEAT * 1.6, 0.22, 0.01);
    tone("triangle", hz(chord[0]! - 24), t0 + BEAT * 2, BEAT * 1.6, 0.18, 0.01);
    // Arpej: sekizlikler, bir oktav yukarıda
    if (b >= 1) {
      const up = [...chord.map((n) => n + 12), chord[1]! + 24];
      for (let i = 0; i < 8; i++) tone("triangle", hz(up[(i * 3) % up.length]!), t0 + i * (BEAT / 2), BEAT * 0.45, 0.05, 0.005);
    }
    // Davul
    if (b >= 2) {
      for (let i = 0; i < 4; i++) {
        kick(t0 + i * BEAT);
        hat(t0 + i * BEAT + BEAT / 2, 0.05);
      }
    }
  }
  return {
    stop() {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.05);
      for (const n of nodes) {
        try {
          n.stop(now + 0.2);
        } catch {
          /* zaten durmuş */
        }
      }
    },
  };
}
