"use strict";
/**
 * Saf (Electron'dan bağımsız) yardımcılar: derin bağlantı doğrulama, başarım küçültme, yük boyutu.
 * Testler: connector/test/pure.test.js
 */

const SCHEME = "npmrungame";
const PROD_ORIGINS = ["https://www.npmrungame.com", "https://npmrungame.com"];
const MAX_BYTES = 3_800_000;

/** Eşleştirme sunucusu izin listesi; yerel adres yalnızca geliştirmede (paketlenmemiş) */
function isAllowedServer(server, { allowLocal = false } = {}) {
  let u;
  try {
    u = new URL(String(server || ""));
  } catch {
    return false;
  }
  if (PROD_ORIGINS.includes(u.origin)) return true;
  if (allowLocal && ["localhost", "127.0.0.1"].includes(u.hostname)) {
    return u.protocol === "http:" || u.protocol === "https:";
  }
  return false;
}

/**
 * npmrungame://pair?code=ABCD2345&server=https%3A%2F%2Fwww.npmrungame.com
 * npmrungame://sync?platform=nintendo
 * Dönüş: { action, ... } | null
 */
function parseDeepLink(raw, opts = {}) {
  let u;
  try {
    u = new URL(String(raw || ""));
  } catch {
    return null;
  }
  if (u.protocol !== `${SCHEME}:`) return null;
  const action = (u.hostname || u.pathname.replace(/^\/+/, "")).toLowerCase();

  if (action === "sync") {
    const platform = String(u.searchParams.get("platform") || "")
      .trim()
      .toLowerCase();
    if (platform && platform !== "epic" && platform !== "nintendo") return null;
    return { action: "sync", platform: platform || null };
  }

  if (action !== "pair") return null;
  const code = String(u.searchParams.get("code") || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6,16}$/.test(code)) return null;
  let server;
  try {
    server = new URL(String(u.searchParams.get("server") || "")).origin;
  } catch {
    return null;
  }
  if (!isAllowedServer(server, opts)) return null;
  return { action: "pair", code, server };
}

/** Komut satırı argümanlarından derin bağlantıyı bul (Windows ikinci örnek / ilk açılış) */
function findDeepLinkArg(argv, opts) {
  for (const a of argv || []) {
    if (typeof a === "string" && a.startsWith(`${SCHEME}://`)) return parseDeepLink(a, opts);
  }
  return null;
}

/** Legendary başarım çıktısı → küçültülmüş, sunucunun doğrulayacağı biçim */
function slimAchievements(j, trimText) {
  const groups = [j && j.completed, j && j.in_progress, j && j.uninitiated, j && j.hidden];
  const items = [];
  for (const g of groups) {
    for (const a of Array.isArray(g) ? g : []) {
      items.push({
        name: a.name,
        display_name: trimText ? undefined : a.display_name,
        description: trimText ? undefined : a.description,
        xp: a.xp,
        unlocked: a.unlocked === true,
        progress: a.progress,
        unlock_date: a.unlock_date ? String(a.unlock_date) : undefined,
        hidden: a.hidden === true,
        tier: a.tier,
        rarity_percent: a.rarity && typeof a.rarity === "object" ? a.rarity.percent : undefined,
        icon_link: a.icon_link,
      });
    }
  }
  return { status: "ok", items };
}

/** Yük çok büyükse başarım metinlerini at; hâlâ büyükse null döner */
function fitBody(body) {
  let raw = JSON.stringify(body);
  if (raw.length > MAX_BYTES && body.games) {
    for (const g of body.games) {
      for (const a of (g.achievements && g.achievements.items) || []) {
        delete a.description;
        delete a.display_name;
      }
    }
    raw = JSON.stringify(body);
  }
  return raw.length > MAX_BYTES ? null : raw;
}

/** Legendary `list --json` → yalnızca gerekli alanlar + kapak görselleri */
function slimLibrary(list) {
  return (Array.isArray(list) ? list : []).map((g) => ({
    app_name: g && g.app_name,
    app_title: g && g.app_title,
    namespace: g && g.metadata && g.metadata.namespace,
    catalog_item_id: g && g.metadata && g.metadata.id,
    key_images: (Array.isArray(g && g.metadata && g.metadata.keyImages) ? g.metadata.keyImages : [])
      .filter((i) => i && (i.type === "DieselGameBoxTall" || i.type === "DieselGameBox"))
      .map((i) => ({ type: i.type, url: i.url })),
  }));
}

/** Epic yönlendirme sayfasının JSON gövdesinden yetkilendirme kodunu çıkar */
function extractAuthCode(text) {
  try {
    const j = JSON.parse(String(text || ""));
    const c = j && typeof j.authorizationCode === "string" ? j.authorizationCode : "";
    return /^[a-f0-9]{32}$/i.test(c) ? c : "";
  } catch {
    return "";
  }
}

module.exports = {
  SCHEME,
  PROD_ORIGINS,
  MAX_BYTES,
  isAllowedServer,
  parseDeepLink,
  findDeepLinkArg,
  slimAchievements,
  slimLibrary,
  fitBody,
  extractAuthCode,
};
