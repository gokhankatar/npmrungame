import type { NestExpressApplication } from "@nestjs/platform-express";
import helmet from "helmet";

/** main.ts ve testler aynı ayarı kullanır. */
export function setupApp(app: NestExpressApplication) {
  app.setGlobalPrefix("v1");
  // Ziyaretçi IP'si yalnızca önümüzdeki tek vekilden (Caddy) okunur
  app.set("trust proxy", 1);
  app.use(helmet());
  app.enableShutdownHooks();
  return app;
}
