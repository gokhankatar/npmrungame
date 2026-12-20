import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { QUIZ_LENGTH, weekNo, type QuizLevel } from "@npmrungame/shared/quiz";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { QuizAdminService } from "./quiz-admin.service.js";
import { pickQuestions } from "./quiz.pick.js";
import { QuizService } from "./quiz.service.js";

// Gerçek PostgreSQL ister: TEST_DATABASE_URL yoksa atlanır. Tabloları sildiği için adı "_test" ile bitmeyen veritabanına dokunmaz.
const url = process.env.TEST_DATABASE_URL ?? "";
const on = /\/[a-z]+_test$/.test(url);
const dbTest = (name: string, fn: () => Promise<void>) => test(name, { skip: on ? false : "TEST_DATABASE_URL yok" }, fn);

let prisma: PrismaService;
let quiz: QuizService;
let admin: QuizAdminService;
const APP = 292030;
const U = "oyuncu_1";

const question = (id: string, level: number) => ({
  appId: APP, id, position: 0, text: `Soru ${id}`, options: ["a", "b", "c", "DOĞRU"], answer: 3, level,
  sourceTitle: "Kaynak", sourceUrl: `https://example.com/${id}`, quote: "", status: "approved" as const, createdAt: new Date(),
});
const code = (c: string) => (e: Error) => e.message === c;
const right = async (attemptId: string) => {
  const q = await quiz.next(U, attemptId);
  return { index: q.index, choice: q.options.indexOf("DOĞRU") };
};
const play = async (level: QuizLevel, correct = QUIZ_LENGTH) => {
  const { attemptId } = await quiz.start(U, APP, level);
  let reply;
  for (let i = 0; i < QUIZ_LENGTH; i++) {
    const r = await right(attemptId);
    reply = await quiz.answer(U, { attemptId, index: r.index, choice: i < correct ? r.choice : null });
  }
  return reply!.progress.result!;
};
const backdate = (attemptId: string, ms: number) =>
  prisma.$executeRaw`UPDATE quiz_attempts SET session = jsonb_set(session, '{servedAt}', to_jsonb(${Date.now() - ms}::bigint)) WHERE id = ${attemptId}`;

before(() => {
  if (!on) return;
  prisma = new PrismaService({ DATABASE_URL: url } as Env);
  quiz = new QuizService(prisma);
  admin = new QuizAdminService(prisma);
});
after(() => prisma?.$disconnect());
beforeEach(async () => {
  if (!on) return;
  await prisma.$executeRaw`TRUNCATE users, quiz_games CASCADE`;
  await prisma.quizGame.create({ data: { appId: APP, name: "The Witcher 3", header: "h.jpg", generatedAt: new Date() } });
  await prisma.quizQuestion.createMany({ data: [1, 2, 3].flatMap((l) => Array.from({ length: 12 }, (_, i) => question(`${l}_${i}`, l))) });
});

test("soru seçimi: 8 soru, doğru şık karıştırılınca da doğru; yetmezse null", () => {
  const bank = Array.from({ length: 12 }, (_, i) => question(`q${i}`, 1));
  const picked = pickQuestions(bank, 1)!;
  assert.equal(new Set(picked.map((q) => q.id)).size, QUIZ_LENGTH);
  for (const q of picked) assert.equal(q.options[q.answer], "DOĞRU");
  assert.equal(pickQuestions(bank.slice(0, 7), 1), null);
  assert.equal(pickQuestions(bank, 3), null);
});

dbTest("hatasız quiz: puan, toplam, kaynaklar; oturum verisi silinir", async () => {
  const r = await play(3);
  assert.deepEqual([r.points, r.correct, r.perfect, r.sources.length], [160, 8, true, 8]);
  const p = await prisma.quizPlayer.findUniqueOrThrow({ where: { userId: U } });
  assert.deepEqual([p.points, p.played, p.perfect], [160, 1, 1]);
  const a = await prisma.quizAttempt.findFirstOrThrow({ where: { userId: U } });
  assert.equal(a.session, null);
  assert.ok(a.finishedAt);
});

