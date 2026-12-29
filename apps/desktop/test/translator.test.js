const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createTranslator, validPack } = require("../src/subtitle/manager");

const pack = (o = {}) => ({ slug: "rayman", name: "Rayman", version: 1, processes: ["Rayman", "Rayman_plus"], lines: [{ key: "back", en: "Back", tr: "Geri" }], ...o });
function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), "tr-"))) {
  const s = { running: new Set(), sessions: [], usage: [] };
  const t = createTranslator({
    dir,
    pollMs: 1e6,
    processNames: async () => s.running,
    onUsage: (slug, m) => s.usage.push([slug, m]),
    start: (o) => {
      const x = { ...o, stopped: false, stop: () => { x.stopped = true; o.onEnd(); } };
      s.sessions.push(x);
      return x;
    },
  });
  return { ...s, s, t, dir };
}

test("çeviri paketi: bozuk ya da tehlikeli paket yazılmaz", () => {
  assert.ok(validPack(pack()));
  for (const bad of [null, {}, pack({ slug: "../x" }), pack({ processes: ['a" & calc'] }), pack({ processes: [] }), pack({ lines: [] }), pack({ lines: [{ key: "a", en: "a" }] })]) assert.ok(!validPack(bad));
});

test("oyun açılınca başlar, kapatınca durur, yeniden açılışta hatırlanır", async () => {
  const { s, t, dir } = setup();
  assert.equal(t.install(pack()), true);
  await t.tick();
  assert.equal(s.sessions.length, 0);
  s.running = new Set(["rayman_plus.exe"]);
  await t.tick();
  await t.tick();
  assert.equal(s.sessions.length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(s.sessions[0].file, "utf8")).back, { en: "Back", tr: "Geri" });
  assert.equal(t.list()[0].running, true);
  t.setOn("rayman", false);
  assert.equal(s.sessions[0].stopped, true);
  await t.tick();
  assert.equal(s.sessions.length, 1);
  t.install(pack({ version: 2 }));
  t.stop();
  const again = setup(dir);
  assert.deepEqual(again.t.list().map((g) => [g.slug, g.version, g.on]), [["rayman", 2, false]]);
  again.t.stop();
});

test("süre yalnızca çeviri görünürken sayılır; okuma dili yoksa ısrar edilmez", async (ctx) => {
  const { s, t } = setup();
  t.install(pack());
  s.running = new Set(["rayman.exe"]);
  await t.tick();
  ctx.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const x = s.sessions[0];
  ctx.mock.timers.tick(5 * 60_000);
  x.onVisible(true);
  ctx.mock.timers.tick(2.5 * 60_000);
  x.onVisible(false);
  ctx.mock.timers.tick(5 * 60_000);
  await t.tick();
  assert.deepEqual(s.usage, [["rayman", 2]]);
  x.onProblem("ocr_language");
  x.stop();
  await t.tick();
  assert.equal(s.sessions.length, 1);
  assert.equal(t.list()[0].problem, "ocr_language");
  t.setOn("rayman", true);
  await t.tick();
  assert.equal(s.sessions.length, 2);
  t.stop();
});
