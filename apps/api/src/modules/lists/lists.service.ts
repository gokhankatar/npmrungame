import { randomUUID } from "node:crypto";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { GameList, Prisma } from "@npmrungame/db";
import { ensureUser } from "../../infra/prisma/ensure-user.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { Entry, MoveBody } from "./lists.dto.js";

/** Bir listede en fazla bu kadar oyun */
const LIST_MAX = 5_000;
/** Yalnızca listenin sahibi görür */
const PRIVATE_FIELDS = ["playNotes", "playNotesUpdatedAt", "suggestedByUid"];

export type GameItem = { itemId: string; createdAtMs: number | null; game: Record<string, unknown> };
export type GameLists = Partial<Record<GameList, GameItem[]>>;
type Tx = Prisma.TransactionClient;

@Injectable()
export class ListsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** own false: başkasının listesi, kişisel alanlar çıkarılır. En yeni eklenen önce */
  async read(uid: string, lists: GameList[], own: boolean): Promise<GameLists> {
    const rows = await this.prisma.listItem.findMany({
      where: { userId: uid, list: { in: lists } },
      orderBy: [{ createdAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    });
    const out: GameLists = Object.fromEntries(lists.map((l) => [l, []]));
    for (const r of rows) {
      const game = { ...(r.game as Record<string, unknown>) };
      if (!own) for (const f of PRIVATE_FIELDS) delete game[f];
      out[r.list]!.push({ itemId: r.id, createdAtMs: r.createdAt?.getTime() ?? null, game });
    }
    return out;
  }

  /** Bir listedeki tüm oyuncuların oyunları, yalnızca eşleştirme alanları (Radar: fiyat alarmı, çıkış tarihi). En fazla `max` satır */
  async allOf(list: GameList, max = 50_000): Promise<{ uid: string; id: string; name: string; steamAppId: number | null; igdbId: number | null; releaseDate: string | null }[]> {
    const rows = await this.prisma.listItem.findMany({ where: { list }, select: { userId: true, id: true, game: true }, take: max });
    return rows.map((r) => {
      const g = (r.game || {}) as Record<string, unknown>;
      const gid = String(g.id ?? "");
      const app = Number(g.steamAppId) || Number(gid.match(/^steam_(\d+)$/)?.[1] || 0);
      const day = [g.releaseDate, g.released].find((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d)) ?? null;
      return { uid: r.userId, id: r.id, name: String(g.name || ""), steamAppId: app > 0 ? app : null, igdbId: Number(g.igdbId) || (/^\d+$/.test(gid) ? Number(gid) : null), releaseDate: day };
    });
  }

  async counts(uid: string): Promise<Record<GameList, number>> {
    // "Bu yıl" listesi her yılı tutar: yalnızca içinde bulunulan yıl (Türkiye saati) sayılır
    const yearStart = new Date(Date.UTC(new Date(Date.now() + 3 * 3600_000).getUTCFullYear(), 0, 1) - 3 * 3600_000);
    const rows = await this.prisma.listItem.groupBy({
      by: ["list"],
      where: { userId: uid, OR: [{ list: { not: GameList.target_2026_games } }, { createdAt: { gte: yearStart } }] },
      _count: true,
    });
    const of = new Map(rows.map((r) => [r.list, r._count]));
    return Object.fromEntries(Object.values(GameList).map((l) => [l, of.get(l) ?? 0])) as Record<GameList, number>;
  }

  /** Aynı kimlik listede varsa eklenmez (added: false) */
  /** at: eklenme anı (yalnızca site, geçmişe dönük ekleme); yoksa şimdi */
  add(uid: string, entry: Entry, at?: number): Promise<{ added: boolean; itemId: string }> {
    return this.prisma.$transaction((tx) => this.insert(tx, uid, entry, at));
  }

  /** Yalnızca gönderilen alanlar değişir */
  async patch(uid: string, list: GameList, itemId: string, game: Record<string, unknown>) {
    const n = await this.prisma.$executeRaw`
      UPDATE list_items SET game = game || ${JSON.stringify(game)}::jsonb
      WHERE user_id = ${uid} AND list = ${list}::game_list AND id = ${itemId}`;
    if (!n) throw new NotFoundException("no_item");
  }

  async remove(uid: string, list: GameList, itemId: string) {
    const { count } = await this.prisma.listItem.deleteMany({ where: { userId: uid, list, id: itemId } });
    if (!count) throw new NotFoundException("no_item");
  }

  async clear(uid: string) {
    await this.prisma.listItem.deleteMany({ where: { userId: uid } });
  }

  /** Listeden alıp ötekilere koyar (ör. "oyunu bitirdim"); yarıda kalırsa hiçbiri olmaz */
  move(uid: string, { from, to }: MoveBody): Promise<{ added: boolean; itemId: string }[]> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.listItem.deleteMany({ where: { userId: uid, list: from.list, id: from.itemId } });
      if (!count) throw new NotFoundException("no_item");
      const out = [];
      for (const entry of to) out.push(await this.insert(tx, uid, entry));
      return out;
    });
  }

  private async insert(tx: Tx, uid: string, { list, itemId = randomUUID(), game }: Entry, at?: number) {
    await ensureUser(tx, uid);
    if ((await tx.listItem.count({ where: { userId: uid, list } })) >= LIST_MAX) throw new ConflictException("list_full");
    const { count } = await tx.listItem.createMany({
      data: { userId: uid, list, id: itemId, game: game as Prisma.InputJsonObject, createdAt: at ? new Date(at) : new Date() },
      skipDuplicates: true,
    });
    return { added: count === 1, itemId };
  }
}
