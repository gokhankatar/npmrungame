"use strict";
// Site penceresinin köprüsü. Yalnızca kendi sitemizde açılır; ana süreç de gönderen adresi ayrıca denetler.
const { contextBridge, ipcRenderer } = require("electron");

const arg = (name) => (process.argv.find((a) => a.startsWith(`--${name}=`)) || "").slice(name.length + 3);

if (location.origin === arg("site-origin")) {
  contextBridge.exposeInMainWorld("npmrungameDesktop", {
    version: arg("app-version"),
    /** Sony girişi → bağlama kodu ya da null */
    psnLogin: () => ipcRenderer.invoke("site:psn-login"),
    /** Google girişi bilgisayarın tarayıcısında yapılır; kod onLoginCode ile döner */
    browserLogin: (challenge) => ipcRenderer.invoke("site:browser-login", String(challenge)),
    onLoginCode: (cb) => {
      const fn = (_e, code) => cb(code);
      ipcRenderer.on("login-code", fn);
      return () => ipcRenderer.off("login-code", fn);
    },
    notify: (n) => ipcRenderer.send("site:notify", { title: String(n.title), body: String(n.body), path: String(n.path || "/dashboard") }),
    onOpenPath: (cb) => {
      const fn = (_e, path) => cb(path);
      ipcRenderer.on("open-path", fn);
      return () => ipcRenderer.off("open-path", fn);
    },
    setUnread: (n) => ipcRenderer.send("site:unread", Number(n) || 0),
    openSync: () => ipcRenderer.send("site:open-sync"),
    /** Epic'i tek adımda bağla (1.0.2+): adımlar onEpicStep ile gelir */
    epicConnect: (code) => ipcRenderer.invoke("site:epic-connect", { code: String(code) }),
    onEpicStep: (cb) => {
      const fn = (_e, s) => cb(s);
      ipcRenderer.on("epic-step", fn);
      return () => ipcRenderer.off("epic-step", fn);
    },
  });
}
