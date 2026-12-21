/**
 * Yıl özeti videosu: 1920×1080 canvas, zaman t (sn) verilince o kare çizilir (oynatma ve kayıt aynı çizimi kullanır).
 * Sahneler: açılış → bitirilen her ay → istatistikler → yılın oyunu → kapanış mozaiği.
 * Görseller crossOrigin ile yüklenir (IGDB / RAWG / Steam izin veriyor); izin vermeyen görsel hiç kullanılmaz,
 * böylece canvas kirlenmez ve kayıt alınabilir.
 */
import type { RecapData, RecapGame } from "./recapRules";

export const RECAP_W = 1920;
export const RECAP_H = 1080;

export type RecapLabels = {
  title: string;
  months: string[];
  gamesIn: (n: number) => string;
  statsTitle: string;
  games: string;
  hours: string;
  full: string;
  topMonth: string;
  gameOfYear: string;
  /** Son vuruştan önceki yazı: "Ve senin için yılın oyunu…" */
  teaser: string;
  playedHours: (h: number) => string;
  /** Başarım halkasının yanındaki yazı */
  achieved: string;
  allAchieved: string;
  outro: (n: number) => string;
  level: (l: number) => string;
};

type Scene =
  | { kind: "intro"; d: number }
  | { kind: "month"; d: number; month: number; games: RecapGame[]; accent: string }
  | { kind: "stats"; d: number }
  | { kind: "teaser"; d: number; game: RecapGame }
  | { kind: "top"; d: number; game: RecapGame }
  | { kind: "outro"; d: number };

const ACCENTS = ["#69f0ae", "#22d3ee", "#a78bfa", "#f472b6", "#fbbf24", "#60a5fa", "#fb7185", "#34d399", "#c084fc", "#f59e0b", "#38bdf8", "#e879f9"];
const FONT = `Montserrat, "Segoe UI", system-ui, sans-serif`;
const FADE = 0.4;

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOut = (x: number) => 1 - (1 - clamp(x)) ** 3;
const easeBack = (x: number) => {
  const c = 1.5;
  const k = clamp(x) - 1;
  return 1 + (c + 1) * k ** 3 + c * k ** 2;
};
const prog = (t: number, from: number, len: number) => clamp((t - from) / len);

function loadImage(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((res) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = url;
    setTimeout(() => res(img.complete && img.naturalWidth ? img : null), 40_000);
  });
}

import type { MusicCue } from "~/utils/recap/recapMusic";
import { planTimeline, type TrackSegment } from "~/utils/recap/recapTrack";

/** cues: sahne başlangıçları (üretilen müzik için); segments: parçanın hangi bölümü videonun neresinde çalar */
export type RecapVideo = { duration: number; draw: (t: number) => void; cues: MusicCue[]; segments: TrackSegment[] };

