import { Inject, Injectable } from "@nestjs/common";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { ENV, type Env } from "../../config/env.js";

type FirebaseUser = { uid: string; email: string | null; emailVerified: boolean };
export const FIREBASE_KEYS = Symbol("FIREBASE_KEYS");

export const firebaseKeys = () =>
  createRemoteJWKSet(
    new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
  );

/**
 * Geçiş köprüsü: eski sistemde giriş yapmış tarayıcı, Firebase jetonunu bir kez bizim oturumumuza çevirir.
 * Geçişten birkaç hafta sonra silinecek.
 */
@Injectable()
export class LegacyFirebaseService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(FIREBASE_KEYS) private readonly keys: JWTVerifyGetKey
  ) {}

  /** Geçersiz jeton → null. Anahtarlara ulaşılamazsa hata fırlatır (401 değil 503 olsun). */
  async verify(token: string): Promise<FirebaseUser | null> {
    const project = this.env.FIREBASE_PROJECT_ID;
    try {
      const { payload } = await jwtVerify(token, this.keys, {
        algorithms: ["RS256"],
        issuer: `https://securetoken.google.com/${project}`,
        audience: project,
        requiredClaims: ["sub", "exp", "iat", "auth_time"],
      });
      if (!payload.sub || payload.sub.length > 128) return null;
      if (Number(payload["auth_time"]) > Date.now() / 1000 + 5) return null;
      return {
        uid: payload.sub,
        email: typeof payload["email"] === "string" ? payload["email"] : null,
        emailVerified: payload["email_verified"] === true,
      };
    } catch (e) {
      const code = String((e as { code?: unknown }).code ?? "");
      if (/^ERR_(JWT|JWS|JOSE_ALG|JWKS_NO_MATCHING_KEY)/.test(code)) return null;
      throw e;
    }
  }
}
