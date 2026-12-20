import { encodeDoc, isDocPath, sameValue, splitPath, type DocData } from "@npmrungame/shared/docs";
import type { PrismaClient } from "../generated/client.js";
import type { Backup } from "./backup.js";

/** Kendi tablosu olanlar: burada atlanır (lists, quiz, chat ve secrets parçaları taşıdı) */
const OWN_TABLE = [
  /^(user_games|completed_games|completed_games_2026|current_games|upcoming_games|to_play_games|target_2026_games|quiz_\w+|conversations|user_private)\//,
  /^registered_users\/[^/]+\/chat_archive\//,
];

/** Kaydın açılış anı: yoksa 1970 (yeni üye postası eski hesaplara gitmesin diye "şimdi" yazılmaz) */
function bornAt(d: Record<string, unknown>): Date {
  const v = d["createdAt"] ?? d["createdAtMs"];
  const t = v instanceof Date ? v : new Date(typeof v === "number" || typeof v === "string" ? v : 0);
  return Number.isNaN(t.getTime()) ? new Date(0) : t;
}

export function docRows(b: Backup) {
  const skipped = b.docs.filter((d) => OWN_TABLE.some((r) => r.test(d.path)));
  const docs = b.docs
    .filter((d) => !skipped.includes(d))
    .map((d) => {
      if (!isDocPath(d.path)) throw new Error(`taşınamayan yol: ${d.path}`);
      return { ...splitPath(d.path), data: encodeDoc(d.data) as DocData, createdAt: bornAt(d.data) };
    });
  return { docs, skipped };
}
type Rows = ReturnType<typeof docRows>;
const key = (d: { collection: string; id: string }) => `${d.collection}/${d.id}`;

export async function importDocs(prisma: PrismaClient, { docs }: Rows) {
  for (let i = 0; i < docs.length; i += 500) {
    await prisma.doc.createMany({ data: docs.slice(i, i + 500).map((d) => ({ ...d, data: d.data as object, updatedAt: d.createdAt })), skipDuplicates: true });
  }
}

export async function compareDocs(prisma: PrismaClient, { docs }: Rows, readTime: string) {
  const got = new Map((await prisma.doc.findMany()).map((d) => [key(d), d]));
  const diffs: string[] = [];
  let newer = 0;
  const late = (d: { updatedAt: Date }) => d.updatedAt > new Date(readTime);
  for (const d of docs) {
    const g = got.get(key(d));
    got.delete(key(d));
    if (!g) diffs.push(`yok: ${key(d)}`);
    else if (!sameValue(g.data, d.data)) late(g) ? newer++ : diffs.push(`farklı: ${key(d)}`);
  }
  for (const [k, g] of got) late(g) ? newer++ : diffs.push(`fazla: ${k}`);
  return { diffs, newer };
}
