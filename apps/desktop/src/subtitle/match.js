// Ekrandan okunan satırları hafızadaki metinlerle eşleştirir. Alt alta satırlar tek cümle olabilir: en uzun eşleşme kazanır.
const MAX_LINES = 5;

/** b, a'nın hemen altında ve aynı sütunda mı */
function follows(a, b) {
  const gap = b.y - (a.y + a.h);
  if (gap < -0.4 * a.h || gap > 1.1 * a.h || Math.abs(a.h - b.h) > 0.6 * Math.max(a.h, b.h)) return false;
  const near = 1.5 * a.h;
  return Math.abs(a.x - b.x) < near || Math.abs(a.x + a.w / 2 - (b.x + b.w / 2)) < near;
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** find(key) → { en, tr } | null. Döner: { items: [{ tr, left, x, y, w, h, rows, lineH, bg, fg }], missed: [satır] } */
function matchScreen(lines, find) {
  const sorted = [...lines].sort((a, b) => a.y - b.y || a.x - b.x);
  const found = [];
  for (const first of sorted) {
    const chain = [first];
    for (;;) {
      const next = chain.length < MAX_LINES && sorted.find((l) => l.y > chain.at(-1).y && follows(chain.at(-1), l));
      if (!next) break;
      chain.push(next);
    }
    for (let n = chain.length; n > 0; n--) {
      const part = chain.slice(0, n);
      const key = part.map((l) => l.key).join(" ");
      const hit = find(key);
      if (!hit) continue;
      const x = Math.min(...part.map((l) => l.x));
      const y = Math.min(...part.map((l) => l.y));
      const right = Math.max(...part.map((l) => l.x + l.w));
      const bottom = Math.max(...part.map((l) => l.y + l.h));
      // Üstünde/altında aynı soldan başlayan ama ortası farklı yazı varsa sütun sola dayalıdır
      const left = lines.some((l) => !part.includes(l) && Math.abs(l.x - x) < 0.5 * l.h && Math.abs(l.x + l.w / 2 - (x + right) / 2) > l.h);
      found.push({ key, tr: hit.tr, left, x, y, w: right - x, h: bottom - y, rows: n, lineH: Math.max(...part.map((l) => l.h)), bg: first.bg, fg: first.fg });
      break;
    }
  }
  const items = [];
  for (const f of found.sort((a, b) => b.w * b.h - a.w * a.h)) if (!items.some((i) => overlap(i, f))) items.push(f);
  return { items, missed: sorted.filter((l) => !items.some((i) => overlap(i, l))) };
}

module.exports = { matchScreen };
