import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import type { GameList } from "@npmrungame/db";
import type { z } from "zod";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { internalAddBody, itemParam, listParam, listsQuery, patchBody } from "./lists.dto.js";
import { ListsService } from "./lists.service.js";

/** Sitenin henüz taşınmamış görevleri (otomatik oyun takibi, "Ne oynasam") ve yönetim ekranları için; yetkiyi site denetler. Dışarıya kapalı */
@Controller("internal/lists")
@Public()
@UseGuards(InternalGuard)
export class ListsInternalController {
  constructor(@Inject(ListsService) private readonly lists: ListsService) {}

  /** Bir listedeki tüm oyuncuların oyunları (site cron'u: Radar fiyat alarmı) */
  @Get("all/:list")
  all(@Param("list", new ZodPipe(listParam)) list: GameList) {
    return this.lists.allOf(list);
  }

  @Get(":uid")
  read(@Param("uid") uid: string, @Query("lists", new ZodPipe(listsQuery)) lists: GameList[]) {
    return this.lists.read(uid, lists, true);
  }

  @Post(":uid/:list")
  @HttpCode(200)
  add(@Param("uid") uid: string, @Param("list", new ZodPipe(listParam)) list: GameList, @Body(new ZodPipe(internalAddBody)) { at, ...body }: z.infer<typeof internalAddBody>) {
    return this.lists.add(uid, { list, ...body }, at);
  }

  @Patch(":uid/:list/:itemId")
  @HttpCode(204)
  patch(
    @Param("uid") uid: string,
    @Param("list", new ZodPipe(listParam)) list: GameList,
    @Param("itemId", new ZodPipe(itemParam)) itemId: string,
    @Body(new ZodPipe(patchBody)) body: Record<string, unknown>,
  ) {
    return this.lists.patch(uid, list, itemId, body);
  }

  @Delete(":uid/:list/:itemId")
  @HttpCode(204)
  remove(@Param("uid") uid: string, @Param("list", new ZodPipe(listParam)) list: GameList, @Param("itemId", new ZodPipe(itemParam)) itemId: string) {
    return this.lists.remove(uid, list, itemId);
  }

  /** Hesap silinirken */
  @Delete(":uid")
  @HttpCode(204)
  clear(@Param("uid") uid: string) {
    return this.lists.clear(uid);
  }
}
