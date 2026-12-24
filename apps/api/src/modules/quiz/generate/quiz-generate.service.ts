import { setTimeout as sleep } from "node:timers/promises";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { QUIZ_MEDIA, quizKind, quizMediaById } from "@npmrungame/shared/quizMedia";
import { ENV, type Env } from "../../../config/env.js";
import { PrismaService } from "../../../infra/prisma/prisma.service.js";
import { RedisService } from "../../../infra/redis/redis.service.js";
import { AiUsageService } from "../../../infra/ai/ai-usage.service.js";
import { askGemini, GeminiError } from "../../../integrations/gemini.js";
import type { QuizGenerateJob, QuizGenerateResult } from "./quiz-generate.queue.js";
import { buildPrompt, QUESTION_SCHEMA } from "./quiz-prompt.js";
import { collectSources, type QuizTarget } from "./quiz-sources.js";
import { validateQuestions } from "./quiz-validate.js";

/** Kendiliğinden quiz hazırlanan oyun sayısı; site sahibinin ekledikleri bunun üstüne gelir */
const GAMES_MAX = 10;
/** Her oyunun soruları haftada bir yenilenir (oyuncunun hakkı da haftalık) */
const REGENERATE_MS = 7 * 24 * 60 * 60 * 1000;
/** Hata olursa sonraki turda (6 saatte bir) yeniden denensin */
const RETRY_MS = 5 * 60 * 60 * 1000;
/** Onay bekleyen bu kadar soru varsa yenisi istenmez */
const PENDING_MAX = 40;
/** Film ve dizi hikâyesi değişmez: bu kadar soru birikince yenisi üretilmez */
const MEDIA_KEEP = 36;
/** İkisi de ücretsiz katmanda; yoğunlukta (5xx) süre bitene kadar dönüşümlü denenir */
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
/** Yönetim sayfası cevabı bekliyor; bir istek ~10-25 sn sürüyor */
const BUDGET_MS = 52_000;
const MIN_LEFT_MS = 10_000;
const RETRY_WAIT_MS = 2_000;
/** Son turda hangi sıra çalıştı: oyunlarla film/diziler dönüşümlü gider */
const TURN_KEY = "npmrungame:quiz:turn";

type Row = { hidden: boolean; deleted: boolean; generatedAtMs: number; pending: number; approved: number };

/** Sırası gelen: hiç üretilmemiş olan önce, sonra en eski üretilen */
export function nextDue(list: QuizTarget[], rows: Map<number, Row>, now: number): QuizTarget | undefined {
  return list
    .map((target) => ({ target, row: rows.get(target.appId) }))
    .filter(({ row }) => !row || (!row.hidden && !row.deleted && now - row.generatedAtMs >= REGENERATE_MS && row.pending < PENDING_MAX))
    .sort((a, b) => (a.row?.generatedAtMs ?? 0) - (b.row?.generatedAtMs ?? 0))[0]?.target;
}

/**
 * Soru üretimi: Wikipedia (CC BY-SA) + Steam başarımları → Gemini → süzgeç → site sahibinin onayını bekler.
 * Her işte en fazla bir eser ve bir başarılı yapay zekâ isteği (kota dostu).
 */
@Injectable()
export class QuizGenerateService {
  private readonly log = new Logger(QuizGenerateService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(AiUsageService) private readonly usage: AiUsageService
  ) {}

  async run(job: QuizGenerateJob): Promise<QuizGenerateResult> {
    if (!this.env.GEMINI_API_KEY) return { ok: false, skipped: "not_configured" };
    const target = "only" in job ? job.only : await this.pick(job.targets);
    return target ? this.generate(target) : { ok: true, skipped: "not_due" };
  }

  private async pick(targets: QuizTarget[]): Promise<QuizTarget | undefined> {
    const [games, counts] = await Promise.all([
      this.prisma.quizGame.findMany(),
      this.prisma.quizQuestion.groupBy({ by: ["appId", "status"], _count: true }),
    ]);
    const countOf = (appId: number, status: string) => counts.find((c) => c.appId === appId && c.status === status)?._count ?? 0;
    const rows = new Map<number, Row>(
      games.map((g) => [
        g.appId,
        {
          hidden: g.hidden,
          deleted: g.deleted,
          generatedAtMs: g.generatedAt?.getTime() ?? 0,
          pending: countOf(g.appId, "pending"),
          approved: countOf(g.appId, "approved"),
        },
      ])
    );
    const top = targets.slice(0, GAMES_MAX);
    const added = games
      .filter((g) => quizKind(g.appId) === "game" && !top.some((t) => t.appId === g.appId))
      .map(({ appId, name, header }) => ({ appId, name, header }));
    const media = QUIZ_MEDIA.filter((m) => {
      const row = rows.get(m.id);
      return !row || row.pending + row.approved < MEDIA_KEEP;
    }).map((m) => ({ appId: m.id, name: m.name, header: m.poster }));
    // Kendiliğinden eklenen yeni film ve diziler (listede yok, ilk soruları "quiz-discover" ile gelir)
    for (const g of games) {
      if (quizKind(g.appId) === "game" || quizMediaById(g.appId)) continue;
      const row = rows.get(g.appId);
      if (row && row.pending + row.approved < MEDIA_KEEP) media.push({ appId: g.appId, name: g.name, header: g.header });
    }

    const lists = { game: [...top, ...added], media };
    const turn = (await this.redis.client.get(TURN_KEY)) === "media" ? "game" : "media";
    const now = Date.now();
    const picked = nextDue(lists[turn], rows, now) ?? nextDue(lists[turn === "media" ? "game" : "media"], rows, now);
    if (picked) await this.redis.client.set(TURN_KEY, quizKind(picked.appId) === "game" ? "game" : "media");
    return picked;
  }

