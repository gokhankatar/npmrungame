/**
 * "Türkçesini istediğin oyun" oylaması. Kişi başına TEK oy; başka oyun seçerse oyu oraya taşınır.
 *  translate_votes/u_{uid}     → üye
 *  translate_votes/v_{özet}    → misafir: makinedeki çerezin özeti, IP adresi ve ülkesi (yalnızca site sahibi görür)
 * Üyenin oyunda da makinenin özeti durur: aynı makineden bir de misafir oyu verilemez. Misafir sonradan üye olarak oy
 * verirse misafir oyu silinir. Koleksiyon docs.rules'da yok = tarayıcıya kapalı; herkese yalnızca sayılar gider.
 */
import { createHash, randomBytes } from "node:crypto";
import type { H3Event } from "h3";
import { TRANSLATED_SLUGS, VOTERS_PER_PAGE, type VoteAdmin, type VoteBoard, type VoteGame, type VoteHit, type VoteRow } from "~/utils/translate/votes";
import { cacheDel, cacheGet, cacheSet } from "../../infra/cache";
import { docCommit, docGet, docList, docQueryEq, type WriteOp } from "../../infra/docStore";
import { clientIp, ipCountry } from "../../infra/ipCountry";
import { igdbFetch, igdbImageUrl } from "../../integrations/igdb/igdb";
import { accountOf } from "../auth/session";

const COLL = "translate_votes";
const BOARD_KEY = "translate:votes:v1";
const COOKIE = "nrg_oy";
/** Aynı ağdaki ev ya da mobil operatör paylaşımı için pay; çerez silerek oy basmayı sınırlar */
const GUESTS_PER_IP = 3;

type Row = VoteRow & { name: string; cover: string | null; year: number | null; device?: string };
type IgdbRow = { id: number; name: string; slug: string; cover?: { image_id?: string }; first_release_date?: number };

const toGame = (g: IgdbRow): VoteGame => ({
  id: g.id,
  name: g.name,
  cover: g.cover?.image_id ? igdbImageUrl(g.cover.image_id, "cover_big") : null,
  year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
});
const FIELDS = "fields name,slug,cover.image_id,first_release_date;";
/** Çeviri bilgisayarda çalışıyor: yalnızca Windows oyunları; ek paket, bölüm, mod, paket ve sürüm kopyası hariç */
const WHERE = "platforms = (6) & version_parent = null & game_type != (1,2,3,5,6,7,13,14)";

