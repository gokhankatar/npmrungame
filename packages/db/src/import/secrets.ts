import type { PrismaClient } from "../generated/client.js";
import type { SecretBox } from "../secret-box.js";
import type { Backup } from "./backup.js";
import { userRows } from "./users.js";

export function secretRows(b: Backup) {
  const known = new Set(b.in("registered_users").map((u) => u.id));
  const items = b.in("user_private").flatMap(({ id, data }) =>
    Object.entries(data).flatMap(([name, value]) => {
      if (name === "email" || value === null || value === "") return [];
      if (typeof value !== "string" && typeof value !== "number") throw new Error(`${id}/${name}: beklenmeyen tür`);
      if (!known.has(id)) throw new Error(`hesabı olmayan gizli kayıt: ${id}`);
      return [{ userId: id, name, value: value as string | number }];
    })
  );
  return { users: userRows(b), items };
}
type Rows = ReturnType<typeof secretRows>;

/** Yalnızca eksikleri yazar: site iki yere birden yazarken çalışır, PostgreSQL'deki daha yeni değerin üstüne geçmez */
export async function importSecrets(prisma: PrismaClient, { users, items }: Rows, box: SecretBox) {
  await prisma.user.createMany({ data: users, skipDuplicates: true });
  for (const u of users) if (u.email) await prisma.user.updateMany({ where: { id: u.id, email: null }, data: { email: u.email } });
  await prisma.userSecret.createMany({ data: items.map((i) => ({ userId: i.userId, name: i.name, value: box.seal(i.userId, i.name, i.value) })), skipDuplicates: true });
}

/** Fark listesi (değerler yazılmaz). Yedekten sonra değişen kayıt fark sayılmaz */
export async function compareSecrets(prisma: PrismaClient, { users, items }: Rows, box: SecretBox, readTime: string) {
  const key = (r: { userId: string; name: string }) => `${r.userId}/${r.name}`;
  const got = new Map((await prisma.userSecret.findMany()).map((r) => [key(r), r]));
  const diffs: string[] = [];
  let newer = 0;
  for (const i of items) {
    const g = got.get(key(i));
    got.delete(key(i));
    if (!g) diffs.push(`yok: ${key(i)}`);
    else if (box.open(g.userId, g.name, g.value) !== i.value) g.updatedAt > new Date(readTime) ? newer++ : diffs.push(`farklı: ${key(i)}`);
  }
  for (const [k, g] of got) g.updatedAt > new Date(readTime) ? newer++ : diffs.push(`fazla: ${k}`);
  const emails = new Map((await prisma.user.findMany({ select: { id: true, email: true } })).map((u) => [u.id, u.email]));
  for (const u of users) if (emails.get(u.id) !== u.email) diffs.push(`e-posta: ${u.id}`);
  return { diffs, newer };
}
