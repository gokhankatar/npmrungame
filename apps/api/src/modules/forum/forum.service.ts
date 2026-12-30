import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@npmrungame/db";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { editReplyBody, editTopicBody, REPLIES_PER_PAGE, TOPICS_PER_PAGE, type CreateBody, type ListQuery, type ModAction, type Sight, type Target } from "./forum.dto.js";

const DAY = 86_400_000;
/** Cevapta günlük sınır yok; botu durduran sınır: bir üye bir dakikada en çok bu kadar yazı gönderir */
const POSTS_PER_MINUTE = 6;
/** Yayında bu kadar yazısı olmayanın bağlantı içeren yazısı onaya düşer */
const LINK_TRUST_POSTS = 3;
const RELATED = 5;
const LINK = /https?:|www\.|\b[\w-]+\.(com|net|org|io|gg|co|me|ru|xyz|info|shop|site|online|link|club|store|top|tr|ly|app|dev)\b/i;

const row = { id: true, kind: true, title: true, gameId: true, gameName: true, gameCover: true, gameArt: true, authorId: true, status: true, locked: true, replyCount: true, likeCount: true, viewCount: true, lastPostAt: true, createdAt: true } as const;

/**
 * Forum. Kimin yazdığını, yetkisini ve günlük konu hakkını site belirler (`uid`, `trusted`, `topicsPerDay`); denetim ve sayılar burada.
 * `trusted`: site sahibi (bağlantı onayı ve kilit uygulanmaz).
 */
@Injectable()
export class ForumService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list({ kind, game, q, sort, page, mod }: ListQuery) {
    const like = q && { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    const where: Prisma.ForumTopicWhereInput = {
      ...(mod ? {} : { status: "open" }),
      ...(kind ? { kind } : {}),
      ...(game ? { gameId: game } : {}),
      ...(sort === "cevapsiz" ? { replyCount: 0 } : {}),
      ...(like ? { OR: [{ title: like }, { gameName: like }, { body: like }] } : {}),
    };
    const orderBy: Prisma.ForumTopicOrderByWithRelationInput[] =
      sort === "populer" ? [{ likeCount: "desc" }, { replyCount: "desc" }, { id: "desc" }] : sort === "son" ? [{ lastPostAt: "desc" }, { id: "desc" }] : [{ id: "desc" }];
    const [total, topics] = await Promise.all([
      this.prisma.forumTopic.count({ where }),
      this.prisma.forumTopic.findMany({ where, orderBy, select: { ...row, body: true }, skip: (page - 1) * TOPICS_PER_PAGE, take: TOPICS_PER_PAGE }),
    ]);
    return { total, pageSize: TOPICS_PER_PAGE, topics: topics.map(({ body, ...t }) => ({ ...t, excerpt: body.replace(/\|\|[\s\S]*?\|\|/g, "…").replace(/\s+/g, " ").slice(0, 180) })) };
  }

  /** Türlerdeki yayında olan konu sayıları */
  async kinds(): Promise<Record<string, number>> {
    const rows = await this.prisma.forumTopic.groupBy({ by: ["kind"], where: { status: "open" }, _count: { _all: true } });
    return Object.fromEntries(rows.map((r) => [r.kind, r._count._all]));
  }

  /** Gizli ya da onay bekleyen yazıyı yazarı ve onay yetkilisi, gizliyi yalnızca site sahibi görür */
  async view(id: number, page: number, uid: string | null, mod?: Sight) {
    const seen = mod === "all" ? {} : { OR: [{ status: "open" }, ...(mod ? [{ status: "pending" }] : uid ? [{ status: "pending", authorId: uid }] : [])] };
    const topic = await this.prisma.forumTopic.findFirst({ where: { id, ...seen }, select: { ...row, body: true, editedAt: true } });
    if (!topic) throw new NotFoundException("topic_not_found");
    const where = { topicId: id, ...seen };
    const [total, replies] = await Promise.all([
      this.prisma.forumReply.count({ where }),
      this.prisma.forumReply.findMany({ where, orderBy: { id: "asc" }, skip: (page - 1) * REPLIES_PER_PAGE, take: REPLIES_PER_PAGE, omit: { topicId: true } }),
    ]);
    const mine = uid ? await this.prisma.forumLike.findMany({ where: { userId: uid, OR: [{ topicId: id }, { replyId: { in: replies.map((r) => r.id) } }] } }) : [];
    return { topic, replies, total, related: await this.related(topic), pageSize: REPLIES_PER_PAGE, liked: { topic: mine.some((l) => l.topicId === id), replies: mine.flatMap((l) => l.replyId ?? []) } };
  }

