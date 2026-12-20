"use strict";
/** Okunmamış mesaj işareti: simgenin köşesine kırmızı nokta çizer (BGRA piksel dizisi, yerinde değişir) */
function drawDot(px, size, cx, cy, r) {
  const ring = r * 1.28;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const i = (y * size + x) * 4;
      const paint = (b, g, rr, a) => {
        for (const [k, v] of [b, g, rr, 255].entries()) px[i + k] = Math.round(px[i + k] * (1 - a) + v * a);
      };
      // Koyu halka, nokta logodan ayrılsın
      paint(24, 16, 11, Math.max(0, Math.min(1, ring - d + 0.5)));
      paint(68, 68, 239, Math.max(0, Math.min(1, r - d + 0.5)));
    }
  return px;
}

/** { tray(n), overlay(n) }: n okunmamış mesaj sayısı. overlay görev çubuğu simgesinin üstüne konur */
function createBadge(nativeImage, iconPath) {
  const SIZE = 32;
  const make = (px) => nativeImage.createFromBitmap(px, { width: SIZE, height: SIZE, scaleFactor: 2 });
  const plain = nativeImage.createFromPath(iconPath).resize({ width: SIZE, height: SIZE, quality: "best" }).toBitmap();
  const normal = make(Buffer.from(plain));
  const marked = make(drawDot(Buffer.from(plain), SIZE, 23, 23, 7));
  const dot = make(drawDot(Buffer.alloc(SIZE * SIZE * 4), SIZE, 16, 16, 11));
  return { tray: (n) => (n ? marked : normal), overlay: (n) => (n ? dot : null) };
}

module.exports = { createBadge, drawDot };
