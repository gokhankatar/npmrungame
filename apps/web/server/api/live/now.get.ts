import { readLiveNow } from "../../utils/modules/friends/liveNow";

/** Panel "Şu an canlıda" */
export default defineEventHandler((event) => {
  setHeader(event, "Cache-Control", "private, max-age=0");
  return readLiveNow();
});
