import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { secretBox } from "@npmrungame/db";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { saveBody } from "./secrets.dto.js";
import { SecretsService } from "./secrets.service.js";

const url = process.env.TEST_DATABASE_URL ?? "";
const on = /\/[a-z]+_test$/.test(url);
const dbTest = (name: string, fn: () => Promise<void>) => test(name, { skip: on ? false : "TEST_DATABASE_URL yok" }, fn);
const KEY = "ab".repeat(32);

let prisma: PrismaService;
let secrets: SecretsService;
const closed: string[] = [];
const user = (id: string, email?: string) => prisma.user.create({ data: { id, email } });
before(() => {
  if (!on) return;
  const env = { DATABASE_URL: url, SECRETS_KEY: KEY, OWNER_UID: "sahip" } as Env;
  prisma = new PrismaService(env);
  secrets = new SecretsService(prisma, env, { signOutAll: async (uid: string) => void closed.push(uid) });
});
after(() => prisma?.$disconnect());
beforeEach(async () => {
  if (on) await prisma.$executeRaw`TRUNCATE users CASCADE`;
});

test("şifreleme: geri açılır; başka üyede, başka alanda, başka anahtarla ve bozulunca açılmaz", () => {
  const box = secretBox(KEY);
  const s = box.seal("u", "psnAccessToken", "çok gizli");
  assert.equal(box.open("u", "psnAccessToken", s), "çok gizli");
  assert.equal(box.open("u", "psnTokenExpiresAt", box.seal("u", "psnTokenExpiresAt", 1766250000000)), 1766250000000);
  assert.ok(!Buffer.from(s).toString("utf8").includes("gizli"));
  assert.notDeepEqual(box.seal("u", "psnAccessToken", "çok gizli"), s);
  assert.throws(() => box.open("baska", "psnAccessToken", s));
  assert.throws(() => box.open("u", "xboxAccessToken", s));
  assert.throws(() => secretBox("cd".repeat(32)).open("u", "psnAccessToken", s));
  const broken = Uint8Array.from(s);
  broken[broken.length - 1]! ^= 1;
  assert.throws(() => box.open("u", "psnAccessToken", broken));
  assert.throws(() => secretBox("kısa"));
});

test("gelen veri: bilinmeyen alan, e-posta ve boş değer geçmez", () => {
  assert.ok(saveBody.safeParse({ patch: { phone: "1", psnTokenExpiresAt: 5, xboxAccessToken: null } }).success);
  for (const patch of [{ role: "admin" }, { email: "a@b.co" }, { phone: "" }, { phone: { a: 1 } }]) assert.ok(!saveBody.safeParse({ patch }).success);
});

dbTest("yazılan okunur, veritabanında düz metin durmaz, null siler", async () => {
  await user("u", "a@b.co");
  await secrets.save("u", { phone: "0555", psnAccessToken: "jeton", psnTokenExpiresAt: 123 });
  assert.deepEqual(await secrets.read("u"), { email: "a@b.co", phone: "0555", psnAccessToken: "jeton", psnTokenExpiresAt: 123 });
  const raw = await prisma.$queryRaw<{ t: string }[]>`SELECT encode(value, 'escape') t FROM user_secrets`;
  assert.ok(raw.length === 3 && raw.every((r) => !/jeton|0555/.test(r.t)));
  await secrets.save("u", { phone: null, psnAccessToken: "yeni" });
  assert.deepEqual(await secrets.read("u"), { email: "a@b.co", psnAccessToken: "yeni", psnTokenExpiresAt: 123 });
});

dbTest("aynı anda yenilenen platformlar birbirini ezmez", async () => {
  await user("u");
  await Promise.all([secrets.save("u", { psnAccessToken: "p" }), secrets.save("u", { xboxAccessToken: "x" }), secrets.save("u", { youtubeAccessToken: "y" })]);
  assert.deepEqual(await secrets.read("u"), { psnAccessToken: "p", xboxAccessToken: "x", youtubeAccessToken: "y" });
});

dbTest("toplu okuma yalnızca istenen alanları verir", async () => {
  await Promise.all([user("a", "a@b.co"), user("b")]);
  await secrets.save("a", { phone: "1", psnAccessToken: "p" });
  await secrets.save("b", { xboxAccessToken: "x" });
  assert.deepEqual(await secrets.readAll(["psnAccessToken", "xboxAccessToken"]), { a: { psnAccessToken: "p" }, b: { xboxAccessToken: "x" } });
  assert.deepEqual(await secrets.readAll(["email"]), { a: { email: "a@b.co" } });
});

dbTest("silinen üyenin oturumları kapanır ve kaydı geri gelmez; site sahibi silinemez", async () => {
  await user("eski", "a@b.co");
  await secrets.save("eski", { psnAccessToken: "p" });
  assert.equal(await secrets.emailTaken("A@B.co"), true);
  await secrets.removeUser("eski");
  assert.deepEqual(closed, ["eski"]);
  assert.deepEqual(await secrets.save("eski", { psnAccessToken: "p2" }), { saved: false });
  assert.equal(await prisma.userSecret.count(), 0);
  assert.equal(await secrets.emailTaken("a@b.co"), false);
  await assert.rejects(secrets.removeUser("sahip"));
});