  /** Benzer konular: önce aynı oyun, yetmezse aynı tür */
  private async related({ id, gameId, kind }: { id: number; gameId: number | null; kind: string }) {
    const find = (where: Prisma.ForumTopicWhereInput, not: number[], take: number) =>
      this.prisma.forumTopic.findMany({ where: { ...where, status: "open", id: { notIn: not } }, orderBy: [{ lastPostAt: "desc" }, { id: "desc" }], take, select: { id: true, title: true, gameName: true, replyCount: true } });
    const same = gameId ? await find({ gameId }, [id], RELATED) : [];
    return same.length >= RELATED ? same : [...same, ...(await find({ kind }, [id, ...same.map((t) => t.id)], RELATED - same.length))];
  }

  /** Kimin sayılacağına site karar verir */
  async viewed(id: number) {
    await this.prisma.forumTopic.updateMany({ where: { id, status: "open" }, data: { viewCount: { increment: 1 } } });
  }

  async create({ uid, kind, title, body, game, trusted, topicsPerDay }: CreateBody) {
    const status = (await this.needsReview(uid, `${title}\n${body}`, trusted)) ? "pending" : "open";
    return this.prisma.$transaction(async (tx) => {
      await admit(tx, uid, body);
      if (topicsPerDay !== null && (await tx.forumTopic.count({ where: { authorId: uid, createdAt: { gt: new Date(Date.now() - DAY) } } })) >= topicsPerDay) throw new HttpException("daily_limit", 429);
      return tx.forumTopic.create({
        data: { kind, title, body, authorId: uid, status, gameId: game?.id ?? null, gameName: game?.name ?? null, gameCover: game?.cover ?? null, gameArt: game?.art ?? null },
        select: { id: true, title: true, status: true },
      });
    });
  }

  async reply(topicId: number, uid: string, body: string, trusted: boolean) {
    const topic = await this.prisma.forumTopic.findFirst({ where: { id: topicId, status: "open" }, select: { locked: true } });
    if (!topic) throw new NotFoundException("topic_not_found");
    if (topic.locked && !trusted) throw new ForbiddenException("topic_locked");
    const status = (await this.needsReview(uid, body, trusted)) ? "pending" : "open";
    return this.prisma.$transaction(async (tx) => {
      await admit(tx, uid, body);
      const r = await tx.forumReply.create({ data: { topicId, body, authorId: uid, status }, select: { id: true, status: true } });
      if (status === "open") await recount(tx, topicId);
      const total = await tx.forumReply.count({ where: { topicId, OR: [{ status: "open" }, { status: "pending", authorId: uid }] } });
      return { ...r, page: Math.max(1, Math.ceil(total / REPLIES_PER_PAGE)) };
    });
  }

