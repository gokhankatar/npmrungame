/** GET /api/youtube/chapters/jobs — kullanıcının tüm bölüm işleri. Sahip/dev. */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../../utils/modules/auth/session";
import { listJobs } from "../../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  const jobs = await listJobs(uid);
  return { jobs };
});
