import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { SignJWT, type JWTPayload } from "jose";
import { AppModule } from "./app.module.js";
import { loadEnv } from "./config/env.js";
import { setupApp } from "./setup-app.js";

const SECRET = "s".repeat(40);
const INTERNAL = "x".repeat(40);
let app: NestExpressApplication;
let url = "";

const sign = (over: JWTPayload = {}, secret = SECRET, alg = "HS256") => {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: "npmrungame",
    sub: "uid_1",
    sid: "oturum1",
    iat: now - 10,
    exp: now + 600,
    email: "oyuncu@example.com",
    ev: true,
    ...over,
  })
    .setProtectedHeader({ alg })
    .sign(new TextEncoder().encode(secret));
};
const me = (token?: string) => fetch(`${url}/v1/users/me`, { headers: token ? { authorization: `Bearer ${token}` } : {} });

before(async () => {
  // Erişilemeyen adresler: testler veritabanına ya da canlıya hiç bağlanmaz
  process.env.DATABASE_URL = "postgresql://x:x@127.0.0.1:1/x";
  process.env.REDIS_URL = "redis://127.0.0.1:1";
  process.env.FIREBASE_PROJECT_ID = "demo-npmrun";
  process.env.AUTH_SECRET = SECRET;
  process.env.OWNER_UID = "sahip";
  process.env.INTERNAL_API_KEY = INTERNAL;
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = setupApp(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.listen(0, "127.0.0.1");
  url = (await app.getUrl()).replace("[::1]", "127.0.0.1");
});
after(() => app?.close());

test("sağlık ucu girişsiz açık, hazır ucu bağımlılık yokken 503", async () => {
  assert.equal((await fetch(`${url}/v1/health`)).status, 200);
  const r = await fetch(`${url}/v1/health/ready`);
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { statusCode: 503, error: "not_ready" });
});

test("geçerli jeton kullanıcıyı verir", async () => {
  const r = await me(await sign());
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { uid: "uid_1", email: "oyuncu@example.com", emailVerified: true });
});

test("geçersiz jetonlar 401", async () => {
  const now = Math.floor(Date.now() / 1000);
  const bad: Record<string, string | undefined> = {
    yok: undefined,
    bozuk: "abc",
    baskaAnahtar: await sign({}, "b".repeat(40)),
    suresiDolmus: await sign({ exp: now - 60 }),
    baskaYayinci: await sign({ iss: "baska" }),
    uidsiz: await sign({ sub: undefined }),
    oturumsuz: await sign({ sid: undefined }),
    baskaImza: await sign({}, "s".repeat(64), "HS512"),
    imzasiz: `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from('{"sub":"uid_1"}').toString("base64url")}.`,
  };
  for (const [name, token] of Object.entries(bad)) assert.equal((await me(token)).status, 401, name);
});

