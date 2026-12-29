// Bir oyunun Türkçe altyazı oturumu: çekirdek (translator-core) → hafıza → çeviri → oyunun üstündeki katman.
const { BrowserWindow, globalShortcut, screen } = require("electron");
const { spawn } = require("child_process");
const path = require("path");
const readline = require("readline");
const { matchScreen } = require("./match");

const CONTEXT = 5;
/** Oyun açıkken çeviriyi gizler / gösterir */
const TOGGLE = "Control+Shift+F9";
const KEEP_MS = 350; // bir okumada kaçan yazı hemen silinmez, yoksa çeviri yanıp söner

/**
 * core: translator-core.exe yolu · args: hangi pencere · memory: Memory
 * translate(text, son replikler) → Promise<string> · log(olay)
 * onVisible(oyun önde ve çeviri açık mı) · onProblem("ocr_language" | "ocr_weak")
 */
function startSubtitles({ core, args, memory, translate, log = () => {}, onEnd = () => {}, onVisible = () => {}, onProblem = () => {} }) {
  const win = new BrowserWindow({
    show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false,
    webPreferences: { preload: path.join(__dirname, "overlayPreload.js"), backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, "screen-saver");
  win.setIgnoreMouseEvents(true);
  const ready = win.loadFile(path.join(__dirname, "overlay.html"));
  const send = (m) => ready.then(() => !win.isDestroyed() && win.webContents.send("subtitle", m));

  const recent = [];
  const pending = new Map();
  let scale = 1;
  let turn = 0; // ekrandaki replik; geç gelen çeviri eskiyse gösterilmez

  async function onLine(l) {
    const mine = ++turn;
    const t0 = performance.now();
    const box = { x: l.x / scale, y: l.y / scale, w: l.w / scale, h: l.h / scale };
    const hit = memory.find(l.key);
    let tr = hit?.tr;
    if (!tr) {
      send({ t: "wait", box });
      if (!pending.has(l.key)) {
        pending.set(l.key, translate(l.text, recent.slice(-CONTEXT)).then((x) => (memory.set(l.key, l.text, x), x)).finally(() => pending.delete(l.key)));
      }
      try {
        tr = await pending.get(l.key);
      } catch (e) {
        log({ t: "error", text: l.text, message: String(e?.message || e).slice(0, 160) });
        if (mine === turn) send({ t: "clear" }); // çeviri yoksa oyunun kendi altyazısı görünsün
        return;
      }
    }
    recent.push({ en: l.text, tr });
    if (recent.length > CONTEXT) recent.shift();
    if (mine === turn) send({ t: "show", tr, box });
    log({ t: "line", en: l.text, tr, from: hit ? "hafiza" : "model", ms: Math.round(performance.now() - t0), late: mine !== turn });
  }

  // Bütün ekran: yalnız hafızadakiler çevrilir; aynı metin her okumada yeniden aranmaz
  const cache = new Map();
  const find = (key) => {
    if (!cache.has(key)) {
      if (cache.size > 5000) cache.clear();
      cache.set(key, memory.find(key));
    }
    return cache.get(key);
  };
  const missed = new Set();
  let shown = [];
  let sent = "";
  let sweep = null;
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  function onScreen(m) {
    clearTimeout(sweep);
    const now = Date.now();
    const t0 = performance.now();
    const { items, missed: rest } = matchScreen(m.lines, find);
    for (const i of items) {
      // Okuma bir iki piksel oynar: aynı yazı eski yerinde ve renginde kalsın
      const old = shown.find((s) => s.tr === i.tr && Math.abs(s.x - i.x) < i.lineH / 2 && Math.abs(s.y - i.y) < i.lineH / 2);
      if (old) Object.assign(i, old);
      i.seen = now;
    }
    const kept = shown.filter((s) => now - s.seen < KEEP_MS && !items.some((i) => overlaps(i, s)));
    shown = [...items, ...kept];
    if (kept.length) sweep = setTimeout(() => onScreen(m), KEEP_MS); // ekran durduysa yeni okuma gelmez
    draw();
    for (const l of rest) {
      if (l.key.length < 4 || missed.has(l.key) || missed.size > 5000) continue;
      missed.add(l.key);
      log({ t: "missed", text: l.text });
    }
    if (items.length) log({ t: "screen", n: items.length, read: m.ms, match: Math.round(performance.now() - t0) });
  }

  function draw() {
    const items = shown.map((i) => ({ tr: i.tr, left: i.left, rows: i.rows, bg: i.bg, fg: i.fg, x: i.x / scale, y: i.y / scale, w: i.w / scale, h: i.h / scale, lineH: i.lineH / scale }));
    const next = JSON.stringify(items);
    if (next === sent) return;
    sent = next;
    send({ t: "items", items });
  }

  let shownWindow = false;
  let hiddenByUser = false;
  let greeted = false;
  const apply = () => {
    if (win.isDestroyed()) return;
    if (shownWindow && !hiddenByUser) win.showInactive();
    else win.hide();
    onVisible(shownWindow && !hiddenByUser);
  };
  const toggle = globalShortcut.register(TOGGLE, () => {
    if (!shownWindow) return;
    hiddenByUser = !hiddenByUser;
    apply();
  });

  const child = spawn(core, ["events", ...args], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  child.stderr.on("data", (d) => log({ t: "core", message: String(d).trim().slice(0, 300) }));
  child.on("error", (e) => log({ t: "error", message: e.message }));
  child.on("exit", () => {
    clearTimeout(sweep);
    if (toggle) globalShortcut.unregister(TOGGLE);
    onVisible(false);
    if (!win.isDestroyed()) win.destroy();
    onEnd();
  });
  readline.createInterface({ input: child.stdout }).on("line", (raw) => {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (win.isDestroyed()) return;
    if (m.t === "error") return onProblem(m.code);
    if (m.t === "ocr") return m.english || onProblem("ocr_weak");
    if (m.t === "window") {
      shownWindow = m.visible && m.w > 0;
      if (!shownWindow) return apply();
      const phys = { x: m.x, y: m.y, width: m.w, height: m.h };
      const dip = screen.screenToDipRect(null, phys);
      scale = m.w / dip.width;
      win.setBounds(dip);
      apply();
      if (!greeted) {
        greeted = true;
        send({ t: "hello", text: `Türkçe çeviri açık${toggle ? " · Kapat / aç: Ctrl + Shift + F9" : ""}` });
      }
    } else if (m.t === "screen") onScreen(m);
    else if (m.t === "line") void onLine(m);
    else if (m.t === "clear") {
      turn++;
      send({ t: "clear" });
    }
  });
  return { win, stop: () => child.stdin.end() };
}

module.exports = { startSubtitles };
