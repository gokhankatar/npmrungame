import { ForbiddenException, Inject, Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { ENV, type Env } from "../../config/env.js";
import type { AuthUser } from "./firebase-token.service.js";

/** Yalnızca site sahibi. Giriş kontrolü AuthGuard'da yapılmıştır. */
@Injectable()
export class OwnerGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(ctx: ExecutionContext): boolean {
    const uid = ctx.switchToHttp().getRequest<{ user?: AuthUser }>().user?.uid;
    if (!this.env.OWNER_UID || uid !== this.env.OWNER_UID) throw new ForbiddenException("forbidden");
    return true;
  }
}
