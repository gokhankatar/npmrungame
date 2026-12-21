/**
 * GET /api/admin/catalog — yalnızca site sahibi: dış servislerden (IGDB) bir kez alınıp kendi veritabanımıza yazılan veriler.
 *   ?type=ttb | name | steam | ours   ttb: bitirme süreleri (igdb_ttb), name: ad → IGDB (igdb_name_map), steam: Steam → IGDB (igdb_steam_map),
 *   ours: kendi oyuncularımızın süreleri (ops/community_ttb)
 *   &q=arama &filter=all | hit | miss &page=1
 * Koleksiyonlar 2 dakika bellekte tutulur; sayfalama, arama ve süzme burada yapılır.
 */
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { docList } from "../../utils/infra/docStore";
import { requireUser } from "../../utils/modules/auth/session";
import { COMMUNITY_MIN, communityTtbAll } from "../../utils/modules/library/communityTtb";
import { isEndless, loadEndless } from "../../utils/modules/library/endlessConfig";

const PER = 24;
const MEM_MS = 120_000;
const DAY = 86_400_000;
type Type = "ttb" | "name" | "steam" | "ours";
type Base = Exclude<Type, "ours">;
const COLL: Record<Base, string> = { ttb: "igdb_ttb", name: "igdb_name_map", steam: "igdb_steam_map" };
const FIELDS: Record<Base, string[]> = {
  ttb: ["igdbId", "name", "ttb", "ttbFrom", "fetchedAt"],
  name: ["igdbId", "name", "fetchedAt"],
  steam: ["igdbId", "fetchedAt"],
};

type Row = { id: string; data: Record<string, any> };
const mem = new Map<Base, { at: number; rows: Row[] }>();
async function rowsOf(t: Base): Promise<Row[]> {
  const hit = mem.get(t);
  if (hit && Date.now() - hit.at < MEM_MS) return hit.rows;
  const rows = (await docList(COLL[t], FIELDS[t])).sort((a, b) => Number(b.data.fetchedAt || 0) - Number(a.data.fetchedAt || 0));
  mem.set(t, { at: Date.now(), rows });
  return rows;
}

const num = (v: unknown) => (Number(v) > 0 ? Number(v) : null);
/** ttb: süre verisi olan; eşleşmeler: IGDB'de bulunan */
const isHit = (t: Type, d: Record<string, any>) =>
  t === "ours" ? Number(d.main?.n || 0) >= COMMUNITY_MIN || Number(d.full?.n || 0) >= COMMUNITY_MIN : (t === "ttb" ? !!num(d.ttb?.main) || !!num(d.ttb?.extra) || !!num(d.ttb?.full) : Number(d.igdbId) > 0);

export default defineEventHandler(async (event) => {
  if ((await requireUser(event)) !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  setHeader(event, "Cache-Control", "private, no-store");
  const qy = getQuery(event);
  const type: Type = (["ttb", "name", "steam", "ours"] as const).find((x) => x === qy.type) || "ttb";
  const filter = qy.filter === "hit" || qy.filter === "miss" ? qy.filter : "all";
  const q = String(qy.q || "").trim().toLocaleLowerCase("tr").slice(0, 80);
  const page = Math.max(1, Math.min(10_000, Number.parseInt(String(qy.page || "1"), 10) || 1));

  const [ttbAll, name, steam] = await Promise.all([rowsOf("ttb"), rowsOf("name"), rowsOf("steam"), loadEndless().catch(() => null)]);
  // Süresiz kayıtlar yalnızca "IGDB'ye yeniden sorma" işaretidir; sonu olmayan oyunların süresi de kullanılmaz (toplam oynama girilmiş).
  // İkisi de sayfada gösterilmez; adları Steam sekmesi için kullanılır
  const ttb = ttbAll.filter((r) => isHit("ttb", r.data) && !isEndless(String(r.data.name || "")));
  const ours: Row[] = Object.entries((await communityTtbAll()).games)
    .map(([id, g]) => ({ id, data: { ...g, igdbId: Number(id) } }))
    .sort((a, b) => (b.data.main?.n || 0) + (b.data.full?.n || 0) - ((a.data.main?.n || 0) + (a.data.full?.n || 0)));
  const all = { ttb, name, steam, ours }[type];
  // Steam kaydında ad yok: süre kaydından bulunur
  const nameById = new Map(ttbAll.map((r) => [Number(r.data.igdbId || r.id), String(r.data.name || "")]));
  const label = (r: Row) => (type === "steam" || type === "ours" ? nameById.get(Number(r.data.igdbId)) || "" : String(r.data.name || r.id.replace(/_/g, " ")));

  const now = Date.now();
  const summary = (t: Type, rows: Row[]) => ({
    total: rows.length,
    hit: rows.filter((r) => isHit(t, r.data)).length,
    week: t === "ours" ? rows.reduce((n, r) => n + Number(r.data.main?.n || 0) + Number(r.data.full?.n || 0), 0) : rows.filter((r) => now - Number(r.data.fetchedAt || 0) < 7 * DAY).length,
  });

  const list = all.filter((r) => {
    if (filter !== "all" && isHit(type, r.data) !== (filter === "hit")) return false;
    return !q || label(r).toLocaleLowerCase("tr").includes(q) || r.id.includes(q.replace(/\s+/g, "_"));
  });
  const pages = Math.max(1, Math.ceil(list.length / PER));
  const items = list.slice((Math.min(page, pages) - 1) * PER, Math.min(page, pages) * PER).map((r) => {
    const d = r.data;
    return {
      id: r.id,
      name: label(r),
      igdbId: num(d.igdbId) ?? (type === "ttb" ? num(r.id) : null),
      appId: type === "steam" ? num(r.id) : null,
      main: type === "ttb" ? num(d.ttb?.main) : type === "ours" ? num(d.main?.h) : null,
      extra: type === "ttb" ? num(d.ttb?.extra) : null,
      full: type === "ttb" ? num(d.ttb?.full) : type === "ours" ? num(d.full?.h) : null,
      count: type === "ttb" ? Number(d.ttb?.count || 0) : type === "ours" ? Number(d.main?.n || 0) : null,
      fullN: type === "ours" ? Number(d.full?.n || 0) : null,
      fromParent: type === "ttb" && !!num(d.ttbFrom),
      hit: isHit(type, d),
      fetchedAt: num(d.fetchedAt),
    };
  });

  return {
    type,
    page: Math.min(page, pages),
    pages,
    found: list.length,
    summary: { ttb: summary("ttb", ttb), name: summary("name", name), steam: summary("steam", steam), ours: summary("ours", ours) },
    items,
  };
});
