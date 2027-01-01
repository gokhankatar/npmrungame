"use strict";
/**
 * Saf (Electron'dan bağımsız) yardımcılar: derin bağlantı doğrulama, başarım küçültme, yük boyutu.
 * Testler: connector/test/pure.test.js
 */

const SCHEME = "npmrungame";
/** Uygulama üzerinden eşitlenen platformlar */
const PLATFORM_NAMES = { epic: "Epic", nintendo: "Nintendo", ubisoft: "Ubisoft" };
const PLATFORMS = Object.keys(PLATFORM_NAMES);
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
 * npmrungame://sync?platform=nintendo (epic | nintendo | ubisoft)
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
    if (platform && !PLATFORMS.includes(platform)) return null;
    return { action: "sync", platform: platform || null };
  }

  // Google girişi tarayıcıda bitti: tek kullanımlık kod (yalnızca isteği başlatan pencere çözebilir)
  if (action === "login") {
    const code = String(u.searchParams.get("code") || "");
    return /^[A-Za-z0-9_-]{32,64}$/.test(code) ? { action: "login", code } : null;
  }

  // Güncelleme bildirimindeki "Şimdi güncelle": yalnızca zaten inmiş güncellemeyi kurar
  if (action === "update") return { action: "update" };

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

/** Giriş için site penceresinde açılabilen adresler (Steam ve Xbox bağlama); gerisi tarayıcıda açılır */
const LOGIN_HOSTS = [/^steamcommunity\.com$/, /^login\.steampowered\.com$/, /^login\.microsoftonline\.com$/, /(^|\.)live\.com$/];

/**
 * Site penceresi bu adrese gitsin mi?
 * inside: gitsin · pair: eşleştirme bağlantısı · google: Google gömülü pencerede girişe izin vermez · outside: tarayıcıda aç · blocked
 */
function navigationFor(raw, origin) {
  let u;
  try {
    u = new URL(String(raw || ""));
  } catch {
    return { kind: "blocked" };
  }
  if (u.protocol === `${SCHEME}:`) {
    const link = parseDeepLink(raw, { allowLocal: true });
    return link && link.action === "pair" && link.server === origin ? { kind: "pair", link } : { kind: "blocked" };
  }
  if (u.origin === origin) return { kind: "inside" };
  if (u.protocol !== "https:") return { kind: "blocked" };
  if (u.hostname === "accounts.google.com") return { kind: "google" };
  return { kind: LOGIN_HOSTS.some((h) => h.test(u.hostname)) ? "inside" : "outside" };
}

