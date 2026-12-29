"use strict";
/** Siteyi gösteren ana pencere: gezinme sınırları, köprü ve bildirimler */
const path = require("node:path");
const fs = require("node:fs");
const { BrowserWindow, Notification, ipcMain, shell, screen } = require("electron");
const { psnLogin } = require("./psn.js");
const { createSplash } = require("./splash.js");
const { navigationFor } = require("./pure.js");

const START_PATH = "/dashboard";
/** Açılış ekranı: çok kısa görünüp titremesin, site takılırsa da sonsuza dek kalmasın */
const SPLASH_MIN_MS = 1600;
const SPLASH_MAX_MS = 15_000;

function createSite({ origin, version, iconPath, boundsFile, isQuitting, onPair, onOpenSync, onUnread, onShow, onEpicConnect, translator }) {
  let win = null;
  let splash = null;
  /** Güncelleme sürerken sayfa yüklenmesi ekranı kapatmasın */
  let updating = false;

  const loadBounds = () => {
    try {
      const b = JSON.parse(fs.readFileSync(boundsFile, "utf8"));
      const area = screen.getDisplayMatching(b).workArea;
      // Ekran değiştiyse pencere görünmeyen bir yerde açılmasın
      const seen = b.x < area.x + area.width - 80 && b.x + b.width > area.x + 80 && b.y >= area.y - 10 && b.y < area.y + area.height - 80;
      return b.width >= 400 && b.height >= 400 && seen ? b : null;
    } catch {
      return null;
    }
  };
  const saveBounds = () => {
    if (!win || win.isDestroyed() || win.isMinimized()) return;
    try {
      fs.writeFileSync(boundsFile, JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() }));
    } catch {}
  };

  function create(hidden = false) {
    const b = loadBounds();
    win = new BrowserWindow({
      width: 1280,
      height: 820,
      ...(b ? { x: b.x, y: b.y, width: b.width, height: b.height } : {}),
      minWidth: 400,
      minHeight: 560,
      show: false,
      title: "npmrungame",
      icon: iconPath,
      backgroundColor: "#0b1018",
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, "sitePreload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        additionalArguments: [`--site-origin=${origin}`, `--app-version=${version}`],
      },
    });
    win.removeMenu();
    const wc = win.webContents;
    const own = (splash = createSplash(win));
    if (!hidden) {
      const from = Date.now();
      const leave = () => !updating && own.hide();
      void own.show({ mode: "boot" }).then(() => {
        if (win.isDestroyed()) return;
        if (b && b.max) win.maximize();
        win.show();
      });
      wc.once("did-finish-load", () => setTimeout(leave, Math.max(400, SPLASH_MIN_MS - (Date.now() - from))));
      setTimeout(leave, SPLASH_MAX_MS);
    }

    /** true: pencere gitsin. Diğerleri burada karşılanır */
    const decide = (url) => {
      const to = navigationFor(url, origin);
      if (to.kind === "inside") return true;
      if (to.kind === "pair") onPair(to.link);
      else if (to.kind === "google") void shell.openExternal(`${origin}/dashboard/account?tab=platforms`);
      else if (to.kind === "outside") void shell.openExternal(url);
      return false;
    };
    const guard = (e) => {
      if (e.isMainFrame && !decide(e.url)) e.preventDefault();
    };
    wc.on("will-navigate", guard);
    wc.on("will-redirect", guard);
    wc.setWindowOpenHandler(({ url }) => {
      if (url === "about:blank") return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { preload: undefined } } };
      if (decide(url)) void wc.loadURL(url);
      return { action: "deny" };
    });
    // Çevrimdışı: kendi sayfamız; bağlantı gelince kendisi yeniden dener
    wc.on("did-fail-load", (_e, code, _desc, url, isMain) => {
      if (isMain && code !== -3 && /^https?:/.test(url)) void win.loadFile(path.join(__dirname, "ui", "offline.html"), { query: { to: origin + START_PATH } });
    });
    wc.on("render-process-gone", () => void wc.loadURL(origin + START_PATH));
    wc.on("before-input-event", (e, i) => {
      if (i.type !== "keyDown") return;
      const k = i.key.toLowerCase();
      if (k === "f5" || (i.control && k === "r")) wc.reload();
      else if (i.alt && k === "arrowleft") wc.navigationHistory.goBack();
      else if (i.alt && k === "arrowright") wc.navigationHistory.goForward();
      else return;
      e.preventDefault();
    });
    win.on("app-command", (_e, cmd) => {
      if (cmd === "browser-backward") wc.navigationHistory.goBack();
      if (cmd === "browser-forward") wc.navigationHistory.goForward();
    });
    win.on("focus", () => win.flashFrame(false));
    // Gizliyken konan görev çubuğu işareti pencere açılınca kaybolmasın
    win.on("show", onShow);
    win.on("close", (e) => {
      saveBounds();
      if (isQuitting()) return;
      e.preventDefault();
      win.hide();
    });
    void wc.loadURL(origin + START_PATH).catch(() => {});
  }

  function show() {
    if (!win || win.isDestroyed()) return create();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    // Giriş için başka siteye gidilip orada bırakıldıysa geri dön
  }

  const fromSite = (e) => !!win && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && new URL(e.senderFrame.url).origin === origin;

  ipcMain.handle("site:psn-login", (e) => (fromSite(e) ? psnLogin(win) : null));
  ipcMain.handle("site:browser-login", async (e, challenge) => {
    if (!fromSite(e) || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return false;
    await shell.openExternal(`${origin}/uygulama-giris?c=${challenge}`);
    return true;
  });
  ipcMain.on("site:notify", (e, n) => {
    if (!fromSite(e) || !Notification.isSupported() || (win.isVisible() && win.isFocused())) return;
    const toast = new Notification({ title: n.title.slice(0, 80), body: n.body.slice(0, 200), icon: iconPath });
    toast.on("click", () => {
      show();
      if (n.path.startsWith("/") && !n.path.startsWith("//")) win.webContents.send("open-path", n.path);
    });
    toast.show();
    if (win.isVisible()) win.flashFrame(true);
  });
  ipcMain.on("site:unread", (e, n) => fromSite(e) && onUnread(Math.max(0, Math.min(999, n | 0))));
  ipcMain.on("site:open-sync", (e) => fromSite(e) && onOpenSync());
  /** Epic'i siteden tek adımda bağlama: her adım "epic-step" ile sayfaya yazılır */
  ipcMain.handle("site:epic-connect", async (e, req) => {
    if (!fromSite(e) || !onEpicConnect) return false;
    const wc = e.sender;
    void onEpicConnect({ code: String((req && req.code) || "") }, (s) => {
      if (!wc.isDestroyed()) wc.send("epic-step", s);
    });
    return true;
  });

  ipcMain.handle("site:translate-list", (e) => (fromSite(e) ? translator().list() : []));
  ipcMain.handle("site:translate-install", (e, pack) => fromSite(e) && translator().install(pack));
  ipcMain.handle("site:translate-on", (e, r) => fromSite(e) && translator().setOn(String(r && r.slug), !!(r && r.on)));
  ipcMain.on("site:translate-language", (e) => fromSite(e) && void shell.openExternal("ms-settings:regionlanguage"));

  return {
    create,
    show,
    send(channel, data) {
      if (win && !win.isDestroyed()) win.webContents.send(channel, data);
    },
    window: () => win,
    /** null: güncelleme bitti ya da olmadı, siteye dön */
    updateScreen(state) {
      if (!win || win.isDestroyed()) return;
      if (state) void splash.show(state);
      else if (updating) splash.hide();
      updating = !!state;
    },
    loginCode(code) {
      show();
      win.webContents.send("login-code", code);
    },
  };
}

module.exports = { createSite };
