/**
 * POST /api/games/finale { items: [{ key, name, steam?, psn?, xbox?, min? }] } (en fazla 60, son oynanan önce)
 * → { states: { [key]: { known, done, at, name } } } — oyunun bitiş başarımı belli mi, oyuncu almış mı.
 * Yanıtta olmayan oyun şu an okunamamıştır.
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { finaleStates, type FinaleWant } from "../../utils/modules/achievements/finaleCheck";

const text = (v: unknown) => String(v || "").slice(0, 200) || undefined;
const int = (v: unknown) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`finale:${uid}`, 12, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const body = (await readBody(event)) || {};
  const items: FinaleWant[] = (Array.isArray(body.items) ? body.items : [])
    .slice(0, 60)
    .map((x: any) => ({ key: String(x?.key || "").slice(0, 80), name: text(x?.name) || "", steam: int(x?.steam), psn: text(x?.psn), xbox: text(x?.xbox), min: int(x?.min) }))
    .filter((x: FinaleWant) => x.key && x.name);
  if (!items.length) return { states: {} };
  try {
    return { states: await finaleStates(uid, items) };
  } catch (e) {
    return toHttpError(e);
  }
});
