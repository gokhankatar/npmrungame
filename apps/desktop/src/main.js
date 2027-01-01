"use strict";
const path = require("node:path");
const fs = require("node:fs");
const { app, dialog, BrowserWindow, Tray, Menu, ipcMain, safeStorage, shell, nativeImage, session, Notification, powerMonitor } = require("electron");
const { pathToFileURL } = require("node:url");
const { createCore } = require("./core.js");
const { SCHEME, PLATFORM_NAMES, findDeepLinkArg, extractAuthCode, updateToastXml } = require("./pure.js");
const { CLIENT_ID, parseNintendoCallback } = require("./nintendo.js");
const { startLocalAgent } = require("./localAgent.js");
const { createSite } = require("./site.js");
const { createBadge } = require("./badge.js");
const { startEpicWatch, processNames } = require("./epicWatch.js");
const { createTranslator } = require("./subtitle/manager.js");
const { startSubtitles } = require("./subtitle/session.js");
const { Memory } = require("./subtitle/memory.js");
const { findOldShortcuts, removeOldShortcuts } = require("./oldShortcut.js");

// Eski adı "npmrungame Connector": bağlantılar ve şifreli girişler aynı klasörde kalsın
app.setPath("userData", process.env.NPMRUNGAME_DATA_DIR && !app.isPackaged ? process.env.NPMRUNGAME_DATA_DIR : path.join(app.getPath("appData"), "npmrungame-connector"));
app.setAppUserModelId("com.npmrungame.connector");

/** Geliştirirken başka adres verilebilir: NPMRUNGAME_URL=http://localhost:4100 */
const SITE_ORIGIN = (!app.isPackaged && process.env.NPMRUNGAME_URL) || "https://www.npmrungame.com";
const ICON = path.join(__dirname, "ui", "icon.png");

// localhost da kabul: yerel Setup ile test; canlı site yalnızca prod origin gönderir
const ALLOW_LOCAL = true;
/** Tepside arka plan senkron aralığı (PC açık + Connector çalışıyor olmalı) */
/** Epic: başarımlar Keşfet akışına hızlı düşsün. Nintendo ve Ubisoft: başarım yok, seyrek yeter. */
const SYNC_EVERY_MS = { epic: 20 * 60 * 1000, nintendo: 60 * 60 * 1000, ubisoft: 60 * 60 * 1000 };
/** Zamanlayıcının kontrol aralığı (senkron yalnızca SYNC_EVERY_MS dolunca başlar) */
const TICK_MS = 5 * 60 * 1000;
const EPIC_LOGIN_URL =
  "https://www.epicgames.com/id/login?redirectUrl=" +
  encodeURIComponent("https://www.epicgames.com/id/api/redirect?clientId=34a02cf8f4414e29b15921876da36f9a&responseType=code");
const NPF_SCHEME = `npf${CLIENT_ID}`;

/** Eşitleme penceresi (eski Connector ekranı); yalnızca gerekince açılır */
let win = null;
let site = null;
let tray = null;
let badge = null;
let unread = 0;
let loginWin = null;
let quitting = false;
let pendingPair = null; // { code, server }
let pendingNintendoAuth = null; // { verifier, state }

/* ── Güncelleme (electron-updater, GitHub releases) ──
 * Panel "Güncelle" der → indir → bitince sessiz kur + yeniden başlat.
 * Yeniden açılışta hemen senkronlar; pencere güncellemeden önce açıksa yine açılır. */
const UPDATE_CHECK_EVERY_MS = 60 * 60 * 1000;
const update = { state: "idle", version: "", error: "", percent: 0, installWhenReady: false };
const updateState = () => ({ state: update.state, version: update.version, percent: Math.round(update.percent || 0), error: update.error });
let updater = null;

function postUpdateMarker() {
  return path.join(app.getPath("userData"), "post-update.json");
}
/** Güncelleme sonrası ilk açılışsa { visible } döner (pencere açık mıydı) ve işareti siler */
function consumePostUpdateMarker() {
  try {
    const p = postUpdateMarker();
    if (!fs.existsSync(p)) return null;
    const m = JSON.parse(fs.readFileSync(p, "utf8"));
    fs.unlinkSync(p);
    return { visible: !!m.visible };
  } catch {
    return null;
  }
}
/** Kullanıcı güncellemeyi kendisi istediyse ekranda ilerlemeyi göster; arka plandaki indirme sessiz */
function showUpdate(mode, percent) {
  if (update.installWhenReady) site.updateScreen({ mode, percent, version: update.version });
}

