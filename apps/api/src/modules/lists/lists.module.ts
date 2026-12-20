import { Module } from "@nestjs/common";
import { ListsController } from "./lists.controller.js";
import { ListsInternalController } from "./lists-internal.controller.js";
import { ListsService } from "./lists.service.js";

@Module({ controllers: [ListsController, ListsInternalController], providers: [ListsService], exports: [ListsService] })
export class ListsModule {}
