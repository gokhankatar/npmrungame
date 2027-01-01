"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createUbisoft, gameTitle, parseInstalls, ubisoftExes, addPlay, addFocus, buildBody, parseSpool, readUnlocks, localDay, emptyState, MAX_STEP_MS } = require("../src/ubisoft.js");
const { parseDeepLink, snapshotFingerprint } = require("../src/pure.js");

test("bitişik ad ayrılır, düzgün ad korunur", () => {
  assert.equal(gameTitle("RaymanLegendsRetold"), "Rayman Legends Retold");
  assert.equal(gameTitle("Assassin's Creed® Valhalla"), "Assassin's Creed Valhalla");
  assert.equal(gameTitle("", "D:/Ubi/FarCry6/"), "Far Cry 6");
});

test("Steam ve Epic kopyaları atlanır; bozuk çıktı boş liste sayılmaz", () => {
  const out = JSON.stringify({
    launcher: true,
    games: [
      { id: "1", dir: "D:/Ubi/Anno 1800/", name: "Anno 1800" },
      { id: "2", dir: "D:\\Steam\\steamapps\\common\\Far Cry 5", name: "Far Cry 5" },
      { id: "3", dir: "E:/Epic/Trackmania/", name: "Trackmania" },
      { id: "x", dir: "D:/a", name: "Bozuk" },
    ],
  });
  assert.deepEqual(parseInstalls(out, ["E:\\Epic\\Trackmania"]).games.map((g) => g.title), ["Anno 1800"]);
  assert.equal(parseInstalls(""), null);
  assert.deepEqual(parseInstalls('{"launcher":false,"games":[]}'), { launcher: false, games: [] });
});

test("Ubisoft'un kendi programları oyun sayılmaz", () => {
  assert.deepEqual(ubisoftExes(["ACValhalla.exe", "upc.exe", "UbisoftConnectInstaller.exe", "UplayWebCore.exe"]), ["acvalhalla.exe"]);
});

test("süre birikir; uyku aralığı eklenmez; silinen oyunun süresi kalır", () => {
  const s = emptyState();
  const t = new Map([["1", "Anno 1800"]]);
  const now = new Date(2027, 0, 1, 0, 30).getTime();
  addPlay(s, ["1"], t, 30_000, now);
  addPlay(s, ["1"], t, 30_000, now + 30_000);
  addPlay(s, ["1"], t, MAX_STEP_MS + 1, now + 9e6);
  assert.equal(s.games["1"].ms, 60_000);
  const b = buildBody(s, [{ id: "2", title: "Far Cry 6" }]);
  assert.deepEqual(b.games.map((g) => [g.id, g.seconds, g.lastPlayedDate]), [["1", 60, "2027-01-01"], ["2", 0, null]]);
  assert.equal(localDay(now), "2027-01-01");
});

test("önceki süre Windows kaydından gelir, ölçülen süreyle iki kez sayılmaz", () => {
  const H = 3_600_000;
  const s = emptyState();
  const game = (focus) => [{ id: "1", title: "Rayman", focus }];
  const hours = () => buildBody(s, game(0)).games[0].seconds / 3600;
  addFocus(s, game(4 * H));
  assert.equal(hours(), 4);
  assert.deepEqual([buildBody(s, game(0)).games[0].firstPlayedAt, buildBody(s, game(0)).games[0].lastPlayedDate], [null, null]);
  // Uygulama açıkken 1 saat: Windows da aynı saati yazar
  for (let i = 0; i < 120; i++) addPlay(s, ["1"], new Map([["1", "Rayman"]]), 30_000, 1_800_000_000_000 + i * 30_000);
  addFocus(s, game(5 * H));
  assert.equal(hours(), 5);
  // Uygulama kapalıyken 2 saat daha
  addFocus(s, game(7 * H));
  assert.equal(hours(), 7);
  // Windows kaydı sıfırlandı; oyun silindi
  addFocus(s, game(0));
  assert.equal(hours(), 7);
  assert.equal(buildBody(s, []).games[0].seconds, 7 * 3600);
  // Açıp kapatma oynama sayılmaz
  assert.deepEqual(addFocus(emptyState(), game(20_000)).games, {});
});

test("başarım kaydı numara + tarih olarak okunur; bozuk kayıt ve birden çok hesap atlanır", async () => {
  const buf = Buffer.from("0a0a0a02083010aac3d0d9060a0a0a02080110eee5d0d906", "hex");
  const list = parseSpool(buf);
  assert.deepEqual(list.map((x) => x[0]), [1, 48]);
  assert.equal(new Date(list[1][1] * 1000).toISOString().slice(0, 10), "2026-12-29");
  assert.equal(parseSpool(buf.subarray(0, 20)), null);
  assert.equal(parseSpool(Buffer.from("rastgele")), null);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spool-test-"));
  fs.mkdirSync(path.join(dir, "a"));
  fs.writeFileSync(path.join(dir, "a", "5782.spool"), buf);
  const one = await readUnlocks(dir);
  assert.equal(one.get("5782").length, 2);
  const g = buildBody(emptyState(), [{ id: "5782", title: "Rayman" }], one).games[0];
  assert.deepEqual([g.seconds, g.unlocked.length, g.lastPlayedDate], [0, 2, localDay(list[1][1] * 1000)]);
  fs.mkdirSync(path.join(dir, "b"));
  fs.writeFileSync(path.join(dir, "b", "1.spool"), buf);
  assert.equal((await readUnlocks(dir)).size, 0);
  fs.rmSync(dir, { recursive: true });
});

test("süre değişince parmak izi değişir; eşitleme bağlantısı Ubisoft'u tanır", () => {
  const body = (seconds) => ({ games: [{ id: "1", title: "A", seconds }] });
  assert.notEqual(snapshotFingerprint(body(1)), snapshotFingerprint(body(2)));
  assert.equal(parseDeepLink("npmrungame://sync?platform=ubisoft").platform, "ubisoft");
  assert.equal(parseDeepLink("npmrungame://sync?platform=origin"), null);
});

test("oyun açıkken süre ölçülür, kapanınca haber verilir, yeniden açılışta süre kalır", { skip: process.platform !== "win32" }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ubisoft-test-"));
  let procs = new Set();
  let now = Date.now();
  let closed = 0;
  let on = true;
  const io = {
    installs: async () => ({ launcher: true, games: [{ id: "7", title: "Anno 1800", dir: "x" }] }),
    exesOf: async () => ["Anno1800.exe"],
    processes: async () => procs,
    clock: () => (now += 30_000),
    pollMs: 10,
  };
  const u = createUbisoft({ dataDir, io });
  const stop = u.watch({ enabled: async () => on, onClosed: () => void closed++ });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(60);
  assert.equal((await u.snapshot()).games[0].seconds, 0);
  procs = new Set(["anno1800.exe"]);
  await wait(250);
  procs = new Set();
  await wait(80);
  const seconds = (await u.snapshot()).games[0].seconds;
  assert.ok(seconds >= 60 && seconds % 30 === 0, `süre ${seconds}`);
  assert.equal(closed, 1);
  // Bağlı değilken ölçülmez
  on = false;
  procs = new Set(["anno1800.exe"]);
  await wait(80);
  stop();
  await wait(50);
  const again = await createUbisoft({ dataDir, io }).snapshot();
  assert.equal(again.games[0].seconds, seconds);
  await u.clear();
  assert.equal(fs.existsSync(path.join(dataDir, "ubisoft.json")), false);
  fs.rmSync(dataDir, { recursive: true, force: true });
});