/**
 * Yeni sürüm indi: Windows'un sağ altında kart ("Şimdi güncelle" / "Sonra"). Her sürüm için bir kez.
 * Kullanıcı güncellemeyi zaten panelden istediyse gösterilmez (kurulum hemen başlar).
 */
function notifyUpdateReady(version) {
  if (update.installWhenReady || !Notification.isSupported()) return;
  const seenFile = path.join(app.getPath("userData"), "update-notified.json");
  try {
    if (JSON.parse(fs.readFileSync(seenFile, "utf8")).version === version) return;
  } catch {}
  try {
    fs.writeFileSync(seenFile, JSON.stringify({ version, at: Date.now() }));
  } catch {}
  // Windows bildirimi paketin (asar) içindeki dosyayı okuyamaz: logo veri klasörüne kopyalanır
  let logo = "";
  try {
    const out = path.join(app.getPath("userData"), "toast-logo.png");
    if (!fs.existsSync(out)) fs.writeFileSync(out, fs.readFileSync(ICON));
    logo = pathToFileURL(out).href;
  } catch {}
  const toast =
    process.platform === "win32"
      ? new Notification({ toastXml: updateToastXml({ version, logo }) })
      : new Notification({ title: "Güncelleme var!", body: `npmrungame v${version} seni bekliyor. Kurmak için tıkla.`, icon: ICON });
  toast.on("click", () => site.show());
  toast.show();
}

function getUpdater() {
  if (!app.isPackaged) return null;
  if (updater) return updater;
  try {
    updater = require("electron-updater").autoUpdater;
  } catch {
    return null;
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on("checking-for-update", () => {
    update.state = "checking";
  });
  updater.on("update-available", (info) => {
    update.state = "downloading";
    update.version = (info && info.version) || "";
    update.percent = 0;
    showUpdate("downloading", 0);
  });
  updater.on("download-progress", (p) => {
    update.percent = p.percent;
    showUpdate("downloading", p.percent);
  });
  updater.on("update-not-available", () => {
    update.state = "latest";
    update.installWhenReady = false;
    site.updateScreen(null);
  });
  updater.on("error", (e) => {
    update.state = "error";
    update.error = String((e && e.message) || e).slice(0, 160);
    update.installWhenReady = false;
    site.updateScreen(null);
  });
  updater.on("update-downloaded", (info) => {
    update.state = "downloaded";
    update.version = (info && info.version) || update.version;
    void trayMenu();
    notifyUpdateReady(update.version);
    if (update.installWhenReady) void installDownloadedUpdate();
  });
  return updater;
}

async function installDownloadedUpdate() {
  const u = getUpdater();
  if (!u) return;
  showUpdate("installing");
  // Süren bir senkronu yarıda kesme
  for (let i = 0; i < 120 && view.busy; i++) {
    await new Promise((r) => setTimeout(r, 1000));
  }
  try {
    fs.writeFileSync(postUpdateMarker(), JSON.stringify({ at: Date.now(), visible: site.window().isVisible() }));
  } catch {}
  update.state = "installing";
  quitting = true;
  // isSilent: kurulum penceresi yok · isForceRunAfter: kurulunca yeniden aç
  // Pencere açıksa "kapanıp yeniden açılacak" yazısı okunabilsin
  void session.defaultSession.cookies.flushStore().catch(() => {});
  setTimeout(() => u.quitAndInstall(true, true), site.window().isVisible() ? 2500 : 300);
}

/** Panelden gelen "Güncelle" isteği */
function requestUpdate() {
  const u = getUpdater();
  if (!u) return { ok: false, state: "unsupported" };
  if (update.state === "installing") return { ok: true, state: "installing" };
  update.installWhenReady = true;
  if (update.state === "downloading") showUpdate("downloading");
  if (update.state === "downloaded") {
    void installDownloadedUpdate();
    return { ok: true, state: "installing" };
  }
  if (update.state !== "downloading" && update.state !== "checking") {
    update.error = "";
    u.checkForUpdates().catch(() => {});
  }
  return { ok: true, state: update.state === "downloading" ? "downloading" : "checking" };
}
/** Panelden "Güncellemeleri kontrol et": yalnızca bakar. Yeni sürüm varsa arka planda iner; kurmak için ayrıca "Güncelle" gerekir */
function checkUpdate() {
  const u = getUpdater();
  if (!u) return { ok: false, ...updateState(), state: "unsupported" };
  if (!["checking", "downloading", "downloaded", "installing"].includes(update.state)) {
    update.error = "";
    update.state = "checking";
    u.checkForUpdates().catch(() => {});
  }
  return { ok: true, ...updateState() };
}
const view = {
  busy: false,
  progress: null,
  message: "",
  error: "",
  platform: null,
  epicLoggedIn: false,
  nintendoLoggedIn: false,
  hasLegendary: true,
  platforms: [],
};

let translator = null;
/** Oyun ekranını okuyan yardımcı program (translator-core) */
function translatorCorePath() {
  return app.isPackaged ? path.join(process.resourcesPath, "translator-core.exe") : path.join(__dirname, "..", "bin", "translator", "translator-core.exe");
}

function legendaryBinPath() {
  const packaged = path.join(process.resourcesPath || "", "legendary.exe");
  if (app.isPackaged && fs.existsSync(packaged)) return packaged;
  const dev = path.join(__dirname, "..", "bin", "legendary.exe");
  if (fs.existsSync(dev)) return dev;
  return "legendary";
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
      if (progressTap) progressTap(p);
      push();
    },
  });
}

