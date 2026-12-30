/** Forum: kimin ne yapabileceğine site karar verir, yazılar ve sınırlar apps/api'de */
import type { H3Event } from "h3";
import type { ForumAuthor, ForumGame, ForumList, ForumQueueItem, ForumTarget, ForumTopicRow, ForumView } from "~/utils/forum/forum";
import { effectiveRankFromDoc } from "~/utils/ranking/rankScore";
import { resolveDiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import { cacheGet, cacheSet } from "../../infra/cache";
import { docBatchGet, docCommit } from "../../infra/docStore";
import { apiFetch } from "../../integrations/api/apiClient";
import { SERVER_OWNER_UID } from "../../integrations/ga4/ga4";
import { igdbFetch, igdbImageUrl } from "../../integrations/igdb/igdb";
import { hasCap } from "../auth/roles";
import { accountOf, requireUser } from "../auth/session";
import { rateLimit } from "../connector/companionHttp";

type Authored<T> = Omit<T, "author"> & { authorId: string | null };

const GONE: ForumAuthor = { uid: null, name: "Silinmiş üye", photo: null, level: null, platinum: null, score: null };

/** Yazar bilgileri. Keşfet'te görünmek istemeyenin yalnızca adı ve fotoğrafı gider */
export async function forumAuthors(ids: (string | null)[]): Promise<(uid: string | null) => ForumAuthor> {
  const uids = [...new Set(ids.filter((x): x is string => !!x))];
  const docs = uids.length ? await docBatchGet(uids.map((u) => `registered_users/${u}`)).catch(() => new Map<string, Record<string, any>>()) : new Map<string, Record<string, any>>();
  const by = new Map(
    uids.map((uid): [string, ForumAuthor] => {
      const d = docs.get(`registered_users/${uid}`) ?? {};
      const open = resolveDiscoverPrivacy(d).visible;
      const score = Math.round(Number(d.playerCardScore)) || 0;
      return [
        uid,
        {
          uid,
          // Keşfet'teki gibi kullanıcı adı; ad soyad herkese açık sayfaya yazılmaz
          name: String(d.username || d.displayName || "").trim() || "Oyuncu",
          photo: String(d.avatarUrl || d.photoURL || "") || null,
          level: open && Number(d.badgeLevel) > 0 ? Number(d.badgeLevel) : null,
          platinum: (open && effectiveRankFromDoc(d).platinum) || null,
          score: open && score > 0 ? Math.min(100, score) : null,
        },
      ];
    })
  );
  return (uid) => (uid && by.get(uid)) || GONE;
}

const withAuthor = <T extends { authorId: string | null }>(row: T, of: (uid: string | null) => ForumAuthor) => {
  const { authorId, ...rest } = row;
  return { ...rest, author: of(authorId) };
};

export async function forumList(query: Record<string, string>): Promise<ForumList> {
  const r = await apiFetch<{ total: number; pageSize: number; topics: Authored<ForumTopicRow>[] }>(`/internal/forum?${new URLSearchParams(query)}`);
  const of = await forumAuthors(r.topics.map((t) => t.authorId));
  return { ...r, topics: r.topics.map((t) => withAuthor(t, of)) };
}

export async function forumView(event: H3Event, id: number, page: number): Promise<ForumView> {
  const uid = (await accountOf(event))?.uid ?? null;
  const mod = uid === SERVER_OWNER_UID;
  const review = !!uid && (await hasCap(uid, "forum"));
  const q = new URLSearchParams({ page: String(page), ...(uid ? { uid } : {}), ...(review ? { mod: mod ? "all" : "review" } : {}) });
  type Raw = Omit<ForumView, "topic" | "replies" | "me"> & { topic: Authored<ForumView["topic"]>; replies: Authored<ForumView["replies"][number]>[] };
  const r = await apiFetch<Raw>(`/internal/forum/${id}?${q}`);
  const of = await forumAuthors([r.topic.authorId, ...r.replies.map((x) => x.authorId)]);
  return { ...r, topic: withAuthor(r.topic, of), replies: r.replies.map((x) => withAuthor(x, of)), me: { uid, mod, review } };
}

/** Yazma uçları: üye + dakikalık istek sınırı. trusted (site sahibi): bağlantı onayı ve kilit uygulanmaz */
export async function forumWriter(event: H3Event, what: string, max: number) {
  const uid = await requireUser(event);
  rateLimit(`forum:${what}:${uid}`, max, 60_000);
  return { uid, trusted: uid === SERVER_OWNER_UID };
}

export function forumTarget(b: any): ForumTarget {
  const id = Number(b?.id);
  if ((b?.type !== "topic" && b?.type !== "reply") || !Number.isSafeInteger(id) || id <= 0) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  return { type: b.type, id };
}

type IgdbRow = { id: number; name: string; cover?: { image_id?: string }; first_release_date?: number };
type ArtRow = IgdbRow & { artworks?: { image_id: string; artwork_type?: number }[]; screenshots?: { image_id: string }[] };
const FIELDS = "fields name,cover.image_id,first_release_date;";
const toGame = (g: IgdbRow): ForumGame => ({
  id: g.id,
  name: g.name.slice(0, 200),
  cover: g.cover?.image_id ? igdbImageUrl(g.cover.image_id, "cover_big") : null,
  year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
});

/** Konuya bağlanacak oyun: her platform; ek paket, bölüm, mod ve sürüm kopyaları hariç */
export async function searchForumGames(raw: string): Promise<ForumGame[]> {
  const q = raw.replace(/["\\;]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (q.length < 2) return [];
  const key = `forum:game-search:v2:${q.toLowerCase()}`;
  const hit = await cacheGet<ForumGame[]>(key);
  if (hit) return hit;
  const rows = await igdbFetch<IgdbRow[]>("games", `search "${q}"; ${FIELDS} where version_parent = null & game_type != (1,2,3,5,6,7,13,14); limit 8;`);
  // Aynı adlılarda çıkış yılı belli olan (asıl oyun) önce
  const out = rows.map(toGame).sort((a, b) => Number(!a.year) - Number(!b.year));
  await cacheSet(key, out, 24 * 3600);
  return out;
}

/** Oyunun adı ve kapağı tarayıcıdan alınmaz, IGDB'den okunur */
export async function forumGame(id: unknown): Promise<(Omit<ForumGame, "year"> & { art: string | null }) | null> {
  if (id === null || id === undefined) return null;
  if (!Number.isSafeInteger(id) || (id as number) <= 0) throw createError({ statusCode: 400, statusMessage: "bad_game" });
  const [g] = await igdbFetch<ArtRow[]>("games", `fields name,cover.image_id,artworks.image_id,artworks.artwork_type,screenshots.image_id; where id = ${id}; limit 1;`);
  if (!g) throw createError({ statusCode: 404, statusMessage: "game_not_found" });
  const { year: _, ...game } = toGame(g);
  // Logosuz görseller (IGDB türleri: 2 tanıtım, 1 çizim, 4 taslak çizim); yoksa oyun içi ekran görüntüsü
  const art = [2, 1, 4].map((k) => g.artworks?.find((a) => a.artwork_type === k)?.image_id).find(Boolean) ?? g.screenshots?.[0]?.image_id;
  return { ...game, art: art ? `https://images.igdb.com/igdb/image/upload/t_720p/${art}.jpg` : null };
}

/** Site sahibine "forumda bekleyen var" bildirimi. Tek kayıt: yenisi eskisinin yerine geçer, zil dolmaz */
export async function notifyForumReview(from: string, title: string) {
  const a = (await forumAuthors([from]))(from);
  await docCommit([
    { type: "set", path: `registered_users/${SERVER_OWNER_UID}/notifications/forum_review`, data: { type: "forum_review", fromUid: from, fromName: a.name, fromPhoto: a.photo, gameName: title.slice(0, 140), read: false, createdAtMs: Date.now() } },
  ]).catch((e) => console.error("[forum] notify failed:", String(e?.message || e).slice(0, 160)));
}

type QTopic = { id: number; title: string; body: string; authorId: string | null; status: ForumQueueItem["status"]; createdAt: string };
type QReply = Omit<QTopic, "title"> & { topic: { id: number; title: string } };
/** Onay bekleyenler ve (yalnızca site sahibine) şikâyet edilenler; aynı yazının şikâyetleri tek kartta */
export async function forumQueue(owner: boolean): Promise<ForumQueueItem[]> {
  const r = await apiFetch<{ topics: QTopic[]; replies: QReply[]; reports: { userId: string; reason: string; createdAt: string; topic: QTopic | null; reply: QReply | null }[] }>("/internal/forum/queue");
  if (!owner) r.reports = [];
  const of = await forumAuthors([...r.topics, ...r.replies, ...r.reports.flatMap((x) => x.topic ?? x.reply ?? [])].map((x) => x.authorId).concat(r.reports.map((x) => x.userId)));
  const out = new Map<string, ForumQueueItem>();
  const add = (type: ForumTarget["type"], p: QTopic | QReply) => {
    const key = `${type}${p.id}`;
    const old = out.get(key);
    if (old) return old;
    const topic = "topic" in p ? p.topic : p;
    const item: ForumQueueItem = { type, id: p.id, topicId: topic.id, title: topic.title, body: p.body, status: p.status, createdAt: p.createdAt, author: of(p.authorId), reports: [] };
    out.set(key, item);
    return item;
  };
  for (const x of r.reports) {
    const item = x.topic ? add("topic", x.topic) : x.reply ? add("reply", x.reply) : null;
    item?.reports.push({ name: of(x.userId).name, reason: x.reason, createdAt: x.createdAt });
  }
  for (const t of r.topics) add("topic", t);
  for (const x of r.replies) add("reply", x);
  return [...out.values()];
}
