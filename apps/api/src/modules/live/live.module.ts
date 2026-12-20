import { Module } from "@nestjs/common";
import { LiveController } from "./live.controller.js";
import { LiveGateway } from "./live.gateway.js";
import { LiveService } from "./live.service.js";

/** Açık sayfalara anlık haber (WebSocket). Yalnızca api'de; modüller LiveService.publish kullanır */
@Module({ controllers: [LiveController], providers: [LiveService, LiveGateway], exports: [LiveService, LiveGateway] })
export class LiveModule {}
