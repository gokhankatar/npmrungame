"use strict";
/** Site penceresinin üstünü kaplayan açılış / güncelleme ekranı */
const path = require("node:path");
const { WebContentsView } = require("electron");

const FADE_MS = 520;

function createSplash(win) {
  let view = null;
  let ready = null;

  const fit = () => {
    if (!view || win.isDestroyed()) return;
    const { width, height } = win.getContentBounds();
    view.setBounds({ x: 0, y: 0, width, height });
  };
  const run = (js) => view && view.webContents.executeJavaScript(js).catch(() => {});

  /** state: { mode: "boot" | "downloading" | "installing", percent?, version? } */
  async function show(state) {
    if (win.isDestroyed()) return;
    if (!view) {
      view = new WebContentsView({ webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
      view.setBackgroundColor("#00000000");
      view.webContents.on("will-navigate", (e) => e.preventDefault());
      view.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.contentView.addChildView(view);
      fit();
      win.on("resize", fit);
      ready = view.webContents.loadFile(path.join(__dirname, "ui", "splash.html")).catch(() => {});
    }
    await ready;
    await run(`setState(${JSON.stringify(state)})`);
  }

  function hide() {
    if (!view) return;
    const old = view;
    void run("leave()");
    view = null;
    if (!win.isDestroyed()) win.off("resize", fit);
    setTimeout(() => {
      if (!win.isDestroyed()) win.contentView.removeChildView(old);
      old.webContents.close();
    }, FADE_MS);
  }

  return { show, hide, visible: () => !!view };
}

module.exports = { createSplash };
