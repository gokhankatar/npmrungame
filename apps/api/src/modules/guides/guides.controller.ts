import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Patch, Post, UseGuards } from "@nestjs/common";
import type { z } from "zod";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { OwnerGuard } from "../../common/auth/owner.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import * as dto from "./guides.dto.js";
import { GuidesService } from "./guides.service.js";

type B<T extends z.ZodType> = z.infer<T>;
const AppId = () => Param("appId", new ZodPipe(dto.appIdParam));
const Key = () => Param("key", new ZodPipe(dto.keyParam));

/** Herkese açık: yayındaki rehberler */
@Controller("guides")
@Public()
export class GuidesController {
  constructor(@Inject(GuidesService) private readonly guides: GuidesService) {}

  @Get()
  @Header("Cache-Control", "public, max-age=60")
  list() {
    return this.guides.published();
  }

  @Get(":slug")
  @Header("Cache-Control", "public, max-age=60")
  one(@Param("slug", new ZodPipe(dto.slugParam)) slug: string) {
    return this.guides.bySlug(slug);
  }
}

/** Site sahibi: üretim, düzeltme, yayın */
@Controller("admin/guides")
@UseGuards(OwnerGuard)
export class GuidesAdminController {
  constructor(@Inject(GuidesService) private readonly guides: GuidesService) {}

  @Get()
  list() {
    return this.guides.list();
  }

  @Get("recent-games")
  recentGames() {
    return this.guides.recentGames();
  }

  @Get("preview/:slug")
  preview(@Param("slug", new ZodPipe(dto.slugParam)) slug: string) {
    return this.guides.bySlug(slug, true);
  }

  @Get(":appId")
  view(@AppId() appId: number) {
    return this.guides.view(appId);
  }

  @Post(":appId") @HttpCode(200)
  start(@AppId() appId: number, @Body(new ZodPipe(dto.startBody)) b: B<typeof dto.startBody>) {
    return this.guides.start({ appId, name: b.name, header: b.header }, b.playlist);
  }

  @Patch(":appId/status")
  status(@AppId() appId: number, @Body(new ZodPipe(dto.statusBody)) b: B<typeof dto.statusBody>) {
    return this.guides.setStatus(appId, b.status);
  }

  @Patch(":appId/playlist")
  playlist(@AppId() appId: number, @Body(new ZodPipe(dto.playlistBody)) b: B<typeof dto.playlistBody>) {
    return this.guides.setPlaylist(appId, b.playlist);
  }

  @Post(":appId/videos/analyze") @HttpCode(200)
  analyze(@AppId() appId: number, @Body(new ZodPipe(dto.analyzeBody)) b: B<typeof dto.analyzeBody>) {
    return this.guides.analyzeVideos(appId, b.videos, b.again, b.direct);
  }

  @Post(":appId/suggestions/:id") @HttpCode(200)
  decide(@AppId() appId: number, @Param("id", new ZodPipe(dto.suggestionParam)) id: string, @Body(new ZodPipe(dto.decideBody)) b: B<typeof dto.decideBody>) {
    return this.guides.decideSuggestion(appId, id, b.accept);
  }

  @Patch(":appId/sections/:key")
  edit(@AppId() appId: number, @Key() key: string, @Body(new ZodPipe(dto.editBody)) b: B<typeof dto.editBody>) {
    return this.guides.editSection(appId, key, b);
  }

  @Post(":appId/sections/:key/regenerate") @HttpCode(200)
  regenerate(@AppId() appId: number, @Key() key: string, @Body(new ZodPipe(dto.regenerateBody)) b: B<typeof dto.regenerateBody>) {
    return this.guides.regenerate(appId, key, b.goal);
  }

  @Delete(":appId/sections/:key")
  removeSection(@AppId() appId: number, @Key() key: string) {
    return this.guides.removeSection(appId, key);
  }

  @Delete(":appId")
  async remove(@AppId() appId: number) {
    await this.guides.remove(appId);
    return { ok: true };
  }
}

/** Zamanlayıcı (site cron'u): günde bir oyun */
@Controller("internal/guides")
@Public()
@UseGuards(InternalGuard)
export class GuidesInternalController {
  constructor(@Inject(GuidesService) private readonly guides: GuidesService) {}

  @Post("round") @HttpCode(200)
  round(@Body(new ZodPipe(dto.roundBody)) b: B<typeof dto.roundBody>) {
    return this.guides.round(b.targets);
  }

  @Get("known")
  async known() {
    return { appIds: await this.guides.known() };
  }
}
