import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Patch, Post, Query } from "@nestjs/common";
import type { GameList } from "@npmrungame/db";
import type { z } from "zod";
import { CurrentUser, Public } from "../../common/auth/decorators.js";
import type { AuthUser } from "../../common/auth/firebase-token.service.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { addBody, itemParam, listParam, listsQuery, moveBody, patchBody, type MoveBody } from "./lists.dto.js";
import { ListsService } from "./lists.service.js";

const List = () => Param("list", new ZodPipe(listParam));
const Item = () => Param("itemId", new ZodPipe(itemParam));
const Lists = () => Query("lists", new ZodPipe(listsQuery));

@Controller()
export class ListsController {
  constructor(@Inject(ListsService) private readonly lists: ListsService) {}

  /** Profil ve Keşfet herkese açık; notlar gibi kişisel alanlar gelmez */
  @Public()
  @Get("users/:uid/lists")
  of(@Param("uid") uid: string, @Lists() lists: GameList[]) {
    return this.lists.read(uid, lists, false);
  }

  @Public()
  @Get("users/:uid/lists/counts")
  counts(@Param("uid") uid: string) {
    return this.lists.counts(uid);
  }

  @Get("me/lists")
  @Header("Cache-Control", "private, no-store")
  mine(@CurrentUser() user: AuthUser, @Lists() lists: GameList[]) {
    return this.lists.read(user.uid, lists, true);
  }

  @Post("me/lists/move")
  @HttpCode(200)
  move(@CurrentUser() user: AuthUser, @Body(new ZodPipe(moveBody)) body: MoveBody) {
    return this.lists.move(user.uid, body);
  }

  @Post("me/lists/:list")
  @HttpCode(200)
  add(@CurrentUser() user: AuthUser, @List() list: GameList, @Body(new ZodPipe(addBody)) body: z.infer<typeof addBody>) {
    return this.lists.add(user.uid, { list, ...body });
  }

  @Patch("me/lists/:list/:itemId")
  @HttpCode(204)
  patch(@CurrentUser() user: AuthUser, @List() list: GameList, @Item() itemId: string, @Body(new ZodPipe(patchBody)) body: Record<string, unknown>) {
    return this.lists.patch(user.uid, list, itemId, body);
  }

  @Delete("me/lists/:list/:itemId")
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @List() list: GameList, @Item() itemId: string) {
    return this.lists.remove(user.uid, list, itemId);
  }
}
