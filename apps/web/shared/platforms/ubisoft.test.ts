import assert from "node:assert/strict";
import { test } from "node:test";
import { fillAchievements, mergeUbisoftPcs, normalizeUbisoftLocal, steamAchNumbers } from "./ubisoft.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const now = "2027-01-01T12:00:00.000Z";
const body = (pcId: string, games: unknown[]) => ({ platform: "ubisoft", format: "ubisoft_local", pcId, games });
const game = (seconds: number, lastPlayedDate: string | null = "2027-01-01") => ({ id: "5782", title: "Rayman", seconds, firstPlayedAt: seconds ? now : null, lastPlayedDate });

test("ölçülmemiş süre bilinmiyor sayılır, bozuk kayıt atlanır", () => {
  const s = normalizeUbisoftLocal(body(A, [game(0, null), { id: "../x", title: "Kötü", seconds: 5 }]), now)!;
  assert.equal(s.records.length, 1);
  assert.equal(s.records[0]!.playtimeSeconds, null);
  assert.equal(s.coverage!.rejected.invalid, 1);
  assert.equal(normalizeUbisoftLocal(body("bozuk", []), now), null);
});

test("iki bilgisayarın süresi toplanır, aynı bilgisayar iki kez sayılmaz", () => {
  const prev = [{ externalGameId: "5782", title: "Rayman", byPc: { [A]: 600, [B]: 1200 }, lastPlayedDate: "2026-12-30" }, { externalGameId: "9", title: "Yalnız B", byPc: { [B]: 60 } }, { externalGameId: "8", title: "Silinmiş", byPc: {} }];
  const s = normalizeUbisoftLocal(body(A, [game(900)]), now)!;
  const r = mergeUbisoftPcs(s.records, A, prev);
  assert.deepEqual(r.map((g) => [g.externalGameId, g.playtimeSeconds]), [["5782", 2100], ["9", 60]]);
  assert.equal(r[0]!.lastPlayedDate, "2027-01-01");
});

test("başarımlar: kazanılan geri gitmez, adlar yalnızca numaralar tutarsa eklenir", () => {
  const s = normalizeUbisoftLocal(body(A, [{ ...game(0), unlocked: [[2, 1_767_200_000], ["x", 1], [3, 0]] }]), now)!;
  const prev = [{ externalGameId: "5782", title: "Rayman", byPc: {}, achievements: { state: "known", total: 3, unlocked: 1, items: [{ id: "1", unlocked: true, unlockedAt: now }, { id: "3", unlocked: false }] } }];
  const a = mergeUbisoftPcs(s.records, A, prev)[0]!.achievements!;
  assert.deepEqual(a.items!.map((i) => i.id).sort(), ["1", "2", "3"]);
  assert.equal(a.total, null);

  const meta = (id: string, hidden = false) => ({ id, name: `Ad ${id}`, description: null, hidden, iconUrl: null });
  const full = fillAchievements(a, [meta("1", true), meta("2"), meta("3"), meta("4", true)]);
  assert.deepEqual([full.unlocked, full.total, full.items![0]!.name, full.items![3]!.name], [3, 4, "Ad 1", null]);
  assert.equal(fillAchievements(a, [meta("1"), meta("2")]), a);

  assert.deepEqual(steamAchNumbers(["FC5_Ach_1", "FC5_Ach_12"]), [1, 12]);
  assert.deepEqual(steamAchNumbers(["001", "012"]), [1, 12]);
  assert.equal(steamAchNumbers(["A_1", "B_2"]), null);
  assert.equal(steamAchNumbers(["WIN", "LOSE"]), null);
});
