import assert from "node:assert/strict";
import { test } from "node:test";
import { aiDay, aiDays, aiUsageIncrements, parseAiUsage } from "@npmrungame/shared/aiUsage";
import { GUIDE_IGDB_BASE, guideAppIdOfIgdb, guideIgdbId } from "@npmrungame/shared/guide";

test("kullanım sayacı: başarılı ve hatalı çağrılar, jetonlar, api + site toplanır", () => {
  const at = Date.UTC(2026, 11, 24, 18, 30); // Pasifik 10:30
  const hash = (pairs: [string, number][]) => Object.fromEntries(pairs.map(([k, v]) => [k, String(v)]));
  const api = hash(aiUsageIncrements({ model: "gemini-x", kind: "guide", ok: true, inTok: 100, outTok: 20, thinkTok: 30 }, at));
  const site = hash(aiUsageIncrements({ model: "gemini-x", kind: "scene", ok: false, code: "429" }, at));
  const d = parseAiUsage(aiDay(at), api, site);
  assert.equal(d.day, "2026-12-24");
  assert.equal(d.calls, 2);
  assert.equal(d.ok, 1);
  assert.deepEqual(d.errors, { "429": 1 });
  assert.equal(d.inTok + d.outTok + d.thinkTok, 150);
  assert.deepEqual(d.models["gemini-x"], { calls: 2, ok: 1, tokens: 150 });
  assert.deepEqual(d.kinds, { guide: 1, scene: 1 });
  assert.equal(d.hours[10], 2);
});

test("kota günü Pasifik saatiyle döner; gün listesi tekrarsız", () => {
  assert.equal(aiDay(Date.UTC(2026, 11, 25, 7, 59)), "2026-12-24");
  assert.equal(aiDay(Date.UTC(2026, 11, 25, 8, 1)), "2026-12-25");
  const days = aiDays(30, Date.UTC(2027, 2, 10, 12));
  assert.equal(days.length, 30);
  assert.equal(new Set(days).size, 30);
});

test("Steam dışı rehber numarası: IGDB aralığı Steam ve quiz film aralığıyla çakışmaz", () => {
  assert.equal(guideIgdbId(1771300), 0);
  assert.equal(guideIgdbId(guideAppIdOfIgdb(119388)), 119388);
  assert.equal(guideIgdbId(1_000_000_001), 0);
  assert.equal(guideIgdbId(GUIDE_IGDB_BASE), 0);
});
