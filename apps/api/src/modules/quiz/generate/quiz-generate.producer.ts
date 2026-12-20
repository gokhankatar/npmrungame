import { InjectQueue } from "@nestjs/bullmq";
import { Inject, Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { Queue, QueueEvents } from "bullmq";
import { ENV, type Env } from "../../../config/env.js";
import { QUIZ_GENERATE, type QuizGenerateJob, type QuizGenerateResult } from "./quiz-generate.queue.js";
import type { QuizTarget } from "./quiz-sources.js";

const WAIT_MS = 75_000;
/** Hatada kuyruk yeniden denemez: kota harcanır, 6 saatte bir gelen tur zaten dener */
const ONCE = { attempts: 1 };

@Injectable()
export class QuizGenerateProducer implements OnModuleDestroy {
  private readonly log = new Logger(QuizGenerateProducer.name);
  private events: QueueEvents | undefined;

  constructor(
    @InjectQueue(QUIZ_GENERATE) private readonly queue: Queue<QuizGenerateJob, QuizGenerateResult>,
    @Inject(ENV) private readonly env: Env
  ) {}

  /** Zamanlanmış tur. Önceki tur hâlâ sıradaysa yenisi eklenmez */
  async enqueueRound(targets: QuizTarget[]) {
    await this.queue.add("round", { targets }, { ...ONCE, deduplication: { id: "round" } });
  }

  /** Site sahibi bekliyor: iş bitene kadar durur */
  async generateNow(only: QuizTarget): Promise<QuizGenerateResult> {
    if (!this.env.GEMINI_API_KEY) return { ok: false, skipped: "not_configured" };
    this.events ??= this.listen();
    await this.events.waitUntilReady();
    const job = await this.queue.add("only", { only }, ONCE);
    try {
      return await job.waitUntilFinished(this.events, WAIT_MS);
    } catch (e) {
      this.log.error(`${only.appId}: ${(e as Error).message}`);
      return { ok: false, game: only.name, error: "generate_failed" };
    }
  }

  async onModuleDestroy() {
    await this.events?.close();
  }

  private listen() {
    const events = new QueueEvents(QUIZ_GENERATE, { connection: { url: this.env.REDIS_URL, maxRetriesPerRequest: null }, prefix: this.queue.opts.prefix! });
    events.on("error", (e) => this.log.warn(e.message));
    return events;
  }
}
