/** POST /api/translate/:slug/usage { minutes } → oynanan çevirili süre. Uygulama dakikada bir yollar; görüntü ya da metin gelmez */
import { apiFetch } from "../../../utils/integrations/api/apiClient";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { slugOf, translateUser } from "../../../utils/modules/translate/translate";

export default defineEventHandler(async (event) => {
  const uid = await translateUser(event);
  const slug = slugOf(event);
  const minutes = Number(((await readBody(event)) || {}).minutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  // Dakikada birden fazla dakika yazılamaz: süre şişirilemesin
  rateLimit(`translate-usage:${uid}`, 12, 10 * 60_000);
  await apiFetch(`/internal/translations/${slug}/usage`, { method: "POST", body: { uid, minutes } });
  return { ok: true };
});
