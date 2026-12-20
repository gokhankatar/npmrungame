import { finishShowcase } from "../../utils/modules/discover/finishShowcase";

/** GET /api/discover/finishes → { cards: FinishCard[] } */
export default defineEventHandler(async (event) => {
  const cards = await finishShowcase();
  setHeader(event, "Cache-Control", "public, max-age=120");
  return { cards };
});
