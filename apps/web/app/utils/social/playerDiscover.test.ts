// Çalıştır: npx tsx --test apps/web/app/utils/social/playerDiscover.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { commonOwned, FROM_LIST, FROM_PLATFORM, matchWeight, mergeOwned, visibleOwned, type OwnedRow } from "./playerDiscover.ts";

test("iki platformda oynanan oyun bir kez sayılır", () => {
  const rows = mergeOwned([[7, 60, FROM_PLATFORM], [7, 300, FROM_PLATFORM], [7, 0, FROM_LIST], [0, 90, FROM_PLATFORM]]);
  assert.deepEqual(rows, [[7, 300, FROM_PLATFORM | FROM_LIST]]);
});

test("gizli liste ve gizli platform ortak sayıya girmez", () => {
  const rows: OwnedRow[] = [[1, 500, FROM_PLATFORM], [2, 90, FROM_PLATFORM | FROM_LIST]];
  assert.deepEqual(visibleOwned(rows, { showLists: false, showPlatforms: true }), []);
  assert.deepEqual(visibleOwned(rows, { showLists: true, showPlatforms: false }), [[2, 0, 3]]);
  assert.equal(visibleOwned(rows, { showLists: true, showPlatforms: true }).length, 2);
});

test("ortak oyunlar bakan kişiye göre değişir, ikisinin de çok oynadığı önce", () => {
  const me: OwnedRow[] = [[1, 600, 1], [2, 60, 1], [3, 10, 1]];
  assert.deepEqual(commonOwned(me, [[2, 900, 1], [1, 120, 1]]).map((g) => g.id), [1, 2]);
  assert.deepEqual(commonOwned([[3, 5, 1]], [[2, 900, 1]]), []);
  assert.deepEqual(commonOwned([], []), []);
});

test("herkeste olan oyun az kişide olandan daha az ağırlık taşır", () => {
  const owners = { 1: 200, 2: 2 };
  assert.ok(matchWeight([{ id: 2, minutes: 60 }], owners) > matchWeight([{ id: 1, minutes: 60 }], owners));
  assert.equal(matchWeight([], owners), 0);
});
