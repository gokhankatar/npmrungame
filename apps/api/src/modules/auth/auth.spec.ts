import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { AccessTokenService } from "../../common/auth/access-token.service.js";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { RedisService } from "../../infra/redis/redis.service.js";
import type { LiveEvent, LiveService } from "../live/live.service.js";
import { AuthService, desktopVersion, type LoginChallenge, type SignedIn } from "./auth.service.js";
import { LegacyFirebaseService } from "./legacy-firebase.js";

const url = process.env.TEST_DATABASE_URL ?? "";
const on = /\/[a-z]+_test$/.test(url);
const dbTest = (name: string, fn: () => Promise<void>) => test(name, { skip: on ? false : "TEST_DATABASE_URL yok" }, fn);
const fails = (status: number, message?: string) => (e: unknown) => {
  const x = e as { getStatus?: () => number; message: string };
  return x.getStatus?.() === status && (!message || x.message === message);
};

/** Kullandığımız komutlar kadar Redis */
const store = new Map<string, string>();
const redis = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: string, ...o: unknown[]) => (o.includes("NX") && store.has(k) ? null : (store.set(k, v), "OK")),
  del: async (k: string) => Number(store.delete(k)),
  getdel: async (k: string) => {
    const v = store.get(k) ?? null;
    store.delete(k);
    return v;
  },
  incr: async (k: string) => (store.set(k, String(Number(store.get(k) ?? 0) + 1)), Number(store.get(k))),
  expire: async () => 1,
  exists: async (k: string) => Number(store.has(k)),
  multi() {
    const jobs: (() => Promise<unknown>)[] = [];
    const m = { set: (...a: [string, string]) => (jobs.push(() => redis.set(...a)), m), del: (k: string) => (jobs.push(() => redis.del(k)), m), exec: () => Promise.all(jobs.map((j) => j())) };
    return m;
  },
};

const PROJECT = "demo-npmrun";
const dev = { ip: "1.2.3.4", userAgent: "Test", deviceId: "d".repeat(43) };
const EMAIL = "ali@example.com", PASS = "Deneme1!sifre", PASS2 = "Baska2!sifre";
let prisma: PrismaService, auth: AuthService, firebaseKey: CryptoKey;
let sent: LiveEvent[] = [];

before(async () => {
  if (!on) return;
  const env = { DATABASE_URL: url, AUTH_SECRET: "s".repeat(40), FIREBASE_PROJECT_ID: PROJECT } as Env;
  const r = { client: redis } as unknown as RedisService;
  const k = await generateKeyPair("RS256");
  firebaseKey = k.privateKey;
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(k.publicKey)), kid: "k1", alg: "RS256" }] });
  prisma = new PrismaService(env);
  auth = new AuthService(prisma, r, new AccessTokenService(env, r), { publish: async (_u: string[], e: LiveEvent) => void sent.push(e) } as unknown as LiveService, new LegacyFirebaseService(env, keys));
});
after(() => prisma?.$disconnect());
beforeEach(async () => {
  store.clear();
  sent = [];
  if (on) await prisma.$executeRaw`TRUNCATE docs, sessions, users CASCADE`;
});

const join = async (email = EMAIL, password = PASS): Promise<SignedIn> => {
  const { code } = await auth.registerCode(email, dev);
  const { ticket } = await auth.checkRegisterCode(email, code);
  return auth.register({ email, password, ticket, ...dev });
};

/** Tanınan cihazdan giriş: kod istenmeden oturum açılır */
const signIn = async (device: typeof dev = dev): Promise<SignedIn> => {
  const r = await auth.login({ email: EMAIL, password: PASS, ...device });
  assert.ok("grant" in r, "kod istenmemeliydi");
  return r;
};
const challenged = async (device: Partial<typeof dev>): Promise<LoginChallenge["verify"]> => {
  const r = await auth.login({ email: EMAIL, password: PASS, ip: dev.ip, userAgent: dev.userAgent, ...device });
  assert.ok("verify" in r, "kod istenmeliydi");
  return r.verify;
};

