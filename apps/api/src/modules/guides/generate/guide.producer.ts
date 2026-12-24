import { InjectQueue } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import { Queue } from "bullmq";
import { GUIDE_GENERATE, SECTION_GAP_MS, type GuideJob } from "./guide.queue.js";

/** Hatada kuyruk yeniden denemez (kota harcanır); site sahibi bölümü yeniden ürettirebilir */
const ONCE = { attempts: 1, removeOnComplete: 100, removeOnFail: 100 };

@Injectable()
export class GuideProducer {
  constructor(@InjectQueue(GUIDE_GENERATE) private readonly queue: Queue<GuideJob>) {}

  plan(appId: number) {
    return this.queue.add("plan", { kind: "plan", appId }, { ...ONCE, deduplication: { id: `plan:${appId}` } });
  }

  /** Bölümler aralıklı yazılır */
  async sections(appId: number, keys: string[]) {
    await this.queue.addBulk(keys.map((key, i) => ({ name: "section", data: { kind: "section" as const, appId, key }, opts: { ...ONCE, delay: i * SECTION_GAP_MS } })));
  }

  /** Videolar sırayla izlenir; delay: şu andan kaç ms sonra (günlük sınır yüzünden ertesi güne kalabilir) */
  async videos(appId: number, list: { id: string; delay: number }[]) {
    await this.queue.addBulk(
      list.map(({ id, delay }) => ({ name: "video", data: { kind: "video" as const, appId, id }, opts: { ...ONCE, delay, deduplication: { id: `video:${appId}:${id}` } } }))
    );
  }
}
