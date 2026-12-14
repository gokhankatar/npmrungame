"use strict";
const path = require("node:path");
const fs = require("node:fs");
const { app, BrowserWindow, Tray, Menu, ipcMain, safeStorage, shell, nativeImage, session } = require("electron");
const { createCore } = require("./core.js");
const { SCHEME, findDeepLinkArg, extractAuthCode } = require("./pure.js");

const ALLOW_LOCAL = !app.isPackaged || process.env.NPMRUNGAME_ALLOW_LOCAL === "1";
const SYNC_EVERY_MS = 24 * 60 * 60 * 1000;
const EPIC_LOGIN_URL =
  "https://www.epicgames.com/id/login?redirectUrl=" +
  encodeURIComponent("https://www.epicgames.com/id/api/redirect?clientId=34a02cf8f4414e29b15921876da36f9a&responseType=code");

let win = null;
let tray = null;
let loginWin = null;
let quitting = false;
let pendingPair = null; // { code, server } — kullanıcı onaylayana kadar bekler
const view = { busy: false, progress: null, message: "", error: "", loggedIn: false, hasLegendary: true };

// ---------------------------------------------------------------- yardımcılar
function legendaryBinPath() {
  const packaged = path.join(process.resourcesPath || "", "legendary.exe");
  if (app.isPackaged && fs.existsSync(packaged)) return packaged;
  const dev = path.join(__dirname, "..", "bin", "legendary.exe");
  if (fs.existsSync(dev)) return dev;
  return "legendary"; // geliştirmede PATH
}

const store = {
  encrypt(s) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("Güvenli depolama kullanılamıyor");
    return safeStorage.encryptString(s).toString("base64");
  },
  decrypt(s) {
    return safeStorage.decryptString(Buffer.from(s, "base64"));
  },
};

let core = null;
function initCore() {
  core = createCore({
    dataDir: app.getPath("userData"),
    legendaryBin: legendaryBinPath(),
    store,
    onProgress: (p) => {
      view.progress = p;
      push();
    },
  });
}

/** Legendary süreç başlattığı için sonuçlar önbellekte; yalnızca olaylardan sonra tazelenir */
async function refreshLogin() {
  view.hasLegendary = await core.legendaryAvailable();
  const cfg = await core.loadCfg();
  view.loggedIn = cfg && view.hasLegendary ? await core.isLoggedIn() : false;
}

async function snapshot() {
  const cfg = await core.loadCfg();
  return {
    version: app.getVersion(),
    paired: !!cfg,
    server: cfg ? new URL(cfg.server).host : "",
    loggedIn: !!view.loggedIn,
    hasLegendary: view.hasLegendary !== false,
    lastSyncAtMs: cfg ? cfg.lastSyncAtMs : 0,
    lastCount: cfg ? cfg.lastCount : 0,
    lastError: cfg ? cfg.lastError : "",
    autoStart: cfg ? cfg.autoStart : true,
    pending: pendingPair ? { host: new URL(pendingPair.server).host } : null,
    busy: view.busy,
    progress: view.progress,
    message: view.message,
    error: view.error,
  };
}

async function push() {
  if (win && !win.isDestroyed()) win.webContents.send("state", await snapshot());
}

function applyAutoStart(on) {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: !!on, args: ["--hidden"] });
}

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// ---------------------------------------------------------------- pencere / tepsi
function createWindow(hidden = false) {
  win = new BrowserWindow({
    width: 460,
    height: 640,
    show: !hidden,
    resizable: false,
    maximizable: false,
    title: "npmrungame Connector",
    backgroundColor: "#0b1018",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, "ui", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("close", (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide(); // tepside çalışmaya devam eder
    }
  });
}

function createTray() {
  const iconPath = path.join(__dirname, "ui", "icon.png");
  const img = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }) : nativeImage.createEmpty();
  tray = new Tray(img);
  tray.setToolTip("npmrungame Connector");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Aç", click: showWindow },
      { label: "Şimdi senkronla", click: () => void runSync() },
      { type: "separator" },
      {
        label: "Çık",
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ])
  );
  tray.on("click", showWindow);
}

// ---------------------------------------------------------------- iş akışları
async function runSync() {
  if (view.busy) return;
  view.busy = true;
  view.error = "";
  view.message = "";
  view.progress = { phase: "library" };
  await push();
  try {
    const r = await core.sync();
    view.message = `${r.count} oyun senkronlandı.`;
  } catch (e) {
    view.error = String((e && e.message) || e);
  } finally {
    view.busy = false;
    view.progress = null;
    await push();
  }
}

async function confirmPair() {
  if (!pendingPair) return;
  const { code, server } = pendingPair;
  view.busy = true;
  view.error = "";
  await push();
  try {
    await core.pair(server, code, require("node:os").hostname());
    pendingPair = null;
    applyAutoStart(true);
    await refreshLogin();
    view.message = view.loggedIn ? "Eşleşti. İlk senkron başlıyor…" : "Eşleşti. Şimdi Epic hesabına giriş yap.";
  } catch (e) {
    view.error = String((e && e.message) || e);
  } finally {
    view.busy = false;
    await push();
  }
  // Epic girişi zaten varsa (yeniden eşleştirme) doğrudan senkronla
  if (view.loggedIn && !view.error) await runSync();
}

