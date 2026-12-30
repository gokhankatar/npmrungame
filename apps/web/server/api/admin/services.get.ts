/**
 * GET /api/admin/services — Servisler sayfasındaki kartların sayıları.
 * Her sayı yalnızca o kartı görmeye yetkili olana gelir (rol yönetimi); quiz ve sonu olmayan oyunlar yalnızca site sahibine.
 * Her sayı ayrı okunur; biri hata verirse o kart sayısız görünür, sayfa bozulmaz.
 */
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { docCount, docList } from "../../utils/infra/docStore";
import { userCaps } from "../../utils/modules/auth/roles";
import { requireUser } from "../../utils/modules/auth/session";
import { activeEndless, loadEndless } from "../../utils/modules/library/endlessConfig";
import { queueOverview } from "../../utils/modules/youtube-chapters/engine";
import { catalogTotals } from "../../utils/modules/catalog/catalogTotals";

const safe = <T>(p: Promise<T>) => p.catch(() => null);
const skip = Promise.resolve(null);

export default defineEventHandler(async (event) => {
  const { owner, caps } = await userCaps(await requireUser(event));
  if (!caps.length) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  setHeader(event, "Cache-Control", "private, no-store");
  const has = (c: (typeof caps)[number]) => caps.includes(c);

  const [suggestions, support, quiz, desktop, endless, catalog, deletions, giftPlayers, giftRemoved, votes, requests, ytQueue, claims, forum] = await Promise.all([
    has("suggestions.read") ? safe(docList("dev_suggestions", ["status"])) : skip,
    has("support.read") ? safe(docList("support_tickets", ["status"])) : skip,
    owner ? safe(apiFetch<Array<{ pending?: number; hidden?: boolean }>>("/admin/quiz/games", { event })) : skip,
    has("page.desktop") ? safe(apiFetch<unknown[]>("/internal/auth/desktop-users")) : skip,
    owner ? safe(loadEndless().then(() => activeEndless().length)) : skip,
    owner ? safe(catalogTotals().then((t) => t.total)) : skip, // kart = katalog detay sayfasıyla AYNI toplam, tutarsızlık olmasın
    owner ? safe(docCount("account_deletions", { field: "status", value: "pending" })) : skip,
    owner ? safe(docList("referral_joins", ["status"])) : skip,
    owner ? safe(docCount("referral_bans")) : skip,
    owner ? safe(docCount("translate_votes")) : skip,
    owner ? safe(apiFetch<{ requests: unknown[] }>("/internal/translations/overview").then((o) => o.requests.length)) : skip,
    owner ? safe(queueOverview(1).then((o) => o.pending)) : skip,
    owner ? safe(docCount("link_claims", { field: "state", value: "wait" })) : skip,
    has("forum") ? safe(apiFetch<{ topics: number; pending: number; waiting: number }>("/internal/forum/counts")) : skip,
  ]);

  return {
    suggestions: suggestions && { total: suggestions.length, fresh: suggestions.filter((s) => s.data.status !== "read").length },
    support: support && { total: support.length, open: support.filter((s) => s.data.status !== "done").length },
    quiz: quiz && {
      games: quiz.filter((g) => !g.hidden).length,
      pending: quiz.reduce((n, g) => n + (Number(g.pending) || 0), 0),
    },
    desktop: desktop && { users: desktop.length },
    endless: endless === null ? null : { active: endless },
    catalog: catalog === null ? null : { total: catalog },
    deletions: deletions === null ? null : { pending: deletions },
    translate: votes === null || requests === null ? null : { pending: requests, votes },
    ytQueue: ytQueue === null ? null : { pending: ytQueue },
    claims: claims === null ? null : { pending: claims },
    // Şikâyetler yalnızca site sahibinin kuyruğunda
    forum: forum && { topics: forum.topics, waiting: owner ? forum.waiting : forum.pending },
    gift: giftPlayers === null ? null : {
      players: giftPlayers.filter((j) => j.data.status !== "pending").length,
      pending: giftPlayers.filter((j) => j.data.status === "pending").length,
      removed: giftRemoved ?? 0,
    },
  };
});
