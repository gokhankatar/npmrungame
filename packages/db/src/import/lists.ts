import { isDeepStrictEqual } from "node:util";
import type { Prisma, PrismaClient } from "../generated/client.js";
import { GameList } from "../generated/enums.js";
import type { Backup } from "./backup.js";
import { userRows } from "./users.js";

/** Kanal hesabının listeleri kök koleksiyonlarda (apps/web/app/utils/games/channelOwnerGames.ts ile aynı) */
const ROOT: Record<string, GameList> = {
  current_games: "current_games",
  completed_games: "completed_games",
  completed_games_2026: "target_2026_games",
  upcoming_games: "upcoming_games",
  to_play_games: "to_play_games",
};
const iso = (v: unknown) => JSON.parse(JSON.stringify(v)) as Record<string, unknown>;

export function listRows(b: Backup, ownerUid: string) {
  const users = userRows(b);
  const items = b.docs.flatMap(({ path, data }) => {
    const s = path.split("/");
    const root = s.length === 2 ? ROOT[s[0]!] : undefined;
    const own = s.length === 4 && s[0] === "user_games";
    if (!root && !own) return [];
    const userId = root ? ownerUid : s[1]!;
    if (own && userId === ownerUid) throw new Error(`${path}: kanal hesabının listesi iki yerde`);
    if (own && !(s[2]! in GameList)) throw new Error(`${path}: bilinmeyen liste`);
    const { createdAt, ...game } = data;
    if (createdAt !== undefined && !(createdAt instanceof Date)) throw new Error(`${path}: createdAt tarih değil`);
    return [{ userId, list: root ?? (s[2] as GameList), id: s.at(-1)!, game: iso(game), createdAt: createdAt ?? null }];
  });
  const known = new Set(users.map((u) => u.id));
  const orphan = [...new Set(items.filter((i) => !known.has(i.userId)).map((i) => i.userId))];
  if (orphan.length) throw new Error(`hesabı olmayan liste: ${orphan.join(", ")}`);
  return { users, items };
}

/** Listeleri yedekteki haliyle doldurur; her satır geri okunup karşılaştırılır, tutmazsa hiçbir şey yazılmaz */
export async function importLists(prisma: PrismaClient, { users, items }: ReturnType<typeof listRows>) {
  await prisma.$transaction(
    async (tx) => {
      for (const u of users) await tx.user.upsert({ where: { id: u.id }, create: u, update: u });
      await tx.listItem.deleteMany();
      await tx.listItem.createMany({ data: items.map((i) => ({ ...i, game: i.game as Prisma.InputJsonObject })) });
      const key = (r: { userId: string; list: string; id: string }) => `${r.userId}/${r.list}/${r.id}`;
      const got = new Map((await tx.listItem.findMany()).map((r) => [key(r), r]));
      const bad = items.filter((i) => !isDeepStrictEqual(got.get(key(i)), i)).map(key);
      if (bad.length || got.size !== items.length) throw new Error(`karşılaştırma tutmadı (${bad.length}, ${got.size}/${items.length}), geri alındı: ${bad.slice(0, 10).join(", ")}`);
    },
    { timeout: 120_000, isolationLevel: "Serializable" }
  );
}
