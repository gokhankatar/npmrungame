/** GET /api/forum/:id?sayfa= → konu ve cevapları (herkese açık; onay bekleyen yazıyı yalnızca yazarı ve yetkili görür) */
import { forumTarget, forumView } from "../../../utils/modules/forum/forum";

export default defineEventHandler((event) => {
  setHeader(event, "Cache-Control", "private, no-store");
  const { id } = forumTarget({ type: "topic", id: getRouterParam(event, "id") });
  const page = Math.trunc(Number(getQuery(event).sayfa));
  return forumView(event, id, page >= 1 && page <= 5000 ? page : 1);
});
