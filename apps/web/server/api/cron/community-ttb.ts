/**
 * Kendi bitirme sürelerimiz: üyelerin bitirdiği oyunlar × oynama süresi → oyun başına ortanca. Worker saatte bir çağırır (POST, x-internal-key).
 * Ayrıntı: server/utils/modules/library/communityTtb.ts
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runCommunityTtbPass } from "../../utils/modules/library/communityTtb";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return runCommunityTtbPass();
});
