import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AuthGuard } from "./common/auth/auth.guard.js";
import { FIREBASE_KEYS, firebaseKeys, FirebaseTokenService } from "./common/auth/firebase-token.service.js";
import { fromSite } from "./common/auth/internal.guard.js";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter.js";
import { ConfigModule } from "./config/config.module.js";
import { ENV, type Env } from "./config/env.js";
import { InfraModule } from "./infra/infra.module.js";
import { QueueModule } from "./infra/queue/queue.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { ListsModule } from "./modules/lists/lists.module.js";
import { QuizModule } from "./modules/quiz/quiz.module.js";
import { SecretsModule } from "./modules/secrets/secrets.module.js";
import { UsersModule } from "./modules/users/users.module.js";

@Module({
  imports: [
    ConfigModule,
    InfraModule,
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
    UsersModule,
    QuizModule,
    ListsModule,
    SecretsModule,
  ],
  providers: [
    FirebaseTokenService,
    { provide: FIREBASE_KEYS, useFactory: firebaseKeys },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Sıra önemli: önce istek sınırı, sonra giriş kontrolü
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
