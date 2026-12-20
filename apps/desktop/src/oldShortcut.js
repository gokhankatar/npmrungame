"use strict";
/**
 * Siteyi daha önce tarayıcıdan "uygulama olarak yükle" ile ekleyenlerin eski kısayolu.
 * Chrome, Edge ve Brave bunları kendi kaldırma komutlarıyla Windows'a kaydeder; biz yalnızca o komutu çalıştırırız,
 * son onayı tarayıcı kendi penceresinde ister.
 */
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFile } = require("node:child_process");

const ROOT = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall";
const BROWSERS = /^(chrome|msedge|brave|vivaldi|chromium)\.exe$/i;

const sha256 = (x) => createHash("sha256").update(x).digest();
/** Tarayıcının site kısayoluna verdiği kimlik: manifest id adresinin çift özeti, a–p harfleriyle */
function webAppId(url) {
  const hex = sha256(sha256(url)).toString("hex").slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
}
const OUR_IDS = ["https://www.npmrungame.com/", "https://npmrungame.com/"].map(webAppId);

/** `reg query … /v UninstallString` çıktısı → [{ exe, args }]; yalnızca bizim sitenin kısayolları */
function parseShortcuts(out, ids = OUR_IDS) {
  const found = [];
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/UninstallString\s+REG_SZ\s+"([^"]+\.exe)"\s+(.+?)\s*$/i);
    if (!m || !BROWSERS.test(path.win32.basename(m[1]))) continue;
    const id = (m[2].match(/--uninstall-app-id=([a-p]{32})(?:\s|$)/) || [])[1];
    if (!ids.includes(id)) continue;
    const profile = (m[2].match(/--profile-directory=(?:"([^"]+)"|(\S+))/) || []).slice(1).find(Boolean);
    found.push({ exe: m[1], args: [...(profile ? [`--profile-directory=${profile}`] : []), `--uninstall-app-id=${id}`] });
  }
  return found;
}

function findOldShortcuts() {
  if (process.platform !== "win32") return Promise.resolve([]);
  return new Promise((resolve) => {
    // chcp 65001: kullanıcı klasöründe Türkçe harf varsa yol bozulmasın
    execFile("cmd.exe", ["/d", "/c", `chcp 65001>nul & reg query ${ROOT} /s /v UninstallString`], { windowsHide: true, timeout: 15_000, maxBuffer: 4 * 1024 * 1024 }, (_e, out) =>
      resolve(parseShortcuts(String(out || "")).filter((s) => fs.existsSync(s.exe)))
    );
  });
}

/** Tarayıcının kaldırma penceresini açar ve kayıt silinene kadar (en çok waitMs) bekler → kaldırıldı mı */
async function removeOldShortcuts(list, waitMs = 120_000) {
  for (const s of list) execFile(s.exe, s.args, () => {});
  for (const end = Date.now() + waitMs; Date.now() < end; ) {
    await new Promise((r) => setTimeout(r, 2000));
    if (!(await findOldShortcuts()).length) return true;
  }
  return false;
}

module.exports = { findOldShortcuts, removeOldShortcuts, parseShortcuts, webAppId };