/** Epic'in KENDİ giriş sayfası ayrı, kalıcı olmayan bir oturumda açılır; parola bize görünmez */
async function epicLogin() {
  if (loginWin && !loginWin.isDestroyed()) {
    loginWin.focus();
    return;
  }
  view.error = "";
  const partition = `epic-login-${Date.now()}`; // "persist:" yok → bellekte, kapanınca silinir
  const ses = session.fromPartition(partition);
  loginWin = new BrowserWindow({
    width: 520,
    height: 760,
    parent: win && !win.isDestroyed() ? win : undefined,
    modal: false,
    title: "Epic Games girişi",
    autoHideMenuBar: true,
    webPreferences: { partition, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  loginWin.removeMenu();
  loginWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) loginWin.loadURL(url);
    return { action: "deny" };
  });

  let handled = false;
  const check = async (url) => {
    if (handled || !/^https:\/\/www\.epicgames\.com\/id\/api\/redirect/.test(url)) return;
    handled = true;
    try {
      const text = await loginWin.webContents.executeJavaScript("document.body && document.body.innerText");
      const code = extractAuthCode(text);
      loginWin.close();
      if (!code) throw new Error("Epic kodu alınamadı. Tekrar dene.");
      view.busy = true;
      view.message = "Epic girişi doğrulanıyor…";
      await push();
      await core.loginWithCode(code);
      view.loggedIn = true;
      view.message = "Epic girişi tamam. İlk senkron başlıyor…";
      view.busy = false;
      await push();
      await runSync();
    } catch (e) {
      view.error = String((e && e.message) || e);
      view.busy = false;
      await push();
    }
  };
  loginWin.webContents.on("did-navigate", (_e, url) => void check(url));
  loginWin.webContents.on("did-redirect-navigation", (_e, url) => void check(url));
  loginWin.webContents.on("did-finish-load", () => void check(loginWin.webContents.getURL()));
  loginWin.on("closed", async () => {
    loginWin = null;
    await ses.clearStorageData().catch(() => {});
    await ses.clearCache().catch(() => {});
  });
  await loginWin.loadURL(EPIC_LOGIN_URL);
}

async function disconnect() {
  await core.logoutEpic().catch(() => {});
  await core.forget();
  view.loggedIn = false;
  applyAutoStart(false);
  pendingPair = null;
  view.message = "Bağlantı kesildi. Siteden cihazı da iptal edebilirsin.";
  view.error = "";
  await push();
}

// ---------------------------------------------------------------- derin bağlantı / tek örnek
function handleDeepLink(argv) {
  const link = findDeepLinkArg(argv, { allowLocal: ALLOW_LOCAL });
  if (!link) return;
  pendingPair = link;
  view.message = "";
  view.error = "";
  showWindow();
  void push();
}

if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient(SCHEME, process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient(SCHEME);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    showWindow();
    handleDeepLink(argv);
  });

  app.whenReady().then(async () => {
    initCore();
    await refreshLogin();
    ipcMain.handle("state:get", () => snapshot());
    ipcMain.handle("pair:confirm", () => confirmPair());
    ipcMain.handle("pair:cancel", async () => {
      pendingPair = null;
      await push();
    });
    ipcMain.handle("epic:login", () => epicLogin());
    ipcMain.handle("sync:now", () => runSync());
    ipcMain.handle("disconnect", () => disconnect());
    ipcMain.handle("autostart:set", async (_e, on) => {
      await core.patchCfg({ autoStart: !!on });
      applyAutoStart(!!on);
      await push();
    });
    ipcMain.handle("open:site", async () => {
      const cfg = await core.loadCfg();
      const origin = cfg ? cfg.server : "https://www.npmrungame.com";
      if (/^https:\/\//.test(origin)) await shell.openExternal(`${origin}/dashboard/platforms/epic`);
    });

    const hidden = process.argv.includes("--hidden");
    createWindow(hidden);
    createTray();
    handleDeepLink(process.argv);

    // Günde bir kez sessiz senkron (giriş + eşleşme varsa)
    const tick = async () => {
      const cfg = await core.loadCfg();
      if (!cfg || view.busy) return;
      if (Date.now() - cfg.lastSyncAtMs < SYNC_EVERY_MS) return;
      if (!(view.loggedIn = await core.isLoggedIn())) return;
      await runSync();
    };
    setTimeout(() => void tick(), 15_000);
    setInterval(() => void tick(), 30 * 60 * 1000);

    if (app.isPackaged) {
      try {
        const { autoUpdater } = require("electron-updater");
        autoUpdater.checkForUpdatesAndNotify().catch(() => {});
      } catch {}
    }
  });

  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("window-all-closed", () => {
    /* tepside çalışmaya devam eder */
  });
}