  private async generate(t: QuizTarget): Promise<QuizGenerateResult> {
    const now = Date.now();
    const existing = await this.prisma.quizQuestion.findMany({
      where: { appId: t.appId },
      orderBy: { position: "asc" },
      select: { text: true, quote: true, options: true, answer: true },
    });
    const sources = await collectSources(t, this.env.STEAM_WEB_API_KEY);
    if (!sources.length) return this.fail(t, now, "no_source");
    let raw: unknown;
    try {
      raw = await this.ask(buildPrompt(t, sources, existing.slice(-150).map((q) => q.text)), now + BUDGET_MS);
    } catch (e) {
      if (!(e instanceof GeminiError)) throw e;
      return this.fail(t, now, e.message);
    }
    const added = await this.save(t, now, raw, sources);
    const asked = (raw as { questions?: unknown[] }).questions?.length ?? 0;
    this.log.log(`${t.appId}: ${asked} soru geldi, ${added} eklendi`);
    return { ok: added > 0, game: t.name, asked, added };
  }

  /** Süzgeç, bankanın yazma anındaki haliyle çalışır; aynı soru iki kez eklenemez */
  private save(t: QuizTarget, now: number, raw: unknown, sources: Awaited<ReturnType<typeof collectSources>>): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      await this.touch(t, new Date(now), "", tx);
      await tx.$queryRaw`SELECT app_id FROM quiz_games WHERE app_id = ${t.appId} FOR UPDATE`;
      const bank = await tx.quizQuestion.findMany({ where: { appId: t.appId }, select: { text: true, quote: true, options: true, answer: true, position: true } });
      const fresh = validateQuestions(raw, sources, bank);
      const first = Math.max(-1, ...bank.map((q) => q.position)) + 1;
      await tx.quizQuestion.createMany({
        data: fresh.map((q, i) => ({
          ...q,
          appId: t.appId,
          id: `${now.toString(36)}${i.toString(36).padStart(2, "0")}`,
          position: first + i,
          status: "pending" as const,
          createdAt: new Date(now),
        })),
      });
      if (!fresh.length) await tx.quizGame.update({ where: { appId: t.appId }, data: { lastError: "no_valid_question" } });
      return fresh.length;
    });
  }

  private async fail(t: QuizTarget, now: number, error: string): Promise<QuizGenerateResult> {
    this.log.warn(`${t.appId}: ${error}`);
    await this.touch(t, new Date(now - REGENERATE_MS + RETRY_MS), error);
    return { ok: false, game: t.name, error };
  }

  private async touch(t: QuizTarget, generatedAt: Date, lastError: string, db: Pick<PrismaService, "quizGame"> = this.prisma) {
    const data = { name: t.name, generatedAt, lastError, deleted: false, ...(t.header ? { header: t.header } : {}) };
    await db.quizGame.upsert({ where: { appId: t.appId }, create: { header: "", ...data, appId: t.appId }, update: data });
  }

  private async ask(prompt: string, deadline: number): Promise<unknown> {
    const models = [...new Set([this.env.GEMINI_MODEL, ...MODELS].filter(Boolean))].slice(0, 2);
    let error = new GeminiError("no_time");
    for (let i = 0; ; i++) {
      const left = deadline - Date.now();
      if (left < MIN_LEFT_MS) throw error;
      try {
        return await askGemini({ key: this.env.GEMINI_API_KEY, model: models[i % models.length]!, prompt, schema: QUESTION_SCHEMA, timeoutMs: left, meter: (e) => this.usage.record({ ...e, kind: "quiz" }) });
      } catch (e) {
        // Yoğunluk dışındaki hatalar (anahtar, kota, biçim) tekrar denemekle düzelmez
        if (!(e instanceof GeminiError) || !/^5\d\d$/.test(e.code)) throw e;
        error = e;
        await sleep(RETRY_WAIT_MS);
      }
    }
  }
}
