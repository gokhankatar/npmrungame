"use strict";
/**
 * Epic oyunu kapanınca haber verir: süre ve başarımlar o an oturur, zamanlayıcı beklenmez.
 * Yalnızca çalışan programların ADINA bakar; hiçbir yere göndermez.
 */
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");

const POLL_MS = 30_000;
/** Kurulu oyun listesi bu aralıkla yeniden okunur (yeni kurulan oyun görünsün) */
const RESCAN_MS = 30 * 60_000;
/** Epic süreyi oyun kapandıktan biraz sonra yazar */
const SETTLE_MS = 60_000;
const MAX_DEPTH = 5;
/** Epic'in kurulum kayıtları */
const EPIC_MANIFESTS = path.join(process.env.ProgramData || "C:\\ProgramData", "Epic", "EpicGamesLauncher", "Data", "Manifests");
/** Oyun klasörlerinde bulunan ama oyunun kendisi olmayan programlar */
const HELPER = /crash|report|redist|setup|unins|install|easyanticheat|battleye|beservice|helper|prereq|dxweb|vc_?redist|updater|webhelper|cefprocess|launcher/i;

/** Epic'in kurulum kaydı (.item) → { name, dir, exe } */
function parseManifest(raw) {
  let j;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!j || !j.InstallLocation || j.bIsIncompleteInstall === true) return null;
  return { name: String(j.DisplayName || j.AppName || ""), dir: String(j.InstallLocation), exe: path.win32.basename(String(j.LaunchExecutable || "")) };
}

/** Klasördeki programlardan oyuna ait olanlar (küçük harf). Başlatıcı adı her zaman dahil */
function gameExes(files, launchExe) {
  const names = files.map((f) => path.win32.basename(f).toLowerCase()).filter((f) => f.endsWith(".exe") && !HELPER.test(f));
  if (launchExe && launchExe.toLowerCase().endsWith(".exe")) names.push(launchExe.toLowerCase());
  return [...new Set(names)];
}

/** `tasklist /fo csv /nh` çıktısı → program adları */
function parseTasklist(out) {
  const names = new Set();
  for (const line of String(out || "").split(/\r?\n/)) {
    const m = line.match(/^"([^"]+)"/);
    if (m) names.add(m[1].toLowerCase());
  }
  return names;
}

/** exe adı → oyun adı haritası + çalışanlar → açık oyunlar */
function runningGames(byExe, processes) {
  const open = new Set();
  for (const [exe, game] of byExe) if (processes.has(exe)) open.add(game);
  return open;
}

async function listExes(dir, depth = 0) {
  if (depth > MAX_DEPTH) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const e of entries) {
    if (e.isFile() && /\.exe$/i.test(e.name)) out.push(e.name);
    else if (e.isDirectory()) out.push(...(await listExes(path.join(dir, e.name), depth + 1)));
  }
  return out;
}

async function installedGames(manifestDir) {
  const byExe = new Map();
  const files = await fs.readdir(manifestDir).catch(() => []);
  for (const f of files.filter((x) => x.endsWith(".item"))) {
    const g = parseManifest(await fs.readFile(path.join(manifestDir, f), "utf8").catch(() => ""));
    if (!g || !g.name) continue;
    for (const exe of gameExes(await listExes(g.dir), g.exe)) byExe.set(exe, g.name);
  }
  return byExe;
}

const processNames = () =>
  new Promise((resolve) =>
    execFile("tasklist", ["/fo", "csv", "/nh"], { windowsHide: true, timeout: 15_000, maxBuffer: 4 * 1024 * 1024 }, (err, out) =>
      resolve(err ? null : parseTasklist(out))
    )
  );

/** enabled(): Epic bağlı mı. onClosed(oyunAdı): oyun kapandı ve süre oturdu */
function startEpicWatch({ enabled, onClosed }) {
  if (process.platform !== "win32") return () => {};
  let byExe = new Map();
  let scannedAt = 0;
  let open = new Set();
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      if (!(await enabled())) return void (open = new Set());
      if (Date.now() - scannedAt > RESCAN_MS) {
        byExe = await installedGames(EPIC_MANIFESTS);
        scannedAt = Date.now();
      }
      if (!byExe.size) return;
      const procs = await processNames();
      if (!procs) return;
      const now = runningGames(byExe, procs);
      for (const g of open) if (!now.has(g)) setTimeout(() => onClosed(g), SETTLE_MS);
      open = now;
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void tick().catch(() => {}), POLL_MS);
  void tick().catch(() => {});
  return () => clearInterval(timer);
}

module.exports = { EPIC_MANIFESTS, startEpicWatch, processNames, parseManifest, gameExes, parseTasklist, runningGames };
