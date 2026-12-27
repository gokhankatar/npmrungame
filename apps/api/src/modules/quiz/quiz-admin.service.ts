import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { asLevel, QUIZ_LEVELS, type QuizScoreRow, type QuizSource } from "@npmrungame/shared/quiz";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { ReviewBody } from "./quiz.dto.js";

const RESULT_LIMIT = 200;

export type AdminQuestion = {
  id: string;
  text: string;
  options: string[];
  answer: number;
  level: number;
  source: QuizSource;
  quote: string;
  status: "pending" | "approved" | "rejected";
  atMs: number;
};

/** Site sahibinin quiz yönetimi */
@Injectable()
export class QuizAdminService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Daha önce soru üretilmiş (ya da silinmiş) mi */
  async known(appId?: number) {
    const rows = await this.prisma.quizGame.findMany({ where: appId ? { appId } : {}, select: { appId: true } });
    return rows.map((r) => r.appId);
  }

  async games() {
    const [games, counts] = await Promise.all([
      this.prisma.quizGame.findMany({ where: { deleted: false }, orderBy: { name: "asc" } }),
      this.prisma.quizQuestion.groupBy({ by: ["appId", "status", "level"], _count: true }),
    ]);
    const of = (appId: number) => counts.filter((c) => c.appId === appId);
    return games.map((g) => ({
      appId: g.appId,
      name: g.name,
      header: g.header,
      approved: QUIZ_LEVELS.map((l) => of(g.appId).find((c) => c.status === "approved" && c.level === l)?._count ?? 0),
      pending: of(g.appId).filter((c) => c.status === "pending").reduce((n, c) => n + c._count, 0),
      generatedAtMs: g.generatedAt?.getTime() ?? 0,
      lastError: g.lastError,
      hidden: g.hidden,
    }));
  }

  async questions(appId: number): Promise<AdminQuestion[]> {
    const rows = await this.prisma.quizQuestion.findMany({ where: { appId }, orderBy: { position: "asc" } });
    return rows.map((q) => ({
      id: q.id,
      text: q.text,
      options: q.options,
      answer: q.answer,
      level: q.level,
      source: { title: q.sourceTitle, url: q.sourceUrl },
      quote: q.quote,
      status: q.status,
      atMs: q.createdAt.getTime(),
    }));
  }

  async review(appId: number, { status, ids }: ReviewBody) {
    await this.prisma.quizQuestion.updateMany({
      where: { appId, ...(ids === "pending" ? { status: "pending" } : { id: { in: ids } }) },
      data: { status },
    });
    return this.questions(appId);
  }

  /**
   * Belirtilen süreden uzun süredir onay bekleyen soruları otomatik yayınlar (sahip onayı unutursa).
   * Tek indeksli UPDATE; zamanlayıcı çağırır. Onaylanan soru sayısını döndürür.
   */
  async autoApproveStale(olderThanMs = 24 * 60 * 60 * 1000): Promise<number> {
    const cutoff = new Date(Date.now() - olderThanMs);
    const { count } = await this.prisma.quizQuestion.updateMany({
      where: { status: "pending", createdAt: { lt: cutoff } },
      data: { status: "approved" },
    });
    return count;
  }

  async setHidden(appId: number, hidden: boolean) {
    const { count } = await this.prisma.quizGame.updateMany({ where: { appId, deleted: false }, data: { hidden } });
    if (!count) throw new NotFoundException("no_quiz");
  }

  /** Sorular kalıcı silinir; oyuncu puanları ve denemeler kalır */
  async remove(appId: number) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.quizGame.updateMany({ where: { appId }, data: { hidden: false, deleted: true } });
      if (!count) throw new NotFoundException("no_quiz");
      await tx.quizQuestion.deleteMany({ where: { appId } });
    });
  }

  /** Biten quizler, en yeni üstte */
  async results(): Promise<QuizScoreRow[]> {
    const rows = await this.prisma.quizAttempt.findMany({
      where: { finishedAt: { not: null } },
      orderBy: { finishedAt: "desc" },
      take: RESULT_LIMIT,
      include: { user: { select: { displayName: true } }, game: { select: { name: true } } },
    });
    return rows.map((a) => ({
      uid: a.userId,
      name: a.user.displayName || "Oyuncu",
      photo: null,
      appId: a.appId,
      game: a.game.name,
      level: asLevel(a.level),
      points: a.points ?? 0,
      correct: a.correct ?? 0,
      atMs: a.finishedAt!.getTime(),
    }));
  }
}