async function refreshLogin() {
  view.hasLegendary = await core.legendaryAvailable();
  const all = await core.loadAll();
  view.platform = all.active;
  view.platforms = Object.keys(all.platforms || {});
  view.epicLoggedIn = all.platforms.epic && view.hasLegendary ? await core.isEpicLoggedIn() : false;
  view.nintendoLoggedIn = all.platforms.nintendo ? await core.isNintendoLoggedIn() : false;
}

function isActiveLoggedIn() {
  if (view.platform === "nintendo") return view.nintendoLoggedIn;
  if (view.platform === "epic") return view.epicLoggedIn;
  // Ubisoft'ta hesap girişi yok
  if (view.platform === "ubisoft") return true;
  return false;
}

async function snapshot() {
  const all = await core.loadAll();
  const cfg = all.active ? all.platforms[all.active] : null;
  return {
    version: app.getVersion(),
    paired: !!cfg,
    platform: all.active || null,
    platforms: Object.keys(all.platforms || {}),
    server: cfg ? new URL(cfg.server).host : "",
    loggedIn: isActiveLoggedIn(),
    epicLoggedIn: !!view.epicLoggedIn,
    nintendoLoggedIn: !!view.nintendoLoggedIn,
    hasLegendary: view.hasLegendary !== false,
    lastSyncAtMs: cfg ? cfg.lastSyncAtMs : 0,
    lastCount: cfg ? cfg.lastCount : 0,
    lastError: cfg ? cfg.lastError : "",
    autoStart: all.autoStart !== false,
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
  // Uygulamanın eski adıyla yazılmış kayıt artık olmayan dosyayı gösterir
  app.setLoginItemSettings({ openAtLogin: false, name: "electron.app.npmrungame Connector" });
  app.setLoginItemSettings({ openAtLogin: !!on, args: ["--hidden"] });
}

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow(hidden = false) {
  win = new BrowserWindow({
    width: 460,
    height: 680,
    show: !hidden,
    resizable: false,
    maximizable: false,
    title: "Oyun eşitleme",
    icon: ICON,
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
      win.hide();
    }
  });
}

async function trayMenu() {
  const auto = (await core.loadAll()).autoStart !== false && app.getLoginItemSettings({ args: ["--hidden"] }).openAtLogin;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "npmrungame'i aç", click: () => site.show() },
      ...(update.state === "downloaded" ? [{ label: `Yeni sürümü kur (${update.version})`, click: () => requestUpdate() }] : []),
      { label: "Oyun eşitleme", click: showWindow },
      { label: "Şimdi eşitle", click: () => void syncPlatforms({ force: true, manual: true }) },
      { type: "separator" },
      {
        label: "Windows ile başlat",
        type: "checkbox",
        checked: auto,
        enabled: app.isPackaged,
        click: (i) => void setAutoStart(i.checked),
      },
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
}

