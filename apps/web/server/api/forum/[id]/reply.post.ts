/** POST /api/forum/:id/reply { body } → cevap yaz (üye); page: cevabın düştüğü sayfa */
import { apiFetch } from "../../../utils/integrations/api/apiClient";
import { forumTarget, forumWriter, notifyForumReview } from "../../../utils/modules/forum/forum";

export default defineEventHandler(async (event) => {
  const { uid, trusted } = await forumWriter(event, "reply", 8);
  const { id } = forumTarget({ type: "topic", id: getRouterParam(event, "id") });
  const body = (await readBody(event).catch(() => null))?.body;
  const r = await apiFetch<{ id: number; status: string; page: number }>(`/internal/forum/${id}/reply`, { method: "POST", body: { uid, trusted, body } });
  if (r.status === "pending") await notifyForumReview(uid, String(body).trim());
  return r;
});
