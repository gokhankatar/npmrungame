/** GET /api/forum?tur=&oyun=&q=&sirala=&sayfa= → konu listesi (herkese açık) */
import { FORUM_SORTS, isForumKind } from "~/utils/forum/forum";
import { clientIp } from "../../utils/infra/ipCountry";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { forumList } from "../../utils/modules/forum/forum";

export default defineEventHandler((event) => {
  const { tur, oyun, q, sirala, sayfa } = getQuery(event);
  const term = String(q || "").trim().slice(0, 80);
  // Arama bütün konuları tarar; tek adresten arka arkaya yapılmasın
  const ip = clientIp(event);
  if (term && ip) rateLimit(`forum-search:${ip}`, 40, 60_000);
  const page = Math.trunc(Number(sayfa));
  const game = Math.trunc(Number(oyun));
  return forumList({
    page: String(page >= 1 && page <= 500 ? page : 1),
    sort: FORUM_SORTS.find((s) => s === sirala) ?? "son",
    ...(isForumKind(tur) ? { kind: tur } : {}),
    ...(game > 0 && game < 2e9 ? { game: String(game) } : {}),
    ...(term ? { q: term } : {}),
  });
});
