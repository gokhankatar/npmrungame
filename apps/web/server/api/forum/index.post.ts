/** POST /api/forum { kind, title, body, gameId } → konu aç (üye). günlük hak role göre (forumTopicsPerDay). status "pending" ise onay bekler */
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { forumTopicsPerDay } from "../../utils/modules/auth/roles";
import { forumGame, forumWriter, notifyForumReview } from "../../utils/modules/forum/forum";

export default defineEventHandler(async (event) => {
  const { uid, trusted } = await forumWriter(event, "topic", 5);
  const b = (await readBody(event).catch(() => null)) || {};
  const game = await forumGame(b.gameId);
  const t = await apiFetch<{ id: number; title: string; status: string }>("/internal/forum", {
    method: "POST",
    body: { uid, trusted, topicsPerDay: await forumTopicsPerDay(uid), game, kind: b.kind, title: b.title, body: b.body },
  });
  if (t.status === "pending") await notifyForumReview(uid, t.title);
  return t;
});
