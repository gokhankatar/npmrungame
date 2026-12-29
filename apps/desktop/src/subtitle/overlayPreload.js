const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("subtitle", { on: (fn) => ipcRenderer.on("subtitle", (_e, m) => fn(m)) });
