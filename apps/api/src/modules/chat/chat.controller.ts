import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { messageId, sendBody, stateBody, uidParam, type SendBody, type StateBody } from "./chat.dto.js";
import { ChatService } from "./chat.service.js";

const Me = () => Param("me", new ZodPipe(uidParam));
const Other = () => Param("other", new ZodPipe(uidParam));

/**
 * Yalnızca sitenin sunucusu çağırır: "bu iki kişi arkadaş mı" denetimi, arkadaşlıklar taşınana kadar orada.
 * Taşınınca bu uçlar /v1/me/chat olarak üyeye açılır.
 */
@Controller("internal/chat/:me")
@Public()
@UseGuards(InternalGuard)
export class ChatController {
  constructor(@Inject(ChatService) private readonly chat: ChatService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Me() me: string) {
    return this.chat.list(me);
  }

  @Get(":other")
  @Header("Cache-Control", "no-store")
  thread(@Me() me: string, @Other() other: string) {
    return this.chat.thread(me, other);
  }

  @Post(":other/messages")
  @HttpCode(200)
  send(@Me() me: string, @Other() other: string, @Body(new ZodPipe(sendBody)) body: SendBody) {
    return this.chat.send(me, other, body);
  }

  @Delete(":other/messages/:id")
  @HttpCode(204)
  remove(@Me() me: string, @Other() other: string, @Param("id", new ZodPipe(messageId)) id: string) {
    return this.chat.remove(me, other, id);
  }

  @Post(":other/state")
  @HttpCode(204)
  state(@Me() me: string, @Other() other: string, @Body(new ZodPipe(stateBody)) { action }: StateBody) {
    return this.chat.state(me, other, action);
  }
}
