import { Body, Controller, Get, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { QuizGenerateProducer } from "./generate/quiz-generate.producer.js";
import { roundBody, type RoundBody } from "./quiz.dto.js";
import { QuizService } from "./quiz.service.js";

/** Sitenin henüz taşınmamış parçaları (rozet, sıralama, zamanlayıcı) için. Dışarıya kapalı */
@Controller("internal/quiz")
@Public()
@UseGuards(InternalGuard)
export class QuizInternalController {
  constructor(
    @Inject(QuizService) private readonly quiz: QuizService,
    @Inject(QuizGenerateProducer) private readonly producer: QuizGenerateProducer
  ) {}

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
}
