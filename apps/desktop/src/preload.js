"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("connector", {
  getState: () => ipcRenderer.invoke("state:get"),
  confirmPair: () => ipcRenderer.invoke("pair:confirm"),
  cancelPair: () => ipcRenderer.invoke("pair:cancel"),
  epicLogin: () => ipcRenderer.invoke("epic:login"),
  nintendoLogin: () => ipcRenderer.invoke("nintendo:login"),
  syncNow: () => ipcRenderer.invoke("sync:now"),
  disconnect: () => ipcRenderer.invoke("disconnect"),
  setAutoStart: (on) => ipcRenderer.invoke("autostart:set", !!on),
  openSite: () => ipcRenderer.invoke("open:site"),
  onState: (cb) => ipcRenderer.on("state", (_e, s) => cb(s)),
});
