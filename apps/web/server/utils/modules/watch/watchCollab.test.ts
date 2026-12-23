// Çalıştır: node --test apps/web/server/utils/modules/watch/watchCollab.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIndex, collabScore, positives } from "./watchCollabCore.ts";

const u = (...keys: string[]) => new Map(keys.map((k) => [k, 1]));

test("positives: beğeni, liste ve izledim sayılır; beğenmedim ve geç sayılmaz; sevdiklerin eklenir", () => {
  const p = positives({ a: "like", b: "dislike", c: "seen", d: "skip", e: "list" }, ["f"]);
  assert.deepEqual([...p.keys()].sort(), ["a", "c", "e", "f"]);
  assert.ok(p.get("a")! > p.get("c")!);
});

test("en az iki üyenin birlikte sevdiği yapım önerilir", () => {
  const idx = buildIndex([u("bb", "bcs"), u("bb", "bcs", "narcos"), u("bb", "narcos"), u("bb", "friends")]);
  const mine = u("bb");
  assert.ok(collabScore(idx, mine, "bcs").s > 0);
  assert.equal(collabScore(idx, mine, "bcs").via, "bb");
  // Tek üyenin birlikte sevdiği çift gürültüdür
  assert.equal(collabScore(idx, mine, "friends").s, 0);
  assert.equal(collabScore(idx, mine, "yok").s, 0);
});

test("tek yapımı olan üye çift üretmez", () => {
  const idx = buildIndex([u("a"), u("a")]);
  assert.equal(idx.users, 0);
});
