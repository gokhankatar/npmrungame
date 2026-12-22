/** GET /api/pixel/me — günün görseli durumu, düello hakkı ve düellolarım */
import { requireUser } from "../../utils/modules/auth/session";
import { pixelMe } from "../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => pixelMe(await requireUser(event)));
