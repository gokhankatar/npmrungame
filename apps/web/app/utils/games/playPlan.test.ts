// Çalıştır: npx tsx --test apps/web/app/utils/games/playPlan.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readTempo, recordTempo, tempoDay, tempoHour, tempoProfile, type TempoState } from "./playTempo.ts";
import { finishSpeed, goalHours, planSchedule, remainingHours } from "./playPlan.ts";

const H = 3600_000;
const DAY = 24 * H;
// 24 Aralık 2026 Perşembe 21:00 TR (18:00 UTC)
const now = Date.UTC(2026, 11, 24, 18, 0);

test("gün ve saat Türkiye saatine göre", () => {
  assert.equal(tempoDay(Date.UTC(2026, 11, 24, 22, 30)), "2026-12-25"); // TR 01:30
  assert.equal(tempoHour(Date.UTC(2026, 11, 24, 22, 30)), 1);
});

test("tek turda gelen uzun oturum geriye yayılır, gece yarısını bölüşür", () => {
  const end = Date.UTC(2026, 11, 24, 22, 0); // TR 01:00
  const { state } = recordTempo(null, [{ end, minutes: 120, live: true }], end);
  assert.equal(state.days["2026-12-24"], 60);
  assert.equal(state.days["2026-12-25"], 60);
  assert.equal(state.hours[23], 60);
  assert.equal(state.hours[0], 60);
  assert.deepEqual(state.cur, [end - 120 * 60_000, end, 120]);
});

test("oturum: 30 dk içinde devam eden oynama aynı oturum, sonra kapanır", () => {
  let s: TempoState | null = null;
  const t0 = now;
  s = recordTempo(s, [{ end: t0, minutes: 15, live: true }], t0).state;
  s = recordTempo(s, [{ end: t0 + 15 * 60_000, minutes: 15, live: true }], t0 + 15 * 60_000).state;
  assert.equal(s.cur?.[2], 30);
  const idle = recordTempo(s, [], t0 + 60 * 60_000);
  assert.equal(idle.changed, true);
  assert.equal(idle.state.cur, null);
  assert.deepEqual(idle.state.sessions.at(-1), [t0 - 15 * 60_000, 30]);
  assert.equal(recordTempo(idle.state, [], t0 + 75 * 60_000).changed, false);
});

test("masaüstü senkronu yalnızca güne yazılır; bozuk büyük fark kırpılır", () => {
  const { state } = recordTempo(null, [
    { end: Date.parse("2026-12-22"), minutes: 90, live: false },
    { end: now, minutes: 99999, live: true },
  ], now);
  assert.equal(state.days["2026-12-22"], 90);
  assert.equal(state.hours.reduce((a, b) => a + b, 0), 16 * 60);
  assert.equal(readTempo(JSON.parse(JSON.stringify(state)))?.days["2026-12-22"], 90);
});

function history(weeks: number, perDay: (wd: number, i: number) => number): TempoState {
  const days: Record<string, number> = {};
  const total = weeks * 7;
  for (let i = 1; i <= total; i++) {
    const ms = now - i * DAY;
    const wd = (new Date(ms + 3 * H).getUTCDay() + 6) % 7;
    days[tempoDay(ms)] = perDay(wd, i);
  }
  return { v: 1, since: now - total * DAY - DAY, days, hours: Array(24).fill(0), sessions: [], cur: null, steam2w: null };
}

test("profil: hafta sonu oynayan oyuncu", () => {
  const p = tempoProfile(history(8, (wd) => (wd >= 5 ? 180 : 30)), now);
  assert.equal(p.source, "tracked");
  assert.equal(p.weeklyMin, 30 * 5 + 180 * 2);
  assert.ok(p.weekday[5]! > p.weekday[0]! * 4);
  assert.equal(p.activeDaysPerWeek, 7);
});

test("profil: az ölçümde Steam son 2 hafta ile harmanlanır", () => {
  const t = history(1, () => 60); // 7 gün, haftada 420 dk
  t.steam2w = [1400, now]; // haftada 700
  const p = tempoProfile(t, now);
  assert.equal(p.source, "mixed");
  assert.equal(p.weeklyMin, Math.round(0.5 * 420 + 0.5 * 700));
  assert.equal(tempoProfile(null, now).source, "default");
  assert.equal(tempoProfile(null, now).weeklyMin, 7 * 60);
});

test("kalan süre ve hız", () => {
  const ttb = { main: 20, extra: 40, full: null, count: 30, updatedAt: null };
  assert.equal(goalHours(ttb, "full"), 40);
  assert.deepEqual(remainingHours({ ttb, goal: "main", playedMin: 600, speed: 1.5 }), { total: 30, left: 20, nearlyDone: false });
  assert.equal(remainingHours({ ttb, goal: "main", playedMin: 3000, speed: 1 })?.nearlyDone, true);
  assert.equal(remainingHours({ ttb: null, goal: "main", playedMin: 0, speed: 1 }), null);
  assert.equal(finishSpeed([{ playedMin: 600, mainHours: 10 }]).factor, 1);
  // 3 geçerli örnek (100 sa aykırı): ortanca 1,2 → az örnekte ×1'e çekilir
  assert.equal(finishSpeed([10, 12, 15, 100].map((h) => ({ playedMin: h * 60, mainHours: 10 }))).factor, 1.08);
  assert.equal(finishSpeed(Array.from({ length: 9 }, () => ({ playedMin: 900, mainHours: 10 }))).factor, 1.5);
});

test("takvim: sıralı, mola günü, çıkış tarihi ve aralık", () => {
  const profile = { weekday: Array(7).fill(120), weeklyMin: 840, weeklyLow: 420, weeklyHigh: 1680, todayMin: 120 };
  const slots = planSchedule(
    [
      { key: "a", leftHours: 6 }, // bugün kapasite yok → yarından 3 gün
      { key: "b", leftHours: null },
      { key: "c", leftHours: 2, releaseDate: "2027-01-10" },
    ],
    profile,
    { breakDays: 1, now }
  );
  assert.deepEqual([slots[0]!.start, slots[0]!.end, slots[0]!.days], ["2026-12-25", "2026-12-27", 3]);
  assert.equal(slots[0]!.endEarly, "2026-12-25"); // iyimser: bugün de oynanır
  assert.equal(slots[0]!.endLate, "2026-12-30");
  assert.equal(slots[1]!.start, null);
  assert.deepEqual([slots[2]!.start, slots[2]!.end, slots[2]!.waitsRelease], ["2027-01-10", "2027-01-10", true]);
});
