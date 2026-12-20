"use strict";
/**
 * PlayStation girişi: oyuncu Sony'nin KENDİ sayfasında giriş yapar, bağlama kodu (NPSSO) o oturumdan okunur.
 * Parola görülmez. Kod hiçbir yere yazılmaz; bir kez siteye verilir, pencere kapanınca oturum silinir.
 */
const { BrowserWindow, session } = require("electron");

/** playstation.com'daki "Giriş yap" düğmesinin adresi (eski /ac/sign-in/ artık 404) */
const LOGIN_URL =
  "https://web.np.playstation.com/api/session/v1/signin?redirect_uri=https%3A%2F%2Fio.playstation.com%2Fcentral%2Fauth%2Flogin%3FpostSignInURL%3Dhttps%253A%252F%252Fwww.playstation.com%252F%26cancelURL%3Dhttps%253A%252F%252Fwww.playstation.com%252F&smcid=web%3Apdc";
const CODE_URL = "https://ca.account.sony.com/api/v1/ssocookie";
const CHECK_MS = 1500;

/** ssocookie cevabı → kod. Giriş yapılmamışsa null */
function readNpsso(text) {
  try {
    const v = JSON.parse(text).npsso;
    return typeof v === "string" && /^[A-Za-z0-9]{32,128}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

let open = null;

/** Kodu döndürür; oyuncu pencereyi kapatırsa null */
function psnLogin(parent) {
  if (open) {
    open.win.focus();
    return open.result;
  }
  const partition = `psn-login-${Date.now()}`;
  const ses = session.fromPartition(partition);
  const win = new BrowserWindow({
    width: 520,
    height: 780,
    parent: parent && !parent.isDestroyed() ? parent : undefined,
    title: "PlayStation girişi",
    autoHideMenuBar: true,
    webPreferences: { partition, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void win.loadURL(url);
    return { action: "deny" };
  });

  // Her sayfa geçişinden sonra bir kez sorulur; Sony'ye boşuna istek gitmez
  let moved = false;
  let asking = false;
  for (const ev of ["did-navigate", "did-navigate-in-page", "did-finish-load"]) win.webContents.on(ev, () => (moved = true));

  const result = new Promise((resolve) => {
    let code = null;
    const timer = setInterval(async () => {
      if (!moved || asking) return;
      moved = false;
      asking = true;
      try {
        const res = await ses.fetch(CODE_URL, { credentials: "include", headers: { Accept: "application/json" } });
        code = readNpsso(await res.text());
        if (code && !win.isDestroyed()) win.close();
      } catch {
        /* sayfa değişirken kesilebilir; sonraki geçişte yeniden sorulur */
      } finally {
        asking = false;
      }
    }, CHECK_MS);
    win.on("closed", async () => {
      clearInterval(timer);
      open = null;
      resolve(code);
      await ses.clearStorageData().catch(() => {});
      await ses.clearCache().catch(() => {});
    });
  });
  open = { win, result };
  win.loadURL(LOGIN_URL).catch(() => {});
  return result;
}

module.exports = { psnLogin, readNpsso };
