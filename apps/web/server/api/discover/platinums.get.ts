import { weekPlatinums } from "../../utils/modules/discover/weekPlatinums";

/** GET /api/discover/platinums → { cards: PlatinumCard[] } (son 7 gün) */
export default defineEventHandler(async (event) => {
  const cards = await weekPlatinums();
  setHeader(event, "Cache-Control", "public, max-age=120");
  return { cards };
});
