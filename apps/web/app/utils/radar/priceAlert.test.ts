// Çalıştır: npx tsx --test apps/web/app/utils/radar/priceAlert.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { observePrice, priceText, type PriceObs } from "./priceAlert.ts";

const DAY = 86_400_000;
const t0 = Date.UTC(2026, 11, 1);
const o = (final: number, cut = 0, initial = 6000): PriceObs => ({ final, initial, cut, currency: "USD", isFree: false });

test("izleme yeniyken yalnızca büyük indirimde haber, tarihi dip denmez", () => {
  let r = observePrice(null, 1, o(6000), t0);
  assert.equal(r.alert, null);
  r = observePrice(r.watch, 1, o(4500, 25), t0 + DAY); // %25: henüz güvenilir dip yok
  assert.equal(r.alert, null);
  r = observePrice(r.watch, 1, o(3000, 50), t0 + 2 * DAY);
  assert.deepEqual(r.alert && [r.alert.kind, r.alert.price], ["cut", 3000]);
  // Aynı fiyat: tekrar haber yok
  assert.equal(observePrice(r.watch, 1, o(3000, 50), t0 + 3 * DAY).alert, null);
});

test("30 gün izledikten sonra en düşük fiyat: tarihi dip", () => {
  let w = observePrice(null, 2, o(6000), t0).watch;
  w = observePrice(w, 2, o(4800, 20), t0 + 10 * DAY).watch; // %20 ama güven yok, haber yok
  w = observePrice(w, 2, o(6000), t0 + 20 * DAY).watch;
  const r = observePrice(w, 2, o(4800, 20), t0 + 40 * DAY);
  assert.equal(r.alert?.kind, "low");
  // Daha da düşerse yine haber
  assert.equal(observePrice(r.watch, 2, o(4200, 30), t0 + 41 * DAY).alert?.kind, "low");
});

test("indirim bitip aynı fiyata dönünce bir hafta sonra yeniden haber", () => {
  let r = observePrice(null, 3, o(3000, 50), t0);
  assert.equal(r.alert?.kind, "cut");
  r = observePrice(r.watch, 3, o(6000), t0 + 8 * DAY);
  assert.equal(r.watch.notifiedPrice, null);
  assert.equal(observePrice(r.watch, 3, o(3000, 50), t0 + 60 * DAY).alert?.kind, "low");
});

test("ücretsiz / fiyatsız ve para birimi değişimi", () => {
  assert.equal(observePrice(null, 4, { final: null, initial: null, cut: 0, currency: null, isFree: true }, t0).alert, null);
  const w = observePrice(null, 5, { final: 30000, initial: 30000, cut: 0, currency: "TRY", isFree: false }, t0).watch;
  const r = observePrice(w, 5, o(2000, 0), t0 + DAY);
  assert.equal(r.watch.currency, "USD");
  assert.equal(r.watch.low, 2000);
  assert.equal(priceText(44900, "TRY"), "449 TL");
  assert.equal(priceText(1299, "USD", true), "$12.99");
});

test("mağazanın tarihi en düşüğü biliniyorsa ilk gün de 'en düşük' denir", () => {
  const r = observePrice(null, 0, { final: 15000, initial: 50000, cut: 70, currency: "TRY", isFree: false, knownLow: 15000 }, t0);
  assert.equal(r.alert?.kind, "low");
  const s = observePrice(null, 0, { final: 30000, initial: 50000, cut: 40, currency: "TRY", isFree: false, knownLow: 15000 }, t0);
  assert.equal(s.alert, null);
  assert.equal(priceText(87450, "TRY"), "874,50 TL");
});
