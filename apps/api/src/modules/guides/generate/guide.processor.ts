import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject } from "@nestjs/common";
import type { Job } from "bullmq";
import { GUIDE_GENERATE, type GuideJob } from "./guide.queue.js";
import { GuideGenerateService } from "./guide-generate.service.js";

/** Tek tek: aynı anda iki yapay zekâ isteği gitmez. Plan birkaç düzine wiki isteği, video izlemek birkaç dakika sürdüğü için kilit uzun */
@Processor(GUIDE_GENERATE, { concurrency: 1, lockDuration: 8 * 60_000 })
export class GuideProcessor extends WorkerHost {
  constructor(@Inject(GuideGenerateService) private readonly service: GuideGenerateService) {
    super();
  }

  process(job: Job<GuideJob>) {
    const d = job.data;
    if (d.kind === "plan") return this.service.plan(d.appId);
    if (d.kind === "video") return this.service.video(d.appId, d.id);
    return this.service.section(d.appId, d.key);
  }
}