dbTest("yeni cihaz: kod ister, kod yalnızca o cihazda geçer; doğrulanan cihaz bir daha sorulmaz", async () => {
  await join();
  await signIn();
  const other = { ...dev, deviceId: "o".repeat(43) };
  const v = await challenged(other);
  assert.match(v.code, /^\d{6}$/);
  assert.equal(v.email, EMAIL);
  const wrong = v.code === "111111" ? "222222" : "111111";
  await assert.rejects(auth.verifyLogin({ ticket: v.ticket, code: wrong, ...other }), fails(400, "bad_code"));
  await assert.rejects(auth.verifyLogin({ ticket: v.ticket, code: v.code, ...dev }), fails(400, "bad_code"));
  await assert.rejects(auth.resendLogin(v.ticket, other), fails(429, "wait"));
  const { grant } = await auth.verifyLogin({ ticket: v.ticket, code: v.code, ...other });
  assert.equal(grant.user.email, EMAIL);
  await assert.rejects(auth.verifyLogin({ ticket: v.ticket, code: v.code, ...other }), fails(400, "code_expired"));
  await signIn(other);
  // Çerezsiz istek her zaman kod ister
  await challenged({ deviceId: undefined });
});

dbTest("yeni ülke: tanınan cihaz da olsa kod ister; şifre sıfırlanınca cihazlar unutulur", async () => {
  await join();
  const abroad = { ...dev, ip: "8.8.8.8" };
  const v = await challenged(abroad);
  await assert.rejects(auth.resendLogin(v.ticket, abroad), fails(429, "wait"));
  store.delete([...store.keys()].find((k) => k.startsWith("auth:login-wait:"))!);
  const again = await auth.resendLogin(v.ticket, abroad);
  await assert.rejects(auth.verifyLogin({ ticket: v.ticket, code: v.code === again.code ? "000000" : v.code, ...abroad }), fails(400, "bad_code"));
  await auth.verifyLogin({ ticket: v.ticket, code: again.code, ...abroad });
  await signIn(abroad);
  await signIn();
  const { token } = (await auth.forgot(EMAIL, dev))!;
  await auth.reset(token, PASS, dev);
  await signIn();
  await challenged({ deviceId: "o".repeat(43) });
});

dbTest("kayıt: kod → bilet → hesap; kod ve bilet tek kullanımlık", async () => {
  const { code } = await auth.registerCode(EMAIL, dev);
  await assert.rejects(auth.registerCode(EMAIL, dev), fails(429, "wait"));
  const wrong = code === "123456" ? "123457" : "123456";
  await assert.rejects(auth.checkRegisterCode(EMAIL, wrong), fails(400, "bad_code"));
  const { ticket } = await auth.checkRegisterCode(EMAIL, code);
  await assert.rejects(auth.checkRegisterCode(EMAIL, code), fails(400, "code_expired"));
  const { grant } = await auth.register({ email: EMAIL, password: PASS, ticket, ...dev });
  assert.match(grant.user.uid, /^[A-Za-z0-9]{28}$/);
  assert.deepEqual([grant.user.emailVerified, grant.user.providers], [true, ["password"]]);
  assert.equal((await auth.verify(grant.accessToken))?.uid, grant.user.uid);
  await assert.rejects(auth.register({ email: "b@example.com", password: PASS, ticket, ...dev }), fails(400, "bad_ticket"));
  await assert.rejects(auth.registerCode(EMAIL, dev), fails(409, "email_taken"));
  const saved = await prisma.user.findFirstOrThrow();
  assert.ok(saved.passwordHash?.startsWith("argon2id$"));
});