dbTest("doğru cevap soruyla birlikte gönderilmez", async () => {
  const s = await quiz.start(U, APP, 1);
  const q = await quiz.next(U, s.attemptId);
  assert.deepEqual(Object.keys(q).sort(), ["index", "level", "options", "points", "remainingMs", "text"]);
  assert.ok(!("questions" in s) && !("session" in s));
});

dbTest("haftada her zorluk bir kez, yalnız yukarı; bitmişi istemek sonucu gösterir", async () => {
  const first = await play(2, 5);
  assert.equal(first.points, 75);
  const again = await quiz.start(U, APP, 2);
  assert.equal(again.result?.points, 75);
  assert.equal((await quiz.start(U, APP, 1)).level, 2);
  let card = (await quiz.me(U)).games[0]!;
  assert.deepEqual([card.state, card.open, card.cleared, card.points], ["ready", [3], 2, 75]);
  await play(3);
  card = (await quiz.me(U)).games[0]!;
  assert.deepEqual([card.state, card.open, card.cleared], ["done", [], 3]);
  assert.equal((await prisma.quizPlayer.findUniqueOrThrow({ where: { userId: U } })).points, 235);
});

dbTest("aynı soru bir daha gelmez; soru bitince yeni quiz açılmaz", async () => {
  await play(2);
  await prisma.quizProgress.updateMany({ data: { week: weekNo() - 1 } });
  await prisma.quizAttempt.updateMany({ data: { id: "gecen_hafta", week: weekNo() - 1 } });
  await prisma.quizQuestion.deleteMany({ where: { level: { not: 2 } } });
  // Orta quiz 4 orta, 2 kolay, 2 zor soru alır: 12 orta sorudan 8'i kaldı
  const left = await prisma.quizQuestion.count({ where: { level: 2, id: { notIn: (await prisma.quizSeen.findMany()).map((s) => s.questionId) } } });
  assert.equal(left, 8);
  await play(2);
  const seen = await prisma.quizSeen.findMany();
  assert.equal(new Set(seen.map((s) => s.questionId)).size, 16);
  await prisma.quizProgress.updateMany({ data: { week: weekNo() - 1 } });
  await prisma.quizAttempt.deleteMany();
  await assert.rejects(quiz.start(U, APP, 2), code("no_new_questions"));
  assert.equal((await quiz.me(U)).games[0]!.state, "soon");
});

dbTest("aynı anda gelen istekler: tek deneme, tek cevap, tek puan", async () => {
  const starts = await Promise.all(Array.from({ length: 6 }, (_, i) => quiz.start(U, APP, ((i % 3) + 1) as QuizLevel)));
  assert.equal(new Set(starts.map((s) => s.attemptId)).size, 1);
  const { attemptId, level } = starts[0]!;
  for (let i = 0; i < QUIZ_LENGTH; i++) {
    const r = await right(attemptId);
    const all = await Promise.allSettled([0, 1, 2, 3].map(() => quiz.answer(U, { attemptId, ...r })));
    assert.equal(all.filter((x) => x.status === "fulfilled").length, 1);
  }
  const p = await prisma.quizPlayer.findUniqueOrThrow({ where: { userId: U } });
  assert.deepEqual([p.points, p.played], [{ 1: 80, 2: 120, 3: 160 }[level], 1]);
});