async function setAutoStart(on) {
  await core.setAutoStart(on);
  applyAutoStart(on);
  await trayMenu();
  await push();
}

/** Tarayıcıdan eklenmiş eski kısayol varsa bir kez sorar; istenirse tarayıcıya kaldırtır */
async function offerOldShortcutRemoval() {
  const asked = path.join(app.getPath("userData"), "old-shortcut-asked");
  const w = site.window();
  if (!w || w.isDestroyed() || !w.isVisible() || fs.existsSync(asked)) return;
  const old = await findOldShortcuts();
  if (!old.length || w.isDestroyed()) return;
  fs.writeFileSync(asked, "");
  const { response } = await dialog.showMessageBox(w, {
    type: "question",
    title: "npmrungame",
    message: "Eski npmrungame kısayolunu kaldıralım mı?",
    detail: "Bu bilgisayara siteyi daha önce tarayıcıdan eklemişsin. Artık uygulama var, eskisine gerek kalmadı. Hesabın ve oyunların silinmez.\n\nTarayıcın bir onay penceresi açacak, orada da Kaldır'a bas.",
    buttons: ["Kaldır", "Kalsın"],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (response !== 0) return;
  // İki simgenin adı aynı: tarayıcı kendi kısayolunu silerken bizimkini de götürürse geri koy
  const ours = path.join(app.getPath("desktop"), "npmrungame.lnk");
  const had = app.isPackaged && fs.existsSync(ours);
  const removed = await removeOldShortcuts(old);
  if (removed && had && !fs.existsSync(ours)) shell.writeShortcutLink(ours, "create", { target: process.execPath, appUserModelId: "com.npmrungame.connector" });
}

/** Okunmamış mesaj: saatin yanındaki ve görev çubuğundaki simgede kırmızı nokta */
function showUnread(n) {
  unread = n;
  if (!tray) return;
  const text = n ? `npmrungame · ${n} okunmamış mesaj` : "npmrungame";
  tray.setImage(badge.tray(n));
  tray.setToolTip(text);
  const w = site.window();
  if (w && !w.isDestroyed()) w.setOverlayIcon(badge.overlay(n), n ? text : "");
}

function createTray() {
  tray = new Tray(badge.tray(0));
  showUnread(unread);
  void trayMenu();
  tray.on("click", () => site.show());
}

/** Site penceresinden gelen eşleştirme: kullanıcı "Bağla"ya kendi penceremizde bastı, ayrıca onay sorulmaz */
async function pairFromSite({ code, server }) {
  pendingPair = { code, server };
  view.message = "";
  view.error = "";
  showWindow();
  await confirmPair();
}

/** opts.manual=false: otomatik zamanlayıcı (değişiklik yoksa gönderim atlanır) */
/**
 * Bağlı ve oturumu açık tüm platformları sırayla senkronlar.
 * force=false: yalnızca süresi gelenler (otomatik zamanlayıcı).
 */
async function syncPlatforms({ force = false, manual = false } = {}) {
  if (view.busy) return;
  const all = await core.loadAll();
  for (const [plat, slot] of Object.entries(all.platforms || {})) {
    const every = SYNC_EVERY_MS[plat] || SYNC_EVERY_MS.nintendo;
    if (!force && Date.now() - (slot.lastSyncAtMs || 0) < every) continue;
    if (plat === "epic") {
      if (!(await core.isEpicLoggedIn())) continue;
    } else if (plat === "nintendo") {
      if (!(await core.isNintendoLoggedIn())) continue;
    } else if (plat !== "ubisoft") continue;
    await runSync(plat, { manual });
  }
}

async function runSync(platform, opts = { manual: true }) {
  if (view.busy) return { ok: false, reason: "busy" };
  view.busy = true;
  view.error = "";
  view.message = "";
  view.progress = { phase: "library" };
  await push();
  try {
    const r = await core.sync({ ...(platform ? { platform } : {}), manual: opts.manual !== false });
    const label = PLATFORM_NAMES[r.platform] || "Platform";
    view.message = r.skipped
      ? `${label}: değişiklik yok, güncel.`
      : `${label}: ${r.count} oyun senkronlandı.`;
    return { ok: true, platform: r.platform, count: r.count };
  } catch (e) {
    view.error = String((e && e.message) || e);
    return { ok: false, error: view.error };
  } finally {
    view.busy = false;
    view.progress = null;
    await refreshLogin();
    await push();
  }
}

async function confirmPair() {
  if (!pendingPair) return;
  const { code, server } = pendingPair;
  view.busy = true;
  view.error = "";
  await push();
  let pairedPlatform = null;
  try {
    const r = await core.pair(server, code, require("node:os").hostname());
    pairedPlatform = r.platform;
    pendingPair = null;
    applyAutoStart(true);
    await refreshLogin();
    if (pairedPlatform === "ubisoft") {
      view.message = "Eşleşti. Oyunların okunuyor…";
    } else if (pairedPlatform === "nintendo") {
      view.message = view.nintendoLoggedIn
        ? "Eşleşti. İlk senkron başlıyor…"
        : "Eşleşti. Şimdi Nintendo Account ile giriş yap.";
    } else {
      view.message = view.epicLoggedIn
        ? "Eşleşti. İlk senkron başlıyor…"
        : "Eşleşti. Şimdi Epic hesabına giriş yap.";
    }
  } catch (e) {
    view.error = String((e && e.message) || e);
  } finally {
    view.busy = false;
    await push();
  }
  if (!view.error && isActiveLoggedIn()) await runSync(pairedPlatform);
}

/**
 * Epic giriş penceresi: yönlendirmedeki kodu döner; pencere kapatılırsa null.
 * Her girişte ayrı, sonra silinen bir oturum kullanılır (çerez kalmaz).
 */
function openEpicLogin() {
  if (loginWin && !loginWin.isDestroyed()) {
    loginWin.focus();
    return Promise.resolve(undefined);
  }
  const partition = `epic-login-${Date.now()}`;
  const ses = session.fromPartition(partition);
  const parent = (site && site.window()) || win;
  loginWin = new BrowserWindow({
    width: 520,
    height: 760,
    parent: parent && !parent.isDestroyed() ? parent : undefined,
    modal: false,
    title: "Epic Games girişi",
    autoHideMenuBar: true,
    webPreferences: { partition, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const lw = loginWin;
  lw.removeMenu();
  lw.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) lw.loadURL(url);
    return { action: "deny" };
  });
  return new Promise((resolve, reject) => {
    let handled = false;
    const check = async (url) => {
      if (handled || !/^https:\/\/www\.epicgames\.com\/id\/api\/redirect/.test(url)) return;
      handled = true;
      try {
        const text = await lw.webContents.executeJavaScript("document.body && document.body.innerText");
        const code = extractAuthCode(text);
        lw.close();
        if (!code) reject(new Error("Epic kodu alınamadı. Tekrar dene."));
        else resolve(code);
      } catch (e) {
        reject(e);
      }
    };
    lw.webContents.on("did-navigate", (_e, url) => void check(url));
    lw.webContents.on("did-redirect-navigation", (_e, url) => void check(url));
    lw.webContents.on("did-finish-load", () => void check(lw.webContents.getURL()));
    lw.on("closed", async () => {
      loginWin = null;
      if (!handled) resolve(null);
      await ses.clearStorageData().catch(() => {});
      await ses.clearCache().catch(() => {});
    });
    lw.loadURL(EPIC_LOGIN_URL).catch(() => {});
  });
}

async function epicLogin() {
  view.error = "";
  try {
    const code = await openEpicLogin();
    if (!code) return;
    view.busy = true;
    view.message = "Epic girişi doğrulanıyor…";
    await push();
    await core.loginWithCode(code);
    await core.setActive("epic").catch(() => {});
    view.epicLoggedIn = true;
    view.message = "Epic girişi tamam. İlk senkron başlıyor…";
    view.busy = false;
    await push();
    await runSync("epic");
  } catch (e) {
    view.error = String((e && e.message) || e);
    view.busy = false;
    await push();
  }
}

/** Senkron sırasındaki ilerleme siteye de akar (Epic'i siteden bağlarken) */
let progressTap = null;

/**
 * Siteden tek adımda Epic bağlama: eşleştir → (gerekirse) Epic girişi → doğrula → oyunları oku → gönder.
 * Her adım emit ile sitedeki listeye yazılır; hata hangi adımda olduysa orada gösterilir.
 */
async function epicConnect({ code }, emit) {
  let at = "pair";
  const step = (name, extra = {}) => {
    if (name !== "error" && name !== "done") at = name;
    try {
      emit({ step: name, ...extra });
    } catch {}
  };
  if (view.busy) return step("error", { at, error: "Uygulama şu an başka bir senkron yapıyor, birazdan tekrar dene." });
  try {
    step("pair");
    if (!/^[\w-]{6,80}$/.test(String(code || ""))) throw new Error("Eşleştirme kodu geçersiz.");
    await core.pair(SITE_ORIGIN, String(code), require("node:os").hostname());
    pendingPair = null;
    applyAutoStart(true);
    await refreshLogin();
    if (view.hasLegendary === false) throw new Error("Epic bileşeni bulunamadı. Uygulamayı yeniden kur.");
    if (!(await core.isEpicLoggedIn())) {
      step("login");
      const authCode = await openEpicLogin();
      if (authCode === undefined) throw new Error("Epic giriş penceresi zaten açık.");
      if (!authCode) throw new Error("Giriş penceresi kapatıldı.");
      step("verify");
      await core.loginWithCode(authCode);
    }
    await core.setActive("epic").catch(() => {});
    view.epicLoggedIn = true;
    step("sync", { progress: { phase: "library" } });
    progressTap = (p) => step("sync", { progress: p });
    const r = await runSync("epic");
    if (!r || !r.ok) throw new Error((r && (r.error || r.reason)) || "Senkron başarısız.");
    step("done", { count: r.count || 0 });
  } catch (e) {
    step("error", { at, error: String((e && e.message) || e).slice(0, 300) });
  } finally {
    progressTap = null;
    await push();
  }
}

/** Nintendo Account PKCE — redirect npf…://auth#… yakalanır */
async function nintendoLogin() {
  if (loginWin && !loginWin.isDestroyed()) {
    loginWin.focus();
    return;
  }
  view.error = "";
  const req = core.beginNintendoLogin();
  pendingNintendoAuth = { verifier: req.verifier, state: req.state };

  const partition = `nintendo-login-${Date.now()}`;
  const ses = session.fromPartition(partition);
  loginWin = new BrowserWindow({
    width: 520,
    height: 760,
    parent: win && !win.isDestroyed() ? win : undefined,
    modal: false,
    title: "Nintendo Account girişi",
    autoHideMenuBar: true,
    webPreferences: { partition, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  loginWin.removeMenu();

  let handled = false;
  const finish = async (url) => {
    if (handled) return;
    if (!url || !String(url).startsWith(`${NPF_SCHEME}:`)) return;
    if (!parseNintendoCallback(url)) return;
    handled = true;
    const auth = pendingNintendoAuth;
    pendingNintendoAuth = null;
    try {
      try {
        loginWin.close();
      } catch {}
      view.busy = true;
      view.message = "Nintendo girişi doğrulanıyor…";
      await push();
      await core.completeNintendoLogin(url, auth.verifier, auth.state);
      await core.setActive("nintendo").catch(() => {});
      view.nintendoLoggedIn = true;
      view.message = "Nintendo girişi tamam. İlk senkron başlıyor…";
      view.busy = false;
      await push();
      await runSync("nintendo");
    } catch (e) {
      view.error = String((e && e.message) || e);
      view.busy = false;
      await push();
    }
  };

  loginWin.webContents.setWindowOpenHandler(({ url }) => {
    if (String(url).startsWith(`${NPF_SCHEME}:`)) {
      void finish(url);
      return { action: "deny" };
    }
    if (/^https:\/\//.test(url)) loginWin.loadURL(url);
    return { action: "deny" };
  });
  loginWin.webContents.on("will-navigate", (e, url) => {
    if (String(url).startsWith(`${NPF_SCHEME}:`)) {
      e.preventDefault();
      void finish(url);
    }
  });
  loginWin.webContents.on("will-redirect", (e, url) => {
    if (String(url).startsWith(`${NPF_SCHEME}:`)) {
      e.preventDefault();
      void finish(url);
    }
  });
  loginWin.webContents.on("did-fail-load", (_e, _code, _desc, url) => {
    // Custom protocol genelde fail-load olarak gelir
    if (String(url).startsWith(`${NPF_SCHEME}:`)) void finish(url);
  });
  loginWin.on("closed", async () => {
    loginWin = null;
    pendingNintendoAuth = null;
    await ses.clearStorageData().catch(() => {});
    await ses.clearCache().catch(() => {});
  });
  await loginWin.loadURL(req.url);
}

async function disconnect() {
  const all = await core.loadAll();
  const p = all.active;
  if (p === "nintendo") await core.logoutNintendo().catch(() => {});
  if (p === "epic") await core.logoutEpic().catch(() => {});
  await core.forget(p || undefined);
  if (!p) {
    await core.logoutEpic().catch(() => {});
    await core.logoutNintendo().catch(() => {});
    await core.forget();
  }
  await refreshLogin();
  if (!Object.keys((await core.loadAll()).platforms).length) applyAutoStart(false);
  pendingPair = null;
  view.message = "Bağlantı kesildi. Siteden cihazı da iptal edebilirsin.";
  view.error = "";
  await push();
}

function handleDeepLink(argv) {
  const link = findDeepLinkArg(argv, { allowLocal: ALLOW_LOCAL });
  if (!link) return;
  if (link.action === "sync") {
    // Sessiz: pencere açma / focus etme — sadece tepside senkron
    view.message = "";
    view.error = "";
    void runSync(link.platform || undefined);
    return;
  }
  if (link.action === "login") {
    site.loginCode(link.code);
    return;
  }
  // Bildirimdeki "Şimdi güncelle": güncelleme yoksa yalnızca bakılır
  if (link.action === "update") {
    requestUpdate();
    return;
  }
  if (link.action === "pair") {
    pendingPair = { code: link.code, server: link.server };
    view.message = "";
    view.error = "";
    showWindow();
    void push();
  }
}

/**
 * Site oturumu (giriş çerezi) Chromium'da bir süre bellekte bekler, diske sonra yazılır. Uygulama o arada
 * kapanırsa (güncelleme, Windows kapanışı, görev yöneticisi) çerez kaybolur ve açılışta giriş sayfası gelir.
 * Çerez değişince kısa bir beklemeyle hemen diske yazılır.
 */
function keepCookies() {
  const store = session.defaultSession.cookies;
  let t = null;
  store.on("changed", () => {
    clearTimeout(t);
    t = setTimeout(() => void store.flushStore().catch(() => {}), 1500);
  });
}

if (process.env.NPMRUNGAME_DATA_DIR) {
  // Deneme: bilgisayardaki kurulu uygulamanın bağlantı kaydına dokunma
} else if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient(SCHEME, process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient(SCHEME);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    const link = findDeepLinkArg(argv, { allowLocal: ALLOW_LOCAL });
    // Sayfa tetiklemeli sync → pencereyi GÖSTERME (sessiz arka plan)
    if (link?.action === "sync") {
      handleDeepLink(argv);
      return;
    }
    if (!link) site.show();
    handleDeepLink(argv);
  });

  app.whenReady().then(async () => {
    keepCookies();
    initCore();
    await refreshLogin();
    ipcMain.handle("state:get", () => snapshot());
    ipcMain.handle("pair:confirm", () => confirmPair());
    ipcMain.handle("pair:cancel", async () => {
      pendingPair = null;
      await push();
    });
    ipcMain.handle("epic:login", () => epicLogin());
    ipcMain.handle("nintendo:login", () => nintendoLogin());
    ipcMain.handle("sync:now", () => runSync());
    ipcMain.handle("disconnect", () => disconnect());
    ipcMain.handle("autostart:set", async (_e, on) => {
      await setAutoStart(!!on);
    });
    ipcMain.handle("open:site", () => site.show());

    const bootLink = findDeepLinkArg(process.argv, { allowLocal: ALLOW_LOCAL });
    // sync deep link ile ilk açılışta da gizli başla (pencere zıplamasın)
    // Güncellemeden sonra hemen senkronla; pencere yalnızca güncellemeden önce açıksa açılsın
    const updated = consumePostUpdateMarker();
    let forceSyncAll = !!updated;
    const hidden =
      (updated && !updated.visible) ||
      process.argv.includes("--hidden") ||
      bootLink?.action === "sync";
    badge = createBadge(nativeImage, ICON);
    translator = createTranslator({
      dir: path.join(app.getPath("userData"), "translations"),
      processNames: process.platform === "win32" ? processNames : async () => null,
      onState: () => site && site.send("translate-state"),
      onUsage: (slug, minutes) => site && site.send("translate-usage", { slug, minutes }),
      start: ({ game, file, ...events }) =>
        startSubtitles({
          core: translatorCorePath(),
          args: ["--process", game.processes.join(","), "--screen"],
          memory: new Memory(file),
          translate: () => Promise.reject(new Error("hafizada yok")),
          ...events,
        }),
    });
    site = createSite({
      translator: () => translator,
      origin: SITE_ORIGIN,
      version: app.getVersion(),
      iconPath: ICON,
      boundsFile: path.join(app.getPath("userData"), "window.json"),
      isQuitting: () => quitting,
      onPair: (link) => void pairFromSite(link),
      onEpicConnect: (req, emit) => epicConnect(req, emit),
      onOpenSync: showWindow,
      onUnread: showUnread,
      onShow: () => showUnread(unread),
    });
    site.create(hidden);
    createTray();
    const saved = await core.loadAll();
    // Yalnızca daha önce istenmişse: yeni kuran kendi açar (eşitleme bağlayınca da açılır)
    if (Object.keys(saved.platforms || {}).length) applyAutoStart(saved.autoStart !== false);
    await trayMenu();
    handleDeepLink(process.argv);

    // Site (Epic/Nintendo sayfası) → sessiz senkron: http://127.0.0.1:17432
    startLocalAgent({
      getSnapshot: () => snapshot(),
      runSync: (platform) => runSync(platform),
      runSyncAll: () => syncPlatforms({ force: true, manual: true }),
      isBusy: () => !!view.busy,
      requestUpdate: () => requestUpdate(),
      checkUpdate: () => checkUpdate(),
      getUpdateState: () => updateState(),
    });

    // Epic oyunu kapanınca 20 dakikalık zamanlayıcı beklenmez
    startEpicWatch({
      enabled: async () => !!((await core.loadAll()).platforms || {}).epic && view.epicLoggedIn,
      onClosed: async () => {
        for (let i = 0; i < 60 && view.busy; i++) await new Promise((r) => setTimeout(r, 2000));
        await runSync("epic", { manual: false });
      },
    });

    // Ubisoft süresini uygulama ölçer; oyun kapanınca siteye gider
    core.watchUbisoft({
      enabled: async () => !!((await core.loadAll()).platforms || {}).ubisoft,
      onClosed: async () => {
        for (let i = 0; i < 60 && view.busy; i++) await new Promise((r) => setTimeout(r, 2000));
        await runSync("ubisoft", { manual: false });
      },
    });

    // Açılış ekranı kapandıktan sonra sor
    setTimeout(() => void offerOldShortcutRemoval().catch(() => {}), 8000);

    const tick = async () => {
      await syncPlatforms({ force: forceSyncAll, manual: false });
      forceSyncAll = false;
    };
    setTimeout(() => void tick(), 15_000);
    setInterval(() => void tick(), TICK_MS);

    // Arka planda indirir; uygulama kapanınca kurulur (panelden "Güncelle" ile hemen)
    const checkUpdates = () => {
      const u = getUpdater();
      if (!u || update.state === "downloading" || update.state === "installing") return;
      u.checkForUpdates().catch(() => {});
    };
    checkUpdates();
    setInterval(checkUpdates, UPDATE_CHECK_EVERY_MS);
    // Uykudan uyanınca (bilgisayar günlerce kapalı kalmış olabilir)
    powerMonitor.on("resume", () => setTimeout(checkUpdates, 30_000));
    // Deneme: NPMRUNGAME_TEST_UPDATE_TOAST=1.2.3 ile bildirim kartı görünür (paketsiz çalıştırmada)
    if (!app.isPackaged && process.env.NPMRUNGAME_TEST_UPDATE_TOAST) setTimeout(() => notifyUpdateReady(process.env.NPMRUNGAME_TEST_UPDATE_TOAST), 4000);
  });

  app.on("before-quit", () => {
    quitting = true;
    if (translator) translator.stop();
    void session.defaultSession.cookies.flushStore().catch(() => {});
  });
  app.on("window-all-closed", () => {
    /* tepside çalışmaya devam eder */
  });
}
