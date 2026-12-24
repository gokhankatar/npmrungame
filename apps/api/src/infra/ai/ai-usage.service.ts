import { Inject, Injectable, Logger } from "@nestjs/common";
import { AI_USAGE_KEEP_DAYS, AI_USAGE_LAST, aiDay, aiDays, aiUsageIncrements, aiUsageKey, type AiLastError, type AiUsageEvent } from "@npmrungame/shared/aiUsage";
import { RedisService } from "../redis/redis.service.js";

/** Gemini çağrılarını günlük sayar (bkz. packages/shared/src/aiUsage.ts). Sayaç hatası işi durdurmaz. */
@Injectable()
export class AiUsageService {
  private readonly log = new Logger(AiUsageService.name);

  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  record(e: AiUsageEvent) {
    const now = Date.now();
    const key = aiUsageKey(aiDay(now));
    const m = this.redis.client.multi();
    for (const [f, v] of aiUsageIncrements(e, now)) m.hincrby(key, f, v);
    m.expire(key, AI_USAGE_KEEP_DAYS * 86_400);
    if (!e.ok) m.set(AI_USAGE_LAST, JSON.stringify({ code: e.code || "unknown", model: e.model, kind: e.kind, atMs: now } satisfies AiLastError), "EX", AI_USAGE_KEEP_DAYS * 86_400);
    m.exec().catch((err: Error) => this.log.warn(`sayaç yazılamadı: ${err.message}`));
  }

  /** Son günlerin ham hash'leri (site kendi sayacıyla toplar) */
  async days(n: number) {
    const days = aiDays(Math.min(Math.max(n, 1), AI_USAGE_KEEP_DAYS));
    const p = this.redis.client.pipeline();
    for (const d of days) p.hgetall(aiUsageKey(d));
    p.get(AI_USAGE_LAST);
    const res = (await p.exec()) || [];
    const last = res.at(-1)?.[1] as string | null;
    return {
      days: days.map((day, i) => ({ day, hash: (res[i]?.[1] as Record<string, string>) || {} })),
      last: last ? (JSON.parse(last) as AiLastError) : null,
    };
  }
}
