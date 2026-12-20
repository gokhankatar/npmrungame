import { Body, Controller, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import type { DocQuery, DocWrite } from "@npmrungame/shared/docs";
import type { z } from "zod";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { commitBody, getBody, listBody } from "./docs.dto.js";
import { checkClientWrites, DocsService } from "./docs.service.js";

/** Yalnızca sitenin sunucusu çağırır; "as" kimin adına olduğunu söyler, site oturumdan doldurur */
@Controller("internal/docs")
@Public()
@UseGuards(InternalGuard)
export class DocsController {
  constructor(@Inject(DocsService) private readonly docs: DocsService) {}

  @Post("get")
  @HttpCode(200)
  get(@Body(new ZodPipe(getBody)) { as, paths }: z.infer<typeof getBody>) {
    return this.docs.get(as, paths);
  }

  @Post("list")
  @HttpCode(200)
  list(@Body(new ZodPipe(listBody)) { as, ...q }: z.infer<typeof listBody>) {
    return this.docs.list(as, q as DocQuery);
  }

  @Post("count")
  @HttpCode(200)
  async count(@Body(new ZodPipe(listBody)) { as, ...q }: z.infer<typeof listBody>) {
    return { count: await this.docs.count(as, q as DocQuery) };
  }

  @Post("commit")
  @HttpCode(200)
  async commit(@Body(new ZodPipe(commitBody)) { as, writes }: z.infer<typeof commitBody>) {
    if (!("server" in as)) checkClientWrites(writes as DocWrite[]);
    await this.docs.commit(as, writes as DocWrite[]);
    return { ok: true };
  }
}
