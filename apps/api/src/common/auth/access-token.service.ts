import { Inject, Injectable, Logger } from "@nestjs/common";
import { jwtVerify, SignJWT } from "jose";
import { ENV, type Env } from "../../config/env.js";
import { RedisService } from "../../infra/redis/redis.service.js";

export type AuthUser = { uid: string; email: string | null; emailVerified: boolean; sid: string };
export const ACCESS_TTL_SEC = 10 * 60;
const ISSUER = "npmrungame";
const revokedKey = (sid: string) => `auth:revoked:${sid}`;

/** 10 dakikalık oturum jetonu. Çıkış yapılan oturumun jetonu süresi dolmadan da geçmez (Redis'te işaretlenir) */
@Injectable()
export class AccessTokenService {
  private readonly log = new Logger(AccessTokenService.name);
  private readonly key: Uint8Array;

  constructor(
    @Inject(ENV) env: Env,
    @Inject(RedisService) private readonly redis: RedisService
  ) {
    this.key = new TextEncoder().encode(env.AUTH_SECRET);
  }

  async sign(u: AuthUser): Promise<{ accessToken: string; expiresAtMs: number }> {
    const exp = Math.floor(Date.now() / 1000) + ACCESS_TTL_SEC;
    const accessToken = await new SignJWT({ sid: u.sid, email: u.email, ev: u.emailVerified })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(ISSUER)
      .setSubject(u.uid)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(this.key);
    return { accessToken, expiresAtMs: exp * 1000 };
  }

  /** Geçersiz ya da çıkış yapılmış → null */
  async verify(token: string): Promise<AuthUser | null> {
    let p;
    try {
      p = (await jwtVerify(token, this.key, { algorithms: ["HS256"], issuer: ISSUER, requiredClaims: ["sub", "exp", "sid"] })).payload;
    } catch {
      return null;
    }
    const sid = String(p["sid"]);
    try {
      if (await this.redis.client.exists(revokedKey(sid))) return null;
    } catch (e) {
      // Redis kısa süre yoksa site durmasın: jeton en fazla 10 dakika yaşıyor
      this.log.warn(`çıkış listesi okunamadı: ${(e as Error).message}`);
    }
    return { uid: p.sub!, email: typeof p["email"] === "string" ? p["email"] : null, emailVerified: p["ev"] === true, sid };
  }

  async revoke(sids: string[]): Promise<void> {
    if (!sids.length) return;
    const m = this.redis.client.multi();
    for (const sid of sids) m.set(revokedKey(sid), "1", "EX", ACCESS_TTL_SEC + 60);
    await m.exec();
  }
}
