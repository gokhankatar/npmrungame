"use strict";
/**
 * Okumalar arasında çeviriyi sabit tutar. Ekran okuma her turda biraz farklı sonuç verir; bu oynama ekrana yansımamalı:
 * yeni yazı üst üste iki okumada görülünce çıkar, yerinde duran yazı okuma kaçsa da kalır, metin gerçekten değişince hemen gider.
 */
const { similarity } = require("./memory");

const CONFIRM = 2; // bir yazının çıkması için gereken okuma
const GONE_READS = 3;
const GONE_MS = 400; // hiç okunmayan yazı bu kadar sonra kalkar
const SAME_TEXT = 0.6; // kutudaki okuma bu kadar benziyorsa aynı yazının hatalı okunuşudur
const MAX_BLUR_MS = 2500; // hatalı okunuş en çok bu kadar taşınır

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (l, t) => l.x + l.w / 2 > t.x && l.x + l.w / 2 < t.x + t.w && l.y + l.h / 2 > t.y && l.y + l.h / 2 < t.y + t.h;
const sameSpot = (a, b) => Math.abs(a.x - b.x) < b.lineH / 2 && Math.abs(a.y - b.y) < b.lineH / 2;

/** update(matchScreen sonucu, okunan satırlar, şimdi) → ekranda duracak yazılar; id aynı kaldıkça kutu aynıdır */
function createStabilizer() {
  let shown = [];
  let waiting = [];
  let nextId = 1;

  function update(items, lines, now) {
    const fresh = [];
    const seen = new Set();
    for (const i of items) {
      // Kayan listede yer değişebilir: önce aynı yerdeki, sonra yakındaki aynı yazı
      const same = (s) => s.tr === i.tr && !seen.has(s);
      const old = shown.find((s) => same(s) && sameSpot(s, i)) || shown.find((s) => same(s) && Math.abs(s.x - i.x) < i.lineH * 4 && Math.abs(s.y - i.y) < i.lineH * 4);
      if (!old) {
        fresh.push(i);
        continue;
      }
      seen.add(old);
      // Bir iki piksellik oynamada yer, boyut ve renk sabit kalır
      if (!sameSpot(old, i)) Object.assign(old, { x: i.x, y: i.y, w: i.w, h: i.h, lineH: i.lineH, rows: i.rows, left: i.left });
      Object.assign(old, { okAt: now, missing: 0, missingAt: 0 });
    }
    waiting = fresh.map((i) => {
      const w = waiting.find((p) => p.tr === i.tr && Math.abs(p.x - i.x) < i.lineH * 4 && Math.abs(p.y - i.y) < i.lineH * 4);
      return { ...i, reads: (w?.reads || 0) + 1 };
    });
    const ready = waiting.filter((w) => w.reads >= CONFIRM);
    waiting = waiting.filter((w) => w.reads < CONFIRM);

    shown = shown.filter((s) => {
      if (seen.has(s)) return true;
      if (ready.some((r) => overlap(r, s))) return false;
      const here = lines.filter((l) => inside(l, s)).sort((a, b) => a.y - b.y || a.x - b.x);
      if (here.length) {
        const like = Math.max(similarity(here.map((l) => l.key).join(" "), s.key), ...here.map((l) => (s.key.includes(l.key) && l.key.length * 3 >= s.key.length ? 1 : 0)));
        return like >= SAME_TEXT && now - s.okAt < MAX_BLUR_MS;
      }
      s.missing++;
      s.missingAt ||= now;
      return s.missing < GONE_READS || now - s.missingAt < GONE_MS;
    });
    for (const { reads, ...r } of ready) if (!shown.some((s) => overlap(r, s))) shown.push({ ...r, id: nextId++, okAt: now, missing: 0, missingAt: 0 });
    return shown;
  }
  return { update };
}

module.exports = { createStabilizer };
