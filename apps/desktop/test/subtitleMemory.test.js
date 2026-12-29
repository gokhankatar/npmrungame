const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Memory } = require("../src/subtitle/memory");
const { matchScreen } = require("../src/subtitle/match");

test("çeviri hafızası: birebir, okuma hatası, sayı farkı, kalıcılık", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tm-")), "oyun.json");
  const m = new Memory(file);
  m.set("quick grab the lums before they fly away", "Quick!", "Çabuk!");
  m.set("well done only 47 more to rescue", "47", "47 kaldı");
  assert.equal(m.find("quick grab the lums before they fly away").tr, "Çabuk!");
  assert.equal(m.find("quick grab the lurns before they fly away").tr, "Çabuk!");
  assert.equal(m.find("well done only 41 more to rescue"), null);
  assert.equal(m.find("follow me and dont look down"), null);
  assert.equal(new Memory(file).lines.size, 2);
});

test("sayılı şablon ve kısa metin", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tm-")), "oyun.json");
  fs.writeFileSync(file, JSON.stringify({ a: { en: "Rescue {0} Teensies", tr: "{0} Teensy kurtar" }, b: { en: "{0} / {1}", tr: "{0} / {1}" }, back: { en: "Back", tr: "Geri" } }));
  const m = new Memory(file);
  assert.equal(m.find("rescue 12 teensies").tr, "12 Teensy kurtar");
  assert.equal(m.find("rescue many teensies"), null);
  assert.equal(m.find("3 10"), null);
  assert.equal(m.find("back").tr, "Geri");
  assert.equal(m.find("pack"), null);
  m.set("ui language", "UI Language", "Arayüz Dili");
  assert.equal(m.find("ul language").tr, "Arayüz Dili");
});

test("ekran eşleşmesi: alt alta satırlar tek cümle, ayrı yazılar ayrı", () => {
  const line = (key, x, y, w = 300) => ({ key, text: key, x, y, w, h: 30, bg: "#000000", fg: "#ffffff" });
  const mem = { "remember youre a muse": "Unutma, ilham perisisin", back: "Geri", remember: "Unutma" };
  const r = matchScreen([line("remember", 100, 100), line("youre a muse", 100, 135), line("back", 100, 900, 80), line("xyz", 900, 900)], (k) => (mem[k] ? { tr: mem[k] } : null));
  assert.deepEqual(r.items.map((i) => i.tr).sort(), ["Geri", "Unutma, ilham perisisin"]);
  assert.equal(r.items.find((i) => i.rows === 2).h, 65);
  assert.deepEqual(r.missed.map((l) => l.key), ["xyz"]);
});
