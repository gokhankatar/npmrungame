"use strict";
/**
 * Ubisoft Connect: kurulu oyunları Windows kayıt defterinden okur, oynama süresini KENDİSİ ölçer.
 *
 * - Ubisoft hesabına girilmez; oturum, sahiplik ve ayar dosyalarına dokunulmaz.
 * - Kazanılan başarımlar Ubisoft'un yerel kaydından okunur (yalnızca numara + tarih; adları site bulur).
 * - Ubisoft geçmiş süreyi bilgisayarda açık tutmaz: süre yalnızca bağlandıktan sonra birikir.
 * - Steam / Epic'ten alınan Ubisoft oyunları atlanır (süreleri zaten o platformdan geliyor).
 */
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { gameExes, parseManifest, processNames, runningGames, EPIC_MANIFESTS } = require("./epicWatch.js");

const POLL_MS = 30_000;
const RESCAN_MS = 30 * 60_000;
/** İki ölçüm arası bundan uzunsa bilgisayar uyumuştur: o aralık oynanmış sayılmaz */
const MAX_STEP_MS = 90_000;
const MAX_DEPTH = 5;
/** Oyunla gelen ama oyun olmayan araç klasörleri */
const TOOL_DIR = /^(tools?|steambot|support|redist.*|_commonredist|directx|easyanticheat|battleye)$/i;
/** Ubisoft'un kendi programları */
const LAUNCHER_EXE = /^(upc|uplay.*|ubisoft.*connect.*|ubisoftextension)\.exe$/i;

