/** GET /api/admin/translate → bekleyen çeviri istekleri ve kullananlar (yalnızca kanal sahibi) */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { memberCard, translateUser } from "../../utils/modules/translate/translate";

type Row = { slug: string; game: string; uid: string };
export type TranslateOverview = {
  requests: (Row & { atMs: number })[];
  users: (Row & { minutes: number; openedAtMs: number; lastUsedAtMs: number | null; patchAtMs: number | null })[];
};

export default defineEventHandler(async (event) => {
  if (!isChannelOwner(await translateUser(event))) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  const o = await apiFetch<TranslateOverview>("/internal/translations/overview");
  const uids = [...new Set([...o.requests, ...o.users].map((r) => r.uid))];
  const people = Object.fromEntries(await Promise.all(uids.map(async (uid) => [uid, await memberCard(uid)] as const)));
  return { ...o, people };
});
