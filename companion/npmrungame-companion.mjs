#!/usr/bin/env node
/**
 * npmrungame companion (CLI) — sıfır bağımlılık, Node >= 18.
 *
 * Kendi bilgisayarındaki ONAYLI yerel kaynaktan okur, yalnızca küçültülmüş kayıtları
 * npmrungame'e TLS ile gönderir. Epic/Nintendo parolası, belirteci veya çerezi ASLA
 * sunucuya gönderilmez/kaydedilmez/loglanmaz (Epic süresi için Legendary'den alınan kısa
 * ömürlü belirteç yalnızca bellekte, tek bir okuma isteğinde kullanılır).
 * Başka uygulamanın gizli dosyalarına dokunmaz.
 *
 *   setup epic --server https://siten --code KOD   TEK KOMUT: Legendary kur, Epic girişi, eşleştir, senkron, günlük görev
 *   doctor                                     kurulum kontrolü
 *   pair  --server https://siten --code ABCD2345 [--name "Evdeki PC"]
 *   sync epic     [--achievements] [--no-playtime] [--playtime-file playnite.json] [--file list.json]
 *   sync nintendo --file play_history.json
 *   install-task [--platform epic] [--time 04:00] [--args "--achievements"]   (zamanlanmış görev)
 *   uninstall-task [--platform epic]
 *   status | forget
 *
 * Epic kaynağı: Legendary (kendi kurduğun araç): `legendary list --json`,
 *   `legendary achievements <oyun> --json`.
 * Süre: Epic'in kendi kütüphane servisinden toplam süre (yalnızca okuma; belirteç bellekte
 *   kısa süre kullanılır, yazılmaz/gönderilmez). Kapatmak için --no-playtime. Yedek:
 *   Playnite'ın YEREL sayacı (--playtime-file); Epic'in süresi değildir, sunucuda ayrı etiketlenir.
 * Nintendo kaynağı: kendi ürettiğin play_histories JSON dosyası (bu araç Nintendo'ya bağlanmaz).
 */
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, platform as osPlatform } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const DIR = join(process.env.NPMRUNGAME_COMPANION_HOME || homedir(), ".npmrungame-companion");
const CFG = join(DIR, "config.json");
const SELF = fileURLToPath(import.meta.url);
const MAX_BYTES = 3_800_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      out[k] = v;
    } else out._.push(a);
  }
  return out;
}

async function loadCfg() {
  try {
    return JSON.parse(await readFile(CFG, "utf8"));
  } catch {
    return null;
  }
}
async function saveCfg(cfg) {
  await mkdir(DIR, { recursive: true, mode: 0o700 });
  await writeFile(CFG, JSON.stringify(cfg), { mode: 0o600 });
  await chmod(CFG, 0o600).catch(() => {});
}

