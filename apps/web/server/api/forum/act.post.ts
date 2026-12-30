/**
 * POST /api/forum/act { type, id, action } (üye)
 *  like { on } · report { reason } · edit { title?, body } · delete → kendi yazısı ya da beğeni/şikâyet
 *  approve → bekleyen yazıyı yayınlar (forum yetkisi)
 *  show · hide · lock · unlock · remove · dismiss → yalnızca site sahibi
 */
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { hasCap } from "../../utils/modules/auth/roles";
import { forumTarget, forumWriter, notifyForumReview } from "../../utils/modules/forum/forum";

const MOD = { show: "show", hide: "hide", lock: "lock", unlock: "unlock", remove: "delete", dismiss: "dismiss" } as const;

export default defineEventHandler(async (event) => {
  const { uid, trusted } = await forumWriter(event, "act", 40);
  const b = (await readBody(event).catch(() => null)) || {};
  const target = forumTarget(b);
  const post = <T>(path: string, body: Record<string, unknown>) => apiFetch<T>(`/internal/forum/${path}`, { method: "POST", body: { ...target, ...body } });

  if (b.action === "like") return post("like", { uid, on: b.on === true });
  if (b.action === "report") {
    const r = await post<{ created: boolean }>("report", { uid, reason: b.reason });
    if (r.created) await notifyForumReview(uid, String(b.reason));
    return { ok: true };
  }
  if (b.action === "edit") {
    const r = await post<{ status: string }>("edit", { uid, trusted, body: b.body, ...(target.type === "topic" && b.title !== undefined ? { title: b.title } : {}) });
    if (r.status === "pending") await notifyForumReview(uid, String(b.title || b.body));
    return r;
  }
  if (b.action === "delete") {
    await post("remove", { uid });
    return { ok: true };
  }
  if (b.action === "approve") {
    if (!(await hasCap(uid, "forum"))) throw createError({ statusCode: 403, statusMessage: "forbidden" });
    await post("moderate", { action: "approve" });
    return { ok: true };
  }
  if (!Object.hasOwn(MOD, String(b.action))) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  if (!trusted) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  await post("moderate", { action: MOD[b.action as keyof typeof MOD] });
  return { ok: true };
});
