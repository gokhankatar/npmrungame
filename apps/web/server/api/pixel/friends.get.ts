/** GET /api/pixel/friends — düelloya davet edilebilecek arkadaşlar */
import { requireUser } from "../../utils/modules/auth/session";
import { duelFriends } from "../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => duelFriends(await requireUser(event)));
