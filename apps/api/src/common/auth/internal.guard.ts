import { createHash, timingSafeEqual } from "node:crypto";
import { ForbiddenException, Inject, Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { ENV, type Env } from "../../config/env.js";

const hash = (s: string) => createHash("sha256").update(s).digest();

/** İstek sitenin sunucusundan mı geliyor (x-internal-key) */
export function fromSite(ctx: ExecutionContext, env: Env): boolean {
  const sent = ctx.switchToHttp().getRequest<{ headers: Record<string, unknown> }>().headers["x-internal-key"];
  return !!env.INTERNAL_API_KEY && typeof sent === "string" && timingSafeEqual(hash(sent), hash(env.INTERNAL_API_KEY));
}

/** Yalnızca sitenin sunucusu çağırabilir; kullanıcı oturumu taşımayan uçlar için (@Public ile birlikte) */
@Injectable()
export class InternalGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (!fromSite(ctx, this.env)) throw new ForbiddenException("forbidden");
    return true;
  }
}
