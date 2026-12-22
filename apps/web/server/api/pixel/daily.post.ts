/** POST /api/pixel/daily — günün görselini başlatır (ya da yarım kalanı açar) */
import { requireUser } from "../../utils/modules/auth/session";
import { startDaily } from "../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => startDaily(await requireUser(event)));
