import { authNext, withAuthNext } from "~/utils/auth/authNext";
import { apiFetch } from "../../../utils/integrations/api/apiClient";
import { googleProfile, type GoogleTrip } from "../../../utils/modules/auth/googleLogin";
import { authDevice, finishSignIn, siteOrigin, type SignedIn } from "../../../utils/modules/auth/session";

/** Google'dan dönüş. Hata olursa giriş sayfası ?google= ile açıklar */
export default defineEventHandler(async (event) => {
  setHeader(event, "cache-control", "no-store");
  const { code, state, error } = getQuery(event);
  let trip: GoogleTrip | null = null;
  try {
    trip = JSON.parse(Buffer.from(getCookie(event, "nrg_google") || "", "base64url").toString());
  } catch {
    /* çerez yok ya da bozuk */
  }
  deleteCookie(event, "nrg_google", { path: "/api/auth/google" });
  const back = (why: string) => {
    const page = withAuthNext("/auth/login", trip?.next);
    return sendRedirect(event, `${page}${page.includes("?") ? "&" : "?"}google=${why}`);
  };
  if (error) return back("cancelled");
  if (!trip?.state || state !== trip.state || !code) return back("expired");
  try {
    const profile = await googleProfile(siteOrigin(event), String(code), trip);
    await finishSignIn(event, await apiFetch<SignedIn>("/internal/auth/google", { method: "POST", body: { ...profile, ...authDevice(event) } }));
  } catch (e: any) {
    const why = String(e?.statusMessage || "");
    if (!["banned", "email_not_verified"].includes(why)) console.error("[auth] google failed:", why || String(e?.message || e).slice(0, 160));
    return back(["banned", "email_not_verified"].includes(why) ? why : "failed");
  }
  return sendRedirect(event, authNext(trip.next));
});
