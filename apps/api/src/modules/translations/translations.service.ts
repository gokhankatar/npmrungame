import { createHash } from "node:crypto";
import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { ImportBody } from "./translations.dto.js";

const AGAIN_MS = 7 * 86_400_000;

/** Oyun çevirileri: bir kez çevrilen metin burada durur, açan üyenin uygulaması paketi indirir */
@Injectable()
export class TranslationsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** all: yayında olmayanlar da (kanal sahibi) */
  async games(uid: string | null, all: boolean) {
    const rows = await this.prisma.gameTranslation.findMany({
      where: all ? {} : { published: true },
      orderBy: { name: "asc" },
      include: { _count: { select: { lines: true } }, users: { where: { userId: uid ?? "" }, select: { minutes: true } }, requests: { where: { userId: uid ?? "" }, select: { status: true } }, patch: { select: { fileName: true, size: true } } },
    });
    return rows.map((g) => ({
      slug: g.slug,
      name: g.name,
      processes: g.processes,
      published: g.published,
      version: g.version,
      lines: g._count.lines,
      opened: g.users.length > 0,
      minutes: g.users[0]?.minutes ?? 0,
      request: g.requests[0]?.status ?? null,
      patch: g.patch,
    }));
  }

  /** Erişim koşulunu (seviye, jeton) site denetler; burada yalnızca kaydedilir. İkinci kez açmak bir şey değiştirmez */
  async open(slug: string, uid: string): Promise<{ opened: true }> {
    await this.game(slug);
    if (!(await this.prisma.user.count({ where: { id: uid } }))) throw new NotFoundException("user_not_found");
    await this.prisma.gameTranslationUser.createMany({ data: [{ slug, userId: uid }], skipDuplicates: true });
    return { opened: true };
  }

  /** created: yeni istek mi (bildirim yalnızca o zaman gider). Reddedilen bir hafta sonra yeniden isteyebilir */
  async request(slug: string, uid: string): Promise<{ created: boolean }> {
    await this.game(slug);
    if (!(await this.prisma.user.count({ where: { id: uid } }))) throw new NotFoundException("user_not_found");
    const where = { slug, userId: uid };
    const { count } = await this.prisma.gameTranslationRequest.createMany({ data: [where], skipDuplicates: true });
    if (count) return { created: true };
    const again = await this.prisma.gameTranslationRequest.updateMany({
      where: { ...where, status: "rejected", decidedAt: { lt: new Date(Date.now() - AGAIN_MS) } },
      data: { status: "pending", createdAt: new Date(), decidedAt: null },
    });
    return { created: again.count > 0 };
  }

  /** Onay oyunu üyeye açar. changed: karar şimdi mi verildi (çift tıklamada ikinci bildirim gitmesin) */
  async decide(slug: string, uid: string, approve: boolean): Promise<{ changed: boolean; name: string }> {
    const g = await this.game(slug);
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.gameTranslationRequest.updateMany({
        where: { slug, userId: uid, status: "pending" },
        data: { status: approve ? "approved" : "rejected", decidedAt: new Date() },
      });
      if (count && approve) await tx.gameTranslationUser.createMany({ data: [{ slug, userId: uid }], skipDuplicates: true });
      return { changed: count > 0, name: g.name };
    });
  }

  /** Kanal sahibinin kartı: bekleyen istekler ve kullananlar */
  async overview() {
    const game = { select: { name: true } };
    const [requests, users] = await Promise.all([
      this.prisma.gameTranslationRequest.findMany({ where: { status: "pending" }, orderBy: { createdAt: "asc" }, take: 200, include: { game } }),
      this.prisma.gameTranslationUser.findMany({ orderBy: [{ lastUsedAt: { sort: "desc", nulls: "last" } }, { openedAt: "desc" }], take: 200, include: { game } }),
    ]);
    return {
      requests: requests.map((r) => ({ slug: r.slug, game: r.game.name, uid: r.userId, atMs: r.createdAt.getTime() })),
      users: users.map((u) => ({ slug: u.slug, game: u.game.name, uid: u.userId, minutes: u.minutes, openedAtMs: u.openedAt.getTime(), lastUsedAtMs: u.lastUsedAt?.getTime() ?? null, patchAtMs: u.patchAt?.getTime() ?? null })),
    };
  }

  async pack(slug: string, uid: string) {
    const g = await this.game(slug);
    if (!(await this.prisma.gameTranslationUser.count({ where: { slug, userId: uid } }))) throw new ForbiddenException("not_opened");
    const lines = await this.prisma.gameTranslationLine.findMany({ where: { slug }, select: { key: true, en: true, tr: true } });
    return { slug, name: g.name, processes: g.processes, version: g.version, lines };
  }

  /** Yama dosyası, yalnızca oyunu açmış üyeye; indirdiği an kaydedilir */
  async patch(slug: string, uid: string) {
    await this.game(slug);
    if (!(await this.prisma.gameTranslationUser.count({ where: { slug, userId: uid } }))) throw new ForbiddenException("not_opened");
    const p = await this.prisma.gameTranslationPatch.findUnique({ where: { slug } });
    if (!p) throw new NotFoundException("patch_not_found");
    await this.prisma.gameTranslationUser.updateMany({ where: { slug, userId: uid }, data: { patchAt: new Date() } });
    return { fileName: p.fileName, data: Buffer.from(p.data).toString("base64") };
  }

  async setPatch(slug: string, fileName: string, file: Buffer) {
    await this.game(slug);
    const row = { fileName, size: file.length, sha256: createHash("sha256").update(file).digest("hex"), data: new Uint8Array(file) };
    await this.prisma.gameTranslationPatch.upsert({ where: { slug }, create: { slug, ...row }, update: row });
    return { size: row.size, sha256: row.sha256 };
  }

  async usage(slug: string, uid: string, minutes: number): Promise<void> {
    const r = await this.prisma.gameTranslationUser.updateMany({ where: { slug, userId: uid }, data: { minutes: { increment: minutes }, lastUsedAt: new Date() } });
    if (!r.count) throw new ForbiddenException("not_opened");
  }

  /** Gelen satırlar eklenir ya da güncellenir, listede olmayan eski satır kalır. Satır ya da süreç adı değiştiyse sürüm artar (uygulamalar paketi yeniden alır) */
  async import(slug: string, { name, processes, lines }: ImportBody) {
    const keys = lines.map((l) => l.key);
    return this.prisma.$transaction(
      async (tx) => {
        const old = await tx.gameTranslation.findUnique({ where: { slug }, select: { processes: true } });
        await tx.gameTranslation.upsert({ where: { slug }, create: { slug, name, processes }, update: { name, processes } });
        const changed = await tx.$executeRaw`
          INSERT INTO game_translation_lines (slug, key, en, tr)
          SELECT DISTINCT ON (x.k) ${slug}, x.k, x.e, x.t FROM unnest(${keys}::text[], ${lines.map((l) => l.en)}::text[], ${lines.map((l) => l.tr)}::text[]) AS x(k, e, t)
          ON CONFLICT (slug, key) DO UPDATE SET en = EXCLUDED.en, tr = EXCLUDED.tr
          WHERE (game_translation_lines.en, game_translation_lines.tr) IS DISTINCT FROM (EXCLUDED.en, EXCLUDED.tr)`;
        const renamed = !!old && old.processes.join() !== processes.join();
        const g = await tx.gameTranslation.update({ where: { slug }, data: changed || renamed ? { version: { increment: 1 } } : {} });
        return { changed, version: g.version };
      },
      { timeout: 30_000 }
    );
  }

  async publish(slug: string, published: boolean): Promise<void> {
    await this.game(slug);
    await this.prisma.gameTranslation.update({ where: { slug }, data: { published } });
  }

  private async game(slug: string) {
    const g = await this.prisma.gameTranslation.findUnique({ where: { slug } });
    if (!g) throw new NotFoundException("game_not_found");
    return g;
  }
}