test("giriş uçları yalnızca sitenin anahtarıyla; bozuk istek veritabanına varmadan 400", async () => {
  const hit = async (path: string, body: unknown, headers: Record<string, string> = { "x-internal-key": INTERNAL }) => {
    const r = await fetch(`${url}/v1/internal/auth/${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    return [r.status, ((await r.json()) as { error?: string }).error];
  };
  const email = "a@example.com";
  for (const p of ["login", "google", "legacy", "register", "reset", "refresh", "verify", "uid_1/password"]) assert.equal((await hit(p, {}, { authorization: `Bearer ${await sign()}` }))[0], 403, p);
  assert.deepEqual(await hit("login", { email: "x", password: "y" }), [400, "bad_email"]);
  assert.deepEqual(await hit("register", { email, password: "kolay", ticket: "t".repeat(43) }), [400, "weak_password"]);
  assert.deepEqual(await hit("register/check", { email, code: "12" }), [400, "bad_code"]);
  assert.deepEqual(await hit("verify", { accessToken: "abc" }), [401, "unauthorized"]);
  assert.deepEqual((await hit("verify", { accessToken: await sign() }))[0], 200);
});

test("quiz: oyun uçları giriş, yönetim uçları site sahibi ister; bozuk istek 400", async () => {
  const call = async (method: string, path: string, uid?: string, body?: unknown) =>
    fetch(`${url}/v1${path}`, {
      method,
      headers: { "content-type": "application/json", ...(uid ? { authorization: `Bearer ${await sign({ sub: uid })}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  assert.equal((await call("GET", "/quiz/me")).status, 401);
  assert.equal((await call("POST", "/quiz/start", undefined, { appId: 1, level: 1 })).status, 401);
  for (const [m, p] of [["GET", "games"], ["GET", "results"], ["GET", "games/1/questions"], ["PATCH", "games/1"], ["PATCH", "games/1/questions"], ["DELETE", "games/1"], ["POST", "games/1/generate"]] as const) {
    assert.equal((await call(m, `/admin/quiz/${p}`)).status, 401, p);
    assert.equal((await call(m, `/admin/quiz/${p}`, "uid_1")).status, 403, p);
  }
  const bad = await call("POST", "/quiz/start", "uid_1", { appId: "x", level: 1 });
  assert.deepEqual([bad.status, await bad.json()], [400, { statusCode: 400, error: "bad_app_id" }]);
  assert.equal((await call("POST", "/quiz/start", "uid_1", { appId: 1, level: 9 })).status, 400);
  assert.equal((await call("POST", "/quiz/answer", "uid_1", { attemptId: "a", index: 0, choice: 7 })).status, 400);
  assert.equal((await call("DELETE", "/admin/quiz/games/abc", "sahip")).status, 400);
});

test("bilinmeyen adres tek hata biçiminde döner", async () => {
  const r = await fetch(`${url}/v1/yok`, { headers: { authorization: `Bearer ${await sign()}` } });
  assert.equal(r.status, 404);
  assert.equal(((await r.json()) as { statusCode: number }).statusCode, 404);
});

test("listeler: değiştirmek giriş ister; bozuk liste adı 400", async () => {
  const post = { method: "POST", headers: { "content-type": "application/json" }, body: "{}" };
  assert.equal((await fetch(`${url}/v1/me/lists`)).status, 401);
  assert.equal((await fetch(`${url}/v1/me/lists/move`, post)).status, 401);
  assert.equal((await fetch(`${url}/v1/me/lists/current_games`, post)).status, 401);
  assert.equal((await fetch(`${url}/v1/users/x/lists?lists=users`)).status, 400);
  assert.equal((await fetch(`${url}/v1/internal/lists/x`)).status, 403);
});

test("gizli alanlar yalnızca sitenin anahtarıyla; anahtar ayarlanmamışsa 503", async () => {
  const hit = (path: string, init: RequestInit = {}) => fetch(`${url}/v1/internal/users/${path}`, init).then((r) => r.status);
  const headers = { "content-type": "application/json", "x-internal-key": INTERNAL };
  for (const path of ["u/secrets", "secrets", "by-email"]) assert.ok([403, 404].includes(await hit(path, { method: path === "u/secrets" ? "GET" : "POST" })));
  assert.equal(await hit("u", { method: "DELETE" }), 403);
  assert.equal(await hit("u/secrets", { headers }), 503);
  assert.equal(await hit("secrets", { method: "POST", headers, body: JSON.stringify({ names: ["role"] }) }), 400);
});

test("mesajlar yalnızca sitenin anahtarıyla; bozuk istek 400", async () => {
  const hit = async (path: string, method = "GET", body?: unknown, ok = true) =>
    (await fetch(`${url}/v1/internal/chat/${path}`, { method, headers: { "content-type": "application/json", ...(ok ? { "x-internal-key": INTERNAL } : { authorization: `Bearer ${await sign({ sub: "ali" })}` }) }, ...(body ? { body: JSON.stringify(body) } : {}) })).status;
  for (const [p, m] of [["ali", "GET"], ["ali/veli", "GET"], ["ali/veli/messages", "POST"], ["ali/veli/messages/abcdefgh", "DELETE"], ["ali/veli/state", "POST"]] as const) assert.equal(await hit(p, m, undefined, false), 403, p);
  assert.equal(await hit("ali/veli/messages", "POST", { id: "abcdefgh", text: " " }), 400);
  assert.equal(await hit("ali/veli/state", "POST", { action: "sil" }), 400);
  assert.equal(await hit("a%2Fb"), 400);
});

test("iç uçlar yalnızca sitenin anahtarıyla açılır, kullanıcı jetonu yetmez", async () => {
  const call = async (headers: Record<string, string>) =>
    (await fetch(`${url}/v1/internal/quiz/generate`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: "{}" })).status;
  assert.equal(await call({}), 403);
  assert.equal(await call({ "x-internal-key": "y".repeat(40) }), 403);
  assert.equal(await call({ authorization: `Bearer ${await sign({ sub: "sahip" })}` }), 403);
  assert.equal(await call({ "x-internal-key": INTERNAL }), 400);
});

test("istek sınırı aşılınca 429; sitenin sunucusu sınırlanmaz ama giriş yine ister", async () => {
  for (let i = 0; i < 130; i++) assert.equal((await fetch(`${url}/v1/users/me`, { headers: { "x-internal-key": INTERNAL } })).status, 401);
  let last = 0;
  for (let i = 0; i < 130 && last !== 429; i++) last = (await me()).status;
  assert.equal(last, 429);
});

test("eksik ortam ayarı açılışı durdurur, değeri yazmaz", () => {
  assert.throws(
    () => loadEnv({ DATABASE_URL: "gizli-deger" }),
    (e: Error) => /DATABASE_URL/.test(e.message) && /REDIS_URL/.test(e.message) && !e.message.includes("gizli-deger")
  );
});
