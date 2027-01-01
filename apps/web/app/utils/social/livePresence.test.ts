import test from "node:test";
import assert from "node:assert/strict";
import { LIVE_GAP_MS, nextPresence, nextSince, parseLivePresence } from "./livePresence";

const MIN = 60_000;
const game = { platform: "psn" as const, game: "Kingdom Come: Deliverance II", iconUrl: null };

test("oyun varsa yazılır, kimse oynamıyorsa silinir, sorulamadıysa dokunulmaz", () => {
  assert.deepEqual(nextPresence(null, [null, game], 5), { ...game, atMs: 5 });
  assert.equal(nextPresence({ ...game, atMs: 1 }, [null, null], 5), null);
  assert.equal(nextPresence({ ...game, atMs: 1 }, [null, undefined], 5), undefined);
  // Zaten kayıt yoksa boşuna yazılmaz; yalnızca Steam bağlı üyeye bakılmaz
  assert.equal(nextPresence(null, [null], 5), undefined);
  assert.equal(nextPresence({ ...game, atMs: 1 }, [], 5), undefined);
});

test("tek başarısız tur oyuncuyu listeden düşürmez", () => {
  const now = Date.now();
  assert.ok(parseLivePresence({ ...game, atMs: now - 10 * MIN }, now));
  assert.equal(parseLivePresence({ ...game, atMs: now - 12 * MIN }, now), null);
});

test("süre sayacı kısa kopmada sürer, uzun arada ve oyun değişince yeniden başlar", () => {
  const on = (g: string) => new Map([["a", g]]);
  let s = nextSince({}, on("KCD"), 0);
  s = nextSince(s, on("KCD"), 180 * MIN);
  assert.equal(s.a!.atMs, 0);
  s = nextSince(s, new Map(), 185 * MIN);
  s = nextSince(s, on("KCD"), 190 * MIN);
  assert.equal(s.a!.atMs, 0);
  assert.equal(nextSince(s, on("Rayman"), 195 * MIN).a!.atMs, 195 * MIN);
  const gone = nextSince(s, new Map(), 190 * MIN + LIVE_GAP_MS + 1);
  assert.deepEqual(gone, {});
  assert.equal(nextSince(gone, on("KCD"), 300 * MIN).a!.atMs, 300 * MIN);
  // Eski kayıtta seenMs yok: oynayanın süresi korunur
  assert.equal(nextSince({ a: { game: "KCD", atMs: 7 } }, on("KCD"), MIN).a!.atMs, 7);
});
