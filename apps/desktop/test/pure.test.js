"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isAllowedServer,
  parseDeepLink,
  findDeepLinkArg,
  navigationFor,
  slimAchievements,
  slimLibrary,
  fitBody,
  extractAuthCode,
  updateToastXml,
} = require("../src/pure.js");

test("güncelleme bildirimi: npmrungame://update ve kaçışlanmış kart", () => {
  assert.deepEqual(parseDeepLink("npmrungame://update"), { action: "update" });
  const xml = updateToastXml({ version: '1.2.3"<x>', logo: "file:///C:/a&b/logo.png" });
  assert.ok(xml.includes("v1.2.3&quot;&lt;x&gt;"));
  assert.ok(xml.includes("Güncelleme var!"));
  assert.ok(xml.includes("file:///C:/a&amp;b/logo.png"));
  assert.ok(xml.includes('arguments="npmrungame://update"'));
  assert.ok(!updateToastXml({ version: "1.0.0", logo: "" }).includes("appLogoOverride"));
});

test("sunucu izin listesi: yalnızca canlı alan, yerel sadece geliştirmede", () => {
  assert.equal(isAllowedServer("https://www.npmrungame.com"), true);
  assert.equal(isAllowedServer("https://npmrungame.com/yol"), true);
  assert.equal(isAllowedServer("https://evil.example"), false);
  assert.equal(isAllowedServer("https://www.npmrungame.com.evil.example"), false);
  assert.equal(isAllowedServer("http://www.npmrungame.com"), false);
  assert.equal(isAllowedServer("http://localhost:4000"), false);
  assert.equal(isAllowedServer("http://localhost:4000", { allowLocal: true }), true);
  assert.equal(isAllowedServer("not a url"), false);
});

test("derin bağlantı: geçerli, geçersiz kod, yabancı sunucu", () => {
  const ok = parseDeepLink("npmrungame://pair?code=abcd2345&server=https%3A%2F%2Fwww.npmrungame.com");
  assert.deepEqual(ok, {
    action: "pair",
    code: "ABCD2345",
    server: "https://www.npmrungame.com",
  });
  assert.equal(parseDeepLink("npmrungame://pair?code=abcd2345&server=https%3A%2F%2Fevil.example"), null);
  assert.equal(parseDeepLink("npmrungame://pair?code=!!&server=https%3A%2F%2Fwww.npmrungame.com"), null);
  assert.equal(parseDeepLink("npmrungame://other?code=ABCD2345&server=https%3A%2F%2Fwww.npmrungame.com"), null);
  assert.equal(parseDeepLink("https://www.npmrungame.com"), null);
  const local = parseDeepLink("npmrungame://pair?code=ABCD2345&server=http%3A%2F%2Flocalhost%3A4000", { allowLocal: true });
  assert.equal(local.server, "http://localhost:4000");
  assert.deepEqual(parseDeepLink("npmrungame://sync?platform=nintendo"), {
    action: "sync",
    platform: "nintendo",
  });
  assert.equal(parseDeepLink("npmrungame://sync?platform=xbox"), null);
});

test("komut satırından derin bağlantı bulma", () => {
  const link = "npmrungame://pair?code=ABCD2345&server=https%3A%2F%2Fwww.npmrungame.com";
  assert.equal(findDeepLinkArg(["app.exe", "--hidden", link]).code, "ABCD2345");
  assert.equal(findDeepLinkArg(["app.exe"]), null);
});

test("başarım küçültme", () => {
  const r = slimAchievements(
    {
      completed: [{ name: "a", display_name: "A", description: "d", unlocked: true, xp: 10, rarity: { percent: 12 } }],
      in_progress: [{ name: "b", unlocked: false }],
    },
    false
  );
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].rarity_percent, 12);
  assert.equal(slimAchievements({}, true).items.length, 0);
});

test("kütüphane küçültme: yalnızca kapak görselleri", () => {
  const out = slimLibrary([
    {
      app_name: "X",
      app_title: "Oyun",
      metadata: {
        namespace: "n",
        id: "i",
        keyImages: [
          { type: "DieselGameBoxTall", url: "https://cdn1.epicgames.com/a.jpg" },
          { type: "Screenshot", url: "https://x/y.jpg" },
        ],
      },
    },
  ]);
  assert.equal(out[0].key_images.length, 1);
  assert.equal(out[0].key_images[0].type, "DieselGameBoxTall");
});