export async function createRecapVideo(canvas: HTMLCanvasElement, data: RecapData, L: RecapLabels): Promise<RecapVideo> {
  canvas.width = RECAP_W;
  canvas.height = RECAP_H;
  const ctx = canvas.getContext("2d")!;
  await document.fonts?.load(`800 100px Montserrat`).catch(() => null);

  const games = data.games;
  const imgs = new Map<RecapGame, HTMLImageElement | null>();
  const [avatar] = await Promise.all([
    loadImage(data.player.photo),
    ...games.map(async (g) => imgs.set(g, (await loadImage(g.cover)) || (await loadImage(g.wide)))),
  ]);
  const imgOf = (g: RecapGame) => imgs.get(g) || null;

  /* ---- sahne listesi: süreler müziğin vuruşlarından (recapTrack) ---- */
  const activeMonths = Array.from({ length: 12 }, (_, m) => m).filter((m) => games.some((g) => g.month === m));
  const topName = data.totals?.topGame;
  const top = topName ? games.find((g) => g.name === topName) : null;
  const plan = planTimeline(activeMonths.length, !!top);
  const scenes: Scene[] = [{ kind: "intro", d: plan.intro }];
  activeMonths.forEach((m, i) => scenes.push({ kind: "month", d: plan.months[i]!, month: m, games: games.filter((g) => g.month === m), accent: ACCENTS[m]! }));
  scenes.push({ kind: "stats", d: plan.stats });
  if (top) {
    scenes.push({ kind: "teaser", d: plan.teaser, game: top });
    scenes.push({ kind: "top", d: plan.top, game: top });
  }
  scenes.push({ kind: "outro", d: plan.outro });
  const starts: number[] = [];
  let acc = 0;
  for (const s of scenes) {
    starts.push(acc);
    acc += s.d;
  }
  const duration = acc;

  /* ---- yardımcı çizimler ---- */
  function rounded(x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }
  function cover(img: HTMLImageElement, x: number, y: number, w: number, h: number) {
    const ir = img.naturalWidth / img.naturalHeight;
    const r = w / h;
    let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
    if (ir > r) {
      sw = sh * r;
      sx = (img.naturalWidth - sw) / 2;
    } else {
      sh = sw / r;
      sy = (img.naturalHeight - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }
  function card(g: RecapGame, x: number, y: number, w: number, h: number, accent: string) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 18;
    rounded(x, y, w, h, 22);
    ctx.fillStyle = "#111827";
    ctx.fill();
    ctx.restore();
    ctx.save();
    rounded(x, y, w, h, 22);
    ctx.clip();
    const img = imgOf(g);
    if (img) cover(img, x, y, w, h);
    else {
      const gr = ctx.createLinearGradient(x, y, x + w, y + h);
      gr.addColorStop(0, accent);
      gr.addColorStop(1, "#111827");
      ctx.fillStyle = gr;
      ctx.fillRect(x, y, w, h);
      text(g.name, x + w / 2, y + h / 2, 700, Math.max(20, w / 9), "#fff", "center", w - 30);
    }
    const shine = ctx.createLinearGradient(x, y, x, y + h);
    shine.addColorStop(0, "rgba(255,255,255,0.10)");
    shine.addColorStop(0.35, "rgba(255,255,255,0)");
    ctx.fillStyle = shine;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    ctx.save();
    rounded(x, y, w, h, 22);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    if (g.full) {
      const bw = Math.min(130, w * 0.5);
      rounded(x + w - bw - 14, y + 14, bw, 40, 20);
      ctx.fillStyle = "#fbbf24";
      ctx.fill();
      text("100%", x + w - bw / 2 - 14, y + 35, 800, 22, "#1f1300", "center");
    }
  }
  function fit(s: string, size: number, weight: number, max: number) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (!max || ctx.measureText(s).width <= max) return s;
    let out = s;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > max) out = out.slice(0, -1);
    return `${out.trimEnd()}…`;
  }
  function text(s: string, x: number, y: number, weight: number, size: number, color: string, align: CanvasTextAlign = "left", max = 0, spacing = 0) {
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    if (spacing) (ctx as any).letterSpacing = `${spacing}px`;
    ctx.fillText(fit(s, size, weight, max), x, y);
    ctx.restore();
  }
  function background(t: number, accent: string, backdrop: HTMLImageElement | null, backdropAlpha = 0) {
    ctx.fillStyle = "#05070d";
    ctx.fillRect(0, 0, RECAP_W, RECAP_H);
    if (backdrop && backdropAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = backdropAlpha;
      ctx.filter = "blur(48px) saturate(1.35) brightness(0.5)";
      const z = 1.15 + Math.sin(t * 0.25) * 0.03;
      cover(backdrop, (RECAP_W - RECAP_W * z) / 2, (RECAP_H - RECAP_H * z) / 2, RECAP_W * z, RECAP_H * z);
      ctx.restore();
    }
    const blobs: [number, number, number, string][] = [
      [0.2 + Math.sin(t * 0.3) * 0.08, 0.25 + Math.cos(t * 0.27) * 0.1, 760, accent],
      [0.82 + Math.cos(t * 0.22) * 0.07, 0.7 + Math.sin(t * 0.31) * 0.1, 820, "#3b82f6"],
      [0.55 + Math.sin(t * 0.17) * 0.1, 1.05, 700, "#a855f7"],
    ];
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const [bx, by, r, c] of blobs) {
      const g = ctx.createRadialGradient(bx * RECAP_W, by * RECAP_H, 0, bx * RECAP_W, by * RECAP_H, r);
      g.addColorStop(0, `${c}55`);
      g.addColorStop(1, `${c}00`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, RECAP_W, RECAP_H);
    }
    ctx.restore();
    // Yükselen parçacıklar
    ctx.save();
    for (let i = 0; i < 38; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const px = (seed / 233280) * RECAP_W;
      const speed = 18 + (i % 7) * 9;
      const py = RECAP_H - ((t * speed + i * 137) % (RECAP_H + 60));
      ctx.globalAlpha = 0.18 + (i % 5) * 0.06;
      ctx.fillStyle = i % 3 ? "#ffffff" : accent;
      ctx.beginPath();
      ctx.arc(px, py, 1.5 + (i % 4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    const v = ctx.createRadialGradient(RECAP_W / 2, RECAP_H / 2, RECAP_H * 0.35, RECAP_W / 2, RECAP_H / 2, RECAP_W * 0.75);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.7)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, RECAP_W, RECAP_H);
  }
  function brand(alpha: number) {
    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    text("npmrungame", 70, 70, 800, 30, "#69f0ae", "left", 0, 2);
    text(`${data.year}`, RECAP_W - 70, 70, 700, 28, "rgba(255,255,255,0.7)", "right", 0, 2);
    ctx.restore();
  }

  /* ---- sahneler ---- */
  function intro(t: number) {
    background(t, "#69f0ae", null);
    const a = easeOut(prog(t, 0.1, 0.9));
    ctx.save();
    ctx.globalAlpha = a;
    text("npmrungame", RECAP_W / 2, 250, 800, 44, "#69f0ae", "center", 0, 10);
    ctx.restore();
    const s = 1.35 - 0.35 * easeOut(prog(t, 0.3, 1.2));
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 0.3, 0.8));
    ctx.translate(RECAP_W / 2, 470);
    ctx.scale(s, s);
    ctx.shadowColor = "#69f0ae";
    ctx.shadowBlur = 60;
    const gr = ctx.createLinearGradient(-380, 0, 380, 0);
    gr.addColorStop(0, "#69f0ae");
    gr.addColorStop(0.5, "#22d3ee");
    gr.addColorStop(1, "#a78bfa");
    ctx.font = `900 300px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = gr;
    ctx.fillText(String(data.year), 0, 0);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 1.0, 0.7));
    text(L.title.toLocaleUpperCase(), RECAP_W / 2, 660, 800, 64, "#ffffff", "center", 0, 18);
    ctx.restore();
    // Oyuncu
    const p = easeOut(prog(t, 1.8, 0.8));
    ctx.save();
    ctx.globalAlpha = p;
    ctx.translate(0, (1 - p) * 40);
    const r = 56;
    const nameW = (ctx.font = `700 48px ${FONT}`, ctx.measureText(data.player.name).width);
    const total = r * 2 + 28 + nameW;
    const x0 = RECAP_W / 2 - total / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x0 + r, 830, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#69f0ae";
    ctx.stroke();
    ctx.clip();
    if (avatar) cover(avatar, x0, 830 - r, r * 2, r * 2);
    else {
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(x0, 830 - r, r * 2, r * 2);
      text(data.player.name.charAt(0).toUpperCase(), x0 + r, 830, 800, 52, "#69f0ae", "center");
    }
    ctx.restore();
    text(data.player.name, x0 + r * 2 + 28, 830, 700, 48, "#ffffff");
    ctx.restore();
  }

  function month(t: number, sc: Extract<Scene, { kind: "month" }>) {
    const list = sc.games;
    background(t, sc.accent, imgOf(list[0]!), 0.55);
    brand(1);
    // Ay adı
    const a = easeOut(prog(t, 0, 0.6));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(-(1 - a) * 80, 0);
    text(`${String(sc.month + 1).padStart(2, "0")} / 12`, 140, 175, 700, 30, sc.accent, "left", 0, 6);
    text(L.months[sc.month]!, 130, 255, 900, 118, "#ffffff");
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 0.25, 0.6));
    ctx.fillStyle = sc.accent;
    rounded(140, 330, 220 * easeOut(prog(t, 0.2, 0.8)), 8, 4);
    ctx.fill();
    text(L.gamesIn(list.length), RECAP_W - 140, 255, 700, 46, "rgba(255,255,255,0.85)", "right");
    ctx.restore();
    // Kapaklar
    const MAX = 6;
    const shown = list.length > MAX ? list.slice(0, MAX - 1) : list;
    const extra = list.length - shown.length;
    const n = shown.length + (extra ? 1 : 0);
    const gap = 40;
    const w = Math.min(330, (RECAP_W - 280 - gap * (n - 1)) / n);
    const h = w * 4 / 3;
    const rowW = n * w + (n - 1) * gap;
    const x0 = (RECAP_W - rowW) / 2;
    const y0 = 420 + (500 - h) / 2;
    const zoom = 1 + prog(t, 0, sc.d) * 0.035;
    ctx.save();
    ctx.translate(RECAP_W / 2, y0 + h / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-RECAP_W / 2, -(y0 + h / 2));
    // Kapaklar vuruşla ekrana çarpar: büyükten oturur
    shown.forEach((g, i) => {
      const p = prog(t, i * 0.06, 0.32);
      if (p <= 0) return;
      const x = x0 + i * (w + gap);
      const float = Math.sin(t * 1.6 + i) * 6;
      ctx.save();
      ctx.globalAlpha = easeOut(Math.min(1, p * 1.8));
      const s = 1.28 - 0.28 * easeOut(p);
      ctx.translate(x + w / 2, y0 + h / 2 + float);
      ctx.scale(s, s);
      card(g, -w / 2, -h / 2, w, h, sc.accent);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = easeOut(prog(t, 0.3 + i * 0.06, 0.4));
      text(g.name, x + w / 2, y0 + h + 48 + float, 700, Math.max(20, Math.min(28, w / 11)), "rgba(255,255,255,0.9)", "center", w + 20);
      ctx.restore();
    });
    if (extra) {
      const p = prog(t, shown.length * 0.06, 0.32);
      const x = x0 + shown.length * (w + gap);
      ctx.save();
      ctx.globalAlpha = easeOut(p);
      rounded(x, y0, w, h, 22);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fill();
      ctx.strokeStyle = `${sc.accent}99`;
      ctx.lineWidth = 3;
      ctx.stroke();
      text(`+${extra}`, x + w / 2, y0 + h / 2, 900, 90, sc.accent, "center");
      ctx.restore();
    }
    ctx.restore();
  }

  function stats(t: number) {
    background(t, "#22d3ee", null);
    brand(1);
    const tot = data.totals!;
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 0, 0.6));
    text(L.statsTitle, RECAP_W / 2, 210, 900, 84, "#ffffff", "center");
    ctx.restore();
    const tiles: { v: number | string; label: string; c: string }[] = [
      { v: tot.games, label: L.games, c: "#69f0ae" },
      { v: tot.hours, label: L.hours, c: "#22d3ee" },
      ...(tot.full ? [{ v: tot.full, label: L.full, c: "#fbbf24" }] : []),
      { v: L.months[tot.topMonth]!, label: L.topMonth, c: "#f472b6" },
    ];
    const gap = 40;
    const w = (RECAP_W - 280 - gap * (tiles.length - 1)) / tiles.length;
    const h = 420;
    tiles.forEach((tl, i) => {
      const p = prog(t, 0.4 + i * 0.25, 0.7);
      if (p <= 0) return;
      const x = 140 + i * (w + gap);
      const y = 360 + (1 - easeOut(p)) * 70;
      ctx.save();
      ctx.globalAlpha = easeOut(p);
      rounded(x, y, w, h, 34);
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, `${tl.c}2e`);
      g.addColorStop(1, "rgba(255,255,255,0.03)");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = `${tl.c}66`;
      ctx.lineWidth = 2;
      ctx.stroke();
      const val = typeof tl.v === "number" ? Math.round(tl.v * easeOut(prog(t, 0.5 + i * 0.25, 1.6))).toLocaleString() : tl.v;
      ctx.shadowColor = tl.c;
      ctx.shadowBlur = 30;
      text(String(val), x + w / 2, y + h / 2 - 30, 900, typeof tl.v === "number" ? 150 : 84, tl.c, "center", w - 40);
      ctx.shadowBlur = 0;
      text(tl.label.toLocaleUpperCase(), x + w / 2, y + h - 80, 700, 30, "rgba(255,255,255,0.8)", "center", w - 40, 4);
      ctx.restore();
    });
  }

  function topGame(t: number, sc: Extract<Scene, { kind: "top" }>) {
    const img = imgOf(sc.game);
    background(t, "#fbbf24", img, 0.7);
    brand(1);
    const h = 720, w = h * 3 / 4;
    const p = easeOut(prog(t, 0.1, 0.9));
    const x = 200, y = (RECAP_H - h) / 2 + 30;
    ctx.save();
    ctx.globalAlpha = p;
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((1 - p) * -0.08);
    const s = 0.9 + 0.1 * easeBack(prog(t, 0.1, 0.9));
    ctx.scale(s, s);
    ctx.shadowColor = "#fbbf24";
    card(sc.game, -w / 2, -h / 2, w, h, "#fbbf24");
    ctx.restore();
    const tx0 = x + w + 120;
    const maxW = RECAP_W - tx0 - 140;
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 0.5, 0.6));
    text(L.gameOfYear.toLocaleUpperCase(), tx0, 380, 800, 38, "#fbbf24", "left", 0, 10);
    ctx.restore();
    // Ad iki satıra kadar
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 0.75, 0.7));
    ctx.font = `900 96px ${FONT}`;
    const words = sc.game.name.split(" ");
    const lines: string[] = [];
    let line = "";
    for (const wd of words) {
      const next = line ? `${line} ${wd}` : wd;
      if (ctx.measureText(next).width > maxW && line) {
        lines.push(line);
        line = wd;
      } else line = next;
    }
    if (line) lines.push(line);
    lines.slice(0, 2).forEach((l, i) => text(i === 1 && lines.length > 2 ? `${l}…` : l, tx0, 490 + i * 110, 900, 96, "#ffffff", "left", maxW));
    const after = 490 + Math.min(2, lines.length) * 110 + 20;
    ctx.globalAlpha = easeOut(prog(t, 1.2, 0.6));
    let fy = after;
    if (sc.game.minutes > 0) {
      ctx.globalAlpha = easeOut(prog(t, 1.2, 0.6));
      text(L.playedHours(Math.round(sc.game.minutes / 60)), tx0, fy, 700, 48, "rgba(255,255,255,0.85)");
      fy += 70;
    }
    ctx.restore();
    if (sc.game.pct != null) gauge(t, sc.game.pct, tx0, fy + 70);
  }

  /** Başarım halkası: 0'dan yüzdeye dolar, ortasında sayı */
  function gauge(t: number, pct: number, x: number, cy: number) {
    const r = 62, lw = 16;
    const cx = x + r + lw / 2;
    const show = easeOut(prog(t, 1.5, 0.5));
    const fill = easeOut(prog(t, 1.6, 1.4)) * (pct / 100);
    const gold = pct >= 100;
    ctx.save();
    ctx.globalAlpha = show;
    ctx.lineCap = "round";
    ctx.lineWidth = lw;
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    if (fill > 0.001) {
      const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      g.addColorStop(0, gold ? "#fde68a" : "#fbbf24");
      g.addColorStop(1, gold ? "#f59e0b" : "#f97316");
      ctx.strokeStyle = g;
      ctx.shadowColor = "rgba(251,191,36,0.6)";
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fill);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    text(`%${Math.round(fill * 100)}`, cx, cy + 2, 900, 40, "#ffffff", "center");
    text(gold ? L.allAchieved : L.achieved, cx + r + lw + 28, cy, 800, 46, "#fbbf24");
    ctx.restore();
  }

  /** Son vuruştan önceki sessizlik: "Ve senin için yılın oyunu…"; kapak bulanık ve karanlık, yavaşça yaklaşır */
  function teaser(t: number, d: number, sc: Extract<Scene, { kind: "teaser" }>) {
    background(t, "#fbbf24", imgOf(sc.game), 0.18 + 0.2 * prog(t, 0, d));
    const a = easeOut(prog(t, 0.2, 1.0));
    const z = 1 + 0.06 * prog(t, 0, d);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(RECAP_W / 2, RECAP_H / 2);
    ctx.scale(z, z);
    ctx.shadowColor = "#fbbf24";
    ctx.shadowBlur = 50;
    text(L.teaser, 0, -30, 900, 92, "#ffffff", "center", RECAP_W - 260);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 1.3, 0.8)) * (0.6 + 0.4 * Math.sin(t * 5) ** 2);
    text("• • •", RECAP_W / 2, RECAP_H / 2 + 90, 900, 60, "#fbbf24", "center", 0, 12);
    ctx.restore();
  }

  function outro(t: number, d: number) {
    background(t, "#a78bfa", null);
    // Kapak mozaiği: eğik, yavaşça kayar
    const cols = 9, cw = 230, ch = cw * 4 / 3, gap = 26;
    const pool = games.filter((g) => imgOf(g));
    if (pool.length) {
      ctx.save();
      ctx.globalAlpha = 0.5 * easeOut(prog(t, 0, 1));
      ctx.translate(RECAP_W / 2, RECAP_H / 2);
      ctx.rotate(-0.16);
      const shift = (t * 40) % (ch + gap);
      for (let r = -4; r <= 4; r++) {
        for (let c = 0; c < cols; c++) {
          const g = pool[(r * cols + c + 1000 * pool.length) % pool.length]!;
          const x = (c - cols / 2) * (cw + gap) + (r % 2 ? cw / 2 : 0);
          const y = r * (ch + gap) - shift;
          ctx.save();
          rounded(x, y, cw, ch, 16);
          ctx.clip();
          cover(imgOf(g)!, x, y, cw, ch);
          ctx.restore();
        }
      }
      ctx.restore();
      const shade = ctx.createRadialGradient(RECAP_W / 2, RECAP_H / 2, 100, RECAP_W / 2, RECAP_H / 2, RECAP_W * 0.6);
      shade.addColorStop(0, "rgba(5,7,13,0.92)");
      shade.addColorStop(1, "rgba(5,7,13,0.55)");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, RECAP_W, RECAP_H);
    }
    const tot = data.totals!;
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 0.4, 0.8));
    ctx.shadowColor = "#69f0ae";
    ctx.shadowBlur = 40;
    text(L.outro(tot.games), RECAP_W / 2, 430, 900, 104, "#ffffff", "center", RECAP_W - 200);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 1.1, 0.7));
    text(`${tot.hours.toLocaleString()} ${L.hours}`, RECAP_W / 2, 560, 800, 60, "#22d3ee", "center");
    const lv = L.level(data.have.level);
    text(`${lv} · ${data.player.name}`, RECAP_W / 2, 660, 700, 40, "rgba(255,255,255,0.8)", "center", RECAP_W - 300);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = easeOut(prog(t, 1.8, 0.7));
    text("npmrungame.com", RECAP_W / 2, 840, 800, 54, "#69f0ae", "center", 0, 4);
    ctx.restore();
    // Sona doğru karar
    const out = prog(t, d - 0.9, 0.9);
    if (out > 0) {
      ctx.fillStyle = `rgba(0,0,0,${out})`;
      ctx.fillRect(0, 0, RECAP_W, RECAP_H);
    }
  }

  function draw(time: number) {
    const t = clamp(time, 0, duration - 0.001);
    let i = starts.length - 1;
    while (i > 0 && starts[i]! > t) i--;
    const sc = scenes[i]!;
    const local = t - starts[i]!;
    ctx.save();
    ctx.globalAlpha = 1;
    if (sc.kind === "intro") intro(local);
    else if (sc.kind === "month") month(local, sc);
    else if (sc.kind === "stats") stats(local);
    else if (sc.kind === "teaser") teaser(local, sc.d, sc);
    else if (sc.kind === "top") topGame(local, sc);
    else outro(local, sc.d);
    ctx.restore();
    // Sahne geçişi: siyaha kısa kararma
    const edge = Math.min(local, sc.kind === "outro" ? FADE : sc.d - local);
    // Vuruşla gelen sahneler (aylar, yılın oyunu) kararmadan, flaşla açılır
    const onHit = sc.kind === "month" || sc.kind === "top";
    const fadeIn = i > 0 && !onHit && local < FADE ? 1 - local / FADE : 0;
    if (onHit && local < 0.3) {
      ctx.fillStyle = `rgba(255,255,255,${0.42 * (1 - local / 0.3) ** 2})`;
      ctx.fillRect(0, 0, RECAP_W, RECAP_H);
    }
    const fadeOut = sc.kind !== "outro" && sc.d - local < FADE ? 1 - (sc.d - local) / FADE : 0;
    const k = Math.max(fadeIn, fadeOut) * 0.85;
    if (k > 0 && edge >= 0) {
      ctx.fillStyle = `rgba(5,7,13,${k})`;
      ctx.fillRect(0, 0, RECAP_W, RECAP_H);
    }
  }

  const cues: MusicCue[] = scenes.map((s, i) => ({ at: starts[i]!, kind: s.kind }));
  return { duration, draw, cues, segments: plan.segments };
}

/* ------------------------------------------------------------------ dikey (9:16) */
export const RECAP_VW = 1080;
export const RECAP_VH = 1920;

/**
 * Instagram Reels / Hikâye, TikTok, WhatsApp durumu için dikey kare: yatay videonun her karesi ortaya yerleşir,
 * arkası aynı karenin bulanığı; üstte başlık, altta özet. Her karede çağrılır (src çizildikten sonra).
 */
export function createVerticalFrame(dst: HTMLCanvasElement, src: HTMLCanvasElement, data: RecapData, L: RecapLabels) {
  dst.width = RECAP_VW;
  dst.height = RECAP_VH;
  const ctx = dst.getContext("2d")!;
  // Bulanık zemin: küçük kopyayı büyütmek her karede filtre çalıştırmaktan çok ucuz
  const tiny = document.createElement("canvas");
  tiny.width = 54;
  tiny.height = 96;
  const tctx = tiny.getContext("2d")!;
  const vw = RECAP_VW - 80, vh = vw * 9 / 16;
  const vx = 40, vy = (RECAP_VH - vh) / 2 - 40;
  const t = (s: string, x: number, y: number, w: number, size: number, color: string, spacing = 0, max = RECAP_VW - 120) => {
    ctx.save();
    ctx.font = `${w} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (spacing) (ctx as any).letterSpacing = `${spacing}px`;
    let out = s;
    while (out.length > 1 && ctx.measureText(out).width > max) out = `${out.slice(0, -2)}…`;
    ctx.fillText(out, x, y);
    ctx.restore();
  };
  return (time: number) => {
    tctx.drawImage(src, 0, 0, src.width, src.height, -58, 0, 171, 96);
    ctx.imageSmoothingQuality = "high";
    // Küçük kopya büyütülünce kare kare görünmesin: üstüne hafif bulanıklık (kenarlar boş kalmasın diye taşırılır)
    ctx.save();
    ctx.filter = "blur(28px)";
    ctx.drawImage(tiny, -80, -80, RECAP_VW + 160, RECAP_VH + 160);
    ctx.restore();
    ctx.fillStyle = "rgba(5,7,13,0.55)";
    ctx.fillRect(0, 0, RECAP_VW, RECAP_VH);
    // Üst
    t("npmrungame", RECAP_VW / 2, 250, 800, 40, "#69f0ae", 8);
    t(`${data.year} ${L.title.toLocaleUpperCase()}`, RECAP_VW / 2, 340, 900, 78, "#ffffff", 4);
    t(data.player.name, RECAP_VW / 2, 430, 700, 44, "rgba(255,255,255,0.8)");
    // Video
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 50;
    ctx.beginPath();
    ctx.roundRect(vx, vy, vw, vh, 28);
    ctx.fillStyle = "#05070d";
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(vx, vy, vw, vh, 28);
    ctx.clip();
    ctx.drawImage(src, vx, vy, vw, vh);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(vx, vy, vw, vh, 28);
    ctx.strokeStyle = "rgba(255,255,255,0.15)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    // Alt
    const tot = data.totals;
    if (tot) {
      t(`${tot.games} ${L.games} · ${tot.hours.toLocaleString()} ${L.hours}`, RECAP_VW / 2, vy + vh + 150, 900, 64, "#ffffff");
      if (tot.topGame) t(`${L.gameOfYear}: ${tot.topGame}`, RECAP_VW / 2, vy + vh + 240, 700, 38, "#fbbf24");
    }
    t(L.level(data.have.level), RECAP_VW / 2, vy + vh + 320, 700, 34, "rgba(255,255,255,0.75)");
    t("npmrungame.com", RECAP_VW / 2, RECAP_VH - 170, 800, 48, "#69f0ae", 4);
    void time;
  };
}
