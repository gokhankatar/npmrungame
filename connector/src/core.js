"use strict";
/**
 * Connector çekirdeği (Electron'a bağımlı değil; main.js bağımlılıkları enjekte eder).
 *
 * Gizlilik:
 * - Epic: Legendary belirteci yalnızca yerel LEGENDARY_CONFIG_PATH; sunucuya gönderilmez.
 * - Nintendo: session token DPAPI ile connector.json içinde; sunucuya ASLA gönderilmez.
 * - Yalnızca okuma; Epic/Nintendo'ya yazma yok.
 */
const { execFile } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const { fitBody, slimAchievements, slimLibrary } = require("./pure.js");
const {
  createLoginRequest,
  exchangeSessionTokenCode,
  fetchPlayHistories,
  migrateConnectorConfig,
} = require("./nintendo.js");

const run = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EPIC_LIBRARY_HOST = "library-service.live.use1a.on.epicgames.com";
const PLATFORMS = new Set(["epic", "nintendo"]);

function createCore({ dataDir, legendaryBin, store, onProgress = () => {} }) {
  const legendaryHome = path.join(dataDir, "legendary");
  const cfgFile = path.join(dataDir, "connector.json");

  async function legendary(argv, timeout = 120_000) {
    try {
      const r = await run(legendaryBin, argv, {
        maxBuffer: 64 * 1024 * 1024,
        timeout,
        windowsHide: true,
        env: { ...process.env, LEGENDARY_CONFIG_PATH: legendaryHome },
      });
      return { ok: true, stdout: r.stdout, stderr: r.stderr };
    } catch (e) {
      return { ok: false, stdout: e.stdout || "", stderr: e.stderr || "", code: e.code, message: e.message };
    }
  }

  // ------------------------------------------------------------ yapılandırma (çok platform)
  function decodeSlot(raw) {
    if (!raw || !raw.tokenEnc || !raw.server) return null;
    let token = "";
    try {
      token = store.decrypt(raw.tokenEnc);
    } catch {
      return null;
    }
    if (!token) return null;
    let nintendoSession = "";
    if (raw.nintendoSessionEnc) {
      try {
        nintendoSession = store.decrypt(raw.nintendoSessionEnc);
      } catch {
        nintendoSession = "";
      }
    }
    return {
      server: raw.server,
      token,
      deviceId: raw.deviceId || "",
      lastSyncAtMs: raw.lastSyncAtMs || 0,
      lastCount: raw.lastCount || 0,
      lastError: raw.lastError || "",
      nintendoSession,
    };
  }

  function encodeSlot(slot) {
    const out = {
      server: slot.server,
      tokenEnc: store.encrypt(slot.token),
      deviceId: slot.deviceId || "",
      lastSyncAtMs: slot.lastSyncAtMs || 0,
      lastCount: slot.lastCount || 0,
      lastError: slot.lastError || "",
    };
    if (slot.nintendoSession) {
      out.nintendoSessionEnc = store.encrypt(slot.nintendoSession);
    }
    return out;
  }

  async function loadRoot() {
    try {
      const j = JSON.parse(await fs.readFile(cfgFile, "utf8"));
      return migrateConnectorConfig(j);
    } catch {
      return null;
    }
  }

  async function saveRoot(root) {
    await fs.mkdir(dataDir, { recursive: true });
    const platforms = {};
    for (const [k, slot] of Object.entries(root.platforms || {})) {
      if (!PLATFORMS.has(k) || !slot) continue;
      platforms[k] = encodeSlot(slot);
    }
    await fs.writeFile(
      cfgFile,
      JSON.stringify({
        autoStart: root.autoStart !== false,
        active: root.active && PLATFORMS.has(root.active) ? root.active : undefined,
        platforms,
      })
    );
  }

  /** Tüm slotlar + active; geriye uyum: loadCfg() → active slot veya ilk slot */
  async function loadAll() {
    const root = await loadRoot();
    if (!root) return { autoStart: true, active: null, platforms: {} };
    const platforms = {};
    for (const [k, raw] of Object.entries(root.platforms || {})) {
      const slot = decodeSlot(raw);
      if (slot) platforms[k] = slot;
    }
    let active = root.active && platforms[root.active] ? root.active : null;
    if (!active) {
      if (platforms.epic) active = "epic";
      else if (platforms.nintendo) active = "nintendo";
    }
    return { autoStart: root.autoStart !== false, active, platforms };
  }

  async function loadCfg(platform) {
    const all = await loadAll();
    const p = platform || all.active;
    if (!p || !all.platforms[p]) return null;
    return { ...all.platforms[p], platform: p, autoStart: all.autoStart };
  }

  async function patchCfg(platform, patch) {
    const all = await loadAll();
    const p = platform || all.active;
    if (!p || !all.platforms[p]) return null;
    all.platforms[p] = { ...all.platforms[p], ...patch };
    await saveRoot(all);
    return all.platforms[p];
  }

  async function setAutoStart(on) {
    const all = await loadAll();
    all.autoStart = !!on;
    if (Object.keys(all.platforms).length) await saveRoot(all);
    return all.autoStart;
  }

  async function post(server, route, headers, body) {
    const res = await fetch(new URL(route, server), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text();
    let json = {};
    try {
      json = JSON.parse(text);
    } catch {}
    if (!res.ok) {
      const reason = json.statusMessage || json.message || `HTTP ${res.status}`;
      throw Object.assign(new Error(reason), { status: res.status });
    }
    return json;
  }

  // ------------------------------------------------------------ eşleştirme
  async function pair(server, code, deviceName) {
    const r = await post(server, "/api/companion/redeem", {}, { code, deviceName: deviceName || "Connector" });
    const platform = r.platform;
    if (!PLATFORMS.has(platform)) {
      throw new Error("Bu kod desteklenmeyen bir platform için. Epic veya Nintendo sayfasından kod al.");
    }
    const all = await loadAll();
    const prev = all.platforms[platform] || {};
    all.platforms[platform] = {
      server,
      token: r.token,
      deviceId: r.deviceId,
      lastSyncAtMs: prev.lastSyncAtMs || 0,
      lastCount: prev.lastCount || 0,
      lastError: "",
      nintendoSession: platform === "nintendo" ? prev.nintendoSession || "" : "",
    };
    all.active = platform;
    all.autoStart = true;
    await saveRoot(all);
    return { deviceId: r.deviceId, platform };
  }

  async function forget(platform) {
    if (!platform) {
      await fs.rm(cfgFile, { force: true });
      return;
    }
    const all = await loadAll();
    delete all.platforms[platform];
    if (all.active === platform) {
      all.active = all.platforms.epic ? "epic" : all.platforms.nintendo ? "nintendo" : null;
    }
    if (!Object.keys(all.platforms).length) {
      await fs.rm(cfgFile, { force: true });
    } else {
      await saveRoot(all);
    }
  }

  // ------------------------------------------------------------ Epic (Legendary)
  async function legendaryAvailable() {
    return (await legendary(["--version"], 15_000)).ok;
  }

  async function isEpicLoggedIn() {
    const s = await legendary(["status", "--json"], 30_000);
    try {
      const j = JSON.parse(s.stdout);
      return !!j && !!j.account && j.account !== "<not logged in>";
    } catch {
      return false;
    }
  }

  /** @deprecated isLoggedIn → isEpicLoggedIn (geriye uyum) */
  async function isLoggedIn() {
    return isEpicLoggedIn();
  }

  async function loginWithCode(code) {
    if (!/^[a-f0-9]{32}$/i.test(code)) throw new Error("Geçersiz Epic kodu");
    const r = await legendary(["auth", "--code", code], 90_000);
    if (!r.ok || !(await isEpicLoggedIn())) throw new Error("Epic girişi tamamlanamadı");
  }

  async function logoutEpic() {
    await legendary(["auth", "--delete"], 30_000);
    await fs.rm(legendaryHome, { recursive: true, force: true }).catch(() => {});
  }

  async function epicList() {
    const r = await legendary(["list", "--json"]);
    if (!r.ok) throw new Error("Kütüphane okunamadı (Epic girişi geçerli mi?)");
    let list;
    try {
      list = JSON.parse(r.stdout);
    } catch {
      throw new Error("Kütüphane çıktısı okunamadı");
    }
    if (!Array.isArray(list)) throw new Error("Kütüphane çıktısı beklenmeyen biçimde");
    return slimLibrary(list);
  }

  async function fetchAchievements(games, max = 600) {
    let n = 0;
    const total = Math.min(max, games.length);
    for (const g of games) {
      if (n >= max) break;
      n++;
      const r = await legendary(["achievements", String(g.app_name), "--json"], 90_000);
      if (r.ok && r.stdout.trim().startsWith("{")) {
        try {
          g.achievements = slimAchievements(JSON.parse(r.stdout), false);
        } catch {
          g.achievements = { status: "error" };
        }
      } else if (r.ok && /No achievements found/i.test(String(r.stderr))) {
        g.achievements = { status: "none" };
      } else {
        g.achievements = { status: "error" };
      }
      onProgress({ phase: "achievements", done: n, total });
      await sleep(600);
    }
  }

  async function fetchPlaytime(games) {
    const t = await legendary(["get-token", "--bearer", "--json"], 60_000);
    if (!t.ok) return { ok: false, reason: "belirteç alınamadı" };
    let accessToken = "";
    let accountId = "";
    try {
      const j = JSON.parse(t.stdout);
      accessToken = typeof j.access_token === "string" ? j.access_token : "";
      accountId = typeof j.account_id === "string" ? j.account_id : "";
    } catch {
      return { ok: false, reason: "belirteç çıktısı okunamadı" };
    }
    if (!accessToken || !/^[a-f0-9]{32}$/i.test(accountId)) return { ok: false, reason: "hesap kimliği alınamadı" };
    let res;
    try {
      res = await fetch(`https://${EPIC_LIBRARY_HOST}/library/api/public/playtime/account/${accountId}/all`, {
        headers: { Authorization: `bearer ${accessToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      return { ok: false, reason: "Epic'e ulaşılamadı" };
    } finally {
      accessToken = "";
    }
    if (!res.ok) return { ok: false, reason: `Epic yanıtı ${res.status}` };
    let arr;
    try {
      arr = await res.json();
    } catch {
      return { ok: false, reason: "yanıt okunamadı" };
    }
    if (!Array.isArray(arr)) return { ok: false, reason: "beklenmeyen yanıt" };
    const known = new Set(games.map((g) => g.app_name));
    const items = arr
      .filter((p) => p && p.accountId === accountId && known.has(p.artifactId) && Number.isFinite(Number(p.totalTime)))
      .map((p) => ({ app_name: p.artifactId, playtime_seconds: Math.max(0, Math.round(Number(p.totalTime))) }));
    return { ok: true, items };
  }

  // ------------------------------------------------------------ Nintendo
  function beginNintendoLogin() {
    return createLoginRequest();
  }

  async function completeNintendoLogin(callbackUrl, verifier, expectedState) {
    const { parseNintendoCallback } = require("./nintendo.js");
    const parsed = parseNintendoCallback(callbackUrl);
    if (!parsed) throw new Error("Nintendo geri dönüşü geçersiz");
    if (expectedState && parsed.state && parsed.state !== expectedState) {
      throw new Error("Nintendo oturum durumu uyuşmuyor");
    }
    const sessionToken = await exchangeSessionTokenCode(parsed.code, verifier);
    const all = await loadAll();
    if (!all.platforms.nintendo) {
      throw new Error("Önce siteden Nintendo eşleştirmesi yap");
    }
    all.platforms.nintendo.nintendoSession = sessionToken;
    all.platforms.nintendo.lastError = "";
    all.active = "nintendo";
    await saveRoot(all);
    return true;
  }

  async function isNintendoLoggedIn() {
    const cfg = await loadCfg("nintendo");
    return !!(cfg && cfg.nintendoSession);
  }

  async function logoutNintendo() {
    const all = await loadAll();
    if (all.platforms.nintendo) {
      all.platforms.nintendo.nintendoSession = "";
      await saveRoot(all);
    }
  }

  // ------------------------------------------------------------ senkron
  let syncing = false;

  async function uploadSnapshot(cfg, body, countHint) {
    let payload = body;
    if (payload && payload.games) {
      const fitted = fitBody(payload);
      if (!fitted) throw new Error("Veri çok büyük (başarım sayısı fazla)");
      payload = JSON.parse(fitted);
    }
    onProgress({ phase: "upload" });
    try {
      const r = await post(
        cfg.server,
        "/api/companion/snapshots",
        {
          Authorization: `Bearer ${cfg.token}`,
          "Idempotency-Key": `cn-${Date.now().toString(36)}-${randomBytes(6).toString("hex")}`,
        },
        payload
      );
      await patchCfg(cfg.platform, {
        lastSyncAtMs: Date.now(),
        lastCount: r.count || countHint || 0,
        lastError: "",
      });
      return { count: r.count || countHint || 0, platform: cfg.platform };
    } catch (e) {
      if (e.status === 401) throw new Error("Cihaz yetkisi geçersiz (iptal edilmiş). Siteden yeniden eşleştir.");
      if (e.status === 429) throw new Error("Çok sık senkron: en az 1 dakika bekle.");
      throw e;
    }
  }

  async function syncEpic({ achievements = true, playtime = true } = {}) {
    const cfg = await loadCfg("epic");
    if (!cfg) throw new Error("Önce siteden Epic eşleştir");
    onProgress({ phase: "library" });
    const games = await epicList();
    if (achievements) await fetchAchievements(games);
    const body = { platform: "epic", format: "legendary_list", games };
    if (playtime) {
      onProgress({ phase: "playtime" });
      const ep = await fetchPlaytime(games);
      if (ep.ok) {
        body.playtimeSource = "provider";
        body.playtime = ep.items;
      }
    }
    const raw = fitBody(body);
    if (!raw) throw new Error("Veri çok büyük (başarım sayısı fazla)");
    return uploadSnapshot(cfg, JSON.parse(raw), games.length);
  }

  async function syncNintendo() {
    const cfg = await loadCfg("nintendo");
    if (!cfg) throw new Error("Önce siteden Nintendo eşleştir");
    if (!cfg.nintendoSession) throw new Error("Nintendo girişi yok. Connector'da giriş yap.");
    onProgress({ phase: "library" });
    const history = await fetchPlayHistories(cfg.nintendoSession);
    const body = {
      platform: "nintendo",
      format: "nintendo_play_history",
      history: {
        playHistories: history.playHistories,
        recentPlayHistories: history.recentPlayHistories,
      },
    };
    return uploadSnapshot(cfg, body, history.playHistories.length);
  }

  async function sync(opts = {}) {
    if (syncing) throw new Error("Senkron zaten çalışıyor");
    const all = await loadAll();
    const platform = opts.platform || all.active;
    if (!platform) throw new Error("Önce siteden eşleştir");
    syncing = true;
    try {
      if (platform === "nintendo") return await syncNintendo();
      return await syncEpic(opts);
    } catch (e) {
      await patchCfg(platform, { lastError: String((e && e.message) || e).slice(0, 200) }).catch(() => {});
      throw e;
    } finally {
      syncing = false;
    }
  }

  async function setActive(platform) {
    if (!PLATFORMS.has(platform)) throw new Error("Geçersiz platform");
    const all = await loadAll();
    if (!all.platforms[platform]) throw new Error("Bu platform eşleşmemiş");
    all.active = platform;
    await saveRoot(all);
  }

  return {
    loadCfg,
    loadAll,
    patchCfg,
    setAutoStart,
    setActive,
    pair,
    forget,
    legendaryAvailable,
    isLoggedIn,
    isEpicLoggedIn,
    isNintendoLoggedIn,
    loginWithCode,
    logoutEpic,
    logoutNintendo,
    beginNintendoLogin,
    completeNintendoLogin,
    sync,
    isSyncing: () => syncing,
  };
}

module.exports = { createCore };
