// Çalıştır: npx tsx --test apps/web/app/utils/identity/gamerIdentity.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { hourBucket, hourPercentile, identityStats, type IdentityGame } from "./gamerIdentity.ts";

const now = Date.UTC(2026, 11, 24);
const g = (appId: number, hours: number, price = 50000, extra: Partial<IdentityGame> = {}): IdentityGame => ({
  appId,
  name: `g${appId}`,
  minutes: Math.round(hours * 60),
  priceCents: price,
  isFree: false,
  turkish: false,
  ...extra,
});

test("konsol: süresi bilinmeyen ama açılmış oyun 'hiç açılmamış' sayılmaz", () => {
  const games = [g(1, 30), g(0, 0, 60000, { opened: true }), g(0, 0, 40000)];
  const s = identityStats(games, { recent2wMin: 0, accountCreatedAt: null, now });
  assert.equal(s.played, 2);
  assert.equal(s.unplayed, 1);
  assert.equal(s.unplayedValueCents, 40000);
  // ortalama yalnızca süresi bilinenlerden
  assert.equal(s.avgPlayedHours, 30);
});

test("koleksiyoncu: oyunların yarısından fazlası hiç açılmamış", () => {
  const games = [...Array.from({ length: 12 }, (_, i) => g(i + 1, 0)), ...Array.from({ length: 8 }, (_, i) => g(100 + i, 20))];
  const s = identityStats(games, { recent2wMin: 600, accountCreatedAt: null, now });
  assert.equal(s.archetype, "collector");
  assert.equal(s.unplayed, 12);
  assert.equal(s.unplayedValueCents, 12 * 50000);
  assert.equal(s.valueCents, 20 * 50000);
});

test("sadakatçi ve birikmiş oyun yılı", () => {
  const games = [g(1, 2000), g(2, 10), g(3, 0, 50000, { mainHours: 30 }), g(4, 1, 50000, { mainHours: 11 }), g(5, 0, 0, { isFree: true })];
  const s = identityStats(games, { recent2wMin: 600, accountCreatedAt: null, now });
  assert.equal(s.archetype, "loyal");
  assert.equal(s.backlog, 2); // ücretsiz oyun sayılmaz
  assert.equal(s.backlogHours, 40); // 30 + (11 - 1)
  // 40 sa / haftada 5 sa = 8 hafta → 2027
  assert.equal(s.finishYear, 2027);
  assert.equal(identityStats(games, { recent2wMin: 0, accountCreatedAt: null, now }).finishYear, null);
  // Son 2 hafta boş: hesabın ömür boyu ortalaması (1 yılda 2011 sa ≈ haftada 38 sa)
  const life = identityStats(games, { recent2wMin: 0, accountCreatedAt: now - 365.25 * 86_400_000, now });
  assert.equal(life.paceSource, "lifetime");
  assert.equal(life.finishYear, 2026);
});

test("yüzdelik: az veride gösterilmez", () => {
  assert.equal(hourBucket(0), 0);
  assert.equal(hourBucket(120), 4);
  assert.equal(hourPercentile([1, 1], 100), null);
  const hist = [10, 10, 10, 10, 10, 10, 0, 0, 0, 0, 0];
  assert.equal(hourPercentile(hist, 300), 92); // 250+ kovası: 50 altında + 5
});
