import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AuthGuard } from "./common/auth/auth.guard.js";
import { FIREBASE_KEYS, firebaseKeys, FirebaseTokenService } from "./common/auth/firebase-token.service.js";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter.js";
import { ConfigModule } from "./config/config.module.js";
import { InfraModule } from "./infra/infra.module.js";
import { QueueModule } from "./infra/queue/queue.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { QuizModule } from "./modules/quiz/quiz.module.js";
import { UsersModule } from "./modules/users/users.module.js";

@Module({
  imports: [
    ConfigModule,
    InfraModule,
    QueueModule,
    // Sayaç bellekte: birden fazla api kopyası açılırsa Redis'e taşınmalı
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    HealthModule,
    UsersModule,
    QuizModule,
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
