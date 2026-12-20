import { Module } from "@nestjs/common";
import { LiveGateway } from "./live.gateway.js";
import { LiveService } from "./live.service.js";

/** Açık sayfalara anlık haber (WebSocket). Yalnızca api'de; modüller LiveService.publish kullanır */
@Module({ providers: [LiveService, LiveGateway], exports: [LiveService, LiveGateway] })
export class LiveModule {}
