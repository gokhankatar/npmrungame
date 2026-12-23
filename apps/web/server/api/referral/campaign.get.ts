/** GET /api/referral/campaign — oyun hediyesi kampanyası: geri sayım, katılımcı sayısı ve anlık rozet puanı sırası */
import { requireUser, siteOrigin } from "../../utils/modules/auth/session";
import { giftBoard } from "../../utils/modules/referral/referral";

export default defineEventHandler(async (event) => giftBoard(await requireUser(event), siteOrigin(event)));
