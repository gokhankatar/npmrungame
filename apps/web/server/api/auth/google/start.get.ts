import { authNext } from "~/utils/auth/authNext";
import { googleTrip } from "../../../utils/modules/auth/googleLogin";
import { siteOrigin } from "../../../utils/modules/auth/session";

/** GET /api/auth/google/start?next= → Google'ın hesap seçme sayfası */
export default defineEventHandler((event) => {
  const origin = siteOrigin(event);
  const go = googleTrip(origin, authNext(getQuery(event).next));
  setHeader(event, "cache-control", "no-store");
  if (!go) return sendRedirect(event, "/auth/login?google=not_configured");
  setCookie(event, "nrg_google", Buffer.from(JSON.stringify(go.trip)).toString("base64url"), {
    httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), maxAge: 600, path: "/api/auth/google",
  });
  return sendRedirect(event, go.url);
});
