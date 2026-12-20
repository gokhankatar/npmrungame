import type { PrismaClient } from "../generated/client.js";
import type { Backup } from "./backup.js";

const at = (ms: unknown) => {
  if (typeof ms !== "number" || !Number.isInteger(ms) || ms <= 0) throw new Error(`geçersiz zaman: ${ms}`);
  return new Date(ms);
};

export function chatRows(b: Backup) {
  const conversations = new Map<string, { id: string; userA: string; userB: string; lastText: string; lastFrom: string; lastAt: Date }>();
  const states = new Map<string, { conversationId: string; userId: string; readAt: Date | null; archivedAt: Date | null; clearedAt: Date | null }>();
  const messages: { conversationId: string; id: string; from: string; text: string; createdAt: Date }[] = [];
  const state = (conversationId: string, userId: string) => {
    const c = conversations.get(conversationId);
    if (!c || (c.userA !== userId && c.userB !== userId)) throw new Error(`sohbeti olmayan kayıt: ${conversationId}`);
    const key = `${conversationId}/${userId}`, s = states.get(key) ?? { conversationId, userId, readAt: null, archivedAt: null, clearedAt: null };
    states.set(key, s);
    return s;
  };
  for (const { id, data: d } of b.in("conversations")) {
    const [userA, userB, ...rest] = [...d.participants].sort() as string[];
    if (!userA || !userB || rest.length || id !== `${userA}_${userB}`) throw new Error(`bozuk sohbet: ${id}`);
    conversations.set(id, { id, userA, userB, lastText: String(d.lastText), lastFrom: String(d.lastFrom), lastAt: at(d.lastAtMs) });
    for (const [uid, ms] of Object.entries(d.readAt ?? {})) if (ms) state(id, uid).readAt = at(ms);
  }
  for (const { path, data: d } of b.docs) {
    const p = path.split("/");
    if (p[0] === "conversations" && p[2] === "messages" && p.length === 4) {
      const c = conversations.get(p[1]!);
      if (!c || (d.from !== c.userA && d.from !== c.userB) || typeof d.text !== "string" || !d.text) throw new Error(`bozuk mesaj: ${path}`);
      messages.push({ conversationId: c.id, id: p[3]!, from: d.from as string, text: d.text, createdAt: at(d.createdAtMs) });
    }
    if (p[0] === "registered_users" && p[2] === "chat_archive" && p.length === 4) {
      const s = state([p[1]!, p[3]!].sort().join("_"), p[1]!);
      if (d.archivedAtMs) s.archivedAt = at(d.archivedAtMs);
      if (d.clearedAtMs) s.clearedAt = at(d.clearedAtMs);
    }
  }
  return { conversations: [...conversations.values()], messages, states: [...states.values()] };
}
type Rows = ReturnType<typeof chatRows>;

/** Yalnızca eksikleri ekler: geçişten sonra eski sayfadan yazılmış bir mesaj kalırsa yeniden çalıştırılabilir */
export async function importChat(prisma: PrismaClient, { conversations, messages, states }: Rows) {
  await prisma.$transaction(async (tx) => {
    await tx.conversation.createMany({ data: conversations, skipDuplicates: true });
    for (const { id, lastText, lastFrom, lastAt } of conversations) await tx.conversation.updateMany({ where: { id, lastAt: { lt: lastAt } }, data: { lastText, lastFrom, lastAt } });
    await tx.chatMessage.createMany({ data: messages, skipDuplicates: true });
    await tx.chatState.createMany({ data: states, skipDuplicates: true });
  });
}

/** Yedekteki her satır her alanıyla yerinde mi. Yedekten sonra değişen sohbet ve okundu bilgisi fark sayılmaz */
export async function compareChat(prisma: PrismaClient, rows: Rows, readTime: string) {
  const since = new Date(readTime).getTime(), diffs: string[] = [];
  let newer = 0;
  const check = <T extends object>(table: string, want: T[], got: T[], key: (r: T) => string, changed: (r: T) => number) => {
    const left = new Map(got.map((r) => [key(r), r]));
    for (const w of want) {
      const g = left.get(key(w));
      left.delete(key(w));
      if (!g) diffs.push(`${table} yok: ${key(w)}`);
      else if (Object.entries(w).some(([k, v]) => +(v as any) !== +(g as any)[k] && v !== (g as any)[k])) changed(g) > since ? newer++ : diffs.push(`${table} farklı: ${key(w)}`);
    }
    for (const [k, g] of left) changed(g) > since ? newer++ : diffs.push(`${table} fazla: ${k}`);
  };
  check("sohbet", rows.conversations, await prisma.conversation.findMany(), (r) => r.id, (r) => +r.lastAt);
  check("mesaj", rows.messages, await prisma.chatMessage.findMany(), (r) => `${r.conversationId}/${r.id}`, (r) => +r.createdAt);
  check("durum", rows.states, await prisma.chatState.findMany(), (r) => `${r.conversationId}/${r.userId}`, (r) => Math.max(+(r.readAt ?? 0), +(r.archivedAt ?? 0), +(r.clearedAt ?? 0)));
  return { diffs, newer };
}
