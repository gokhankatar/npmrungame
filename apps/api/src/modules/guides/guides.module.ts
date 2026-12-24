import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { DocsService } from "../docs/docs.service.js";
import { LiveService } from "../live/live.service.js";
import { GuideProducer } from "./generate/guide.producer.js";
import { GuideProcessor } from "./generate/guide.processor.js";
import { GUIDE_GENERATE } from "./generate/guide.queue.js";
import { GuideGenerateService } from "./generate/guide-generate.service.js";
import { GuidesAdminController, GuidesController, GuidesInternalController } from "./guides.controller.js";
import { GuidesService } from "./guides.service.js";
import { GuidesStore } from "./guides.store.js";

@Module({
  imports: [BullModule.registerQueue({ name: GUIDE_GENERATE })],
  controllers: [GuidesController, GuidesAdminController, GuidesInternalController],
  providers: [GuidesService, GuidesStore, GuideProducer],
})
export class GuidesModule {}

/** Yalnızca worker'da: rehber üretimi. Bildirim için belge yazar (canlı haber Redis üzerinden) */
@Module({
  imports: [BullModule.registerQueue({ name: GUIDE_GENERATE })],
  providers: [GuideGenerateService, GuideProcessor, GuidesStore, GuideProducer, DocsService, LiveService],
})
export class GuidesWorkerModule {}
