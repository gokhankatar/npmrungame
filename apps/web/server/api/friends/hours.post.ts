/** POST /api/friends/hours { items: [{ key, id?, appId?, name }] } → { rows: { [key]: FriendHoursRow[] } } — oyunu oynayan arkadaşlar ve süreleri */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { friendHours, type HoursItem } from "../../utils/modules/friends/friends";

const int = (v: unknown) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0);

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`friends:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const body = (await readBody(event)) || {};
  const items: HoursItem[] = (Array.isArray(body.items) ? body.items : [])
    .slice(0, 60)
    .map((x: any) => ({ key: String(x?.key || "").slice(0, 80), id: int(x?.id), appId: int(x?.appId), name: String(x?.name || "").slice(0, 200) }))
    .filter((x: HoursItem) => x.key && (x.id || x.appId || x.name));
  if (!items.length) return { rows: {} };
  try {
    return { rows: await friendHours(uid, items) };
  } catch (e) {
    return toHttpError(e);
  }
});
