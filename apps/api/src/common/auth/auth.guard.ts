import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { IS_PUBLIC } from "./decorators.js";
import { FirebaseTokenService, type AuthUser } from "./firebase-token.service.js";

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly log = new Logger(AuthGuard.name);

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(FirebaseTokenService) private readonly tokens: FirebaseTokenService
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? "")?.[1];
    if (!token) throw new UnauthorizedException("unauthorized");
    let user: AuthUser | null;
    try {
      user = await this.tokens.verify(token);
    } catch (e) {
      this.log.error(`jeton anahtarları alınamadı: ${(e as Error).message}`);
      throw new ServiceUnavailableException("auth_unavailable");
    }
    if (!user) throw new UnauthorizedException("unauthorized");
    req.user = user;
    return true;
  }
}
