import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { quizKind, quizMediaById } from "@npmrungame/shared/quizMedia";
import type { z } from "zod";
import { OwnerGuard } from "../../common/auth/owner.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { QuizAdminService } from "./quiz-admin.service.js";
import { QuizGenerateProducer } from "./generate/quiz-generate.producer.js";
import { appIdParam, generateBody, reviewBody, visibilityBody, type ReviewBody } from "./quiz.dto.js";

const AppId = () => Param("appId", new ZodPipe(appIdParam));

@Controller("admin/quiz")
@UseGuards(OwnerGuard)
export class QuizAdminController {
  constructor(
    @Inject(QuizAdminService) private readonly quiz: QuizAdminService,
    @Inject(QuizGenerateProducer) private readonly producer: QuizGenerateProducer
  ) {}

  @Get("games")
  games() {
    return this.quiz.games();
  }

  @Get("results")
  results() {
    return this.quiz.results();
  }

  @Get("games/:appId/questions")
  questions(@AppId() appId: number) {
    return this.quiz.questions(appId);
  }

  @Patch("games/:appId/questions")
  review(@AppId() appId: number, @Body(new ZodPipe(reviewBody)) body: ReviewBody) {
    return this.quiz.review(appId, body);
  }

  /** Listede olmayan oyun da olabilir; film ve dizi bilinen listeden ya da daha önce kendiliğinden eklenmiş olandan */
  @Post("games/:appId/generate")
  @HttpCode(200)
  async generate(@AppId() appId: number, @Body(new ZodPipe(generateBody)) body: z.infer<typeof generateBody>) {
    if (quizKind(appId) !== "game" && !quizMediaById(appId) && !(await this.quiz.known(appId)).length) throw new BadRequestException("bad_app_id");
    return this.producer.generateNow({ appId, ...body });
  }

  @Patch("games/:appId")
  @HttpCode(204)
  visibility(@AppId() appId: number, @Body(new ZodPipe(visibilityBody)) body: z.infer<typeof visibilityBody>) {
    return this.quiz.setHidden(appId, body.hidden);
  }

  @Delete("games/:appId")
  @HttpCode(204)
  remove(@AppId() appId: number) {
    return this.quiz.remove(appId);
  }
}
