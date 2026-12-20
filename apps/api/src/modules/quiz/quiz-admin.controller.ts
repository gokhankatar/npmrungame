import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, UseGuards } from "@nestjs/common";
import type { z } from "zod";
import { OwnerGuard } from "../../common/auth/owner.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { QuizAdminService } from "./quiz-admin.service.js";
import { appIdParam, reviewBody, visibilityBody, type ReviewBody } from "./quiz.dto.js";

const AppId = () => Param("appId", new ZodPipe(appIdParam));

@Controller("admin/quiz")
@UseGuards(OwnerGuard)
export class QuizAdminController {
  constructor(@Inject(QuizAdminService) private readonly quiz: QuizAdminService) {}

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