dbTest("süre ilk gösterimde başlar; dolunca doğru cevap da sayılmaz; gösterilmeyen soru cevaplanamaz", async () => {
  const { attemptId } = await quiz.start(U, APP, 1);
  await assert.rejects(quiz.answer(U, { attemptId, index: 0, choice: 0 }), code("out_of_order"));
  const r = await right(attemptId);
  await backdate(attemptId, 10_000);
  assert.ok((await quiz.next(U, attemptId)).remainingMs <= 10_000);
  await backdate(attemptId, 24_000);
  const reply = await quiz.answer(U, { attemptId, ...r });
  assert.deepEqual([reply.correct, reply.timedOut, reply.gained], [false, true, 0]);
  await assert.rejects(quiz.answer(U, { attemptId, ...r }), code("out_of_order"));
});

dbTest("başkasının denemesi görülemez ve cevaplanamaz", async () => {
  const { attemptId } = await quiz.start(U, APP, 1);
  await assert.rejects(quiz.next("baska", attemptId), code("no_session"));
  await assert.rejects(quiz.answer("baska", { attemptId, index: 0, choice: 0 }), code("no_session"));
});

dbTest("eski sistemden yarım gelen deneme aynı sorularla sürer", async () => {
  const s = await quiz.start(U, APP, 2);
  const before = (await prisma.quizAttempt.findUniqueOrThrow({ where: { id: s.attemptId } })).questionIds;
  await prisma.$executeRaw`UPDATE quiz_attempts SET session = NULL`;
  assert.equal((await quiz.start(U, APP, 3)).attemptId, s.attemptId);
  const a = await prisma.quizAttempt.findUniqueOrThrow({ where: { id: s.attemptId } });
  assert.deepEqual((a.session as any).questions.map((q: any) => q.id), before);
});

dbTest("yönetim: gizlenen ve silinen quiz yeni açılmaz, başlamış olan sürer, puan kalır", async () => {
  const { attemptId } = await quiz.start(U, APP, 1);
  await admin.setHidden(APP, true);
  assert.equal((await quiz.me(U)).games.length, 0);
  assert.equal((await quiz.playable()).length, 0);
  await assert.rejects(quiz.start("baska", APP, 1), code("no_quiz"));
  await admin.remove(APP);
  for (let i = 0; i < QUIZ_LENGTH; i++) await quiz.answer(U, { attemptId, ...(await right(attemptId)) });
  assert.equal((await prisma.quizPlayer.findUniqueOrThrow({ where: { userId: U } })).points, 80);
  assert.equal((await admin.results())[0]!.points, 80);
  assert.equal((await admin.games()).length, 0);
});

dbTest("yönetim: onay bekleyenler onaylanınca quiz açılır", async () => {
  await prisma.quizQuestion.updateMany({ data: { status: "pending" } });
  assert.equal((await quiz.playable()).length, 0);
  assert.equal((await admin.games())[0]!.pending, 36);
  await admin.review(APP, { status: "approved", ids: "pending" });
  assert.deepEqual((await quiz.playable())[0]!.open, [1, 2, 3]);
});

dbTest("toplamlar: rozet ve sıralamanın beklediği biçim; bilinmeyen oyuncu boş", async () => {
  await play(3, 6);
  const want = { uid: U, points: 120, played: 1, perfect: 0, last: { [APP]: { w: weekNo(), l: 3, done: true, p: 120, c: 6 } } };
  assert.deepEqual(await quiz.totals(), [want]);
  assert.deepEqual(await quiz.totals(U), [want]);
  assert.deepEqual(await quiz.totals("yok"), []);
});

dbTest("yeni oyuncu aynı anda farklı quizler açabilir", async () => {
  const apps = [1, 2, 3, 4, 5, 6];
  await prisma.quizGame.createMany({ data: apps.map((appId) => ({ appId, name: `Oyun ${appId}`, header: "" })) });
  await prisma.quizQuestion.createMany({ data: apps.flatMap((appId) => Array.from({ length: 8 }, (_, i) => ({ ...question(`q${i}`, 1), appId }))) });
  const all = await Promise.all(apps.map((appId) => quiz.start(U, appId, 1)));
  assert.equal(new Set(all.map((a) => a.attemptId)).size, apps.length);
});
