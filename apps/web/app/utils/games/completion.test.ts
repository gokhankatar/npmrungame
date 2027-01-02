import assert from "node:assert/strict";
import test from "node:test";
import { cleanTtb, displayRatios, evaluateCompletion, type TtbTimes } from "./completion";

const ttb = (main: number | null, extra: number | null, full: number | null, count = 8): TtbTimes => ({ main, extra, full, count, updatedAt: null });

test("ana hikâye süresi yoksa yan içerik ve eksiksiz yine gösterilir", () => {
  const t = cleanTtb(ttb(null, 21, 32));
  const r = evaluateCompletion({ minutes: 10.5 * 60, ttb: t, kind: "unknown" });
  assert.equal(r.label, "playing");
  assert.deepEqual(displayRatios(r, t, 10.5 * 60), { main: null, extra: 0.5, full: 10.5 / 32 });
});
test("ana hikâye süresi yoksa oyun süreyle bitmiş sayılmaz", () => {
  const r = evaluateCompletion({ minutes: 500 * 60, ttb: ttb(null, 21, 32), kind: "unknown" });
  assert.equal(r.story, null);
  assert.equal(r.ratios.main, null);
});
test("tek bildirim bile gösterilir, az veri uyarısıyla", () => {
  const r = evaluateCompletion({ minutes: 60, ttb: ttb(10, null, null, 1), kind: "story" });
  assert.equal(r.insufficient, false);
  assert.equal(r.lowSample, true);
});
test("yalnızca eksiksiz süresi ya da hiç süre yoksa yetersiz veri", () => {
  assert.equal(evaluateCompletion({ minutes: 60, ttb: ttb(null, null, 284), kind: "unknown" }).label, "insufficient");
  assert.equal(evaluateCompletion({ minutes: 60, ttb: null, kind: "unknown" }).label, "insufficient");
});
test("çelişen süreler ayıklanır", () => {
  assert.equal(cleanTtb(ttb(null, 3678, 180)), null);
  assert.equal(cleanTtb(ttb(null, 60, 30))?.full, null);
});
