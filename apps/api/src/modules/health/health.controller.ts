import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { Public } from "../../common/auth/decorators.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { RedisService } from "../../infra/redis/redis.service.js";

@Public()
@SkipThrottle()
@Controller("health")
export class HealthController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService
  ) {}

  /** Süreç ayakta mı (konteyner kontrolü) */
  @Get()
  live() {
    return { ok: true };
  }

  /** Veritabanı ve Redis'e ulaşabiliyor mu */
  @Get("ready")
  async ready() {
    const [db, redis] = await Promise.allSettled([this.prisma.$queryRaw`SELECT 1`, this.redis.client.ping()]);
    const result = { db: db.status === "fulfilled", redis: redis.status === "fulfilled" };
    if (!result.db || !result.redis) throw new ServiceUnavailableException("not_ready");
    return { ok: true, ...result };
  }
}
