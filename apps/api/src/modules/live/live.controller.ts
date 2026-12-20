import { Body, Controller, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { EVERYONE, LiveService } from "./live.service.js";

/** Herkese giden haber içerik taşımaz: sayfa kendi iznince yeniden okur */
const changedBody = z.object({ type: z.enum(["live.now"], "bad_request") }, "bad_request");

/** Yalnızca sitenin sunucusu çağırır */
@Controller("internal/live")
@Public()
@UseGuards(InternalGuard)
export class LiveController {
  constructor(@Inject(LiveService) private readonly live: LiveService) {}

  @Post("changed")
  @HttpCode(204)
  async changed(@Body(new ZodPipe(changedBody)) { type }: z.infer<typeof changedBody>) {
    await this.live.publish([EVERYONE], { type });
  }
}
