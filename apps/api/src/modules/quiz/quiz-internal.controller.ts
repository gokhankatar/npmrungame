import { Body, Controller, Get, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { QuizGenerateProducer } from "./generate/quiz-generate.producer.js";
import { appIdParam, generateBody, roundBody, type RoundBody } from "./quiz.dto.js";
import { QuizAdminService } from "./quiz-admin.service.js";
import type { z } from "zod";
import { QuizService } from "./quiz.service.js";

/** Sitenin henüz taşınmamış parçaları (rozet, sıralama, zamanlayıcı) için. Dışarıya kapalı */
@Controller("internal/quiz")
@Public()
@UseGuards(InternalGuard)
export class QuizInternalController {
  constructor(
    @Inject(QuizService) private readonly quiz: QuizService,
    @Inject(QuizGenerateProducer) private readonly producer: QuizGenerateProducer,
    @Inject(QuizAdminService) private readonly admin: QuizAdminService
  ) {}

  /** Soru üretilmiş (ya da silinmiş) tüm numaralar: yeni yapım ararken atlanır */
  @Get("known")
  async known() {
    return { appIds: await this.admin.known() };
  }

  /** Yeni çıkan bir oyun, film ya da dizi için hemen soru üretir (sorular onay bekler). Film ve dizi listede olmayabilir */
  @Post("generate/:appId")
  @HttpCode(200)
  generateOne(@Param("appId", new ZodPipe(appIdParam)) appId: number, @Body(new ZodPipe(generateBody)) body: z.infer<typeof generateBody>) {
    return this.producer.generateNow({ appId, ...body });
  }

  @Get("players")
  players() {
    return this.quiz.totals();
  }

  @Get("players/:uid")
  async player(@Param("uid") uid: string) {
    return { player: (await this.quiz.totals(uid))[0] ?? null };
  }

  @Post("generate")
  @HttpCode(202)
  async generate(@Body(new ZodPipe(roundBody)) body: RoundBody) {
    await this.producer.enqueueRound(body.targets);
    return { ok: true, queued: true };
  }

  /** 24 saatten uzun süredir onay bekleyen soruları otomatik yayınlar (zamanlayıcı çağırır) */
  @Post("auto-approve")
  @HttpCode(200)
  async autoApprove() {
    return { approved: await this.admin.autoApproveStale() };
  }
}
