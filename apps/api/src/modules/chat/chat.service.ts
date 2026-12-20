import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, type OnModuleInit } from "@nestjs/common";
import { CHAT_THREAD_LIMIT, chatConversationId, type ChatConversation, type ChatMessage } from "@npmrungame/shared/chat";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { LiveGateway } from "../live/live.gateway.js";
import { LiveService } from "../live/live.service.js";
import type { SendBody, StateBody } from "./chat.dto.js";

const PREVIEW = 140;
const ms = (d: Date | null | undefined) => d?.getTime() ?? 0;
const toMessage = (m: { id: string; from: string; text: string; createdAt: Date }): ChatMessage => ({ id: m.id, from: m.from, text: m.text, createdAtMs: ms(m.createdAt) });
/** Çok baytlı karakteri (emoji) ortadan bölmez */
const preview = (s: string) => {
  let out = "";
  for (const ch of s) {
    if (out.length + ch.length > PREVIEW) break;
    out += ch;
  }
  return out;
};

@Injectable()
export class ChatService implements OnModuleInit {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LiveService) private readonly live: LiveService,
    @Inject(LiveGateway) private readonly gateway: LiveGateway
  ) {}

  onModuleInit() {
    // "yazıyor…" saklanmaz; yalnızca aralarında sohbet olanlara iletilir
    this.gateway.on("typing", async (me, { to }) => {
      if (typeof to !== "string" || to === me || to.length > 128) return;
      if (await this.prisma.conversation.count({ where: { id: chatConversationId(me, to) } })) await this.live.publish([to], { type: "chat.typing", other: me });
    });
  }

  async list(me: string): Promise<ChatConversation[]> {
    const rows = await this.prisma.conversation.findMany({
      where: { OR: [{ userA: me }, { userB: me }] },
      include: { states: { where: { userId: me } } },
      orderBy: { lastAt: "desc" },
      take: 500,
    });
    return rows.map((c) => {
      const s = c.states[0];
      return {
        id: c.id,
        otherUid: c.userA === me ? c.userB : c.userA,
        lastText: c.lastText,
        lastFrom: c.lastFrom,
        lastAtMs: ms(c.lastAt),
        unread: !!c.lastFrom && c.lastFrom !== me && c.lastAt.getTime() > ms(s?.readAt),
        archivedAtMs: ms(s?.archivedAt),
        clearedAtMs: ms(s?.clearedAt),
      };
    });
  }

  /** Son mesajlar, eskiden yeniye; bende silinenler gelmez */
  async thread(me: string, other: string): Promise<{ messages: ChatMessage[]; peerReadAtMs: number }> {
    const id = chatConversationId(me, other);
    const states = await this.prisma.chatState.findMany({ where: { conversationId: id } });
    const of = (uid: string) => states.find((s) => s.userId === uid);
    const cleared = of(me)?.clearedAt;
    const rows = await this.prisma.chatMessage.findMany({
      where: { conversationId: id, ...(cleared ? { createdAt: { gt: cleared } } : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: CHAT_THREAD_LIMIT,
    });
    return { messages: rows.reverse().map(toMessage), peerReadAtMs: ms(of(other)?.readAt) };
  }

  async send(me: string, other: string, { id, text }: SendBody): Promise<ChatMessage> {
    if (me === other) throw new BadRequestException("self");
    const conversationId = chatConversationId(me, other);
    const { message, fresh } = await this.prisma.$transaction(async (tx) => {
      const [userA, userB] = [me, other].sort() as [string, string];
      const now = new Date();
      await tx.conversation.createMany({ data: { id: conversationId, userA, userB, lastText: "", lastFrom: "", lastAt: now }, skipDuplicates: true });
      // Aynı sohbete aynı anda yazanlar sıraya girer: saat ve önizleme son mesajla tutarlı kalır
      const [conv] = await tx.$queryRaw<{ last_at: Date }[]>`SELECT last_at FROM conversations WHERE id = ${conversationId} FOR UPDATE`;
      const old = await tx.chatMessage.findUnique({ where: { conversationId_id: { conversationId, id } } });
      if (old) {
        if (old.from !== me) throw new ConflictException("bad_message");
        return { message: old, fresh: false };
      }
      const createdAt = new Date(Math.max(Date.now(), conv!.last_at.getTime() + 1));
      const message = await tx.chatMessage.create({ data: { conversationId, id, from: me, text, createdAt } });
      await tx.conversation.update({ where: { id: conversationId }, data: { lastText: preview(text), lastFrom: me, lastAt: createdAt } });
      await tx.chatState.upsert({
        where: { conversationId_userId: { conversationId, userId: me } },
        create: { conversationId, userId: me, readAt: createdAt },
        update: { readAt: createdAt },
      });
      return { message, fresh: true };
    });
    const out = toMessage(message);
    if (fresh) await this.tell(me, other, (o) => ({ type: "chat.message", other: o, message: out }));
    return out;
  }

  /** Yalnızca kendi mesajı. Son mesajsa listedeki önizleme boşalır (sayfa "mesaj silindi" gösterir) */
  async remove(me: string, other: string, id: string): Promise<void> {
    const conversationId = chatConversationId(me, other);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM conversations WHERE id = ${conversationId} FOR UPDATE`;
      const last = await tx.chatMessage.findFirst({ where: { conversationId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } });
      const { count } = await tx.chatMessage.deleteMany({ where: { conversationId, id, from: me } });
      if (!count) throw new NotFoundException("no_message");
      if (last?.id === id) await tx.conversation.update({ where: { id: conversationId }, data: { lastText: "" } });
    });
    await this.tell(me, other, (o) => ({ type: "chat.deleted", other: o, id }));
  }

  async state(me: string, other: string, action: StateBody["action"]): Promise<void> {
    const conversationId = chatConversationId(me, other);
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId }, select: { lastAt: true } });
    if (!conv) throw new NotFoundException("no_conversation");
    const now = new Date(Math.max(Date.now(), conv.lastAt.getTime()));
    const data = {
      read: { readAt: now },
      archive: { archivedAt: now },
      unarchive: { archivedAt: null },
      clear: { clearedAt: now, archivedAt: null },
    }[action];
    await this.prisma.chatState.upsert({
      where: { conversationId_userId: { conversationId, userId: me } },
      create: { conversationId, userId: me, ...data },
      update: data,
    });
    if (action === "read") await this.tell(me, other, (o, self) => ({ type: "chat.read", other: o, mine: self, atMs: now.getTime() }));
    // Arşiv ve silme yalnızca beni ilgilendirir: öteki açık sayfalarım yenilensin
    else await this.live.publish([me], { type: "chat.list" });
  }

  /** İki tarafın da açık sayfalarına; "other" her birine göre karşı taraftır */
  private async tell(me: string, other: string, event: (other: string, self: boolean) => { type: string } & Record<string, unknown>) {
    await Promise.all([this.live.publish([other], event(me, false)), this.live.publish([me], event(other, true))]);
  }
}
