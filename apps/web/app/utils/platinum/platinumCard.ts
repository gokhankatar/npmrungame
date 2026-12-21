/**
 * Platin paylaşım kartı: tarayıcıda canvas'a çizilir, PNG olarak indirilir / paylaşılır.
 * v: 1080×1350 (Instagram gönderi, WhatsApp, dikey) · h: 1600×900 (X, LinkedIn, Discord)
 * Tasarım: oyunun bulanık görseli üstünde gümüş-buz platin ışıltısı, büyük kapak, platin madalyonu, istatistikler.
 * Sunucu bu dosyanın yalnızca tiplerini kullanır (çizim tarayıcıda).
 */
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

export type PlatinumPlatform = "psn" | "steam" | "xbox" | "epic";
export type PlatinumShareGame = {
  name: string;
  platform: PlatinumPlatform;
  got: number;
  total: number;
  /** Oynama süresi (dk) */
  minutes: number;
  /** Son kupa / başarım anı (ms); bilinmiyorsa null */
  at: number | null;
  /** Dikey kapak */
  cover: string | null;
  /** Geniş görsel (arka plan) */
  art: string | null;
};
export type PlatinumShare = { player: { name: string; photo: string | null; level: number }; games: PlatinumShareGame[] };

export type PlatinumLabels = {
  /** "PLATİN" ya da "%100" başlığı */
  title: (p: PlatinumPlatform) => string;
  subtitle: (p: PlatinumPlatform) => string;
  trophies: (p: PlatinumPlatform) => string;
  hours: string;
  date: (ms: number) => string;
  level: (l: number) => string;
};

