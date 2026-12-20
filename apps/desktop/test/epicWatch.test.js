"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseManifest, gameExes, parseTasklist, runningGames } = require("../src/epicWatch.js");

test("Epic kurulum kaydı okunur; yarım kurulum ve bozuk kayıt atlanır", () => {
  const m = { DisplayName: "Oyun", InstallLocation: "D:\\Epic\\Oyun", LaunchExecutable: "Bin/Win64/Oyun.exe" };
  assert.deepEqual(parseManifest(JSON.stringify(m)), { name: "Oyun", dir: "D:\\Epic\\Oyun", exe: "Oyun.exe" });
  assert.equal(parseManifest(JSON.stringify({ ...m, bIsIncompleteInstall: true })), null);
  assert.equal(parseManifest("{"), null);
});

test("yardımcı programlar oyun sayılmaz, başlatıcı adı korunur", () => {
  assert.deepEqual(gameExes(["Oyun-Win64-Shipping.exe", "UnityCrashHandler64.exe", "EasyAntiCheat_Setup.exe", "oku.txt"], "OyunLauncher.exe"), [
    "oyun-win64-shipping.exe",
    "oyunlauncher.exe",
  ]);
});

test("çalışan programlardan açık oyun bulunur", () => {
  const procs = parseTasklist('"System","4","Services","0","1.024 K"\r\n"Oyun-Win64-Shipping.exe","912","Console","1","2.000.000 K"\r\n');
  const map = new Map([["oyun-win64-shipping.exe", "Oyun"], ["baska.exe", "Başka"]]);
  assert.deepEqual([...runningGames(map, procs)], ["Oyun"]);
  assert.equal(runningGames(map, parseTasklist("")).size, 0);
});
