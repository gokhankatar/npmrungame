import { apiFetch } from "../../utils/integrations/api/apiClient";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { requireCap } from "../../utils/modules/auth/roles";
import { CHANNEL_OWNER_UID } from "~/utils/games/channelOwnerGames";

const KEY = "(?:current|completed|target_2026|upcoming|to_play)_games";
const READ = /^u\/([^/]{1,128})(\/counts)?$/;
const MINE = new RegExp(`^me(?:/${KEY}(?:/[^/]{1,200})?)?$`);
const THEIRS = new RegExp(`^u/([^/]{1,128})(?:/${KEY}(?:/[^/]{1,200})?)?$`);
const METHODS = ["GET", "POST", "PATCH", "DELETE"] as const;

/**
 * /api/lists/me…  oyuncunun kendi listeleri (oturum ister) → api /v1/me/lists…
 * /api/lists/u/{uid}[/counts]  herkese açık okuma → api /v1/users/{uid}/lists…
 * /api/lists/u/{uid}/…  yazma, yalnızca yönetim (firestore.rules ile aynı) → api /v1/internal/lists/{uid}…
 */
export default defineEventHandler(async (event) => {
  const path = (getRouterParam(event, "path", { decode: true }) || "").replace(/\/$/, "");
  const method = METHODS.find((m) => m === event.method);
  const lists = String(getQuery(event).lists || "");
  const query = lists ? `?lists=${encodeURIComponent(lists)}` : "";

  const read = path.match(READ);
  if (read && method === "GET") return apiFetch(`/users/${encodeURIComponent(read[1]!)}/lists${read[2] || query}`);

  const encode = (p: string) => p.split("/").map(encodeURIComponent).join("/");
  const body = method === "POST" || method === "PATCH" ? await readBody(event) : undefined;

  const theirs = method !== "GET" && path.match(THEIRS);
  if (method && theirs) {
    // Başkasının listesi: üye verisi yetkisi (hesap silerken de)
    const staff = await requireCap(event, "members.write");
    rateLimit(`lists:${staff}`, 300, 60_000);
    // Listelerin tamamını silmek yalnızca hesap silinirken; site sahibininki silinmez
    if (path === `u/${theirs[1]}` && (method !== "DELETE" || theirs[1] === CHANNEL_OWNER_UID)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
    return (await apiFetch(`/internal/lists/${encode(path.slice(2))}`, { method, body })) ?? { ok: true };
  }

  if (!method || !MINE.test(path)) throw createError({ statusCode: 404, statusMessage: "not_found" });
  const uid = await requireUser(event);
  setHeader(event, "Cache-Control", "private, no-store");
  if (method !== "GET") rateLimit(`lists:${uid}`, 300, 60_000);
  const rest = encode(path.slice(2));
  return (await apiFetch(`/me/lists${rest}${method === "GET" ? query : ""}`, { event, method, body })) ?? { ok: true };
});
