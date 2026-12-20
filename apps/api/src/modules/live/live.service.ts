import { Inject, Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { RedisService } from "../../infra/redis/redis.service.js";

export type LiveEvent = { type: string } & Record<string, unknown>;
type Handler = (uids: string[], event: LiveEvent) => void;
const CHANNEL = "live";
/** Alıcı yerine: bağlı herkes */
export const EVERYONE = "*";

/**
 * Üyeye canlı haber yollar. Redis üzerinden: birden fazla api kopyası ya da worker da aynı yoldan gönderebilir.
 * Haber yalnızca hızlandırır, asıl veri veritabanındadır: kaçırılan haber sayfa yeniden bağlanınca tamamlanır.
 */
@Injectable()
export class LiveService implements OnModuleDestroy {
  private readonly log = new Logger(LiveService.name);
  private sub: RedisService["client"] | null = null;

  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  async publish(uids: string[], event: LiveEvent): Promise<void> {
    try {
      await this.redis.client.publish(CHANNEL, JSON.stringify({ uids, event }));
    } catch (e) {
      this.log.warn(`haber gönderilemedi: ${(e as Error).message}`);
    }
  }

  listen(handler: Handler): void {
    // Dinleyen bağlantı başka komut çalıştıramaz; kopunca kendisi yeniden abone olur
    this.sub = this.redis.client.duplicate({ maxRetriesPerRequest: null, commandTimeout: undefined });
    this.sub.on("error", (e) => this.log.warn(e.message));
    this.sub.on("message", (_c, raw) => {
      const { uids, event } = JSON.parse(raw) as { uids: string[]; event: LiveEvent };
      handler(uids, event);
    });
    this.sub.subscribe(CHANNEL).catch((e: Error) => this.log.warn(`dinlenemiyor: ${e.message}`));
  }

  onModuleDestroy() {
    this.sub?.disconnect();
  }
}