export async function searchVoteGames(raw: string): Promise<VoteHit[]> {
  const q = raw.replace(/["\\;]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (q.length < 2) return [];
  const key = `translate:vote-search:v2:${q.toLowerCase()}`;
  const hit = await cacheGet<VoteHit[]>(key);
  if (hit) return hit;
  const rows = await igdbFetch<IgdbRow[]>("games", `search "${q}"; ${FIELDS} where ${WHERE}; limit 8;`);
  const out = rows.map((g) => ({ ...toGame(g), ready: TRANSLATED_SLUGS.includes(g.slug) }));
  await cacheSet(key, out, 24 * 3600);
  return out;
}

const rows = async () => (await docList(COLL)).map((r) => ({ key: r.id, ...(r.data as Row) }));
function tally(all: Row[]): VoteBoard["games"] {
  const by = new Map<number, VoteBoard["games"][number]>();
  for (const r of all) {
    const g = by.get(r.gameId);
    if (g) g.n++;
    else by.set(r.gameId, { id: r.gameId, name: r.name, cover: r.cover ?? null, year: r.year ?? null, n: 1 });
  }
  return [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "tr"));
}

async function publicBoard() {
  const hit = await cacheGet<Omit<VoteBoard, "mine">>(BOARD_KEY);
  if (hit) return hit;
  const all = await rows();
  const board = { total: all.length, games: tally(all).slice(0, 50) };
  await cacheSet(BOARD_KEY, board, 60);
  return board;
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 40);
function deviceOf(event: H3Event) {
  const v = getCookie(event, COOKIE) || "";
  return /^[\w-]{43}$/.test(v) ? hash(v) : null;
}
/** Misafirin geçerli oyu: kendi kaydı ya da bu makineden üye olarak verilmiş oy */
async function machineVote(device: string | null) {
  if (!device) return null;
  const own = await docGet(`${COLL}/v_${device}`);
  if (own) return { gameId: Number(own.gameId), member: false };
  const member = (await docQueryEq(COLL, "device", device)).find((r) => r.id.startsWith("u_"));
  return member ? { gameId: Number(member.data.gameId), member: true } : null;
}

export async function voteBoard(event: H3Event): Promise<VoteBoard> {
  const me = await accountOf(event);
  const [board, mine] = await Promise.all([publicBoard(), me ? docGet(`${COLL}/u_${me.uid}`) : machineVote(deviceOf(event))]);
  return { ...board, mine: mine ? Number(mine.gameId) : null };
}

export async function castVote(event: H3Event, gameId: number): Promise<VoteBoard> {
  const me = await accountOf(event);
  let device = deviceOf(event);
  if (!device) {
    const value = randomBytes(32).toString("base64url");
    setCookie(event, COOKIE, value, { httpOnly: true, sameSite: "lax", secure: !import.meta.dev, maxAge: 400 * 86_400, path: "/api/translate" });
    device = hash(value);
  }
  const ip = clientIp(event);
  if (!me) {
    const before = await machineVote(device);
    if (before?.member) throw createError({ statusCode: 409, statusMessage: "voted_as_member" });
    if (!before && ip && (await docQueryEq(COLL, "ip", ip)).length >= GUESTS_PER_IP) throw createError({ statusCode: 429, statusMessage: "ip_limit" });
  }
  const [found] = await igdbFetch<IgdbRow[]>("games", `${FIELDS} where id = ${gameId} & ${WHERE}; limit 1;`);
  if (!found) throw createError({ statusCode: 404, statusMessage: "game_not_found" });
  if (TRANSLATED_SLUGS.includes(found.slug)) throw createError({ statusCode: 409, statusMessage: "already_translated" });

  const { id, ...game } = toGame(found);
  const vote = { ...game, gameId: id, device, atMs: Date.now() };
  const ops: WriteOp[] = me
    ? [
        { type: "set", path: `${COLL}/u_${me.uid}`, data: { ...vote, uid: me.uid } },
        { type: "delete", path: `${COLL}/v_${device}` },
      ]
    : [{ type: "set", path: `${COLL}/v_${device}`, data: { ...vote, ip, country: ipCountry(ip) } }];
  await docCommit(ops);
  await cacheDel(BOARD_KEY);
  return voteBoard(event).then((b) => ({ ...b, mine: id }));
}

export async function voteOverview(): Promise<VoteAdmin> {
  const all = await rows();
  const members = all.filter((r) => r.uid).length;
  const countries = new Map<string, number>();
  for (const r of all) if (!r.uid && r.country) countries.set(r.country, (countries.get(r.country) || 0) + 1);
  return {
    games: tally(all),
    stats: {
      total: all.length,
      members,
      guests: all.length - members,
      week: all.filter((r) => r.atMs > Date.now() - 7 * 86_400_000).length,
      topCountry: [...countries].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    },
  };
}

export async function votersOf(gameId: number, page: number): Promise<{ votes: VoteRow[]; total: number }> {
  const all = (await rows()).filter((r) => r.gameId === gameId).sort((a, b) => b.atMs - a.atMs);
  const votes = all.slice((page - 1) * VOTERS_PER_PAGE, page * VOTERS_PER_PAGE).map(({ atMs, uid, ip, country }) => ({ gameId, atMs, ...(uid ? { uid } : { ip, country }) }));
  return { votes, total: all.length };
}