dbTest("kod: 6 yanlıştan sonra doğrusu da geçmez; bilet başka adrese yaramaz", async () => {
  const { code } = await auth.registerCode(EMAIL, dev);
  const wrong = code === "111111" ? "222222" : "111111";
  for (let i = 0; i < 6; i++) await assert.rejects(auth.checkRegisterCode(EMAIL, wrong), fails(400));
  await assert.rejects(auth.checkRegisterCode(EMAIL, code), fails(429));
  await assert.rejects(auth.checkRegisterCode(EMAIL, code), fails(400, "code_expired"));
  const b = await auth.registerCode("b@example.com", dev);
  const { ticket } = await auth.checkRegisterCode("b@example.com", b.code);
  await assert.rejects(auth.register({ email: EMAIL, password: PASS, ticket, ...dev }), fails(400, "bad_ticket"));
});

dbTest("giriş: yanlış şifre ve olmayan hesap aynı cevabı alır; 10 yanlışta durur", async () => {
  await join();
  await assert.rejects(auth.login({ email: "yok@example.com", password: PASS, ...dev }), fails(401, "bad_credentials"));
  for (let i = 0; i < 10; i++) await assert.rejects(auth.login({ email: EMAIL, password: "yanlis", ...dev }), fails(401, "bad_credentials"));
  await assert.rejects(auth.login({ email: EMAIL, password: PASS, ...dev }), fails(429));
  store.clear();
  assert.equal((await signIn()).grant.user.email, EMAIL);
});

dbTest("oturum: çıkışta jeton da çerez de hemen düşer", async () => {
  const a = await join();
  const b = await signIn();
  const uid = a.grant.user.uid;
  assert.equal((await auth.refresh(a.token, dev)).sid, a.grant.sid);
  assert.deepEqual((await auth.devices(uid, b.grant.sid)).map((d) => d.current).sort(), [false, true]);
  await auth.logout(a.token);
  assert.equal(await auth.verify(a.grant.accessToken), null);
  await assert.rejects(auth.refresh(a.token, dev), fails(401));
  assert.ok(await auth.verify(b.grant.accessToken));
  assert.deepEqual(sent, [{ type: "session.closed", sids: [a.grant.sid] }]);
  await assert.rejects(auth.closeDevice("baskasi", b.grant.sid), fails(404));
  await auth.signOutAll(uid);
  assert.equal(await auth.verify(b.grant.accessToken), null);
  assert.ok(!(await prisma.session.count()));
  await prisma.session.create({ data: { id: "eski", userId: uid, tokenHash: Uint8Array.from(createHash("sha256").update("e".repeat(43)).digest()), expiresAt: new Date(Date.now() - 1) } });
  await assert.rejects(auth.refresh("e".repeat(43), dev), fails(401));
});

dbTest("şifre değişince öteki cihazlar, sıfırlanınca hepsi çıkar; bağlantı tek kullanımlık", async () => {
  const a = await join();
  const b = await signIn();
  const uid = a.grant.user.uid;
  await assert.rejects(auth.changePassword(uid, { sid: a.grant.sid, current: "yanlis", next: PASS2 }), fails(400, "bad_credentials"));
  await auth.changePassword(uid, { sid: a.grant.sid, current: PASS, next: PASS2 });
  assert.deepEqual([!!(await auth.verify(a.grant.accessToken)), !!(await auth.verify(b.grant.accessToken))], [true, false]);
  assert.equal(await auth.forgot("yok@example.com", dev), null);
  const { token } = (await auth.forgot(EMAIL, dev))!;
  assert.deepEqual(await auth.resetInfo(token), { email: EMAIL });
  await auth.reset(token, PASS);
  await assert.rejects(auth.reset(token, PASS), fails(400, "bad_code"));
  assert.equal(await auth.verify(a.grant.accessToken), null);
  await auth.login({ email: EMAIL, password: PASS, ...dev });
});

