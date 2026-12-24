import type { AiUsageService } from "../../../infra/ai/ai-usage.service.js";
import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { QUIZ_MEDIA } from "@npmrungame/shared/quizMedia";
import { QUIZ_MEDIA_PAGES } from "@npmrungame/shared/quizMediaPages";
import type { Env } from "../../../config/env.js";
import { PrismaService } from "../../../infra/prisma/prisma.service.js";
import type { RedisService } from "../../../infra/redis/redis.service.js";
import { nextDue, QuizGenerateService } from "./quiz-generate.service.js";
import { cleanName, gamePages, norm, storyOnly } from "./quiz-sources.js";
import { validateQuestions } from "./quiz-validate.js";

const url = process.env.TEST_DATABASE_URL ?? "";
const on = /\/[a-z]+_test$/.test(url);
const dbTest = (name: string, fn: () => Promise<void>) => test(name, { skip: on ? false : "TEST_DATABASE_URL yok" }, fn);

const QUOTE = "Geralt of Rivia searches for his adopted daughter Ciri across the Continent.";
const TEXT = `The Witcher 3 is a game. ${QUOTE} ${"Story text here. ".repeat(80)}`;
const SOURCES = [{ title: "Wikipedia: W3", url: "https://w", text: TEXT }];
const good = { text: "Geralt oyunda kimi arıyor?", options: ["Ciri", "Triss", "Yennefer", "Vesemir"], answer: 0, level: 1, source: 0, quote: QUOTE };
const check = (over: object, existing: Parameters<typeof validateQuestions>[2] = []) => validateQuestions({ questions: [{ ...good, ...over }] }, SOURCES, existing).length;

test("süzgeç: dayanaksız, bozuk ve tekrar eden soruyu atar", () => {
  assert.equal(check({}), 1);
  const bad = {
    kaynaktaYok: { quote: "This sentence is not in the source at all." },
    kisaAlinti: { quote: "Geralt" },
    kaynakNo: { source: 4 },
    ucSik: { options: ["a", "b", "c"] },
    ayniSik: { options: ["Ciri", "CIRI", "b", "c"] },
    cevapDisarida: { answer: 4 },
    zorlukDisarida: { level: 0 },
    yabanciHarf: { text: "Geralt oyunda 谁 arıyor?" },
    kaynagaGonderme: { text: "Metinde Geralt kimi arıyor?" },
  };
  for (const [name, over] of Object.entries(bad)) assert.equal(check(over), 0, name);
  assert.equal(check({}, [{ ...good, quote: "başka" }]), 0, "aynı metin");
  assert.equal(check({}, [{ ...good, text: "Başka soru" }]), 0, "aynı bilgi");
  assert.equal(validateQuestions({ questions: [good, good] }, SOURCES, []).length, 1);
  for (const raw of [null, {}, { questions: "x" }, { questions: [null, 5] }]) assert.deepEqual(validateQuestions(raw, SOURCES, []), []);
});

test("ad ve sayfa eşleştirme", () => {
  assert.equal(norm("ELDEN RING"), norm("Elden Ring"));
  assert.equal(cleanName("Grand Theft Auto V Legacy"), "Grand Theft Auto V");
  assert.deepEqual(
    gamePages(["Elden Ring Nightreign", "Elden Ring: Shadow of the Erdtree", "Elden Ring", "Elden Ring (film)"], "Elden Ring"),
    ["Elden Ring", "Elden Ring: Shadow of the Erdtree"]
  );
  const story = `giriş\n== Plot ==\n${"a".repeat(3000)}\n== Box office ==\npara`;
  assert.ok(!storyOnly(story).includes("para"));
});

test("her film ve dizinin kaynak sayfası var", () => {
  assert.deepEqual(QUIZ_MEDIA.filter((m) => !QUIZ_MEDIA_PAGES[m.id]?.length).map((m) => m.name), []);
});

test("sıra: hiç üretilmemiş önce, sonra en eski; gizli, silinmiş, yeni ve birikmiş atlanır", () => {
  const now = Date.now(), week = 7 * 86_400_000;
  const t = (appId: number) => ({ appId, name: `${appId}`, header: "" });
  const row = (over: object) => ({ hidden: false, deleted: false, generatedAtMs: now - 2 * week, pending: 0, approved: 0, ...over });
  const rows = new Map([
    [1, row({ hidden: true })], [2, row({ deleted: true })], [3, row({ generatedAtMs: now - week / 2 })], [4, row({ pending: 40 })],
    [5, row({})], [6, row({ generatedAtMs: now - 3 * week })],
  ]);
  const list = [1, 2, 3, 4, 5, 6].map(t);
  assert.equal(nextDue(list, rows, now)?.appId, 6);
  assert.equal(nextDue([...list, t(7)], rows, now)?.appId, 7);
  assert.equal(nextDue(list.slice(0, 4), rows, now), undefined);
});

