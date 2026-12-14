"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isAllowedServer,
  parseDeepLink,
  findDeepLinkArg,
  slimAchievements,
  slimLibrary,
  fitBody,
  extractAuthCode,
} = require("../src/pure.js");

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
  assert.deepEqual(ok, { code: "ABCD2345", server: "https://www.npmrungame.com" });
  assert.equal(parseDeepLink("npmrungame://pair?code=abcd2345&server=https%3A%2F%2Fevil.example"), null);
  assert.equal(parseDeepLink("npmrungame://pair?code=!!&server=https%3A%2F%2Fwww.npmrungame.com"), null);
  assert.equal(parseDeepLink("npmrungame://other?code=ABCD2345&server=https%3A%2F%2Fwww.npmrungame.com"), null);
  assert.equal(parseDeepLink("https://www.npmrungame.com"), null);
  const local = parseDeepLink("npmrungame://pair?code=ABCD2345&server=http%3A%2F%2Flocalhost%3A4000", { allowLocal: true });
  assert.equal(local.server, "http://localhost:4000");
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
