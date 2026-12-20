import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject } from "@nestjs/common";
import type { Job } from "bullmq";
import { QUIZ_GENERATE, type QuizGenerateJob } from "./quiz-generate.queue.js";
import { QuizGenerateService } from "./quiz-generate.service.js";

/** Tek tek çalışır: aynı anda iki üretim ücretsiz kotayı zorlar */
@Processor(QUIZ_GENERATE, { concurrency: 1 })
export class QuizGenerateProcessor extends WorkerHost {
  constructor(@Inject(QuizGenerateService) private readonly service: QuizGenerateService) {
    super();
  }

  process(job: Job<QuizGenerateJob>) {
    return this.service.run(job.data);
  }
}