  /** Yazar kendi yazısını düzeltir. Sonradan bağlantı ekleyerek onaydan kaçılamaz */
  async edit(t: Target, uid: string, input: { title?: string | undefined; body: string }, trusted: boolean) {
    const parsed = (t.type === "topic" ? editTopicBody : editReplyBody).safeParse(input.body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]?.message ?? "bad_request");
    const body = parsed.data;
    const where = { id: t.id, authorId: uid, status: { not: "hidden" } };
    const old = t.type === "topic" ? await this.prisma.forumTopic.findFirst({ where, select: { status: true, locked: true, id: true } }) : await this.prisma.forumReply.findFirst({ where, select: { status: true, topicId: true, topic: { select: { locked: true } } } });
    if (!old) throw new NotFoundException("post_not_found");
    if (("locked" in old ? old.locked : old.topic.locked) && !trusted) throw new ForbiddenException("topic_locked");
    const status = old.status === "open" && (await this.needsReview(uid, `${input.title ?? ""}\n${body}`, trusted)) ? "pending" : old.status;
    const data = { body, status, editedAt: new Date() };
    await this.prisma.$transaction(async (tx) => {
      if (t.type === "topic") await tx.forumTopic.update({ where: { id: t.id }, data: { ...data, ...(input.title ? { title: input.title } : {}) } });
      else await tx.forumReply.update({ where: { id: t.id }, data });
      if ("topicId" in old && status !== old.status) await recount(tx, old.topicId);
    });
    return { status };
  }

  /** Yazar siler: cevabı her zaman, konuyu yalnızca kimse cevap yazmadıysa (başkalarının yazısı gitmesin) */
  async remove(t: Target, uid: string) {
    await this.prisma.$transaction(async (tx) => {
      if (t.type === "topic") {
        const topic = await tx.forumTopic.findFirst({ where: { id: t.id, authorId: uid, status: { not: "hidden" } }, select: { replies: { where: { NOT: { authorId: uid } }, take: 1, select: { id: true } } } });
        if (!topic) throw new NotFoundException("post_not_found");
        if (topic.replies.length) throw new ConflictException("topic_has_replies");
        await tx.forumTopic.delete({ where: { id: t.id } });
      } else {
        const r = await tx.forumReply.findFirst({ where: { id: t.id, authorId: uid, status: { not: "hidden" } }, select: { topicId: true } });
        if (!r) throw new NotFoundException("post_not_found");
        await tx.forumReply.delete({ where: { id: t.id } });
        await recount(tx, r.topicId);
      }
    });
  }

  async like(t: Target, uid: string, on: boolean) {
    const post = await this.openPost(t);
    if (post.authorId === uid) throw new ForbiddenException("own_post");
    await this.known(uid);
    const key = t.type === "topic" ? { topicId: t.id } : { replyId: t.id };
    return this.prisma.$transaction(async (tx) => {
      if (on) await tx.forumLike.createMany({ data: [{ userId: uid, ...key }], skipDuplicates: true });
      else await tx.forumLike.deleteMany({ where: { userId: uid, ...key } });
      const likeCount = await tx.forumLike.count({ where: key });
      if (t.type === "topic") await tx.forumTopic.update({ where: { id: t.id }, data: { likeCount } });
      else await tx.forumReply.update({ where: { id: t.id }, data: { likeCount } });
      return { likeCount, liked: on };
    });
  }

  /** created: bu yazının ilk açık şikâyeti mi (bildirim yalnızca o zaman gider) */
  async report(t: Target, uid: string, reason: string) {
    const post = await this.openPost(t);
    if (post.authorId === uid) throw new ForbiddenException("own_post");
    await this.known(uid);
    const key = t.type === "topic" ? { topicId: t.id } : { replyId: t.id };
    const before = await this.prisma.forumReport.count({ where: { ...key, closedAt: null } });
    const { count } = await this.prisma.forumReport.createMany({ data: [{ userId: uid, reason, ...key }], skipDuplicates: true });
    return { created: count > 0 && before === 0 };
  }

  // ---- yönetim (yetkiyi site denetler)

  /** Onay bekleyenler ve açık şikâyetler */
  async queue() {
    const topic = { select: { id: true, title: true, body: true, authorId: true, status: true, createdAt: true } };
    const reply = { select: { id: true, body: true, authorId: true, status: true, createdAt: true, topic: { select: { id: true, title: true } } } };
    const [topics, replies, reports] = await Promise.all([
      this.prisma.forumTopic.findMany({ where: { status: "pending" }, orderBy: { id: "asc" }, take: 100, ...topic }),
      this.prisma.forumReply.findMany({ where: { status: "pending" }, orderBy: { id: "asc" }, take: 100, ...reply }),
      this.prisma.forumReport.findMany({ where: { closedAt: null }, orderBy: { id: "asc" }, take: 300, select: { userId: true, reason: true, createdAt: true, topic, reply } }),
    ]);
    return { topics, replies, reports };
  }

  async counts() {
    const [topics, pendingTopics, pendingReplies, reports] = await Promise.all([
      this.prisma.forumTopic.count({ where: { status: "open" } }),
      this.prisma.forumTopic.count({ where: { status: "pending" } }),
      this.prisma.forumReply.count({ where: { status: "pending" } }),
      this.prisma.forumReport.count({ where: { closedAt: null } }),
    ]);
    return { topics, pending: pendingTopics + pendingReplies, waiting: pendingTopics + pendingReplies + reports };
  }

  async moderate(t: Target, action: ModAction) {
    const key = t.type === "topic" ? { topicId: t.id } : { replyId: t.id };
    await this.prisma.$transaction(async (tx) => {
      // Onay yetkisi yalnızca bekleyen yazıya işler: gizlenmiş yazı bununla geri açılmaz, şikâyet kapanmaz
      if (action === "approve") {
        const waiting = { where: { id: t.id, status: "pending" }, data: { status: "open" } };
        const { count } = t.type === "topic" ? await tx.forumTopic.updateMany(waiting) : await tx.forumReply.updateMany(waiting);
        if (!count) throw new NotFoundException("post_not_found");
        if (t.type === "reply") await recount(tx, (await tx.forumReply.findUniqueOrThrow({ where: { id: t.id }, select: { topicId: true } })).topicId);
        return;
      }
      const post = t.type === "topic" ? await tx.forumTopic.findUnique({ where: { id: t.id }, select: { id: true } }) : await tx.forumReply.findUnique({ where: { id: t.id }, select: { topicId: true } });
      if (!post) throw new NotFoundException("post_not_found");
      if (action === "lock" || action === "unlock") {
        if (t.type !== "topic") throw new BadRequestException("bad_request");
        await tx.forumTopic.update({ where: { id: t.id }, data: { locked: action === "lock" } });
        return;
      }
      if (action === "delete") {
        if (t.type === "topic") await tx.forumTopic.delete({ where: { id: t.id } });
        else await tx.forumReply.delete({ where: { id: t.id } });
      } else {
        if (action !== "dismiss") {
          const data = { status: action === "show" ? "open" : "hidden" };
          if (t.type === "topic") await tx.forumTopic.update({ where: { id: t.id }, data });
          else await tx.forumReply.update({ where: { id: t.id }, data });
        }
        await tx.forumReport.updateMany({ where: { ...key, closedAt: null }, data: { closedAt: new Date() } });
      }
      if ("topicId" in post) await recount(tx, post.topicId);
    });
  }

  /** Arama motoruna verilecek konular (dolu olanlar; ölçü sitedeki noindex ile aynı) */
  async sitemap() {
    return this.prisma.$queryRaw<{ id: number; title: string; at: Date; kind: string; gameId: number | null; gameName: string | null }[]>`
      SELECT id, title, last_post_at AS at, kind, game_id AS "gameId", game_name AS "gameName" FROM forum_topics
      WHERE status = 'open' AND (reply_count > 0 OR length(body) >= 300)
      ORDER BY id DESC LIMIT 5000`;
  }

  // ---- ortak

  private async known(uid: string) {
    const u = await this.prisma.user.findUnique({ where: { id: uid }, select: { createdAt: true } });
    if (!u) throw new NotFoundException("user_not_found");
    return u;
  }

  private async openPost(t: Target) {
    const post = t.type === "topic" ? await this.prisma.forumTopic.findFirst({ where: { id: t.id, status: "open" }, select: { authorId: true } }) : await this.prisma.forumReply.findFirst({ where: { id: t.id, status: "open", topic: { status: "open" } }, select: { authorId: true } });
    if (!post) throw new NotFoundException("post_not_found");
    return post;
  }

  private async needsReview(uid: string, text: string, trusted: boolean) {
    if (trusted || !LINK.test(text)) return false;
    const where = { authorId: uid, status: "open" };
    const [t, r] = await Promise.all([this.prisma.forumTopic.count({ where }), this.prisma.forumReply.count({ where })]);
    return t + r < LINK_TRUST_POSTS;
  }
}