test("yük boyutu: büyükse metinleri atar, hâlâ büyükse null", () => {
  const small = { games: [{ achievements: { items: [{ name: "a", description: "x" }] } }] };
  assert.ok(fitBody(small));
  const big = { games: [{ achievements: { items: [{ name: "a", description: "x".repeat(4_000_000) }] } }] };
  const raw = fitBody(big);
  assert.ok(raw && !raw.includes("xxxx"));
  const huge = { games: [{ title: "y".repeat(4_000_000) }] };
  assert.equal(fitBody(huge), null);
});

test("Epic yönlendirme gövdesinden kod çıkarma", () => {
  const code = "a".repeat(32);
  assert.equal(extractAuthCode(JSON.stringify({ authorizationCode: code, sid: null })), code);
  assert.equal(extractAuthCode(JSON.stringify({ authorizationCode: "kisa" })), "");
  assert.equal(extractAuthCode("<html>"), "");
  assert.equal(extractAuthCode(""), "");
});

const {
  CLIENT_ID,
  parseNintendoCallback,
  migrateConnectorConfig,
  createLoginRequest,
} = require("../src/nintendo.js");

test("Nintendo callback fragment parse", () => {
  const url = `npf${CLIENT_ID}://auth#session_token_code=ABC123&state=xyz`;
  assert.deepEqual(parseNintendoCallback(url), { code: "ABC123", state: "xyz" });
  assert.equal(parseNintendoCallback("https://accounts.nintendo.com/"), null);
  assert.equal(parseNintendoCallback(`npf${CLIENT_ID}://auth#state=only`), null);
});

test("Nintendo login request: PKCE alanları", () => {
  const r = createLoginRequest();
  assert.ok(r.url.includes("accounts.nintendo.com/connect"));
  assert.ok(r.url.includes(CLIENT_ID));
  assert.ok(r.verifier.length > 20);
  assert.ok(r.state.length > 20);
});

test("connector config migrate: eski Epic → platforms.epic", () => {
  const m = migrateConnectorConfig({
    server: "https://www.npmrungame.com",
    tokenEnc: "enc",
    deviceId: "d1",
    lastSyncAtMs: 10,
    lastCount: 3,
    autoStart: true,
  });
  assert.equal(m.active, "epic");
  assert.equal(m.platforms.epic.server, "https://www.npmrungame.com");
  assert.equal(m.platforms.epic.deviceId, "d1");
  assert.equal(m.platforms.epic.lastCount, 3);
});

test("connector config migrate: zaten çok platform", () => {
  const m = migrateConnectorConfig({
    active: "nintendo",
    autoStart: false,
    platforms: { nintendo: { server: "http://localhost:4000", tokenEnc: "x" } },
  });
  assert.equal(m.active, "nintendo");
  assert.equal(m.autoStart, false);
  assert.ok(m.platforms.nintendo);
});

// ------------------------------------------------------------ Epic başarım tarama planı
const { planEpicAchievementScan, snapshotFingerprint, EPIC_SCAN_RULES } = require("../src/pure.js");

const NOW = 1_800_000_000_000;
const H = 60 * 60 * 1000;
const okAch = { status: "ok", items: [{ name: "a", unlocked: true }] };

test("tarama planı: ilk senkronda hepsi, çok oynanan önce", () => {
  const games = [{ app_name: "az" }, { app_name: "cok" }, { app_name: "hic" }];
  const pt = new Map([["az", 60], ["cok", 9000], ["hic", 0]]);
  const { scan, reasons } = planEpicAchievementScan(games, pt, {}, NOW);
  assert.deepEqual(scan, ["cok", "az", "hic"]);
  assert.equal(reasons.cok, "new");
});

test("tarama planı: yalnız oynama süresi değişen taranır", () => {
  const games = [{ app_name: "x" }, { app_name: "y" }, { app_name: "z" }];
  const pt = new Map([["x", 100], ["y", 250], ["z", 0]]);
  const cache = {
    x: { playtime: 100, checkedAtMs: NOW - H, ach: okAch },
    y: { playtime: 200, checkedAtMs: NOW - H, ach: okAch },
    z: { playtime: 0, checkedAtMs: NOW - H, ach: { status: "none" } },
  };
  const { scan, reasons } = planEpicAchievementScan(games, pt, cache, NOW);
  assert.deepEqual(scan, ["y"]);
  assert.equal(reasons.y, "played");
});