// ---- akış: dış servisler taklit, veritabanı gerçek
let prisma: PrismaService;
let turn: string | null = null;
let calls: string[] = [];
let gemini: () => Response;
const realFetch = globalThis.fetch;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const reply = (questions: unknown[]) => json({ steps: [{ type: "model_output", content: [{ text: JSON.stringify({ questions }) }] }] });
const service = (over: Partial<Env> = {}) =>
  new QuizGenerateService(
    { GEMINI_API_KEY: "k", GEMINI_MODEL: "", STEAM_WEB_API_KEY: "", ...over } as Env,
    prisma,
    { client: { get: async () => turn, set: async (_: string, v: string) => (turn = v) } } as unknown as RedisService,
    { record: () => {} } as unknown as AiUsageService
  );
const W3 = { appId: 292030, name: "The Witcher 3", header: "h.jpg" };

before(() => {
  if (!on) return;
  prisma = new PrismaService({ DATABASE_URL: url } as Env);
  globalThis.fetch = async (input) => {
    const u = String(input);
    calls.push(u);
    if (u.includes("generativelanguage")) return gemini();
    if (u.includes("list=search")) return json({ query: { search: [{ title: "The Witcher 3" }] } });
    if (u.includes("wikipedia")) return json({ query: { pages: [{ title: "The Witcher 3", extract: TEXT }] } });
    throw new Error(`beklenmeyen adres ${u}`);
  };
});
after(async () => {
  globalThis.fetch = realFetch;
  await prisma?.$disconnect();
});
beforeEach(async () => {
  if (!on) return;
  await prisma.$executeRaw`TRUNCATE users, quiz_games CASCADE`;
  [turn, calls, gemini] = [null, [], () => reply([good])];
});

dbTest("üretilen soru onay bekler; ikinci üretimde aynısı eklenmez, sıra devam eder", async () => {
  assert.deepEqual(await service().run({ only: W3 }), { ok: true, game: W3.name, asked: 1, added: 1 });
  const other = { ...good, text: "Geralt hangi diyarda dolaşıyor?", options: ["Kıta", "Skyrim", "Hyrule", "Yharnam"] };
  gemini = () => reply([good, other]);
  assert.equal((await service().run({ only: W3 })).added, 1);
  const rows = await prisma.quizQuestion.findMany({ orderBy: { position: "asc" } });
  assert.deepEqual(rows.map((r) => [r.position, r.status, r.text]), [[0, "pending", good.text], [1, "pending", other.text]]);
});

dbTest("hata: kayıt düşer, eski sorular ve görsel kalır, 5 saat sonra yeniden denenir", async () => {
  await service().run({ only: W3 });
  gemini = () => json({}, 429);
  assert.deepEqual(await service().run({ only: { ...W3, header: "" } }), { ok: false, game: W3.name, error: "gemini:429" });
  const g = await prisma.quizGame.findUniqueOrThrow({ where: { appId: W3.appId }, include: { questions: true } });
  assert.deepEqual([g.lastError, g.header, g.questions.length], ["gemini:429", "h.jpg", 1]);
  const dueInHours = (g.generatedAt!.getTime() + 7 * 86_400_000 - Date.now()) / 3_600_000;
  assert.ok(dueInHours > 4.9 && dueInHours <= 5);
});

dbTest("yoğunlukta (503) öteki modele geçer", async () => {
  let n = 0;
  gemini = () => (n++ ? reply([good]) : json({}, 503));
  assert.equal((await service().run({ only: W3 })).added, 1);
  assert.equal(n, 2);
});

dbTest("tur: film ile oyun dönüşümlü; anahtar yoksa hiç istek atılmaz", async () => {
  await service().run({ targets: [W3] });
  assert.equal(turn, "media");
  await service().run({ targets: [W3] });
  assert.equal(turn, "game");
  assert.ok(await prisma.quizGame.findUnique({ where: { appId: W3.appId } }));
  calls = [];
  assert.deepEqual(await service({ GEMINI_API_KEY: "" }).run({ targets: [W3] }), { ok: false, skipped: "not_configured" });
  assert.equal(calls.length, 0);
});