function die(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

async function post(server, path, headers, body) {
  const res = await fetch(new URL(path, server), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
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

function checkServer(server) {
  let u;
  try {
    u = new URL(server);
  } catch {
    die("--server geçerli bir adres olmalı");
  }
  const local = ["localhost", "127.0.0.1"].includes(u.hostname);
  if (u.protocol !== "https:" && !local) die("Sunucu https olmalı (yalnızca localhost http olabilir).");
  return u.origin;
}

async function cmdPair(o) {
  const server = checkServer(o.server || "");
  if (!o.code) die("--code gerekli (web panelinde 'Companion eşleştir' ile al)");
  const r = await post(server, "/api/companion/redeem", {}, { code: o.code, deviceName: o.name || "companion" });
  await saveCfg({ server, token: r.token, deviceId: r.deviceId, platform: r.platform });
  console.log(`Eşleşti: ${r.platform} (cihaz ${r.deviceId}). Belirteç ${CFG} dosyasında (yalnızca sen okuyabilirsin).`);
}

function readJsonSafe(text, what) {
  try {
    return JSON.parse(text);
  } catch {
    die(`${what} geçerli JSON değil`);
  }
}

// ---------------------------------------------------------------- Epic (Legendary)

const legendaryBin = (o) => o["legendary-bin"] || "legendary";

/** Sabit argümanlar, kabuk yok */
async function legendary(o, argv, timeout = 120_000) {
  try {
    const r = await run(legendaryBin(o), argv, { maxBuffer: 64 * 1024 * 1024, timeout, windowsHide: true });
    return { ok: true, stdout: r.stdout, stderr: r.stderr };
  } catch (e) {
    return { ok: false, stdout: e.stdout || "", stderr: e.stderr || "", code: e.code, message: e.message };
  }
}

async function epicList(o) {
  let text;
  if (o.file) {
    text = await readFile(o.file, "utf8");
  } else {
    const r = await legendary(o, ["list", "--json"]);
    if (!r.ok) {
      die(
        `Legendary çalıştırılamadı (${r.code || r.message}). Kurulu ve giriş yapılmış olmalı ` +
          "(`pip install legendary-gl`, `legendary auth`); ya da --file ile `legendary list --json` çıktısını ver."
      );
    }
    text = r.stdout;
  }
  const list = readJsonSafe(text, "Legendary çıktısı");
  if (!Array.isArray(list)) die("Legendary çıktısı bir dizi olmalı");
  return list.map((g) => ({
    app_name: g?.app_name,
    app_title: g?.app_title,
    namespace: g?.metadata?.namespace,
    catalog_item_id: g?.metadata?.id,
    // yalnızca kapak görselleri (tür + adres)
    key_images: (Array.isArray(g?.metadata?.keyImages) ? g.metadata.keyImages : [])
      .filter((i) => i?.type === "DieselGameBoxTall" || i?.type === "DieselGameBox")
      .map((i) => ({ type: i.type, url: i.url })),
  }));
}

/** Legendary başarım çıktısı → küçültülmüş, sunucunun doğrulayacağı biçim */
function slimAchievements(j, trimText) {
  const groups = [j?.completed, j?.in_progress, j?.uninitiated, j?.hidden];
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

async function fetchAchievements(o, games) {
  const max = Number(o["max-ach"] || 600);
  let n = 0;
  for (const g of games) {
    if (n >= max) break;
    n++;
    const r = await legendary(o, ["achievements", String(g.app_name), "--json"], 90_000);
    const err = `${r.stderr}`;
    if (r.ok && r.stdout.trim().startsWith("{")) {
      try {
        g.achievements = slimAchievements(JSON.parse(r.stdout), false);
      } catch {
        g.achievements = { status: "error" };
      }
    } else if (r.ok && /No achievements found/i.test(err)) {
      g.achievements = { status: "none" };
    } else {
      g.achievements = { status: "error" };
    }
    if (n % 10 === 0) console.log(`  başarımlar: ${n}/${Math.min(max, games.length)}`);
    await sleep(600); // kibar aralık
  }
}

/** Playnite dışa aktarımı: [{ app_name, playtime_seconds, last_played }] — yalnızca Legendary listesindekiler gönderilir */
async function loadPlaytime(o, games) {
  if (!o["playtime-file"]) return null;
  const arr = readJsonSafe(await readFile(o["playtime-file"], "utf8"), "Süre dosyası");
  if (!Array.isArray(arr)) die("Süre dosyası bir dizi olmalı");
  const known = new Set(games.map((g) => g.app_name));
  return arr
    .filter((p) => known.has(p?.app_name))
    .map((p) => ({ app_name: p.app_name, playtime_seconds: p.playtime_seconds, last_played: p.last_played }));
}

const EPIC_LIBRARY_HOST = "library-service.live.use1a.on.epicgames.com";

/**
 * Epic'in kendi kütüphane servisinden oyun başına TOPLAM süre (Epic launcher'ın kullandığı uç;
 * Playnite/Heroic de okur). Yalnızca OKUMA (GET). Belirteç Legendary'den kısa süreli alınır,
 * bellekte tutulur; ne yazılır ne loglanır ne de sunucuya gönderilir. Son oynama tarihi vermez.
 * Dönüş: { ok:true, items } | { ok:false, reason }
 */
async function fetchEpicPlaytime(o, games) {
  const t = await legendary(o, ["get-token", "--bearer", "--json"], 60_000);
  if (!t.ok) return { ok: false, reason: "Legendary belirteç vermedi (güncel mi? giriş var mı?)" };
  let accessToken = "";
  let accountId = "";
  try {
    const j = JSON.parse(t.stdout);
    accessToken = typeof j?.access_token === "string" ? j.access_token : "";
    accountId = typeof j?.account_id === "string" ? j.account_id : "";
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

async function nintendoSource(o) {
  if (!o.file) die("--file gerekli (play_histories şemasında JSON)");
  const h = readJsonSafe(await readFile(o.file, "utf8"), "Geçmiş dosyası");
  if (!Array.isArray(h?.playHistories)) die("Dosyada playHistories dizisi yok");
  // hiddenTitleList ve diğer her şey atılır
  return { playHistories: h.playHistories, recentPlayHistories: h.recentPlayHistories || [] };
}

async function cmdSync(platform, o) {
  const cfg = await loadCfg();
  if (!cfg) die("Önce `pair` ile eşleştir.");
  if (cfg.platform !== platform) die(`Bu cihaz '${cfg.platform}' için eşleşmiş; '${platform}' için yeni kod alıp eşleştir.`);

  let body;
  if (platform === "epic") {
    const games = await epicList(o);
    console.log(`Kütüphane: ${games.length} oyun.`);
    if (o.achievements === "true") {
      console.log("Başarımlar alınıyor (oyun başına bir çağrı, biraz sürebilir)…");
      await fetchAchievements(o, games);
    }
    body = { platform, format: "legendary_list", games };
    // 1) Epic'in kendi toplam süreleri (varsayılan; kapatmak için --no-playtime)
    if (o["no-playtime"] !== "true") {
      const ep = await fetchEpicPlaytime(o, games);
      if (ep.ok) {
        body.playtimeSource = "provider";
        body.playtime = ep.items;
        console.log(`Epic oynama süreleri: ${ep.items.length} oyun.`);
      } else {
        console.log(`Epic süreleri alınamadı (${ep.reason}); süre olmadan devam ediliyor.`);
      }
    }
    // 2) Yedek: Playnite yerel sayacı (yalnızca Epic süresi alınamadıysa, --playtime-file ile)
    if (!body.playtime) {
      const pt = await loadPlaytime(o, games);
      if (pt) {
        body.playtimeSource = "playnite_local";
        body.playtime = pt;
        console.log(`Playnite süreleri: ${pt.length} eşleşen oyun (Epic'in süresi değildir, öyle etiketlenir).`);
      }
    }
  } else {
    body = { platform, format: "nintendo_play_history", history: await nintendoSource(o) };
  }

  let raw = JSON.stringify(body);
  if (raw.length > MAX_BYTES && body.games) {
    // başarım açıklamalarını at, ad ve durum kalsın
    for (const g of body.games) {
      for (const a of g.achievements?.items || []) {
        delete a.description;
        delete a.display_name;
      }
    }
    raw = JSON.stringify(body);
  }
  if (raw.length > MAX_BYTES) die("Yük çok büyük (--max-ach ile başarım sayısını azalt)");

  try {
    const r = await post(
      cfg.server,
      "/api/companion/snapshots",
      {
        Authorization: `Bearer ${cfg.token}`,
        "Idempotency-Key": `cmp-${Date.now().toString(36)}-${randomBytes(6).toString("hex")}`,
      },
      body
    );
    console.log(`Tamam: ${r.count} kayıt${r.idempotent ? " (aynı istek, değişiklik yok)" : " yayımlandı"}.`);
  } catch (e) {
    if (e.status === 401) die("Cihaz yetkisi geçersiz (iptal edilmiş olabilir). `forget` ile temizleyip yeniden eşleştir.");
    if (e.status === 429) die("Çok sık senkron: en az 1 dakika bekle.");
    die(`Senkron başarısız: ${e.message}`);
  }
}

// ---------------------------------------------------------------- doctor / görev

async function cmdDoctor(o) {
  const ok = (m) => console.log(`  [tamam] ${m}`);
  const no = (m) => console.log(`  [eksik] ${m}`);
  console.log("Kurulum kontrolü:");
  ok(`Node ${process.version}`);
  const cfg = await loadCfg();
  cfg ? ok(`Eşleşmiş: ${cfg.platform} · ${cfg.server}`) : no("Eşleşme yok (`pair` ile eşleştir)");
  const v = await legendary(o, ["--version"], 15_000);
  if (!v.ok) {
    no("Legendary bulunamadı → `pip install legendary-gl`");
    return;
  }
  ok(`Legendary: ${(v.stdout || v.stderr).trim().split("\n")[0]}`);
  const s = await legendary(o, ["status", "--json"], 30_000);
  let logged = false;
  try {
    const j = JSON.parse(s.stdout);
    logged = !!j?.account && j.account !== "<not logged in>";
  } catch {}
  logged ? ok("Legendary'de Epic girişi var") : no("Legendary girişi yok → `legendary auth` (Epic girişini sen yaparsın)");
}

/** Etkileşimli alt süreç (kullanıcı Epic'in kendi sayfasında giriş yapar; belirteçleri biz görmeyiz) */
function runInteractive(bin, argv) {
  return new Promise((resolve) => {
    const p = spawn(bin, argv, { stdio: "inherit", windowsHide: false });
    p.on("error", () => resolve(false));
    p.on("exit", (c) => resolve(c === 0));
  });
}

async function legendaryLoggedIn(o) {
  const s = await legendary(o, ["status", "--json"], 30_000);
  try {
    const j = JSON.parse(s.stdout);
    return !!j?.account && j.account !== "<not logged in>";
  } catch {
    return false;
  }
}

/** Tek komut kurulum: Legendary kur → (Epic'te giriş) → eşleştir → ilk senkron → günlük görev */
async function cmdSetup(o) {
  if ((o._[1] || "epic") !== "epic") die("setup şimdilik yalnızca epic için");
  console.log("1/5 Legendary kontrol ediliyor…");
  if (!(await legendary(o, ["--version"], 15_000)).ok) {
    console.log("   Kuruluyor: pip install legendary-gl");
    const py = osPlatform() === "win32" ? ["py", ["-m", "pip", "install", "--user", "legendary-gl"]] : ["python3", ["-m", "pip", "install", "--user", "legendary-gl"]];
    if (!(await runInteractive(py[0], py[1]))) die("Legendary kurulamadı. Python/pip kurulu mu? Elle: pip install legendary-gl");
    if (!(await legendary(o, ["--version"], 15_000)).ok)
      die("Legendary kuruldu ama PATH'te değil. Terminali kapatıp aç ya da --legendary-bin ile yolunu ver.");
  }
  console.log("2/5 Epic girişi…");
  if (await legendaryLoggedIn(o)) console.log("   Zaten giriş yapılmış.");
  else {
    console.log("   Tarayıcıda Epic'in KENDİ giriş sayfası açılır; giriş yapıp çıkan kodu buraya yapıştır.");
    if (!(await runInteractive(legendaryBin(o), ["auth"])) || !(await legendaryLoggedIn(o))) die("Epic girişi tamamlanmadı.");
  }
  console.log("3/5 Eşleştirme…");
  if (o.server && o.code) await cmdPair(o);
  else if (!(await loadCfg())) die("Eşleşme yok: --server ve --code ver (panelden alırsın).");
  else console.log("   Zaten eşleşmiş.");
  console.log("4/5 İlk senkron…");
  await cmdSync("epic", { ...o, achievements: "true" });
  console.log("5/5 Günlük otomatik görev…");
  await cmdInstallTask({ ...o, platform: "epic", args: "--achievements" });
  console.log("Bitti. Bundan sonra her şey arka planda senkronlanır.");
}

const TASK = (p) => `npmrungame-companion-${p}`;

async function cmdInstallTask(o) {
  const platform = o.platform || "epic";
  const time = o.time || "04:00";
  if (!/^\d{2}:\d{2}$/.test(time)) die("--time SS:DD olmalı");
  const extra = String(o.args === undefined ? (platform === "epic" ? "--achievements" : "") : o.args).replace(/[^\w\s.:\\/-]/g, "");
  if (platform === "nintendo" && !/--file\s+\S+/.test(extra)) die('Nintendo için --args "--file C:\\yol\\play_history.json" gerekli');
  const cmd = `"${process.execPath}" "${SELF}" sync ${platform} ${extra}`.trim();
  if (osPlatform() === "win32") {
    // sabit argüman dizisi; kabuk yok
    await run("schtasks", ["/Create", "/F", "/SC", "DAILY", "/ST", time, "/TN", TASK(platform), "/TR", cmd], { windowsHide: true });
    console.log(`Zamanlanmış görev kuruldu: ${TASK(platform)} (her gün ${time}). Bilgisayar açıkken çalışır.`);
  } else {
    const [h, m] = time.split(":");
    console.log("Bu sistemde otomatik görev kurulmaz. crontab -e içine ekle:");
    console.log(`${Number(m)} ${Number(h)} * * * ${cmd}`);
  }
}

async function cmdUninstallTask(o) {
  const platform = o.platform || "epic";
  if (osPlatform() !== "win32") return console.log("crontab satırını kendin sil.");
  await run("schtasks", ["/Delete", "/F", "/TN", TASK(platform)], { windowsHide: true }).catch(() => {});
  console.log("Görev silindi.");
}

const o = args(process.argv.slice(2));
const [cmd, sub] = o._;
try {
  if (cmd === "pair") await cmdPair(o);
  else if (cmd === "sync" && (sub === "epic" || sub === "nintendo")) await cmdSync(sub, o);
  else if (cmd === "doctor") await cmdDoctor(o);
  else if (cmd === "setup") await cmdSetup(o);
  else if (cmd === "install-task") await cmdInstallTask(o);
  else if (cmd === "uninstall-task") await cmdUninstallTask(o);
  else if (cmd === "status") {
    const c = await loadCfg();
    console.log(c ? `Eşleşmiş: ${c.platform} · ${c.server} · cihaz ${c.deviceId}` : "Eşleşmemiş");
  } else if (cmd === "forget") {
    await rm(CFG, { force: true });
    console.log("Yerel belirteç silindi. Cihazı web panelinden de iptal et.");
  } else {
    console.log(
      "Kullanım: doctor | pair --server URL --code KOD [--name AD] | sync epic|nintendo [--achievements] [--playtime-file F] [--file F] | install-task | uninstall-task | status | forget"
    );
  }
} catch (e) {
  die(e.message || String(e));
}
