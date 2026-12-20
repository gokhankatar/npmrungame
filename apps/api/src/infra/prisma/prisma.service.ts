import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaClient, prismaOptions } from "@npmrungame/db";
import { ENV, type Env } from "../../config/env.js";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(ENV) env: Env) {
    super(prismaOptions(env.DATABASE_URL));
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
