import { Controller, Get, Inject, Query, UseGuards } from "@nestjs/common";
import { OwnerGuard } from "../../common/auth/owner.guard.js";
import { ENV, type Env } from "../../config/env.js";
import { AiUsageService } from "../../infra/ai/ai-usage.service.js";

/** Site sahibi: api ve worker'ın Gemini kullanımı */
@Controller("admin/ai-usage")
@UseGuards(OwnerGuard)
export class AiUsageController {
  constructor(
    @Inject(AiUsageService) private readonly usage: AiUsageService,
    @Inject(ENV) private readonly env: Env
  ) {}

  @Get()
  async get(@Query("days") days?: string) {
    return { configured: !!this.env.GEMINI_API_KEY, ...(await this.usage.days(Number(days) || 30)) };
  }
}
