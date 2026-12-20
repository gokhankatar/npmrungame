import { Module } from "@nestjs/common";
import { QuizAdminController } from "./quiz-admin.controller.js";
import { QuizAdminService } from "./quiz-admin.service.js";
import { QuizController } from "./quiz.controller.js";
import { QuizService } from "./quiz.service.js";

@Module({ controllers: [QuizController, QuizAdminController], providers: [QuizService, QuizAdminService], exports: [QuizService] })
export class QuizModule {}
