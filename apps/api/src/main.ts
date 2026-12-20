import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { ENV, type Env } from "./config/env.js";
import { setupApp } from "./setup-app.js";

const app = setupApp(await NestFactory.create<NestExpressApplication>(AppModule));
await app.listen(app.get<Env>(ENV).PORT, "0.0.0.0");
