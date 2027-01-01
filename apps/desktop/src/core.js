"use strict";
/**
 * Connector çekirdeği (Electron'a bağımlı değil; main.js bağımlılıkları enjekte eder).
 *
 * Gizlilik:
 * - Epic: Legendary belirteci yalnızca yerel LEGENDARY_CONFIG_PATH; sunucuya gönderilmez.
 * - Nintendo: session token DPAPI ile connector.json içinde; sunucuya ASLA gönderilmez.
 * - Ubisoft: hesaba girilmez; kurulu oyunlar ve uygulamanın ölçtüğü süre gönderilir (ubisoft.js).
 * - Yalnızca okuma; platformlara yazma yok.
 */
const { execFile } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const {
  PLATFORMS: PLATFORM_LIST,
  fitBody,
  planEpicAchievementScan,
  slimAchievements,
  slimLibrary,
  snapshotFingerprint,
} = require("./pure.js");
const {
  createLoginRequest,
  exchangeSessionTokenCode,
  fetchPlayHistories,
  migrateConnectorConfig,
} = require("./nintendo.js");
const { createUbisoft } = require("./ubisoft.js");

const run = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EPIC_LIBRARY_HOST = "library-service.live.use1a.on.epicgames.com";
const PLATFORMS = new Set(PLATFORM_LIST);

/** Aynı anda kaç Legendary başarım süreci (fazlası Epic'te captcha/engel riski) */
const ACH_CONCURRENCY = 3;
/** Bundan fazla oyun taranacaksa önce kütüphane gönderilir, başarımlar arkadan */
const QUICK_UPLOAD_THRESHOLD = 12;
/** Sunucu iki gönderim arasında ≥ 60 sn ister (MIN_SYNC_INTERVAL_MS) */
const SERVER_MIN_GAP_MS = 62_000;
/** Değişiklik yoksa gönderim atlanır; ama "son senkron" bu süreden fazla eskimesin */
const MAX_SKIP_MS = 6 * 60 * 60 * 1000;

