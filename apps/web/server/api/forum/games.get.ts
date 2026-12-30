/** GET /api/forum/games?q= → konuya bağlanacak oyun araması (yalnızca üyeler) */
import { forumWriter, searchForumGames } from "../../utils/modules/forum/forum";

export default defineEventHandler(async (event) => {
  await forumWriter(event, "games", 40);
  return searchForumGames(String(getQuery(event).q || ""));
});
