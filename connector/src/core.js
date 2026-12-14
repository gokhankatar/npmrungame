"use strict";
/**
 * Connector çekirdeği (Electron'a bağımlı değil; main.js bağımlılıkları enjekte eder).
 *
 * Gizlilik: Epic parolası/çerezi/belirteci sunucuya ASLA gönderilmez ve diske yazılmaz
 * (Legendary kendi belirtecini yalnızca bu uygulamanın veri klasöründeki yapılandırmasında tutar).
 * Oynama süresi için alınan kısa ömürlü erişim belirteci yalnızca bellekte, tek GET için kullanılır.
 * Epic'e YAZMA isteği yapılmaz (süre yazma uçlarına dokunulmaz).
 */
const { execFile } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const { fitBody, slimAchievements, slimLibrary } = require("./pure.js");

const run = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EPIC_LIBRARY_HOST = "library-service.live.use1a.on.epicgames.com";

function createCore({ dataDir, legendaryBin, store, onProgress = () => {} }) {
  const legendaryHome = path.join(dataDir, "legendary");
  const cfgFile = path.join(dataDir, "connector.json");

  /** Sabit argüman dizisi, kabuk yok; Legendary yalnızca bu uygulamanın klasörünü kullanır */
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

  // ------------------------------------------------------------ yapılandırma (belirteç şifreli)
  async function loadCfg() {
    try {
      const j = JSON.parse(await fs.readFile(cfgFile, "utf8"));
      const token = j.tokenEnc ? store.decrypt(j.tokenEnc) : "";
      if (!j.server || !token) return null;
      return {
        server: j.server,
        token,
        deviceId: j.deviceId,
        lastSyncAtMs: j.lastSyncAtMs || 0,
        lastCount: j.lastCount || 0,
        lastError: j.lastError || "",
        autoStart: j.autoStart !== false,
      };
    } catch {
      return null;
    }
  }
  async function saveCfg(cfg) {
    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(
      cfgFile,
      JSON.stringify({
        server: cfg.server,
        tokenEnc: store.encrypt(cfg.token),
        deviceId: cfg.deviceId,
        lastSyncAtMs: cfg.lastSyncAtMs || 0,
        lastCount: cfg.lastCount || 0,
        lastError: cfg.lastError || "",
        autoStart: cfg.autoStart !== false,
      })
    );
  }
  async function patchCfg(patch) {
    const cur = await loadCfg();
    if (!cur) return null;
    const next = { ...cur, ...patch };
    await saveCfg(next);
    return next;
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
    if (r.platform && r.platform !== "epic") {
      throw new Error("Bu kod Epic için değil. Panelde Epic sayfasından yeni kod al.");
    }
    await saveCfg({ server, token: r.token, deviceId: r.deviceId, autoStart: true });
    return { deviceId: r.deviceId };
  }

  async function forget() {
    await fs.rm(cfgFile, { force: true });
  }

  // ------------------------------------------------------------ Epic (Legendary)
  async function legendaryAvailable() {
    return (await legendary(["--version"], 15_000)).ok;
  }

  async function isLoggedIn() {
    const s = await legendary(["status", "--json"], 30_000);
    try {
      const j = JSON.parse(s.stdout);
      return !!j && !!j.account && j.account !== "<not logged in>";
    } catch {
      return false;
    }
  }

  /** Epic'in kendi sayfasından alınan tek kullanımlık kodla giriş (kod yalnızca yerelde kullanılır) */
  async function loginWithCode(code) {
    if (!/^[a-f0-9]{32}$/i.test(code)) throw new Error("Geçersiz Epic kodu");
    const r = await legendary(["auth", "--code", code], 90_000);
    if (!r.ok || !(await isLoggedIn())) throw new Error("Epic girişi tamamlanamadı");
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
      await sleep(600); // kibar aralık
    }
  }

  /** Epic launcher servisinden oyun başına TOPLAM süre (yalnızca GET). Dönüş: {ok,items}|{ok:false,reason} */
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

  // ------------------------------------------------------------ senkron
  let syncing = false;
  async function sync({ achievements = true, playtime = true } = {}) {
    if (syncing) throw new Error("Senkron zaten çalışıyor");
    const cfg = await loadCfg();
    if (!cfg) throw new Error("Önce siteden eşleştir");
    syncing = true;
    try {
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
      onProgress({ phase: "upload" });
      try {
        const r = await post(
          cfg.server,
          "/api/companion/snapshots",
          {
            Authorization: `Bearer ${cfg.token}`,
            "Idempotency-Key": `cn-${Date.now().toString(36)}-${randomBytes(6).toString("hex")}`,
          },
          raw
        );
        await patchCfg({ lastSyncAtMs: Date.now(), lastCount: r.count || games.length, lastError: "" });
        return { count: r.count || games.length };
      } catch (e) {
        if (e.status === 401) throw new Error("Cihaz yetkisi geçersiz (iptal edilmiş). Siteden yeniden eşleştir.");
        if (e.status === 429) throw new Error("Çok sık senkron: en az 1 dakika bekle.");
        throw e;
      }
    } catch (e) {
      await patchCfg({ lastError: String((e && e.message) || e).slice(0, 200) }).catch(() => {});
      throw e;
    } finally {
      syncing = false;
    }
  }

  return {
    loadCfg,
    patchCfg,
    pair,
    forget,
    legendaryAvailable,
    isLoggedIn,
    loginWithCode,
    logoutEpic,
    sync,
    isSyncing: () => syncing,
  };
}

module.exports = { createCore };
