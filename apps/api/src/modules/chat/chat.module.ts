import { Module } from "@nestjs/common";
import { LiveModule } from "../live/live.module.js";
import { ChatController } from "./chat.controller.js";
import { ChatService } from "./chat.service.js";

@Module({ imports: [LiveModule], controllers: [ChatController], providers: [ChatService] })
export class ChatModule {}