dbTest("google: kimliğiyle tanınır, aynı e-postaya bağlanır; doğrulanmamış hesabın şifresi düşer", async () => {
  const g = { googleId: "12345678", email: EMAIL, emailVerified: true, name: "Ali", picture: null, ...dev };
  const a = await join();
  const linked = await auth.google(g);
  assert.equal(linked.grant.user.uid, a.grant.user.uid);
  assert.deepEqual(linked.grant.user.providers, ["password", "google.com"]);
  assert.equal((await auth.google({ ...g, email: "yeni@example.com" })).grant.user.uid, a.grant.user.uid);
  await assert.rejects(auth.google({ ...g, googleId: "999999", emailVerified: false }), fails(403));
  await prisma.user.create({ data: { id: "eskiuye", email: "c@example.com", passwordHash: "x" } });
  const c = await auth.google({ ...g, googleId: "77777", email: "c@example.com" });
  assert.deepEqual([c.grant.user.uid, c.grant.user.providers], ["eskiuye", ["google.com"]]);
  assert.equal((await auth.google({ ...g, googleId: "88888", email: "d@example.com" })).grant.user.displayName, "Ali");
});

dbTest("yasaklı üye giremez, açık oturumu yenilenmez", async () => {
  const a = await join();
  await prisma.doc.create({ data: { collection: "banned_users", id: a.grant.user.uid, data: {} } });
  await assert.rejects(auth.login({ email: EMAIL, password: PASS, ...dev }), fails(403, "banned"));
  await assert.rejects(auth.refresh(a.token, dev), fails(403, "banned"));
  await prisma.doc.create({ data: { collection: "banned_emails", id: "b@example.com", data: {} } });
  await assert.rejects(join("b@example.com"), fails(403, "banned"));
});

dbTest("masaüstü aktarımı yalnızca isteği başlatan uygulamanın sırrıyla, bir kez", async () => {
  const a = await join();
  const verifier = "v".repeat(43), challenge = createHash("sha256").update(verifier).digest("base64url");
  const bad = await auth.handoff(a.grant.user.uid, challenge);
  await assert.rejects(auth.finishHandoff({ code: bad.code, verifier: "w".repeat(43), ...dev }), fails(400, "bad_code"));
  await assert.rejects(auth.finishHandoff({ code: bad.code, verifier, ...dev }), fails(400, "bad_code"));
  const { code } = await auth.handoff(a.grant.user.uid, challenge);
  const d = await auth.finishHandoff({ code, verifier, ...dev });
  assert.equal((await auth.devices(a.grant.user.uid, d.grant.sid)).find((x) => x.current)?.client, "desktop");
});

dbTest("eski Firebase oturumu bizim oturuma çevrilir; sahte ya da tanımsız hesap çevrilmez", async () => {
  await prisma.user.create({ data: { id: "uid_1", email: EMAIL } });
  const sign = (over = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: "uid_1", iat: now, auth_time: now, exp: now + 600, ...over }).setProtectedHeader({ alg: "RS256", kid: "k1" }).sign(firebaseKey);
  };
  assert.equal((await auth.legacy(await sign(), dev)).grant.user.uid, "uid_1");
  for (const over of [{ aud: "baska" }, { iss: "baska" }, { sub: "tanimsiz" }, { exp: 1 }]) await assert.rejects(auth.legacy(await sign(over), dev), fails(401));
});

test("masaüstü sürümü: eski ve yeni uygulama adı, tarayıcıda yok", () => {
  const ua = (app: string) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ${app} Chrome/156.0 Electron/45.7.0 Safari/537.36`;
  assert.equal(desktopVersion(ua("npmrungame-desktop/1.0.2")), "1.0.2");
  assert.equal(desktopVersion(ua("npmrungame/1.0.0")), "1.0.0");
  assert.equal(desktopVersion(ua("npmrungame-connector/0.2.3")), "0.2.3");
  assert.equal(desktopVersion("Mozilla/5.0 Chrome/156.0 Safari/537.36"), null);
});
