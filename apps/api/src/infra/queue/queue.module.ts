import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ENV, type Env } from "../../config/env.js";

/** Kuyruk bağlantısı. Kuyruklar kendi modülünde `BullModule.registerQueue` ile açılır. */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        connection: { url: env.REDIS_URL, maxRetriesPerRequest: null },
        prefix: "npmrungame",
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: "exponential", delay: 5_000 },
          removeOnComplete: { age: 86_400, count: 1_000 },
          removeOnFail: { age: 7 * 86_400 },
        },
      }),
    }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
