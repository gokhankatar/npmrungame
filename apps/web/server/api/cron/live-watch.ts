import { assertCronRequest } from "../../utils/infra/cronAuth";
import { refreshLiveNow } from "../../utils/modules/friends/liveNow";

/** 20 saniyede bir: Steam'de kim oyuna girdi / çıktı (100 oyuncuya tek istek) */
export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  const { live, changed } = await refreshLiveNow();
  return { live: live.length, changed };
});
