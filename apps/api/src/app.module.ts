import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AuthGuard } from "./common/auth/auth.guard.js";
import { AuthModule } from "./common/auth/auth.module.js";
import { fromSite } from "./common/auth/internal.guard.js";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter.js";
import { ConfigModule } from "./config/config.module.js";
import { ENV, type Env } from "./config/env.js";
import { InfraModule } from "./infra/infra.module.js";
import { QueueModule } from "./infra/queue/queue.module.js";
import { AiUsageModule } from "./modules/ai-usage/ai-usage.module.js";
import { AuthApiModule } from "./modules/auth/auth-api.module.js";
import { ChatModule } from "./modules/chat/chat.module.js";
import { DocsModule } from "./modules/docs/docs.module.js";
import { ForumModule } from "./modules/forum/forum.module.js";
import { GuidesModule } from "./modules/guides/guides.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { ListsModule } from "./modules/lists/lists.module.js";
import { QuizModule } from "./modules/quiz/quiz.module.js";
import { SecretsModule } from "./modules/secrets/secrets.module.js";
import { TranslationsModule } from "./modules/translations/translations.module.js";
import { UsersModule } from "./modules/users/users.module.js";

@Module({
  imports: [
    ConfigModule,
    InfraModule,
    AuthModule,
    QueueModule,
    // Sayaç bellekte: birden fazla api kopyası açılırsa Redis'e taşınmalı
    ThrottlerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        throttlers: [{ ttl: 60_000, limit: 120 }],
        // Site bütün oyuncular adına tek adresten gelir; onu IP ile sınırlamak herkesi keserdi
        skipIf: (ctx) => fromSite(ctx, env),
      }),
    }),
    HealthModule,
    AiUsageModule,
    AuthApiModule,
    UsersModule,
    QuizModule,
    GuidesModule,
    ListsModule,
    SecretsModule,
    ChatModule,
    DocsModule,
    TranslationsModule,
    ForumModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Sıra önemli: önce istek sınırı, sonra giriş kontrolü
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
