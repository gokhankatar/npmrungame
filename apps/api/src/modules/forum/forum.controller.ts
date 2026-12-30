import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, UseGuards } from "@nestjs/common";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { createBody, editBody, idParam, likeBody, listQuery, moderateBody, removeBody, replyCreateBody, reportBody, viewQuery, type CreateBody, type ListQuery, type ModAction, type Sight, type Target } from "./forum.dto.js";
import { ForumService } from "./forum.service.js";

/** Yalnızca sitenin sunucusu çağırır; uid'yi ve yetkiyi site oturumdan doldurur */
@Controller("internal/forum")
@Public()
@UseGuards(InternalGuard)
export class ForumController {
  constructor(@Inject(ForumService) private readonly forum: ForumService) {}

  @Get()
  list(@Query(new ZodPipe(listQuery)) q: ListQuery) {
    return this.forum.list(q);
  }

  @Get("queue")
  queue() {
    return this.forum.queue();
  }

  @Get("counts")
  counts() {
    return this.forum.counts();
  }

  @Get("kinds")
  kinds() {
    return this.forum.kinds();
  }

  @Get("sitemap")
  sitemap() {
    return this.forum.sitemap();
  }

  @Post("edit")
  @HttpCode(200)
  edit(@Body(new ZodPipe(editBody)) { uid, trusted, title, body, ...t }: Target & { uid: string; trusted: boolean; title?: string | undefined; body: string }) {
    return this.forum.edit(t, uid, { title, body }, trusted);
  }

  @Post("like")
  @HttpCode(200)
  like(@Body(new ZodPipe(likeBody)) { uid, on, ...t }: Target & { uid: string; on: boolean }) {
    return this.forum.like(t, uid, on);
  }

  @Post("report")
  @HttpCode(200)
  report(@Body(new ZodPipe(reportBody)) { uid, reason, ...t }: Target & { uid: string; reason: string }) {
    return this.forum.report(t, uid, reason);
  }

  @Post("remove")
  @HttpCode(204)
  remove(@Body(new ZodPipe(removeBody)) { uid, ...t }: Target & { uid: string }) {
    return this.forum.remove(t, uid);
  }

  @Post("moderate")
  @HttpCode(204)
  moderate(@Body(new ZodPipe(moderateBody)) { action, ...t }: Target & { action: ModAction }) {
    return this.forum.moderate(t, action);
  }

  @Post()
  @HttpCode(200)
  create(@Body(new ZodPipe(createBody)) b: CreateBody) {
    return this.forum.create(b);
  }

  @Get(":id")
  view(@Param("id", new ZodPipe(idParam)) id: number, @Query(new ZodPipe(viewQuery)) { page, uid, mod }: { page: number; uid?: string | undefined; mod?: Sight }) {
    return this.forum.view(id, page, uid ?? null, mod);
  }

  @Post(":id/view")
  @HttpCode(204)
  viewed(@Param("id", new ZodPipe(idParam)) id: number) {
    return this.forum.viewed(id);
  }

  @Post(":id/reply")
  @HttpCode(200)
  reply(@Param("id", new ZodPipe(idParam)) id: number, @Body(new ZodPipe(replyCreateBody)) b: { uid: string; body: string; trusted: boolean }) {
    return this.forum.reply(id, b.uid, b.body, b.trusted);
  }
}
