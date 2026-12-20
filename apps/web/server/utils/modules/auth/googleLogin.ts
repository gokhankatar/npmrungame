/** "Google ile giriş": tarayıcı Google'a gidip döner, hesabı Google'dan sunucu alır (OAuth kod akışı + PKCE) */
import { createHash, randomBytes } from "node:crypto";

const env = (name: string) => String(process.env[`GOOGLE_OAUTH_${name}`] || process.env[`YOUTUBE_OAUTH_${name}`] || "").trim();
const random = () => randomBytes(32).toString("base64url");
const CALLBACK = "/api/auth/google/callback";

export type GoogleTrip = { state: string; nonce: string; verifier: string; next: string };
export type GoogleProfile = { googleId: string; email: string; emailVerified: boolean; name: string | null; picture: string | null };

export function googleTrip(origin: string, next: string): { trip: GoogleTrip; url: string } | null {
  const id = env("CLIENT_ID");
  if (!id || !env("CLIENT_SECRET")) return null;
  const trip = { state: random(), nonce: random(), verifier: random(), next };
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: id,
    redirect_uri: origin + CALLBACK,
    response_type: "code",
    scope: "openid email profile",
    state: trip.state,
    nonce: trip.nonce,
    code_challenge: createHash("sha256").update(trip.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  })}`;
  return { trip, url };
}

/** Kimlik belgesi doğrudan Google'dan TLS ile gelir; yine de bize ve bu girişe ait olduğu denetlenir */
export async function googleProfile(origin: string, code: string, trip: GoogleTrip): Promise<GoogleProfile> {
  const { id_token } = await $fetch<{ id_token: string }>("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env("CLIENT_ID"),
      client_secret: env("CLIENT_SECRET"),
      redirect_uri: origin + CALLBACK,
      grant_type: "authorization_code",
      code,
      code_verifier: trip.verifier,
    }),
    timeout: 10_000,
    retry: 0,
  });
  const p = JSON.parse(Buffer.from(id_token.split(".")[1]!, "base64url").toString());
  const ok = ["https://accounts.google.com", "accounts.google.com"].includes(p.iss) && p.aud === env("CLIENT_ID") && p.nonce === trip.nonce && p.exp * 1000 > Date.now() - 60_000 && p.sub && p.email;
  if (!ok) throw new Error("bad_id_token");
  return { googleId: String(p.sub), email: String(p.email), emailVerified: p.email_verified === true, name: p.name ? String(p.name).slice(0, 200) : null, picture: p.picture && String(p.picture).length <= 1000 ? String(p.picture) : null };
}
