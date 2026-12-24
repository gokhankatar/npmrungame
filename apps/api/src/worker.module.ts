import { Module } from "@nestjs/common";
import { ConfigModule } from "./config/config.module.js";
import { InfraModule } from "./infra/infra.module.js";
import { QueueModule } from "./infra/queue/queue.module.js";
import { GuidesWorkerModule } from "./modules/guides/guides.module.js";
import { QuizWorkerModule } from "./modules/quiz/quiz.module.js";
import { SiteCronModule } from "./modules/site-cron/site-cron.module.js";

/** Arka plan işleri. İşleyen (processor) modüller buraya eklenir; HTTP açmaz. */
@Module({ imports: [ConfigModule, InfraModule, QueueModule, QuizWorkerModule, GuidesWorkerModule, SiteCronModule] })
export class WorkerModule {}
