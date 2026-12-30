/** GET /api/admin/forum?q=&sayfa= → bekleyen yazılar (forum yetkisi). Şikâyetler ve bütün konular (gizliler dahil) yalnızca site sahibine */
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireCap } from "../../utils/modules/auth/roles";
import { forumList, forumQueue } from "../../utils/modules/forum/forum";

export default defineEventHandler(async (event) => {
  const owner = (await requireCap(event, "forum")) === SERVER_OWNER_UID;
  const { q, sayfa } = getQuery(event);
  const page = Math.trunc(Number(sayfa));
  const term = String(q || "").trim().slice(0, 80);
  const [items, list] = await Promise.all([forumQueue(owner), owner ? forumList({ mod: "1", sort: "yeni", page: String(page >= 1 && page <= 500 ? page : 1), ...(term ? { q: term } : {}) }) : null]);
  return { items, list };
});