/** Komut satırı argümanlarından derin bağlantıyı bul (Windows ikinci örnek / ilk açılış) */
/** Windows bildirim kartı (toast XML): metinler XML'e kaçışlanır */
function xmlEscape(s) {
  return String(s == null ? "" : s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
}
function updateToastXml({ version, logo }) {
  const v = xmlEscape(version);
  return `<toast activationType="foreground" launch="show" duration="long">
  <visual>
    <binding template="ToastGeneric">
      <text>Güncelleme var!</text>
      <text>npmrungame${v ? ` v${v}` : ""} seni bekliyor. Şimdi güncelleyebilir ya da uygulamayı kapattığında kendiliğinden kurulmasını bekleyebilirsin.</text>
      ${logo ? `<image placement="appLogoOverride" hint-crop="circle" src="${xmlEscape(logo)}"/>` : ""}
      <text placement="attribution">Güncelleme</text>
    </binding>
  </visual>
  <actions>
    <action content="Şimdi güncelle" activationType="protocol" arguments="${SCHEME}://update"/>
    <action content="Sonra" activationType="system" arguments="dismiss"/>
  </actions>
</toast>`;
}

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

/**
 * Epic başarım tarama planı — "yalnız değişeni çek".
 * Legendary her oyun için ayrı süreç açtığından (oyun başı ~3-4 sn) 230 oyunu her
 * senkronda taramak ~15 dk sürer. Başarımlar yalnızca oynanınca değişir; oynama süresi
 * tüm kütüphane için tek istekte gelir → değişen oyunları seç, gerisini önbellekten ver.
 *
 * games: [{ app_name }] · playtime: Map<app_name, saniye> | null (alınamadıysa)
 * cache: { [app_name]: { playtime: number|null, checkedAtMs: number, ach: object } }
 * Dönüş: { scan: app_name[] (öncelik sırasıyla), reasons: { [app_name]: neden } }
 */
const EPIC_SCAN_RULES = {
  /** "error" sonucu: kısa süre sonra tekrar dene */
  retryErrorMs: 30 * 60 * 1000,
  /** "none" (oyunda Epic başarımı yok): nadiren yeniden kontrol */
  recheckNoneMs: 14 * 24 * 60 * 60 * 1000,
  /** "ok": oynama süresi değişmese de seyrek güvenlik kontrolü */
  recheckOkMs: 3 * 24 * 60 * 60 * 1000,
  /** Oynama süresi alınamadıysa oynanmış oyunları bu aralıkla tekrar kontrol et */
  recheckNoPlaytimeMs: 6 * 60 * 60 * 1000,
};

function planEpicAchievementScan(games, playtime, cache, now = Date.now(), rules = EPIC_SCAN_RULES) {
  const buckets = { changed: [], fresh: [], error: [], stale: [] };
  const reasons = {};
  const c = cache && typeof cache === "object" ? cache : {};
  for (const g of Array.isArray(games) ? games : []) {
    const id = g && g.app_name;
    if (!id) continue;
    const entry = c[id];
    const pt = playtime ? playtime.get(id) : undefined;
    const add = (bucket, why) => {
      buckets[bucket].push({ id, pt: pt || 0 });
      reasons[id] = why;
    };
    if (!entry || !entry.ach) {
      add("fresh", "new");
      continue;
    }
    const age = now - (Number(entry.checkedAtMs) || 0);
    const status = entry.ach.status;
    if (playtime && pt != null && entry.playtime != null && pt !== entry.playtime) {
      add("changed", "played");
    } else if (playtime && pt != null && entry.playtime == null && pt > 0) {
      add("changed", "played");
    } else if (status === "error") {
      if (age >= rules.retryErrorMs) add("error", "retry");
    } else if (status === "none") {
      if (age >= rules.recheckNoneMs) add("stale", "recheck");
    } else if (!playtime && (entry.playtime || 0) > 0 && age >= rules.recheckNoPlaytimeMs) {
      add("stale", "no_playtime");
    } else if (age >= rules.recheckOkMs) {
      add("stale", "recheck");
    }
  }
  // Az önce oynananlar önce; yeni oyunlarda çok oynanmışlar önce (son başarımlar oradadır)
  const byPt = (a, b) => b.pt - a.pt;
  const scan = [
    ...buckets.changed.sort(byPt),
    ...buckets.fresh.sort(byPt),
    ...buckets.error,
    ...buckets.stale.sort(byPt),
  ].map((x) => x.id);
  return { scan, reasons };
}

/** Yükün değişip değişmediğini anlamak için kararlı parmak izi (sıra bağımsız) */
function snapshotFingerprint(body) {
  const games = (body && Array.isArray(body.games) ? body.games : [])
    .map((g) => {
      const a = g.achievements || {};
      const unlocked = Array.isArray(a.items) ? a.items.filter((i) => i && i.unlocked).length : -1;
      // Ubisoft kaydında app_name yok: kimlik + ölçülen süre + başarım sayısı
      if (g.app_name === undefined && g.id !== undefined) return `${g.id}|${g.title}|${g.seconds}|${(g.unlocked || []).length}`;
      return `${g.app_name}|${a.status || ""}|${unlocked}`;
    })
    .sort();
  const pt = (body && Array.isArray(body.playtime) ? body.playtime : [])
    .map((p) => `${p.app_name}:${p.playtime_seconds}`)
    .sort();
  let h = 2166136261;
  const s = games.join("\n") + "\n#\n" + pt.join("\n");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${games.length}:${(h >>> 0).toString(16)}`;
}

module.exports = {
  SCHEME,
  PLATFORMS,
  PLATFORM_NAMES,
  EPIC_SCAN_RULES,
  planEpicAchievementScan,
  snapshotFingerprint,
  PROD_ORIGINS,
  MAX_BYTES,
  isAllowedServer,
  parseDeepLink,
  findDeepLinkArg,
  navigationFor,
  slimAchievements,
  slimLibrary,
  fitBody,
  extractAuthCode,
  updateToastXml,
};
