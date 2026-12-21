/**
 * GET /api/admin/endless-games — yalnızca site sahibi: sonu olmayan oyunlar listesi, bitirme süreleriyle.
 * Süreler IGDB'den (oyuncu bildirimleri); ad IGDB'de birebir bulunamazsa boş.
 */
import { DEFAULT_ENDLESS, endlessEntries } from "~/utils/games/endlessGames";
import { cached, cacheSubjectHash } from "../../utils/infra/cache";
import { requireUser } from "../../utils/modules/auth/session";
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { loadEndless } from "../../utils/modules/library/endlessConfig";
import { gameFacts, igdbCardGames, nameToIgdb, normName } from "../../utils/modules/library/timeToBeat";

type Times = { igdbId: number; cover: string | null; main: number | null; extra: number | null; full: number | null; count: number; manual: boolean; endlessNow: boolean } | null;

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (uid !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "owner_only" });
  setHeader(event, "Cache-Control", "private, no-store");
  const o = await loadEndless(true);
  const removed = new Set(o.removed);
  const all = [...DEFAULT_ENDLESS.map((e) => ({ ...e, added: false })), ...o.added.map((e) => ({ ...e, added: true }))];
  const names = [...new Set(all.map((e) => e.name))];
  // IGDB eşleşmesi ve süreler: ilk açılışta yavaş (IGDB sırası), sonra saklı
  const { data: times } = await cached(`admin:endless:times:v3:${cacheSubjectHash(names.join("|"))}`, 30 * 60, async () => {
    // nameToIgdb turda en fazla 10 yeni ada IGDB'de bakar: hepsi çözülene kadar birkaç tur (sonrası saklı)
    const ids = new Map<string, number>();
    for (let round = 0; round < 8; round++) {
      const left = names.filter((n) => !ids.has(normName(n)));
      if (!left.length) break;
      const got = await nameToIgdb(left).catch(() => new Map<string, number>());
      for (const [k, v] of got) ids.set(k, v);
      if (round > 0 && !got.size) break;
    }
    const found = [...ids.values()].filter((x) => x > 0);
    const facts = await gameFacts(found).catch(() => new Map());
    const cards = new Map<number, Record<string, any>>();
    for (let i = 0; i < found.length; i += 50) for (const [k, v] of await igdbCardGames(found.slice(i, i + 50)).catch(() => new Map())) cards.set(k, v);
    const out: Record<string, Times> = {};
    for (const n of names) {
      const id = ids.get(normName(n)) || 0;
      const f = id ? facts.get(id) : null;
      out[n] = f ? { igdbId: id, cover: String(cards.get(id)?.cover_image || cards.get(id)?.background_image || "") || null, main: f.ttb?.main ?? null, extra: f.ttb?.extra ?? null, full: f.ttb?.full ?? null, count: f.ttb?.count || 0, manual: !!f.ttb?.manual, endlessNow: f.kind === "endless" } : null;
    }
    return out;
  });
  const activeKeys = new Set(endlessEntries(o).map((e) => e.key));
  return {
    items: all.map((e) => ({ key: e.key, name: e.name, added: e.added, active: activeKeys.has(e.key) && !removed.has(e.key), times: times[e.name] ?? null })),
  };
});
