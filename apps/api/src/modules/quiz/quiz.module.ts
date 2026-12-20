import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { QuizGenerateProcessor } from "./generate/quiz-generate.processor.js";
import { QuizGenerateProducer } from "./generate/quiz-generate.producer.js";
import { QUIZ_GENERATE } from "./generate/quiz-generate.queue.js";
import { QuizGenerateService } from "./generate/quiz-generate.service.js";
import { QuizAdminController } from "./quiz-admin.controller.js";
import { QuizAdminService } from "./quiz-admin.service.js";
import { QuizInternalController } from "./quiz-internal.controller.js";
import { QuizController } from "./quiz.controller.js";
import { QuizService } from "./quiz.service.js";

@Module({
  imports: [BullModule.registerQueue({ name: QUIZ_GENERATE })],
  controllers: [QuizController, QuizAdminController, QuizInternalController],
  providers: [QuizService, QuizAdminService, QuizGenerateProducer],
  exports: [QuizService],
})
export class QuizModule {}

/** Yalnızca worker'da: soru üretimi */
@Module({
  imports: [BullModule.registerQueue({ name: QUIZ_GENERATE })],
  providers: [QuizGenerateService, QuizGenerateProcessor],
})
export class QuizWorkerModule {}