function createCore({ dataDir, legendaryBin, store, onProgress = () => {} }) {
  const legendaryHome = path.join(dataDir, "legendary");
  const cfgFile = path.join(dataDir, "connector.json");
  /** Oyun başına son başarım sonucu + o andaki oynama süresi (gizli bilgi yok) */
  const achCacheFile = path.join(dataDir, "epic-ach-cache.json");

  const ubisoft = createUbisoft({ dataDir });
  /** Son Ubisoft gönderimi: değişiklik yoksa tekrar gönderilmez (uygulama yeniden açılınca sıfırlanır) */
  const ubisoftSent = { lastUpload: null };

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
    if (!active) active = PLATFORM_LIST.find((p) => platforms[p]) || null;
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
      throw new Error("Bu kod desteklenmeyen bir platform için. Uygulamayı güncelleyip tekrar dene.");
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
    if (!platform || platform === "epic") await clearAchCache();
    if (!platform || platform === "ubisoft") await ubisoft.clear();
    if (!platform) {
      await fs.rm(cfgFile, { force: true });
      return;
    }
    const all = await loadAll();
    delete all.platforms[platform];
    if (all.active === platform) {
      all.active = PLATFORM_LIST.find((p) => all.platforms[p]) || null;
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
    // Başka Epic hesabı girilirse eski hesabın başarımları karışmasın
    await clearAchCache();
  }

  // ------------------------------------------------------------ başarım önbelleği
  async function loadAchCache() {
    try {
      const j = JSON.parse(await fs.readFile(achCacheFile, "utf8"));
      if (j && typeof j === "object" && j.v === 1 && j.games && typeof j.games === "object") return j;
    } catch {}
    return { v: 1, games: {}, lastUpload: null };
  }

  async function saveAchCache(cache) {
    await fs.mkdir(dataDir, { recursive: true });
    // Benzersiz geçici dosya: üst üste iki kayıt birbirinin dosyasını ezmesin
    const tmp = `${achCacheFile}.${randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(cache));
    await fs.rename(tmp, achCacheFile);
  }

  async function clearAchCache() {
    await fs.rm(achCacheFile, { force: true }).catch(() => {});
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

  async function fetchOneAchievements(appName) {
    const r = await legendary(["achievements", String(appName), "--json"], 90_000);
    if (r.ok && r.stdout.trim().startsWith("{")) {
      try {
        return slimAchievements(JSON.parse(r.stdout), false);
      } catch {
        return { status: "error" };
      }
    }
    if (r.ok && /No achievements found/i.test(String(r.stderr))) return { status: "none" };
    return { status: "error" };
  }

  /**
   * Verilen oyunları (öncelik sırasıyla) ACH_CONCURRENCY paralel tarar.
   * onResult(game, ach) her sonuçta çağrılır (önbelleğe yazmak için).
   */
  async function fetchAchievements(games, onResult) {
    let next = 0;
    let done = 0;
    const total = games.length;
    onProgress({ phase: "achievements", done, total });
    const worker = async () => {
      while (next < games.length) {
        const g = games[next++];
        const ach = await fetchOneAchievements(g.app_name);
        g.achievements = ach;
        // onResult hata durumunda g.achievements'ı önbellekteki iyi sonuçla değiştirebilir
        await onResult(g, ach);
        done++;
        onProgress({ phase: "achievements", done, total });
        await sleep(250);
      }
    };
    await Promise.all(Array.from({ length: Math.min(ACH_CONCURRENCY, games.length) }, worker));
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
  /** Bu senkronu kim başlattı — sitedeki "Senkronizasyonlar" günlüğü için */
  let currentTrigger = "auto";

  /**
   * Siteye "çalıştım" bildirimi (veri gönderilmeyen durumlar): değişiklik yok / hata.
   * En iyi çaba: başarısız olursa senkronu etkilemez.
   */
  async function heartbeat(cfg, status, { count = null, message = null } = {}) {
    if (!cfg || !cfg.server || !cfg.token) return;
    try {
      await post(
        cfg.server,
        "/api/companion/heartbeat",
        { Authorization: `Bearer ${cfg.token}`, "X-Sync-Trigger": currentTrigger },
        { status, count, message: message ? String(message).slice(0, 180) : null }
      );
    } catch {}
  }

  /**
   * Değişiklik yoksa gönderimi atlar (Firestore'da her gönderim ~2× oyun sayısı yazma).
   * force: kullanıcı elle "Şimdi senkronla" dedi veya ilk hızlı gönderim.
   */
  async function uploadIfChanged(cfg, body, countHint, cache, { force = false, save = saveAchCache } = {}) {
    const fp = snapshotFingerprint(body);
    const last = cache.lastUpload;
    const now = Date.now();
    if (
      !force &&
      last &&
      last.fp === fp &&
      last.deviceId === cfg.deviceId &&
      now - last.atMs < MAX_SKIP_MS
    ) {
      // Gönderilmedi ama kontrol edildi: otomatik zamanlayıcı hemen tekrar denemesin
      await patchCfg(cfg.platform, { lastSyncAtMs: now, lastError: "" });
      await heartbeat(cfg, "unchanged", { count: countHint || 0 });
      return { count: countHint || 0, platform: cfg.platform, skipped: true };
    }
    const r = await uploadSnapshot(cfg, body, countHint);
    cache.lastUpload = { fp, deviceId: cfg.deviceId, atMs: Date.now() };
    await save(cache);
    return r;
  }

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
          "X-Sync-Trigger": currentTrigger,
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
      // Sunucu yanıt verdiyse hatayı kendi günlüğüne zaten yazdı → tekrar bildirme
      const logged = (err) => Object.assign(err, { status: e.status, serverLogged: !!e.status });
      if (e.status === 401) throw logged(new Error("Cihaz yetkisi geçersiz (iptal edilmiş). Siteden yeniden eşleştir."));
      if (e.status === 429) throw logged(new Error("Çok sık senkron: en az 1 dakika bekle."));
      throw logged(e);
    }
  }

  /**
   * Epic senkronu — "yalnız değişeni tara":
   * 1. Kütüphane + oynama süresi (tek istek, tüm oyunlar).
   * 2. Oynama süresi değişen / hiç taranmamış / süresi dolmuş oyunları seç
   *    (planEpicAchievementScan); gerisinin başarımı yerel önbellekten.
   * 3. Çok oyun taranacaksa (ilk bağlantı) önce hızlı gönderim: kullanıcı oyunlarını
   *    hemen görür. Sonra başarımlar paralel taranır ve ikinci gönderim yapılır.
   * Her gönderim TAM görüntüdür (sunucu öncekinin yerine koyar) → önbellek hep eklenir.
   */
  async function syncEpic({ achievements = true, playtime = true, manual = false } = {}) {
    const cfg = await loadCfg("epic");
    if (!cfg) throw new Error("Önce siteden Epic eşleştir");
    onProgress({ phase: "library" });
    const games = await epicList();

    let ep = null;
    if (playtime) {
      onProgress({ phase: "playtime" });
      ep = await fetchPlaytime(games);
    }
    const ptMap = ep && ep.ok ? new Map(ep.items.map((i) => [i.app_name, i.playtime_seconds])) : null;

    const cache = await loadAchCache();
    for (const g of games) {
      const e = cache.games[g.app_name];
      if (e && e.ach) g.achievements = e.ach;
    }
    const buildBody = () => {
      const body = { platform: "epic", format: "legendary_list", games };
      if (ep && ep.ok) {
        body.playtimeSource = "provider";
        body.playtime = ep.items;
      }
      return body;
    };

    const plan = achievements ? planEpicAchievementScan(games, ptMap, cache.games) : { scan: [] };
    const byId = new Map(games.map((g) => [g.app_name, g]));
    const toScan = plan.scan.map((id) => byId.get(id)).filter(Boolean);

    let quickAt = 0;
    if (toScan.length > QUICK_UPLOAD_THRESHOLD) {
      await uploadIfChanged(cfg, buildBody(), games.length, cache, { force: true });
      quickAt = Date.now();
    }

    if (toScan.length) {
      let sinceSave = 0;
      const failed = new Set();
      const record = async (g, ach) => {
        const prev = cache.games[g.app_name];
        const pt = ptMap ? (ptMap.get(g.app_name) ?? null) : prev ? prev.playtime : null;
        if (ach.status === "error") {
          failed.add(g);
          if (prev && prev.ach && prev.ach.status !== "error") {
            // Eski iyi sonucu gönder; önbelleğe dokunma → oynama süresi farkı
            // sürdüğü için sonraki senkronda yeniden denenir
            g.achievements = prev.ach;
            return;
          }
          // Hiç iyi sonuç yok: süreyi yaz ki "oynandı" sayılıp her turda değil,
          // retryErrorMs sonra tekrar denensin
          cache.games[g.app_name] = { playtime: pt, checkedAtMs: Date.now(), ach };
        } else {
          failed.delete(g);
          // Oynama süresi yalnızca başarılı taramada güncellenir → değişim algısı kaybolmaz
          cache.games[g.app_name] = { playtime: pt, checkedAtMs: Date.now(), ach };
        }
        // Uzun ilk taramada uygulama kapanırsa ilerleme kaybolmasın
        if (++sinceSave >= 10) {
          sinceSave = 0;
          await saveAchCache(cache).catch(() => {});
        }
      };
      await fetchAchievements(toScan, record);

      // Paralel süreçler çakıştıysa (çok hata), hatalıları bir kez sırayla dene
      if (failed.size >= 3 && failed.size * 2 >= toScan.length) {
        for (const g of [...failed]) {
          onProgress({ phase: "retry" });
          await record(g, await fetchOneAchievements(g.app_name));
        }
      }
      await saveAchCache(cache);
    }

    const raw = fitBody(buildBody());
    if (!raw) throw new Error("Veri çok büyük (başarım sayısı fazla)");
    if (quickAt) {
      const wait = SERVER_MIN_GAP_MS - (Date.now() - quickAt);
      if (wait > 0) {
        onProgress({ phase: "wait" });
        await sleep(wait);
      }
    }
    return uploadIfChanged(cfg, JSON.parse(raw), games.length, cache, { force: manual && !quickAt });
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

  /** Ubisoft: giriş yok; kurulu oyunlar + bu bilgisayarda ölçülen süre */
  async function syncUbisoft({ manual = false } = {}) {
    const cfg = await loadCfg("ubisoft");
    if (!cfg) throw new Error("Önce siteden Ubisoft eşleştir");
    onProgress({ phase: "library" });
    const body = await ubisoft.snapshot();
    return uploadIfChanged(cfg, body, body.games.length, ubisoftSent, { force: manual, save: async () => {} });
  }

  async function sync(opts = {}) {
    if (syncing) throw new Error("Senkron zaten çalışıyor");
    const all = await loadAll();
    const platform = opts.platform || all.active;
    if (!platform) throw new Error("Önce siteden eşleştir");
    syncing = true;
    currentTrigger = opts.manual ? "manual" : "auto";
    try {
      if (platform === "nintendo") return await syncNintendo();
      if (platform === "ubisoft") return await syncUbisoft(opts);
      return await syncEpic(opts);
    } catch (e) {
      const message = String((e && e.message) || e).slice(0, 200);
      await patchCfg(platform, { lastError: message }).catch(() => {});
      // Epic / Nintendo tarafı hatası (oturum düştü vb.): siteye bildir
      if (!(e && e.serverLogged)) await heartbeat(await loadCfg(platform).catch(() => null), "error", { message });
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
    watchUbisoft: ubisoft.watch,
    isSyncing: () => syncing,
  };
}

module.exports = { createCore };
