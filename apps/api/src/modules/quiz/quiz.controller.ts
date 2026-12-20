import { Body, Controller, Get, Header, HttpCode, Inject, Post } from "@nestjs/common";
import type { z } from "zod";
import { CurrentUser, Public } from "../../common/auth/decorators.js";
import type { AuthUser } from "../../common/auth/firebase-token.service.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { answerBody, nextBody, startBody, type AnswerBody } from "./quiz.dto.js";
import { QuizService } from "./quiz.service.js";

@Controller("quiz")
export class QuizController {
  constructor(@Inject(QuizService) private readonly quiz: QuizService) {}

  @Public()
  @Get("playable")
  @Header("Cache-Control", "public, max-age=60")
  playable() {
    return this.quiz.playable();
  }

  @Get("me")
  @Header("Cache-Control", "private, no-store")
  me(@CurrentUser() user: AuthUser) {
    return this.quiz.me(user.uid);
  }

  @Post("start")
  @HttpCode(200)
  start(@CurrentUser() user: AuthUser, @Body(new ZodPipe(startBody)) body: z.infer<typeof startBody>) {
    return this.quiz.start(user.uid, body.appId, body.level);
  }

  @Post("next")
  @HttpCode(200)
  next(@CurrentUser() user: AuthUser, @Body(new ZodPipe(nextBody)) body: z.infer<typeof nextBody>) {
    return this.quiz.next(user.uid, body.attemptId);
  }

  @Post("answer")
  @HttpCode(200)
  answer(@CurrentUser() user: AuthUser, @Body(new ZodPipe(answerBody)) body: AnswerBody) {
    return this.quiz.answer(user.uid, body);
  }
}
