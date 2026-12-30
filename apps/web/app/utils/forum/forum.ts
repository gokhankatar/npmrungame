/** Forumun ortak tipleri ve küçük kuralları (site sunucusu + sayfalar). Sınırlar ve sayılar apps/api forum modülünde */
export const FORUM_KINDS = ["soru", "tartisma", "coop", "ceviri"] as const;
export type ForumKind = (typeof FORUM_KINDS)[number];
export const isForumKind = (v: unknown): v is ForumKind => FORUM_KINDS.includes(v as ForumKind);
export const FORUM_SORTS = ["son", "yeni", "populer", "cevapsiz"] as const;
export type ForumSort = (typeof FORUM_SORTS)[number];

export type ForumAuthor = { uid: string | null; name: string; photo: string | null; level: number | null; platinum: number | null; score: number | null };
export type ForumGame = { id: number; name: string; cover: string | null; year?: number | null };
export type ForumStatus = "open" | "pending" | "hidden";
export type ForumTopicRow = {
  id: number;
  kind: ForumKind;
  title: string;
  excerpt: string;
  gameId: number | null;
  gameName: string | null;
  gameCover: string | null;
  /** Oyunun yatay görseli (t_720p) */
  gameArt: string | null;
  status: ForumStatus;
  locked: boolean;
  replyCount: number;
  likeCount: number;
  viewCount: number;
  lastPostAt: string;
  createdAt: string;
  author: ForumAuthor;
};
export type ForumPost = { id: number; body: string; status: ForumStatus; likeCount: number; createdAt: string; editedAt: string | null; author: ForumAuthor };
export type ForumList = { total: number; pageSize: number; topics: ForumTopicRow[] };
export type ForumView = {
  topic: Omit<ForumTopicRow, "excerpt"> & { body: string; editedAt: string | null };
  replies: ForumPost[];
  total: number;
  pageSize: number;
  liked: { topic: boolean; replies: number[] };
  related: { id: number; title: string; gameName: string | null; replyCount: number }[];
  /** Bakanın kendisi ve yetkisi; misafirde boş */
  me: { uid: string | null; /** Site sahibi: gizler, kilitler, siler */ mod: boolean; /** Bekleyen yazıyı onaylar */ review: boolean };
};
export type ForumTarget = { type: "topic" | "reply"; id: number };
export type ForumQueueItem = ForumTarget & {
  topicId: number;
  title: string;
  body: string;
  status: ForumStatus;
  createdAt: string;
  author: ForumAuthor;
  reports: { name: string; reason: string; createdAt: string }[];
};

const TR: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
export function forumSlug(title: string) {
  return (
    title
      .toLocaleLowerCase("tr")
      .replace(/[çğıöşü]/g, (c) => TR[c]!)
      .normalize("NFD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80)
      .replace(/-+$/, "") || "konu"
  );
}
export const forumPath = (t: { id: number; title: string }) => `/forum/${forumSlug(t.title)}-${t.id}`;
/** Türün ve oyunun kendi sayfası (arama motoru için ayrı adres) */
export const FORUM_KIND_SLUG: Record<ForumKind, string> = { soru: "soru", tartisma: "tartisma", coop: "co-op-arkadasi", ceviri: "turkce-ceviri" };
export const forumKindOf = (slug: string) => FORUM_KINDS.find((k) => FORUM_KIND_SLUG[k] === slug) ?? null;
export const forumKindPath = (k: ForumKind) => `/forum/kategori/${FORUM_KIND_SLUG[k]}`;
export const forumGamePath = (g: { id: number; name: string }) => `/forum/oyun/${forumSlug(g.name)}-${g.id}`;
export const forumIdOf = (param: string) => Number(/(?:^|-)(\d{1,9})$/.exec(param)?.[1]) || 0;
/** Cevapsız ve kısa konu Google'a verilmez (api'deki site haritası da aynı ölçüyü kullanır) */
export const forumIndexable = (t: { status: string; replyCount: number; body: string }) => t.status === "open" && (t.replyCount > 0 || t.body.length >= 300);

export type BodyPart = { t: "text" | "link" | "spoiler"; v: string };
/** Düz metni parçalar: bağlantılar ve ||spoiler||. HTML üretmez */
export function forumParts(body: string): BodyPart[] {
  const out: BodyPart[] = [];
  const re = /\|\|([\s\S]+?)\|\||(https?:\/\/[^\s<>"'|]+)/gi;
  let at = 0;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    if (m[1] !== undefined) {
      if (m.index > at) out.push({ t: "text", v: body.slice(at, m.index) });
      out.push({ t: "spoiler", v: m[1].trim() });
      at = re.lastIndex;
      continue;
    }
    // Cümlenin noktalaması bağlantıya dahil değil
    const url = m[2]!.replace(/[.,;:!?)\]}]+$/, "");
    if (m.index > at) out.push({ t: "text", v: body.slice(at, m.index) });
    out.push({ t: "link", v: url });
    at = m.index + url.length;
    re.lastIndex = at;
  }
  if (at < body.length) out.push({ t: "text", v: body.slice(at) });
  return out;
}
