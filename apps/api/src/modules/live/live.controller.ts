import { Body, Controller, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { EVERYONE, LiveService } from "./live.service.js";

/** Herkese giden haber içerik taşımaz: sayfa kendi iznince yeniden okur */
const changedBody = z.object({ type: z.enum(["live.now"], "bad_request") }, "bad_request");

/** Belirli üyelere haber: yalnızca hangi kaydın değiştiği (sayfa ayrıntıyı kendi izniyle okur) */
export const sendBody = z.object(
  {
    uids: z.array(z.string().regex(/^[\w-]{1,128}$/), "bad_request").min(1, "bad_request").max(10, "bad_request"),
    type: z.enum(["pixel.duel"], "bad_request"),
    id: z.string().regex(/^[\w-]{1,64}$/, "bad_request"),
  },
  "bad_request"
);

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

  @Post("send")
  @HttpCode(204)
  async send(@Body(new ZodPipe(sendBody)) { uids, type, id }: z.infer<typeof sendBody>) {
    await this.live.publish([...new Set(uids)], { type, id });
  }
}
