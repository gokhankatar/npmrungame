import { guideList } from "../../utils/modules/guides/guideApi";

/** GET /api/guides — yayındaki rehberler (herkese açık) */
export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "public, max-age=60, s-maxage=300");
  return guideList();
});
