import type { Prisma } from "@npmrungame/db";

/** Hesap satırı yoksa açar. `upsert` aynı anda gelen iki istekte birini hatayla düşürüyor; bu düşürmez */
export const ensureUser = (tx: Prisma.TransactionClient, id: string) => tx.user.createMany({ data: { id }, skipDuplicates: true });
