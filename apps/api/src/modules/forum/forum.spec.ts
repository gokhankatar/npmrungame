import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { createBody, type CreateBody } from "./forum.dto.js";
import { ForumService } from "./forum.service.js";

const url = process.env.TEST_DATABASE_URL ?? "";
const on = /\/[a-z]+_test$/.test(url);
const dbTest = (name: string, fn: () => Promise<void>) => test(name, { skip: on ? false : "TEST_DATABASE_URL yok" }, fn);

let prisma: PrismaService;
let forum: ForumService;
before(() => {
  if (!on) return;
  prisma = new PrismaService({ DATABASE_URL: url } as Env);
  forum = new ForumService(prisma);
});
after(() => prisma?.$disconnect());
beforeEach(async () => {
  if (!on) return;
  await prisma.$executeRaw`TRUNCATE users, forum_topics CASCADE`;
  const old = new Date(Date.now() - 30 * 86_400_000);
  for (const id of ["a", "b", "c"]) await prisma.user.create({ data: { id, createdAt: old } });
  await prisma.user.create({ data: { id: "yeni" } });
});

const topic = (uid = "a", over: Partial<CreateBody> = {}): CreateBody => ({ uid, kind: "soru", title: "Rayman kaç saat sürer?", body: "Hikâyesi kaç saatte bitiyor arkadaşlar?", game: null, trusted: false, topicsPerDay: null, ...over });
const T = (id: number) => ({ type: "topic" as const, id });
const R = (id: number) => ({ type: "reply" as const, id });

test("girdi: denetim karakterleri temizlenir, boşluktan oluşan yazı geçmez", () => {
  const ok = createBody.parse({ ...topic(), title: "  Rayman\n kaç\u202e saat  ", body: "satır bir\r\n\r\n\r\n\r\nsatır iki uzun" });
  assert.equal(ok.title, "Rayman kaç saat");
  assert.equal(ok.body, "satır bir\n\nsatır iki uzun");
  assert.equal(createBody.safeParse({ ...topic(), body: " ".repeat(50) }).success, false);
});

dbTest("cevap sayısı ve son yazı anı yalnızca yayındaki cevaplardan", async () => {
  const { id } = await forum.create(topic());
  const r = await forum.reply(id, "b", "On beş saat", false);
  await forum.reply(id, "c", "Bak: https://spam.example", false);
  let v = await forum.view(id, 1, null);
  assert.deepEqual([v.total, v.topic.replyCount, v.replies.length], [1, 1, 1]);
  assert.equal((await forum.view(id, 1, "c")).total, 2, "yazarı kendi bekleyen cevabını görür");
  assert.equal((await forum.view(id, 1, null, "all")).total, 2);
  await forum.moderate(R(r.id), "hide");
  v = await forum.view(id, 1, "b");
  assert.deepEqual([v.topic.replyCount, v.topic.lastPostAt.getTime()], [0, v.topic.createdAt.getTime()]);
});

dbTest("ilk bağlantılar onaya düşer, üç yazısı olan doğrudan yayınlar", async () => {
  const t = await forum.create(topic("a", { body: "Şuraya bakın www.ornek.com çok güzel" }));
  assert.equal(t.status, "pending");
  await assert.rejects(forum.view(t.id, 1, null), { status: 404 });
  await assert.rejects(forum.view(t.id, 1, "b"), { status: 404 });
  assert.equal((await forum.view(t.id, 1, "a")).topic.id, t.id);
  await assert.rejects(forum.reply(t.id, "b", "merhaba", false), { status: 404 });
  assert.equal((await forum.list({ sort: "son", page: 1 })).total, 0);
  assert.equal((await forum.list({ sort: "yeni", page: 1, mod: "1" })).total, 1, "yönetim bekleyeni de görür");
  await forum.moderate(T(t.id), "show");
  assert.equal((await forum.list({ sort: "son", page: 1 })).total, 1);
  for (let i = 0; i < 2; i++) await forum.reply(t.id, "a", "devam", false);
  assert.equal((await forum.reply(t.id, "a", "https://ornek.com", false)).status, "open");
});

dbTest("düzeltmeyle bağlantı eklemek de onaya düşürür; başkasının yazısı düzeltilemez", async () => {
  const { id } = await forum.create(topic());
  const r = await forum.reply(id, "b", "On beş saat", false);
  await assert.rejects(forum.edit(R(r.id), "c", { body: "ele geçirdim" }, false), { status: 404 });
  await assert.rejects(forum.edit(T(id), "a", { body: "kısa" }, false), { status: 400 });
  assert.equal((await forum.edit(R(r.id), "b", { body: "http://spam.example" }, false)).status, "pending");
  assert.equal((await forum.view(id, 1, null)).topic.replyCount, 0);
});

dbTest("günlük konu hakkı aynı anda gelen isteklerle aşılamaz; cevapta günlük sınır yok", async () => {
  const tries = await Promise.allSettled(Array.from({ length: 5 }, () => forum.create(topic("a", { topicsPerDay: 1 }))));
  assert.equal(tries.filter((r) => r.status === "fulfilled").length, 1);
  const [t] = (await forum.list({ sort: "son", page: 1 })).topics;
  await prisma.forumReply.createMany({ data: Array.from({ length: 200 }, (_, i) => ({ topicId: t!.id, authorId: "a", body: `eski ${i}`, createdAt: new Date(Date.now() - 3_600_000) })) });
  assert.equal((await forum.reply(t!.id, "a", "201. cevap", false)).status, "open");
  await assert.rejects(forum.create(topic("yok")), { status: 404 });
});

