/** GET /api/translate/:slug/patch → yama dosyası (zip). Yalnızca oyunun çevirisini açmış üyeye */
import { apiFetch } from "../../../utils/integrations/api/apiClient";
import { slugOf, translateUser, visibleGame } from "../../../utils/modules/translate/translate";

export default defineEventHandler(async (event) => {
  const uid = await translateUser(event, 10);
  const slug = slugOf(event);
  await visibleGame(uid, slug);
  const { fileName, data } = await apiFetch<{ fileName: string; data: string }>(`/internal/translations/${slug}/patch/${encodeURIComponent(uid)}`, { timeout: 20_000 });
  setHeader(event, "Content-Type", "application/zip");
  setHeader(event, "Content-Disposition", `attachment; filename="${fileName}"`);
  return Buffer.from(data, "base64");
});