/**
 * Yazmadan önceki ortak denetim. Üye kilidi sayesinde aynı anda gönderilen yüz istek de tek tek sayılır;
 * site üç kopya çalıştığı için bu sınır sitede değil burada.
 */
async function admit(tx: Prisma.TransactionClient, uid: string, body: string) {
  if (!(await tx.user.findUnique({ where: { id: uid }, select: { id: true } }))) throw new NotFoundException("user_not_found");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`forum:${uid}`}, 0))`;
  const since = (ms: number) => ({ gt: new Date(Date.now() - ms) });
  const minute = { where: { authorId: uid, createdAt: since(60_000) } };
  if ((await tx.forumTopic.count(minute)) + (await tx.forumReply.count(minute)) >= POSTS_PER_MINUTE) throw new HttpException("rate_limited", 429);
  // Kısa cevaplar ("teşekkürler") tekrar edebilir; uzun yazının aynısı bir gün içinde ikinci kez gönderilmez
  if (body.length < 40) return;
  const same = { where: { authorId: uid, body, createdAt: since(DAY) }, select: { id: true } };
  if ((await tx.forumTopic.findFirst(same)) || (await tx.forumReply.findFirst(same))) throw new ConflictException("duplicate_post");
}

/** Konunun yayındaki cevap sayısı ve son yazı anı */
async function recount(tx: Prisma.TransactionClient, topicId: number) {
  await tx.$executeRaw`
    UPDATE forum_topics t SET
      reply_count = (SELECT count(*) FROM forum_replies r WHERE r.topic_id = t.id AND r.status = 'open'),
      last_post_at = COALESCE((SELECT max(r.created_at) FROM forum_replies r WHERE r.topic_id = t.id AND r.status = 'open'), t.created_at)
    WHERE t.id = ${topicId}`;
}
