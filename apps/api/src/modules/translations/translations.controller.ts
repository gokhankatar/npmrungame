import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, UseGuards } from "@nestjs/common";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { decideBody, importBody, openBody, patchBody, publishBody, slugParam, uidParam, usageBody, type ImportBody } from "./translations.dto.js";
import { TranslationsService } from "./translations.service.js";

const Slug = () => Param("slug", new ZodPipe(slugParam));

/** Yalnızca sitenin sunucusu çağırır; uid'yi site oturumdan doldurur */
@Controller("internal/translations")
@Public()
@UseGuards(InternalGuard)
export class TranslationsController {
  constructor(@Inject(TranslationsService) private readonly tr: TranslationsService) {}

  @Get()
  games(@Query("uid") uid?: string, @Query("all") all?: string) {
    return this.tr.games(uid || null, all === "1");
  }

  @Get("overview")
  overview() {
    return this.tr.overview();
  }

  @Post(":slug/request")
  @HttpCode(200)
  request(@Slug() slug: string, @Body(new ZodPipe(openBody)) { uid }: { uid: string }) {
    return this.tr.request(slug, uid);
  }

  @Post(":slug/decide")
  @HttpCode(200)
  decide(@Slug() slug: string, @Body(new ZodPipe(decideBody)) { uid, approve }: { uid: string; approve: boolean }) {
    return this.tr.decide(slug, uid, approve);
  }

  @Post(":slug/open")
  @HttpCode(200)
  open(@Slug() slug: string, @Body(new ZodPipe(openBody)) { uid }: { uid: string }) {
    return this.tr.open(slug, uid);
  }

  @Get(":slug/pack/:uid")
  pack(@Slug() slug: string, @Param("uid", new ZodPipe(uidParam)) uid: string) {
    return this.tr.pack(slug, uid);
  }

  @Get(":slug/patch/:uid")
  patch(@Slug() slug: string, @Param("uid", new ZodPipe(uidParam)) uid: string) {
    return this.tr.patch(slug, uid);
  }

  @Post(":slug/patch")
  @HttpCode(200)
  setPatch(@Slug() slug: string, @Body(new ZodPipe(patchBody)) { fileName, data }: { fileName: string; data: string }) {
    return this.tr.setPatch(slug, fileName, Buffer.from(data, "base64"));
  }

  @Post(":slug/usage")
  @HttpCode(204)
  usage(@Slug() slug: string, @Body(new ZodPipe(usageBody)) { uid, minutes }: { uid: string; minutes: number }) {
    return this.tr.usage(slug, uid, minutes);
  }

  @Post(":slug/import")
  @HttpCode(200)
  import(@Slug() slug: string, @Body(new ZodPipe(importBody)) body: ImportBody) {
    return this.tr.import(slug, body);
  }

  @Post(":slug/publish")
  @HttpCode(204)
  publish(@Slug() slug: string, @Body(new ZodPipe(publishBody)) { published }: { published: boolean }) {
    return this.tr.publish(slug, published);
  }
}
