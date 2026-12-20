import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { LiveGateway } from "../live/live.gateway.js";
import type { LiveEvent, LiveService } from "../live/live.service.js";
import { sendBody } from "./chat.dto.js";
import { ChatService } from "./chat.service.js";

const url = process.env.TEST_DATABASE_URL ?? "";
const on = /\/[a-z]+_test$/.test(url);
const dbTest = (name: string, fn: () => Promise<void>) => test(name, { skip: on ? false : "TEST_DATABASE_URL yok" }, fn);

let prisma: PrismaService;
let chat: ChatService;
let typing: (me: string, msg: { to?: unknown }) => Promise<void>;
let sent: { uids: string[]; event: LiveEvent }[] = [];
before(() => {
  if (!on) return;
  prisma = new PrismaService({ DATABASE_URL: url } as Env);
  const live = { publish: async (uids: string[], event: LiveEvent) => void sent.push({ uids, event }) } as unknown as LiveService;
  const gateway = { on: (_t: string, fn: typeof typing) => (typing = fn) } as unknown as LiveGateway;
  chat = new ChatService(prisma, live, gateway);
  chat.onModuleInit();
});
after(() => prisma?.$disconnect());
beforeEach(async () => {
  sent = [];
  if (on) await prisma.$executeRaw`TRUNCATE conversations CASCADE`;
});
let n = 0;
const say = (from: string, to: string, text: string, id = `mesaj_${String(++n).padStart(6, "0")}`) => chat.send(from, to, { id, text });
const row = async (me: string) => (await chat.list(me))[0]!;

test("gelen mesaj: boş, uzun ve bozuk kimlik geçmez; satır sonları düzelir", () => {
  const ok = (text: unknown, id = "abcdefgh1") => sendBody.safeParse({ id, text });
  for (const r of [ok(""), ok("  \n "), ok("a".repeat(1001)), ok(5), ok("a", "kısa"), ok("a", "a/b_c_d_e_f")]) assert.ok(!r.success);
  assert.equal(ok("  a\r\n\n\n\nb ").data?.text, "a\n\nb");
  assert.ok(ok("a".repeat(1000)).success);
});

dbTest("mesaj iki tarafta görünür, yalnızca alanda okunmamıştır; üçüncü kişi görmez", async () => {
  await say("ali", "veli", "selam");
  assert.deepEqual((await chat.thread("veli", "ali")).messages.map((m) => [m.from, m.text]), [["ali", "selam"]]);
  assert.deepEqual([(await row("ali")).unread, (await row("veli")).unread], [false, true]);
  assert.deepEqual([(await row("veli")).otherUid, (await row("veli")).lastText], ["ali", "selam"]);
  assert.deepEqual([await chat.list("can"), (await chat.thread("can", "ali")).messages], [[], []]);
  await chat.state("veli", "ali", "read");
  assert.equal((await row("veli")).unread, false);
  const t = await chat.thread("ali", "veli");
  assert.ok(t.peerReadAtMs >= t.messages[0]!.createdAtMs);
});

dbTest("aynı mesaj yeniden gönderilirse iki kez yazılmaz ve iki kez haber gitmez; başkasının kimliği ezilmez", async () => {
  const [a, b] = await Promise.all([say("ali", "veli", "bir", "ayni_kimlik"), say("ali", "veli", "bir", "ayni_kimlik")]);
  assert.deepEqual(a, b);
  assert.equal((await chat.thread("ali", "veli")).messages.length, 1);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent.map((s) => [s.uids[0], s.event.other]).sort(), [["ali", "veli"], ["veli", "ali"]]);
  await assert.rejects(say("veli", "ali", "iki", "ayni_kimlik"));
  await assert.rejects(say("ali", "ali", "kendime"));
});

dbTest("aynı anda yazılan 40 mesaj kaybolmaz, sıraları karışmaz, önizleme son mesajdır", async () => {
  await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? say("ali", "veli", `a${i}`) : say("veli", "ali", `v${i}`))));
  const { messages } = await chat.thread("ali", "veli");
  assert.equal(new Set(messages.map((m) => m.createdAtMs)).size, 40);
  const last = messages.at(-1)!;
  const r = await row("ali");
  assert.deepEqual([r.lastText, r.lastFrom, r.lastAtMs], [last.text, last.from, last.createdAtMs]);
});

dbTest("yalnızca kendi mesajını siler; son mesaj silinince önizleme boşalır", async () => {
  const a = await say("ali", "veli", "bir"), b = await say("ali", "veli", "iki");
  await assert.rejects(chat.remove("veli", "ali", a.id));
  await assert.rejects(chat.remove("can", "ali", a.id));
  await chat.remove("ali", "veli", a.id);
  assert.equal((await row("veli")).lastText, "iki");
  await chat.remove("ali", "veli", b.id);
  assert.equal((await row("veli")).lastText, "");
  assert.deepEqual((await chat.thread("veli", "ali")).messages, []);
});

dbTest("arşivlemek ve silmek yalnızca bende geçerli; yeni mesaj geri getirir", async () => {
  await say("ali", "veli", "eski");
  await chat.state("veli", "ali", "archive");
  let r = await row("veli");
  assert.ok(r.archivedAtMs >= r.lastAtMs);
  assert.equal((await row("ali")).archivedAtMs, 0);
  await chat.state("veli", "ali", "clear");
  r = await row("veli");
  assert.ok(r.clearedAtMs >= r.lastAtMs && r.archivedAtMs === 0);
  assert.deepEqual([(await chat.thread("veli", "ali")).messages.length, (await chat.thread("ali", "veli")).messages.length], [0, 1]);
  await say("ali", "veli", "yeni");
  r = await row("veli");
  assert.ok(r.lastAtMs > r.clearedAtMs);
  assert.deepEqual((await chat.thread("veli", "ali")).messages.map((m) => m.text), ["yeni"]);
  await assert.rejects(chat.state("can", "ali", "clear"));
});

dbTest("uzun mesajın önizlemesi emojiyi bölmez; yazıyor bilgisi yalnızca sohbeti olana gider", async () => {
  await say("ali", "veli", "a".repeat(139) + "😀😀");
  assert.equal((await row("veli")).lastText, "a".repeat(139));
  sent = [];
  await typing("ali", { to: "veli" });
  await typing("ali", { to: "can" });
  await typing("ali", { to: "ali" });
  await typing("ali", {});
  assert.deepEqual(sent, [{ uids: ["veli"], event: { type: "chat.typing", other: "ali" } }]);
});
