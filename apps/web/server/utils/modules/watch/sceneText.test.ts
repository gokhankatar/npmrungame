// Çalıştır: node --test apps/web/server/utils/modules/watch/sceneText.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { lexScore, sceneTokens } from "./sceneText.ts";

test("kökler: küçük harf, kısa ve bağlaç kelimeler atılır, 5 harfe kesilir", () => {
  assert.deepEqual(sceneTokens("Bir ADAM fakir bir kıza aşık olur ve"), ["adam", "fakir", "kıza", "aşık"]);
  assert.deepEqual(sceneTokens("Astronotlar uzayda"), ["astro", "uzayd"]);
});

test("örtüşme: nadir kelime daha çok sayar", () => {
  const idf = (w: string) => (w === "astro" ? 5 : 1);
  const q = sceneTokens("astronot kayboldu");
  assert.equal(lexScore(q, new Set(["astro"]), idf), 5 / 6);
  assert.equal(lexScore(q, new Set(), idf), 0);
  assert.equal(lexScore([], new Set(["x"]), idf), 0);
});