/** Sabit betik, dışarıdan değer almaz. Çıktı UTF-8 JSON (reg.exe Türkçe harf ve ™ işaretini bozuyor) */
const SCRIPT = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$b = 'HKLM:\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher'
$u = 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Uplay Install '
if (!(Test-Path $b)) { '{"launcher":false,"games":[]}'; exit 0 }
$g = @()
if (Test-Path "$b\\Installs") {
  $g = @(Get-ChildItem "$b\\Installs" -ErrorAction Stop | ForEach-Object {
    $id = $_.PSChildName
    $n = (Get-ItemProperty ($u + $id) -ErrorAction SilentlyContinue).DisplayName
    @{ id = [string]$id; dir = [string]$_.GetValue('InstallDir'); name = [string]$n }
  })
}
ConvertTo-Json -InputObject @{ launcher = $true; games = $g } -Depth 3 -Compress
`;

/** "RaymanLegendsRetold" → "Rayman Legends Retold"; boşluklu adlar olduğu gibi kalır */
function gameTitle(name, dir) {
  const raw = String(name || path.win32.basename(String(dir || "").replace(/[\\/]+$/, "")))
    .replace(/[™®©]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (/\s/.test(raw)) return raw;
  return raw
    .replace(/_/g, " ")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .trim();
}

const normDir = (d) => path.win32.normalize(String(d || "")).replace(/[\\/]+$/, "").toLowerCase();

/** Betik çıktısı → { launcher, games: [{ id, title, dir }] }. Okunamazsa null (boş liste SAYILMAZ) */
function parseInstalls(out, epicDirs = []) {
  let j;
  try {
    j = JSON.parse(String(out || "").replace(/^\uFEFF/, "").trim());
  } catch {
    return null;
  }
  if (!j || typeof j.launcher !== "boolean") return null;
  const epic = new Set(epicDirs.map(normDir));
  const games = [];
  for (const g of Array.isArray(j.games) ? j.games : []) {
    const dir = String((g && g.dir) || "");
    if (!g || !/^\d{1,10}$/.test(String(g.id)) || !dir) continue;
    if (/[\\/]steamapps[\\/]/i.test(dir) || epic.has(normDir(dir))) continue;
    const title = gameTitle(g.name, dir);
    if (title) games.push({ id: String(g.id), title, dir });
  }
  return { launcher: j.launcher, games };
}

async function epicInstallDirs() {
  const files = await fs.readdir(EPIC_MANIFESTS).catch(() => []);
  const all = await Promise.all(
    files.filter((f) => f.endsWith(".item")).map(async (f) => parseManifest(await fs.readFile(path.join(EPIC_MANIFESTS, f), "utf8").catch(() => "")))
  );
  return all.filter(Boolean).map((m) => m.dir);
}

async function readInstalls() {
  if (process.platform !== "win32") return { launcher: false, games: [] };
  const out = await new Promise((resolve) =>
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")],
      { windowsHide: true, timeout: 30_000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => resolve(err ? "" : stdout)
    )
  );
  return parseInstalls(out, await epicInstallDirs());
}

async function listExes(dir, depth = 0) {
  if (depth > MAX_DEPTH) return [];
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.isFile() && /\.exe$/i.test(e.name)) out.push(e.name);
    else if (e.isDirectory() && !TOOL_DIR.test(e.name)) out.push(...(await listExes(path.join(dir, e.name), depth + 1)));
  }
  return out;
}

const SPOOL_DIR = path.join(process.env.LOCALAPPDATA || "", "Ubisoft Game Launcher", "spool");
const MAX_SPOOL = 256 * 1024;

/** Ubisoft'un başarım kaydı (protobuf: [{ {numara}, kazanma anı }]) → [[numara, saniye]]. Biçim tutmazsa null */
function parseSpool(buf) {
  let i = 0;
  const varint = (end) => {
    let v = 0;
    for (let mul = 1; i < end && mul < 2 ** 49; mul *= 128) {
      const b = buf[i++];
      v += (b & 127) * mul;
      if (b < 128) return v;
    }
    throw new Error("spool");
  };
  /** Alanları gezer; on(alan, sayı | [baş, son]) */
  const fields = (end, on) => {
    while (i < end) {
      const tag = varint(end);
      if ((tag & 7) === 0) on(tag >> 3, varint(end));
      else if ((tag & 7) === 2) {
        const stop = varint(end) + i;
        if (stop > end) throw new Error("spool");
        on(tag >> 3, stop);
        i = stop;
      } else throw new Error("spool");
    }
  };
  const out = new Map();
  try {
    fields(buf.length, (f, stop) => {
      if (f !== 1) return;
      let id = 0;
      let at = 0;
      fields(stop, (g, v) => {
        if (g === 1) fields(v, (h, n) => void (h === 1 && (id = n)));
        else if (g === 2) at = v;
      });
      if (id > 0 && id < 1e6) out.set(id, at > 1e9 && at < 1e10 ? at : 0);
    });
  } catch {
    return null;
  }
  return [...out].sort((a, b) => a[0] - b[0]);
}

/** Oyun numarası → kazanılan başarımlar. Bilgisayarda birden çok Ubisoft hesabı varsa kimin olduğu bilinemez: boş */
async function readUnlocks(dir = SPOOL_DIR) {
  const out = new Map();
  const accounts = [];
  for (const d of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory()) continue;
    const files = (await fs.readdir(path.join(dir, d.name)).catch(() => [])).filter((f) => /^\d{1,10}\.spool$/.test(f));
    if (files.length) accounts.push(files.map((f) => path.join(dir, d.name, f)));
  }
  if (accounts.length !== 1) return out;
  for (const f of accounts[0]) {
    const buf = await fs.readFile(f).catch(() => null);
    const list = buf && buf.length <= MAX_SPOOL ? parseSpool(buf) : null;
    if (list && list.length) out.set(path.basename(f, ".spool"), list);
  }
  return out;
}

const ubisoftExes = (files) => gameExes(files.filter((f) => !LAUNCHER_EXE.test(f)));

/** Yerel takvim günü (gece yarısı UTC'ye kaymasın) */
function localDay(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const emptyState = () => ({ v: 1, pcId: randomUUID(), games: {} });

/** Açık oyunlara son ölçümden beri geçen süreyi ekler */
function addPlay(state, openIds, titles, stepMs, now) {
  const ms = stepMs > 0 && stepMs <= MAX_STEP_MS ? stepMs : 0;
  for (const id of openIds) {
    const g = state.games[id] || { title: titles.get(id) || "", ms: 0, firstAt: now, lastAt: now };
    g.title = titles.get(id) || g.title;
    g.ms += ms;
    g.lastAt = now;
    state.games[id] = g;
  }
  return state;
}

/** Kurulu oyunlar + daha önce ölçülmüş (sonradan silinmiş) oyunlar → siteye giden gövde */
function buildBody(state, installs, unlocks = new Map()) {
  const ids = new Map(installs.map((g) => [g.id, g.title]));
  for (const [id, g] of Object.entries(state.games)) if (!ids.has(id) && g.ms > 0) ids.set(id, g.title);
  const games = [...ids].map(([id, title]) => {
    const g = state.games[id];
    const played = !!g && g.ms > 0;
    const unlocked = unlocks.get(id) || [];
    // Uygulama kapalıyken oynandıysa son oynama, son başarımdan anlaşılır
    const lastAt = Math.max(played ? g.lastAt : 0, ...unlocked.map((u) => u[1] * 1000));
    return {
      id,
      title,
      seconds: played ? Math.round(g.ms / 1000) : 0,
      firstPlayedAt: played ? new Date(g.firstAt).toISOString() : null,
      lastPlayedDate: lastAt ? localDay(lastAt) : null,
      unlocked,
    };
  });
  return { platform: "ubisoft", format: "ubisoft_local", pcId: state.pcId, games: games.sort((a, b) => a.id.localeCompare(b.id)) };
}

/** io: testte sahte kayıt defteri, program listesi ve saat verilir */
function createUbisoft({ dataDir, io = {} }) {
  const { installs = readInstalls, processes = processNames, exesOf = listExes, unlocks = readUnlocks, clock = Date.now, pollMs = POLL_MS } = io;
  const file = path.join(dataDir, "ubisoft.json");
  let state = null;
  let writing = Promise.resolve();

  async function load() {
    if (state) return state;
    let read = null;
    try {
      const j = JSON.parse(await fs.readFile(file, "utf8"));
      if (j && j.v === 1 && typeof j.pcId === "string" && j.games && typeof j.games === "object") read = j;
    } catch {}
    if (!state) state = read || emptyState();
    return state;
  }

  /** Yazmalar sıraya girer; yarım kalan yazma eski dosyayı bozmaz */
  function save() {
    writing = writing.catch(() => {}).then(async () => {
      if (!state) return;
      await fs.mkdir(dataDir, { recursive: true });
      const tmp = `${file}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(state));
      await fs.rename(tmp, file);
    });
    return writing;
  }

  async function snapshot() {
    const r = await installs();
    if (!r) throw new Error("Ubisoft oyunları okunamadı. Birazdan tekrar denenecek.");
    const s = await load();
    if (!r.launcher && !Object.keys(s.games).length) throw new Error("Bu bilgisayarda Ubisoft Connect bulunamadı.");
    await save();
    return buildBody(s, r.games, await unlocks());
  }

  async function clear() {
    state = null;
    await writing.catch(() => {});
    await fs.rm(file, { force: true }).catch(() => {});
  }

  /** enabled(): Ubisoft bağlı mı · onClosed(): oyun kapandı, süre hazır */
  function watch({ enabled, onClosed }) {
    if (process.platform !== "win32") return () => {};
    let byExe = new Map();
    let titles = new Map();
    let scannedAt = 0;
    let open = new Set();
    let last = 0;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        if (!(await enabled())) {
          open = new Set();
          scannedAt = 0;
          return;
        }
        if (Date.now() - scannedAt > RESCAN_MS) {
          const r = await installs();
          if (r) {
            const next = new Map();
            for (const g of r.games) for (const exe of ubisoftExes(await exesOf(g.dir))) next.set(exe, g.id);
            byExe = next;
            titles = new Map(r.games.map((g) => [g.id, g.title]));
            scannedAt = Date.now();
          }
        }
        if (!byExe.size) return;
        const procs = await processes();
        if (!procs) return;
        const now = clock();
        const current = runningGames(byExe, procs);
        // Yalnızca iki ölçümde de açık olan oyuna yazılır: süre hiç fazla çıkmaz
        const still = [...current].filter((id) => open.has(id));
        if (still.length) {
          addPlay(await load(), still, titles, now - last, now);
          await save();
        }
        const closed = [...open].some((id) => !current.has(id));
        open = current;
        last = now;
        if (closed) void Promise.resolve(onClosed()).catch(() => {});
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void tick().catch(() => {}), pollMs);
    void tick().catch(() => {});
    return () => clearInterval(timer);
  }

  return { snapshot, clear, watch };
}

module.exports = { createUbisoft, gameTitle, parseInstalls, ubisoftExes, addPlay, buildBody, parseSpool, readUnlocks, localDay, emptyState, readInstalls, MAX_STEP_MS };