export const CARD_SIZE = { v: { w: 1080, h: 1350 }, h: { w: 1600, h: 900 } } as const;
const FONT = `Montserrat, "Segoe UI", system-ui, sans-serif`;
const PLAT_NAME: Record<PlatinumPlatform, string> = { psn: "PlayStation", steam: "Steam", xbox: "Xbox", epic: "Epic Games" };
/** Logo: MDI yazı tipi glifi ya da SVG yolu (24×24) */
const PLAT_GLYPH: Partial<Record<PlatinumPlatform, string>> = { psn: "\u{F0414}", steam: "\u{F04D3}", xbox: "\u{F05B9}" };
const MDI_FONT = `"Material Design Icons"`;
function drawLogo(ctx: CanvasRenderingContext2D, p: PlatinumPlatform, cx: number, cy: number, size: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  const glyph = PLAT_GLYPH[p];
  if (glyph) {
    ctx.font = `${size}px ${MDI_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(glyph, cx, cy);
  } else {
    const path = EPIC_GAMES_ICON.replace(/^svg:/, "");
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.fill(new Path2D(path));
  }
  ctx.restore();
}
const PLAT_COLOR: Record<PlatinumPlatform, string> = { psn: "#2f6bff", steam: "#66c0f4", xbox: "#22c55e", epic: "#e5e7eb" };

const cache = new Map<string, Promise<HTMLImageElement | null>>();
function img(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  if (!cache.has(url))
    cache.set(
      url,
      new Promise((res) => {
        const i = new Image();
        i.crossOrigin = "anonymous";
        i.onload = () => res(i);
        i.onerror = () => res(null);
        setTimeout(() => res(null), 20_000);
        i.src = url;
      })
    );
  return cache.get(url)!;
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
/** Görseli kutuyu dolduracak şekilde kırparak çizer */
function cover(ctx: CanvasRenderingContext2D, im: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / im.width, h / im.height);
  const sw = w / s, sh = h / s;
  ctx.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, x, y, w, h);
}
function fit(ctx: CanvasRenderingContext2D, s: string, max: number) {
  let out = s;
  while (out.length > 1 && ctx.measureText(out).width > max) out = `${out.slice(0, -2)}…`;
  return out;
}
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, weight: number, size: number, color: string | CanvasGradient, align: CanvasTextAlign = "left", max = 0, spacing = 0) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  if (spacing) (ctx as any).letterSpacing = `${spacing}px`;
  ctx.fillText(max ? fit(ctx, s, max) : s, x, y);
  ctx.restore();
}
/** Adı en fazla iki satıra böler */
function lines(ctx: CanvasRenderingContext2D, s: string, size: number, max: number) {
  ctx.font = `900 ${size}px ${FONT}`;
  const out: string[] = [];
  let line = "";
  for (const w of s.split(/\s+/)) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > max && line) {
      out.push(line);
      line = w;
    } else line = next;
  }
  if (line) out.push(line);
  if (out.length > 2) out.splice(1, out.length - 1, fit(ctx, out.slice(1).join(" "), max));
  return out;
}
/** Gümüş-buz platin geçişi */
function platinum(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, "#f8fbff");
  g.addColorStop(0.35, "#b9cbe6");
  g.addColorStop(0.55, "#ffffff");
  g.addColorStop(0.8, "#8fa8cc");
  g.addColorStop(1, "#e6eefb");
  return g;
}

/** Platin madalyonu: metalik halka + kupa */
function medal(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.shadowColor = "rgba(190,215,255,0.75)";
  ctx.shadowBlur = r * 0.8;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = platinum(ctx, cx - r, cy - r, cx + r, cy + r);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
  const inner = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r * 0.8);
  inner.addColorStop(0, "#3a4a66");
  inner.addColorStop(1, "#0b1222");
  ctx.fillStyle = inner;
  ctx.fill();
  // Kupa
  const s = r / 60;
  ctx.save();
  ctx.translate(cx, cy + 2 * s);
  ctx.scale(s, s);
  ctx.fillStyle = platinum(ctx, -30, -34, 30, 34);
  ctx.beginPath();
  ctx.moveTo(-22, -30);
  ctx.lineTo(22, -30);
  ctx.lineTo(20, -6);
  ctx.quadraticCurveTo(16, 10, 0, 14);
  ctx.quadraticCurveTo(-16, 10, -20, -6);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = ctx.fillStyle;
  ctx.beginPath();
  ctx.arc(-24, -16, 9, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(24, -16, 9, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  ctx.fillRect(-4, 13, 8, 10);
  rounded(ctx, -15, 22, 30, 8, 3);
  ctx.fill();
  ctx.restore();
}

/** Kartı çizer (görselleri bekler). Aynı tuvale yeniden çağrılabilir. */
export async function drawPlatinumCard(canvas: HTMLCanvasElement, game: PlatinumShareGame, player: PlatinumShare["player"], fmt: "v" | "h", L: PlatinumLabels) {
  const { w: W, h: H } = CARD_SIZE[fmt];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  await Promise.all([document.fonts?.load(`900 100px Montserrat`), document.fonts?.load(`30px ${MDI_FONT}`, "\u{F0414}")].map((p) => p?.catch(() => null)));
  const [cv, art, av] = await Promise.all([img(game.cover), img(game.art), img(player.photo)]);
  const coverImg = cv || art;
  const bgImg = art || cv;

  // Arka plan: oyunun bulanık görseli + koyu perde + platin ışıltısı
  ctx.fillStyle = "#060912";
  ctx.fillRect(0, 0, W, H);
  if (bgImg) {
    ctx.save();
    ctx.filter = "blur(36px) saturate(1.2)";
    ctx.globalAlpha = 0.55;
    cover(ctx, bgImg, -80, -80, W + 160, H + 160);
    ctx.restore();
  }
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, "rgba(6,9,18,0.55)");
  shade.addColorStop(0.55, "rgba(6,9,18,0.72)");
  shade.addColorStop(1, "rgba(6,9,18,0.95)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.32, 10, W * 0.5, H * 0.32, Math.max(W, H) * 0.65);
  glow.addColorStop(0, "rgba(200,220,255,0.28)");
  glow.addColorStop(1, "rgba(200,220,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  // Çapraz ışık çizgileri
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  for (let i = -H; i < W; i += 46) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + H * 0.6, H);
    ctx.stroke();
  }
  ctx.restore();
  // İnce platin çerçeve
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = platinum(ctx, 0, 0, W, H);
  ctx.globalAlpha = 0.6;
  rounded(ctx, 18, 18, W - 36, H - 36, 34);
  ctx.stroke();
  ctx.restore();

  const pad = fmt === "v" ? 70 : 80;
  // Üst: marka ve platform
  text(ctx, "npmrungame", pad, pad + 10, 800, 30, "#69f0ae", "left", 0, 4);
  ctx.save();
  ctx.font = `800 26px ${FONT}`;
  const pn = PLAT_NAME[game.platform];
  const pw = ctx.measureText(pn).width + 74;
  rounded(ctx, W - pad - pw, pad - 12, pw, 46, 23);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fill();
  ctx.strokeStyle = `${PLAT_COLOR[game.platform]}aa`;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  drawLogo(ctx, game.platform, W - pad - pw + 32, pad + 11, 30, game.platform === "epic" ? "#ffffff" : PLAT_COLOR[game.platform]);
  text(ctx, pn, W - pad - pw + 56, pad + 11, 800, 26, "#ffffff");

  // Kapak
  const cw = fmt === "v" ? 430 : 420;
  const ch = cw * 4 / 3;
  const cx = fmt === "v" ? (W - cw) / 2 : pad + 40;
  const cy = fmt === "v" ? 150 : (H - ch) / 2 + 20;
  ctx.save();
  ctx.shadowColor = "rgba(180,205,255,0.55)";
  ctx.shadowBlur = 60;
  rounded(ctx, cx - 6, cy - 6, cw + 12, ch + 12, 30);
  ctx.fillStyle = platinum(ctx, cx, cy, cx + cw, cy + ch);
  ctx.fill();
  ctx.restore();
  ctx.save();
  rounded(ctx, cx, cy, cw, ch, 24);
  ctx.clip();
  if (coverImg) cover(ctx, coverImg, cx, cy, cw, ch);
  else {
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(cx, cy, cw, ch);
  }
  // Kapakta parlama
  const sheen = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  sheen.addColorStop(0, "rgba(255,255,255,0)");
  sheen.addColorStop(0.45, "rgba(255,255,255,0)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0.22)");
  sheen.addColorStop(0.56, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(cx, cy, cw, ch);
  ctx.restore();
  medal(ctx, cx + cw - 10, cy + ch - 10, fmt === "v" ? 74 : 70);

  // Metin bloğu
  const tx = fmt === "v" ? W / 2 : cx + cw + 110;
  const align: CanvasTextAlign = fmt === "v" ? "center" : "left";
  const maxW = fmt === "v" ? W - pad * 2 : W - tx - pad;
  let y = fmt === "v" ? cy + ch + 95 : cy + 40;
  text(ctx, L.title(game.platform), tx, y, 900, fmt === "v" ? 40 : 38, platinum(ctx, tx - 200, y - 20, tx + 200, y + 20), align, 0, 14);
  y += fmt === "v" ? 70 : 76;
  const nameSize = fmt === "v" ? 66 : 70;
  const ls = lines(ctx, game.name, nameSize, maxW);
  ls.forEach((l, i) => text(ctx, l, tx, y + i * (nameSize + 8), 900, nameSize, "#ffffff", align, maxW));
  y += ls.length * (nameSize + 8) + (fmt === "v" ? 6 : 14);
  text(ctx, L.subtitle(game.platform), tx, y, 600, 30, "rgba(226,236,255,0.75)", align, maxW);

  // İstatistik kutuları
  const stats = [
    { v: `${game.got}/${game.total}`, k: L.trophies(game.platform) },
    ...(game.minutes > 0 ? [{ v: String(Math.round(game.minutes / 60)), k: L.hours }] : []),
    ...(game.at ? [{ v: L.date(game.at), k: "" }] : []),
  ];
  const bw = fmt === "v" ? 290 : 250, bh = 118, gap = 22;
  const rowW = stats.length * bw + (stats.length - 1) * gap;
  const bx0 = fmt === "v" ? (W - rowW) / 2 : tx;
  const by = fmt === "v" ? y + 60 : y + 64;
  stats.forEach((s, i) => {
    const x = bx0 + i * (bw + gap);
    ctx.save();
    rounded(ctx, x, by, bw, bh, 22);
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.fill();
    ctx.strokeStyle = "rgba(200,220,255,0.22)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    if (s.k) {
      text(ctx, s.v, x + bw / 2, by + 46, 900, 44, "#ffffff", "center", bw - 24);
      text(ctx, s.k.toLocaleUpperCase(), x + bw / 2, by + 88, 700, 20, "rgba(200,220,255,0.75)", "center", bw - 20, 3);
    } else text(ctx, s.v, x + bw / 2, by + bh / 2, 800, 32, "#ffffff", "center", bw - 24);
  });

  // Alt: oyuncu ve adres
  const fy = H - pad - 4;
  const r = 34;
  ctx.save();
  ctx.beginPath();
  ctx.arc(pad + r, fy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#69f0ae";
  ctx.stroke();
  ctx.clip();
  if (av) cover(ctx, av, pad, fy - r, r * 2, r * 2);
  else {
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(pad, fy - r, r * 2, r * 2);
    text(ctx, player.name.charAt(0).toUpperCase(), pad + r, fy, 800, 32, "#69f0ae", "center");
  }
  ctx.restore();
  text(ctx, player.name, pad + r * 2 + 20, fy - 14, 800, 30, "#ffffff", "left", W / 2 - pad - r * 2);
  text(ctx, L.level(player.level), pad + r * 2 + 20, fy + 20, 600, 22, "rgba(255,255,255,0.65)");
  text(ctx, "npmrungame.com", W - pad, fy, 800, 30, "#69f0ae", "right", 0, 2);
}

/** Tuvali PNG dosyasına çevirir */
export function cardFile(canvas: HTMLCanvasElement, name: string): Promise<File | null> {
  return new Promise((res) =>
    canvas.toBlob((b) => res(b ? new File([b], name, { type: "image/png" }) : null), "image/png")
  );
}
