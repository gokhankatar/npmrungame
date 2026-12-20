import { Module } from "@nestjs/common";
import { LiveModule } from "../live/live.module.js";
import { DocsController } from "./docs.controller.js";
import { DocsService } from "./docs.service.js";

@Module({ imports: [LiveModule], controllers: [DocsController], providers: [DocsService], exports: [DocsService] })
export class DocsModule {}