test("tarama planı: hata 30 dk sonra, 'none' 14 gün sonra, 'ok' 3 gün sonra yeniden", () => {
  const games = [{ app_name: "e1" }, { app_name: "e2" }, { app_name: "n1" }, { app_name: "n2" }, { app_name: "o1" }];
  const pt = new Map(games.map((g) => [g.app_name, 10]));
  const c = (age, ach) => ({ playtime: 10, checkedAtMs: NOW - age, ach });
  const cache = {
    e1: c(10 * 60 * 1000, { status: "error" }),
    e2: c(EPIC_SCAN_RULES.retryErrorMs, { status: "error" }),
    n1: c(13 * 24 * H, { status: "none" }),
    n2: c(EPIC_SCAN_RULES.recheckNoneMs, { status: "none" }),
    o1: c(EPIC_SCAN_RULES.recheckOkMs, okAch),
  };
  const { scan } = planEpicAchievementScan(games, pt, cache, NOW);
  assert.deepEqual(scan.sort(), ["e2", "n2", "o1"]);
});

test("tarama planı: oynama süresi alınamazsa oynanmış oyunlar 6 saatte bir", () => {
  const games = [{ app_name: "p" }, { app_name: "q" }, { app_name: "r" }];
  const cache = {
    p: { playtime: 500, checkedAtMs: NOW - 7 * H, ach: okAch },
    q: { playtime: 500, checkedAtMs: NOW - 1 * H, ach: okAch },
    r: { playtime: 0, checkedAtMs: NOW - 7 * H, ach: okAch },
  };
  const { scan } = planEpicAchievementScan(games, null, cache, NOW);
  assert.deepEqual(scan, ["p"]);
});

test("parmak izi: sıra bağımsız, açılan başarım ve süre değişimini yakalar", () => {
  const g = (id, n) => ({ app_name: id, achievements: { status: "ok", items: Array.from({ length: n }, () => ({ unlocked: true })) } });
  const a = { games: [g("a", 1), g("b", 2)], playtime: [{ app_name: "a", playtime_seconds: 5 }] };
  const b = { games: [g("b", 2), g("a", 1)], playtime: [{ app_name: "a", playtime_seconds: 5 }] };
  assert.equal(snapshotFingerprint(a), snapshotFingerprint(b));
  assert.notEqual(snapshotFingerprint(a), snapshotFingerprint({ ...a, games: [g("a", 2), g("b", 2)] }));
  assert.notEqual(snapshotFingerprint(a), snapshotFingerprint({ ...a, playtime: [{ app_name: "a", playtime_seconds: 6 }] }));
});

test("giriş kodu bağlantısı: yalnızca beklenen biçim", () => {
  const code = "a".repeat(43);
  assert.deepEqual(parseDeepLink(`npmrungame://login?code=${code}`), { action: "login", code });
  assert.equal(parseDeepLink("npmrungame://login?code=kısa"), null);
  assert.equal(parseDeepLink(`npmrungame://login?code=${"a".repeat(80)}`), null);
});

test("site penceresi: yalnızca kendi sitemiz ve platform girişleri içeride açılır", () => {
  const o = "https://www.npmrungame.com";
  const k = (u) => navigationFor(u, o).kind;
  assert.equal(k(`${o}/dashboard`), "inside");
  assert.equal(k("https://steamcommunity.com/openid/login?x=1"), "inside");
  assert.equal(k("https://login.live.com/oauth"), "inside");
  assert.equal(k("https://accounts.google.com/o/oauth2"), "google");
  assert.equal(k("https://steamcommunity.com.kotu.example/"), "outside");
  assert.equal(k("https://kotulive.com/"), "outside");
  assert.equal(k("https://store.steampowered.com/app/1"), "outside");
  for (const u of ["http://www.npmrungame.com/", "file:///C:/Windows/win.ini", "javascript:alert(1)", "ms-settings:", "x"]) assert.equal(k(u), "blocked", u);
  const pair = `npmrungame://pair?code=ABCD2345&server=${encodeURIComponent(o)}`;
  assert.equal(navigationFor(pair, o).link.code, "ABCD2345");
  assert.equal(navigationFor(pair, "http://localhost:4100").kind, "blocked");
  assert.equal(k("npmrungame://sync"), "blocked");
});
