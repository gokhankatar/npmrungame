import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { asLevel, QUIZ_LEVELS, type QuizScoreRow } from "@npmrungame/shared/quiz";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { ReviewBody } from "./quiz.dto.js";

const RESULT_LIMIT = 200;

/** Site sahibinin quiz yönetimi */
@Injectable()
export class QuizAdminService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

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

  questions(appId: number) {
    return this.prisma.quizQuestion.findMany({ where: { appId }, orderBy: { position: "asc" } });
  }

  async review(appId: number, { status, ids }: ReviewBody) {
    await this.prisma.quizQuestion.updateMany({
      where: { appId, ...(ids === "pending" ? { status: "pending" } : { id: { in: ids } }) },
      data: { status },
    });
    return this.questions(appId);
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
