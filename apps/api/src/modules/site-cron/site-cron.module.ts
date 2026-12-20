import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { SITE_CRON, SiteCronProcessor } from "./site-cron.processor.js";

/** Yalnızca worker'da */
@Module({ imports: [BullModule.registerQueue({ name: SITE_CRON })], providers: [SiteCronProcessor] })
export class SiteCronModule {}
