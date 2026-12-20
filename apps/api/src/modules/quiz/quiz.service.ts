import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type QuizAttempt, type QuizGame } from "@npmrungame/db";
import {
  asLevel,
  newestFirst,
  openLevels,
  QUIZ_LENGTH,
  QUIZ_LEVELS,
  QUIZ_POINTS,
  QUIZ_SECONDS,
  weekNo,
  type QuizAnswerReply,
  type QuizGameCard,
  type QuizLevel,
  type QuizMe,
  type QuizProgress,
  type QuizQuestionView,
  type QuizResult,
  type QuizSource,
  type QuizState,
} from "@npmrungame/shared/quiz";
import { ensureUser } from "../../infra/prisma/ensure-user.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { AnswerBody } from "./quiz.dto.js";
import { pickQuestions, toSession, type SessionQuestion } from "./quiz.pick.js";

/** Ağ gecikmesi payı */
const GRACE_MS = 3_000;

export type QuizTotals = {
  uid: string;
  points: number;
  played: number;
  perfect: number;
  last: Record<string, { w: number; l: QuizLevel; done: boolean; p: number; c: number }>;
};
type Tx = Prisma.TransactionClient;
/** servedAt: geçerli soru ne zaman gösterildi (0: henüz gösterilmedi). Sıra = marks uzunluğu */
type Session = { questions: SessionQuestion[]; servedAt: number };
type Attempt = QuizAttempt & { game: QuizGame };

const sessionOf = (a: QuizAttempt) => a.session as unknown as Session | null;
const pointsOf = (a: QuizAttempt, marks = a.marks) => marks.filter(Boolean).length * QUIZ_POINTS[asLevel(a.level)];

function resultOf(a: QuizAttempt): QuizResult {
  const correct = a.correct ?? 0;
  return {
    points: a.points ?? 0,
    correct,
    total: QUIZ_LENGTH,
    perfect: correct === QUIZ_LENGTH,
    marks: a.marks,
    sources: (a.sources as QuizSource[] | null) ?? [],
    gained: [],
  };
}

const progressOf = (a: Attempt): QuizProgress => ({
  attemptId: a.id,
  appId: a.appId,
  name: a.game.name,
  header: a.game.header,
  level: asLevel(a.level),
  index: a.marks.length,
  total: QUIZ_LENGTH,
  points: a.finishedAt ? (a.points ?? 0) : pointsOf(a),
  marks: a.marks,
  result: a.finishedAt ? resultOf(a) : null,
});

/**
 * Quiz oynatma: doğru cevap, süre ve puan yalnızca burada.
 * Her adım tek veritabanı işlemidir ve satırı kilitler; aynı soruya iki cevap, aynı haftaya iki deneme yazılamaz.
 */