dbTest("bot: dakikada en çok 6 yazı, uzun yazının aynısı ikinci kez gitmez", async () => {
  const { id } = await forum.create(topic("a"));
  const flood = await Promise.allSettled(Array.from({ length: 30 }, (_, i) => forum.reply(id, "b", `mesaj ${i}`, false)));
  assert.equal(flood.filter((r) => r.status === "fulfilled").length, 6);
  const long = "Bu uzun yazının aynısını bütün konulara tek tek yapıştırıyorum.";
  await forum.reply(id, "c", long, false);
  await assert.rejects(forum.reply(id, "c", long, false), { status: 409 });
});

dbTest("beğeni kişi başına bir; kendi yazısı beğenilmez", async () => {
  const { id } = await forum.create(topic());
  await Promise.all([forum.like(T(id), "b", true), forum.like(T(id), "b", true)]);
  assert.deepEqual(await forum.like(T(id), "c", true), { likeCount: 2, liked: true });
  assert.equal((await forum.view(id, 1, "b")).liked.topic, true);
  assert.deepEqual(await forum.like(T(id), "b", false), { likeCount: 1, liked: false });
  await assert.rejects(forum.like(T(id), "a", true), { status: 403 });
});

dbTest("şikâyet: ilkinde haber verir, karar verilince kuyruktan çıkar", async () => {
  const { id } = await forum.create(topic());
  assert.deepEqual(await forum.report(T(id), "b", "reklam"), { created: true });
  assert.deepEqual(await forum.report(T(id), "b", "reklam"), { created: false });
  assert.deepEqual(await forum.report(T(id), "c", "reklam"), { created: false });
  assert.deepEqual(await forum.counts(), { topics: 1, pending: 0, waiting: 2 });
  assert.equal((await forum.queue()).reports.length, 2);
  await forum.moderate(T(id), "dismiss");
  assert.deepEqual(await forum.counts(), { topics: 1, pending: 0, waiting: 0 });
});

dbTest("onay yetkisi: bekleyeni yayınlar, gizleneni göremez ve açamaz", async () => {
  const { id } = await forum.create(topic());
  const r = await forum.reply(id, "b", "bak https://ornek.com", false);
  assert.equal(r.status, "pending");
  assert.equal((await forum.view(id, 1, "c", "review")).total, 1);
  await forum.moderate(R(r.id), "approve");
  assert.equal((await forum.view(id, 1, null)).topic.replyCount, 1);
  await assert.rejects(forum.moderate(R(r.id), "approve"), { status: 404 });
  await forum.moderate(R(r.id), "hide");
  assert.equal((await forum.view(id, 1, "c", "review")).total, 0);
  await assert.rejects(forum.moderate(R(r.id), "approve"), { status: 404 });
});

dbTest("silme: cevaplı konu yazarınca silinemez; kilitli konuya yazılmaz", async () => {
  const { id } = await forum.create(topic());
  const r = await forum.reply(id, "b", "On beş saat", false);
  await assert.rejects(forum.remove(T(id), "a"), { status: 409 });
  await assert.rejects(forum.remove(R(r.id), "a"), { status: 404 });
  await forum.moderate(T(id), "lock");
  await assert.rejects(forum.reply(id, "b", "bir daha", false), { status: 403 });
  await assert.rejects(forum.edit(T(id), "a", { body: "yeni ve yeterince uzun metin" }, false), { status: 403 });
  await forum.remove(R(r.id), "b");
  await forum.remove(T(id), "a");
  assert.equal(await prisma.forumTopic.count(), 0);
});

dbTest("üye silinince yazısı adsız kalır; arama ve site haritası", async () => {
  const { id } = await forum.create(topic("a", { game: { id: 7, name: "Rayman Legends", cover: null, art: "https://images.igdb.com/a.jpg" } }));
  await forum.create(topic("b", { kind: "tartisma", title: "Yüzde 100_ biten oyunlar" }));
  assert.deepEqual((await forum.sitemap()).length, 0, "cevapsız kısa konu haritaya girmez");
  await forum.reply(id, "b", "On beş saat", false);
  assert.deepEqual((await forum.sitemap()).map((x) => x.id), [id]);
  await forum.viewed(id);
  const [card] = (await forum.list({ game: 7, sort: "son", page: 1 })).topics;
  assert.deepEqual([card!.viewCount, card!.gameArt], [1, "https://images.igdb.com/a.jpg"]);
  const twin = await forum.create(topic("c", { kind: "tartisma", title: "Rayman'da en sevdiğiniz bölüm", body: "Benimki müzikli bölümler, sizinki hangisi?", game: { id: 7, name: "Rayman Legends", cover: null, art: null } }));
  const other = await forum.create(topic("c", { title: "Aynı türden başka bir soru" }));
  assert.deepEqual((await forum.view(id, 1, null)).related.map((t) => t.id), [twin.id, other.id], "önce aynı oyun, sonra aynı tür");
  await prisma.forumTopic.deleteMany({ where: { id: { in: [twin.id, other.id] } } });
  await prisma.user.delete({ where: { id: "a" } });
  assert.equal((await forum.view(id, 1, null)).topic.authorId, null);
  const find = async (q: string) => (await forum.list({ q, sort: "son", page: 1 })).total;
  assert.deepEqual([await find("legends"), await find("100_"), await find("%"), await find("0_b")], [1, 1, 0, 0]);
  assert.deepEqual(await forum.kinds(), { soru: 1, tartisma: 1 });
  assert.equal((await forum.list({ game: 7, sort: "cevapsiz", page: 1 })).total, 0);
  assert.equal((await forum.list({ kind: "tartisma", sort: "yeni", page: 1 })).total, 1);
});
