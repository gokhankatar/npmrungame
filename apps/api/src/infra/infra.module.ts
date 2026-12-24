import { Global, Module } from "@nestjs/common";
import { AiUsageService } from "./ai/ai-usage.service.js";
import { PrismaService } from "./prisma/prisma.service.js";
import { RedisService } from "./redis/redis.service.js";

@Global()
@Module({ providers: [PrismaService, RedisService, AiUsageService], exports: [PrismaService, RedisService, AiUsageService] })
export class InfraModule {}