@Injectable()
export class QuizService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Oyun başına haftada her zorluk bir kez, yalnızca yukarı doğru:
   * Kolay bitince Orta ve Zor, Orta bitince Zor açık kalır; Zor bitince quiz o hafta kapanır.
   * Yarım quiz varsa önce o sürer; bitmiş (ya da altta kalan) zorluk istenirse son sonuç gösterilir.
   */
  start(uid: string, appId: number, wanted: QuizLevel): Promise<QuizProgress> {
    const week = weekNo();
    return this.prisma.$transaction(async (tx) => {
      // Satır henüz yokken de aynı oyuncunun aynı oyuna ikinci isteği beklesin
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`quiz:${uid}:${appId}`}, 0))`;
      const game = await tx.quizGame.findUnique({ where: { appId } });
      if (!game) throw new NotFoundException("no_quiz");

      const last = await tx.quizProgress.findUnique({ where: { userId_appId: { userId: uid, appId } } });
      const mine = last?.week === week ? last : null;
      const level = mine && (!mine.done || wanted <= mine.level) ? asLevel(mine.level) : wanted;

      const old = await tx.quizAttempt.findUnique({
        where: { userId_appId_week_level: { userId: uid, appId, week, level } },
        include: { game: true },
      });
      if (old) return progressOf(old.finishedAt || old.session ? old : await this.restore(tx, old));
      if (mine && (!mine.done || mine.level >= level)) throw new ConflictException("level_locked");

      // Başlamış quiz yukarıda sürer; gizlenen ya da silinen quize yenisi açılmaz
      if (game.hidden || game.deleted) throw new NotFoundException("no_quiz");

      const seen = await tx.quizSeen.findMany({ where: { userId: uid, appId }, select: { questionId: true } });
      const bank = await tx.quizQuestion.findMany({
        where: { appId, status: "approved", id: { notIn: seen.map((s) => s.questionId) } },
      });
      const questions = pickQuestions(bank, level);
      if (!questions) throw new ConflictException("no_new_questions");

      const now = new Date();
      await ensureUser(tx, uid);
      await tx.quizPlayer.upsert({ where: { userId: uid }, create: { userId: uid, updatedAt: now }, update: { updatedAt: now } });
      const session: Session = { questions, servedAt: 0 };
      const created = await tx.quizAttempt.create({
        data: {
          id: `${uid}_${appId}_${week}_${level}`,
          userId: uid,
          appId,
          week,
          level,
          questionIds: questions.map((q) => q.id),
          startedAt: now,
          session,
        },
        include: { game: true },
      });
      await tx.quizSeen.createMany({ data: questions.map((q) => ({ userId: uid, appId, questionId: q.id })) });
      const state = { week, level, done: false, points: 0, correct: 0 };
      await tx.quizProgress.upsert({
        where: { userId_appId: { userId: uid, appId } },
        create: { userId: uid, appId, ...state },
        update: state,
      });
      return progressOf(created);
    });
  }

  /** Sıradaki soru; süre İLK gösterimde başlar (sayfa yenilemek süreyi sıfırlamaz) */
  next(uid: string, attemptId: string): Promise<QuizQuestionView> {
    return this.prisma.$transaction(async (tx) => {
      const { attempt, session } = await this.lock(tx, uid, attemptId);
      const index = attempt.marks.length;
      const q = session?.questions[index];
      if (!session || !q) throw new ConflictException("finished");
      if (!session.servedAt) {
        session.servedAt = Date.now();
        await tx.quizAttempt.update({ where: { id: attemptId }, data: { session } });
      }
      const level = asLevel(attempt.level);
      return {
        index,
        text: q.text,
        options: q.options,
        level,
        points: QUIZ_POINTS[level],
        remainingMs: Math.max(0, session.servedAt + QUIZ_SECONDS * 1000 - Date.now()),
      };
    });
  }

  answer(uid: string, { attemptId, index, choice }: AnswerBody): Promise<QuizAnswerReply> {
    return this.prisma.$transaction(async (tx) => {
      const { attempt, session } = await this.lock(tx, uid, attemptId);
      const q = session?.questions[attempt.marks.length];
      if (!session || !q || index !== attempt.marks.length || !session.servedAt) throw new ConflictException("out_of_order");
      const timedOut = Date.now() - session.servedAt > QUIZ_SECONDS * 1000 + GRACE_MS;
      const correct = !timedOut && choice === q.answer;
      const marks = [...attempt.marks, correct];
      const last = marks.length >= session.questions.length;
      const updated = last
        ? await this.finish(tx, attempt, marks, session)
        : await tx.quizAttempt.update({
            where: { id: attemptId },
            data: { marks, session: { ...session, servedAt: 0 } },
            include: { game: true },
          });
      return {
        correct,
        timedOut,
        correctIndex: q.answer,
        gained: correct ? QUIZ_POINTS[asLevel(attempt.level)] : 0,
        source: q.source,
        progress: progressOf(updated),
      };
    });
  }

  /** Oyuncunun quiz listesi ve toplam puanı. Steam saatleri ve afişler burada yok (kütüphane taşınınca gelecek) */
  async me(uid: string): Promise<QuizMe> {
    const [player, games, progress, counts] = await Promise.all([
      this.prisma.quizPlayer.findUnique({ where: { userId: uid } }),
      this.prisma.quizGame.findMany({ where: { hidden: false, deleted: false } }),
      this.prisma.quizProgress.findMany({ where: { userId: uid } }),
      this.counts(uid),
    ]);
    const week = weekNo();
    const lastOf = new Map(progress.map((p) => [p.appId, p]));
    const cards = games.flatMap((g): QuizGameCard[] => {
      const c = counts.get(g.appId);
      if (!c || !openLevels(c.approved).length) return [];
      const last = lastOf.get(g.appId);
      const mine = last?.week === week ? last : null;
      let state: QuizState = "ready";
      let open: QuizLevel[] = [];
      if (mine && !mine.done) state = "resume";
      else {
        open = openLevels(c.unseen);
        // Bu hafta bitirdiyse yalnızca üstündeki zorluklar; kalmadıysa quiz haftaya kadar kapanır
        if (mine) {
          open = open.filter((l) => l > mine.level);
          if (!open.length) state = "done";
        } else if (!open.length) state = "soon";
      }
      const done = mine?.done ? mine : null;
      return [
        {
          ...cardBase(g),
          state,
          open,
          level: asLevel(last?.level),
          cleared: done ? asLevel(done.level) : 0,
          points: done?.points ?? 0,
          correct: done?.correct ?? 0,
        },
      ];
    });
    return {
      points: player?.points ?? 0,
      played: player?.played ?? 0,
      perfect: player?.perfect ?? 0,
      games: cards.sort(newestFirst),
    };
  }

  /** Puan toplamları ve oyun başına son deneme (rozet ve sıralama hesabı için). uid yoksa herkes */
  async totals(uid?: string): Promise<QuizTotals[]> {
    const rows = await this.prisma.quizPlayer.findMany({
      where: uid === undefined ? {} : { userId: uid },
      include: { user: { select: { quizProgress: true } } },
    });
    return rows.map((p) => ({
      uid: p.userId,
      points: p.points,
      played: p.played,
      perfect: p.perfect,
      last: Object.fromEntries(p.user.quizProgress.map((l) => [l.appId, { w: l.week, l: asLevel(l.level), done: l.done, p: l.points, c: l.correct }])),
    }));
  }

  /** Ziyaretçiye açık liste (soru içermez), en yeni önce */
  async playable(): Promise<QuizGameCard[]> {
    const [games, counts] = await Promise.all([
      this.prisma.quizGame.findMany({ where: { hidden: false, deleted: false } }),
      this.counts(""),
    ]);
    return games
      .flatMap((g): QuizGameCard[] => {
        const open = openLevels(counts.get(g.appId)?.approved ?? []);
        return open.length ? [{ ...cardBase(g), state: "ready", open, level: 2, cleared: 0, points: 0, correct: 0 }] : [];
      })
      .sort(newestFirst);
  }

  /** Oyun başına onaylı ve (bu oyuncunun) görmediği soru sayıları: kolay / orta / zor */
  private async counts(uid: string) {
    const rows = await this.prisma.$queryRaw<{ app_id: number; level: number; total: number; seen: number }[]>`
      SELECT q.app_id, q.level, count(*)::int AS total, count(s.question_id)::int AS seen
      FROM quiz_questions q
      LEFT JOIN quiz_seen s ON s.app_id = q.app_id AND s.question_id = q.id AND s.user_id = ${uid}
      WHERE q.status = 'approved'
      GROUP BY q.app_id, q.level`;
    const out = new Map<number, { approved: number[]; unseen: number[] }>();
    for (const r of rows) {
      const c = out.get(r.app_id) ?? { approved: QUIZ_LEVELS.map(() => 0), unseen: QUIZ_LEVELS.map(() => 0) };
      c.approved[r.level - 1] = r.total;
      c.unseen[r.level - 1] = r.total - r.seen;
      out.set(r.app_id, c);
    }
    return out;
  }

  /** Denemeyi işlem bitene kadar kilitler. Başkasının denemesi "yok" sayılır */
  private async lock(tx: Tx, uid: string, attemptId: string) {
    await tx.$queryRaw`SELECT id FROM quiz_attempts WHERE id = ${attemptId} FOR UPDATE`;
    const found = await tx.quizAttempt.findFirst({ where: { id: attemptId, userId: uid }, include: { game: true } });
    if (!found) throw new NotFoundException("no_session");
    const attempt = found.finishedAt || found.session ? found : await this.restore(tx, found);
    return { attempt, session: sessionOf(attempt) };
  }

  /** Eski sistemden yarım gelen deneme: aynı sorularla baştan başlar */
  private async restore(tx: Tx, a: Attempt): Promise<Attempt> {
    const bank = await tx.quizQuestion.findMany({ where: { appId: a.appId, id: { in: a.questionIds } } });
    const byId = new Map(bank.map((q) => [q.id, q]));
    const questions = a.questionIds.flatMap((id) => byId.get(id) ?? []).map(toSession);
    if (questions.length !== QUIZ_LENGTH) throw new ConflictException("no_new_questions");
    const session: Session = { questions, servedAt: 0 };
    return tx.quizAttempt.update({ where: { id: a.id }, data: { session, marks: [] }, include: { game: true } });
  }

  /** Sonuç, toplam puan ve haftalık kilit aynı işlemde yazılır; iki kez eklenemez */
  private async finish(tx: Tx, a: Attempt, marks: boolean[], session: Session): Promise<Attempt> {
    const now = new Date();
    const points = pointsOf(a, marks);
    const correct = marks.filter(Boolean).length;
    const sources = [...new Map(session.questions.map((q) => [q.source.url, q.source])).values()];
    const done = await tx.quizAttempt.update({
      where: { id: a.id },
      data: { marks, points, correct, sources, finishedAt: now, session: Prisma.DbNull },
      include: { game: true },
    });
    await tx.quizPlayer.update({
      where: { userId: a.userId },
      data: {
        points: { increment: points },
        played: { increment: 1 },
        perfect: { increment: Number(correct === QUIZ_LENGTH) },
        updatedAt: now,
      },
    });
    await tx.quizProgress.update({
      where: { userId_appId: { userId: a.userId, appId: a.appId } },
      data: { week: a.week, level: a.level, done: true, points, correct },
    });
    return done;
  }
}

const cardBase = (g: QuizGame) => ({
  appId: g.appId,
  name: g.name,
  header: g.header,
  poster: "",
  hours: 0,
  recent: false,
  at: g.generatedAt?.getTime() ?? 0,
});
