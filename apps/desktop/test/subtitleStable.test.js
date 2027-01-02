const test = require("node:test");
const assert = require("node:assert");
const { createStabilizer } = require("../src/subtitle/stable");
const { matchScreen } = require("../src/subtitle/match");

const STEP = 130; // bir okumanın süresi
const line = (key, x, y, w = 300) => ({ key, text: key, x, y, w, h: 30, bg: "#101010", fg: "#ffffff" });
const mem = { "new game": "Yeni Oyun", continue: "Devam", options: "Ayarlar", "remember you are a muse": "Unutma, ilham perisisin", remember: "Hatırla" };
const find = (k) => (mem[k] ? { tr: mem[k] } : null);

/** okumalar: her tur ekrandan okunan satırlar. Döner: her turda görünen yazılar ve kaç kez görünüp kaybolduğu */
function play(reads) {
  const s = createStabilizer();
  let on = new Map();
  let changes = 0;
  const frames = reads.map((lines, n) => {
    const shown = s.update(matchScreen(lines, find).items, lines, 1000 + n * STEP).map((i) => ({ ...i }));
    const now = new Map(shown.map((i) => [i.id, i]));
    changes += [...now.keys()].filter((k) => !on.has(k)).length + [...on.keys()].filter((k) => !now.has(k)).length;
    on = now;
    return shown;
  });
  return { frames, changes, last: frames.at(-1).map((i) => i.tr).sort() };
}
const menu = () => [line("new game", 100, 100), line("continue", 100, 200), line("options", 100, 300)];

test("duran menü: okuma kaçsa, bozuk okunsa ve titrese de kutular sabit", () => {
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const reads = Array.from({ length: 300 }, () =>
    menu().flatMap((l) => {
      const r = rnd();
      if (r < 0.15) return []; // hiç okunmadı
      const key = r < 0.3 ? `${l.key.slice(0, -2)}xq` : l.key; // hatalı okundu
      return [{ ...l, key, x: l.x + Math.round(rnd() * 6 - 3), y: l.y + Math.round(rnd() * 6 - 3) }];
    }),
  );
  const r = play([menu(), menu(), ...reads]);
  assert.ok(r.changes <= 5, `görünüp kaybolma: ${r.changes}`);
  const first = r.frames[2].find((i) => i.tr === "Devam");
  for (const f of r.frames.slice(2)) {
    const now = f.find((i) => i.id === first.id);
    if (now) assert.deepEqual([now.x, now.y, now.w], [first.x, first.y, first.w]);
  }
});

test("tek okumalık yanlış eşleşme ekrana çıkmaz, gerçek yazı ikinci okumada çıkar", () => {
  assert.equal(play([[], [line("options", 500, 500)], [], []]).changes, 0);
  assert.deepEqual(play([[line("options", 500, 500)], [line("options", 500, 500)]]).last, ["Ayarlar"]);
});

test("metin aynı yerde değişince eski çeviri hemen kalkar", () => {
  const sub = [line("continue", 100, 200)];
  const other = [line("the castle is burning down", 100, 200)];
  assert.deepEqual(play([sub, sub, other]).last, []);
  assert.deepEqual(play([sub, sub, [], [], [], [], []]).last, []);
});

test("iki satırlık cümle bir okumada yarım eşleşince kısa çeviriye atlamaz", () => {
  const full = [line("remember", 100, 100), line("you are a muse", 100, 135)];
  const half = [line("remember", 100, 100), line("you ore o muze", 100, 135)];
  const r = play([full, full, half, full, half, full]);
  assert.deepEqual(r.last, ["Unutma, ilham perisisin"]);
  assert.equal(r.changes, 1);
});

test("kayan listede kutu yazıyla birlikte gider", () => {
  const r = play(Array.from({ length: 12 }, (_, n) => [line("options", 100, 300 - n * 25)]));
  assert.equal(r.changes, 1);
  assert.equal(r.frames.at(-1)[0].y, 25);
});
