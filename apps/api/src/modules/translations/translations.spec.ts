import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { TranslationsService } from "./translations.service.js";

const url = process.env.TEST_DATABASE_URL ?? "";
const on = /\/[a-z]+_test$/.test(url);
const dbTest = (name: string, fn: () => Promise<void>) => test(name, { skip: on ? false : "TEST_DATABASE_URL yok" }, fn);

let prisma: PrismaService;
let tr: TranslationsService;
before(() => {
  if (!on) return;
  prisma = new PrismaService({ DATABASE_URL: url } as Env);
  tr = new TranslationsService(prisma);
});
after(() => prisma?.$disconnect());
beforeEach(async () => {
  if (on) await prisma.$executeRaw`TRUNCATE users, game_translations CASCADE`;
});

const game = { name: "Rayman", processes: ["Rayman"] };
const line = (key: string, t: string) => ({ key, en: key, tr: t });

dbTest("içe aktarma: yalnızca değişen satır sürümü artırır, eski satır kalır", async () => {
  assert.deepEqual(await tr.import("rayman", { ...game, lines: [line("back", "Geri"), line("on", "Açık"), line("on", "Açık")] }), { changed: 2, version: 1 });
  assert.deepEqual(await tr.import("rayman", { ...game, lines: [line("back", "Geri")] }), { changed: 0, version: 1 });
  assert.deepEqual(await tr.import("rayman", { ...game, lines: [line("back", "Geri dön")] }), { changed: 1, version: 2 });
  // Başka mağazanın program adı eklenince de uygulamalar yeniden indirir
  assert.deepEqual(await tr.import("rayman", { ...game, processes: ["Rayman", "RaymanSteam"], lines: [line("back", "Geri dön")] }), { changed: 0, version: 3 });
  assert.equal(await prisma.gameTranslationLine.count(), 2);
});

dbTest("paket yalnızca açan üyeye; iki kez açmak süreyi sıfırlamaz", async () => {
  await tr.import("rayman", { ...game, lines: [line("back", "Geri")] });
  await prisma.user.create({ data: { id: "u" } });
  await assert.rejects(tr.pack("rayman", "u"), { status: 403 });
  await assert.rejects(tr.usage("rayman", "u", 1), { status: 403 });
  await assert.rejects(tr.open("yok", "u"), { status: 404 });
  await assert.rejects(tr.open("rayman", "yok"), { status: 404 });
  await tr.open("rayman", "u");
  await tr.usage("rayman", "u", 3);
  await tr.open("rayman", "u");
  assert.deepEqual((await tr.pack("rayman", "u")).lines, [line("back", "Geri")]);
  assert.deepEqual(await tr.games("u", false), []);
  await tr.publish("rayman", true);
  const [g] = await tr.games("u", false);
  assert.deepEqual([g!.opened, g!.minutes, g!.lines], [true, 3, 1]);
  assert.equal((await tr.games(null, false))[0]!.opened, false);
  await prisma.user.delete({ where: { id: "u" } });
  assert.equal(await prisma.gameTranslationUser.count(), 0);
});

dbTest("istek: bir kez düşer, onay oyunu açar, ret bir hafta bekletir", async () => {
  await tr.import("rayman", { ...game, lines: [line("back", "Geri")] });
  for (const id of ["a", "b"]) await prisma.user.create({ data: { id } });
  assert.deepEqual(await tr.request("rayman", "a"), { created: true });
  assert.deepEqual(await tr.request("rayman", "a"), { created: false });
  await tr.request("rayman", "b");
  assert.deepEqual((await tr.overview()).requests.map((r) => [r.uid, r.game]), [["a", "Rayman"], ["b", "Rayman"]]);
  assert.deepEqual(await tr.decide("rayman", "a", true), { changed: true, name: "Rayman" });
  assert.equal((await tr.decide("rayman", "a", false)).changed, false);
  assert.equal((await tr.pack("rayman", "a")).lines.length, 1);
  await tr.decide("rayman", "b", false);
  await assert.rejects(tr.pack("rayman", "b"), { status: 403 });
  assert.equal((await tr.games("b", true))[0]!.request, "rejected");
  assert.equal((await tr.request("rayman", "b")).created, false);
  await prisma.gameTranslationRequest.updateMany({ where: { userId: "b" }, data: { decidedAt: new Date(Date.now() - 8 * 86_400_000) } });
  assert.equal((await tr.request("rayman", "b")).created, true);
  const o = await tr.overview();
  assert.deepEqual([o.requests.length, o.users.map((u) => u.uid)], [1, ["a"]]);
});

dbTest("yama yalnızca açan üyeye iner, indirme anı kaydedilir", async () => {
  await tr.import("rayman", { ...game, lines: [line("back", "Geri")] });
  await prisma.user.create({ data: { id: "u" } });
  const file = Buffer.from([0x50, 0x4b, 0, 255]);
  await assert.rejects(tr.setPatch("yok", "a.zip", file), { status: 404 });
  assert.equal((await tr.games("u", true))[0]!.patch, null);
  await tr.open("rayman", "u");
  await assert.rejects(tr.patch("rayman", "u"), { status: 404 });
  await tr.setPatch("rayman", "a.zip", Buffer.from("eski"));
  await tr.setPatch("rayman", "a.zip", file);
  await assert.rejects(tr.patch("rayman", "baska"), { status: 403 });
  assert.equal((await tr.overview()).users[0]!.patchAtMs, null);
  assert.deepEqual(await tr.patch("rayman", "u"), { fileName: "a.zip", data: file.toString("base64") });
  assert.deepEqual((await tr.games("u", true))[0]!.patch, { fileName: "a.zip", size: 4 });
  assert.ok((await tr.overview()).users[0]!.patchAtMs);
});
