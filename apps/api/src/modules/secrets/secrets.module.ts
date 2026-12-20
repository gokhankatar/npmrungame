import { Module } from "@nestjs/common";
import { AuthApiModule } from "../auth/auth-api.module.js";
import { SecretsController } from "./secrets.controller.js";
import { SecretsService } from "./secrets.service.js";

@Module({ imports: [AuthApiModule], controllers: [SecretsController], providers: [SecretsService], exports: [SecretsService] })
export class SecretsModule {}
