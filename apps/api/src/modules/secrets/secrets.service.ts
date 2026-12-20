import { ForbiddenException, Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { secretBox, type SecretBox } from "@npmrungame/db";
import type { PrivateUserKey } from "@npmrungame/shared/privateFields";
import { ENV, type Env } from "../../config/env.js";
import { ensureUser } from "../../infra/prisma/ensure-user.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";

type Secrets = Partial<Record<PrivateUserKey, string | number>>;

/** E-posta users tablosunda düz durur (aranıyor); ötekiler user_secrets'ta şifreli */
@Injectable()
export class SecretsService {
  private readonly sealer: SecretBox | null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env
  ) {
    this.sealer = env.SECRETS_KEY ? secretBox(env.SECRETS_KEY) : null;
  }

  private get box(): SecretBox {
    if (!this.sealer) throw new ServiceUnavailableException("secrets_not_configured");
    return this.sealer;
  }

  async read(uid: string): Promise<Secrets> {
    const box = this.box;
    const u = await this.prisma.user.findUnique({ where: { id: uid }, select: { email: true, secrets: true } });
    return {
      ...(u?.email ? { email: u.email } : {}),
      ...Object.fromEntries((u?.secrets ?? []).map((s) => [s.name, box.open(uid, s.name, s.value)])),
    };
  }

  /** Bütün üyelerin istenen alanları (taramalar için). Hiçbiri olmayan üye listede yer almaz */
  async readAll(names: PrivateUserKey[]): Promise<Record<string, Secrets>> {
    const box = this.box;
    const [emails, secrets] = await Promise.all([
      names.includes("email") ? this.prisma.user.findMany({ where: { email: { not: null } }, select: { id: true, email: true } }) : [],
      this.prisma.userSecret.findMany({ where: { name: { in: names } } }),
    ]);
    const out: Record<string, Secrets> = {};
    for (const u of emails) (out[u.id] ??= {}).email = u.email!;
    for (const s of secrets) (out[s.userId] ??= {})[s.name as PrivateUserKey] = box.open(s.userId, s.name, s.value);
    return out;
  }

  /** Alanlar birbirinden bağımsız yazılır: aynı anda yenilenen iki platformun oturumu birbirini ezmez */
  async save(uid: string, patch: Record<string, string | number | null>, create: boolean): Promise<{ saved: boolean }> {
    const box = this.box;
    return this.prisma.$transaction(async (tx) => {
      if (create) await ensureUser(tx, uid);
      // Silinmiş üyenin devam eden taraması kaydı geri getirmesin
      else if (!(await tx.user.count({ where: { id: uid } }))) return { saved: false };
      for (const [name, value] of Object.entries(patch)) {
        if (name === "email") {
          // Adres doğrulanmış oturumdan gelir: silinmiş eski hesapta kalmışsa yeni sahibine geçer
          await tx.user.updateMany({ where: { email: String(value), id: { not: uid } }, data: { email: null } });
          await tx.user.update({ where: { id: uid }, data: { email: String(value) } });
        } else if (value === null) {
          await tx.userSecret.deleteMany({ where: { userId: uid, name } });
        } else {
          const sealed = box.seal(uid, name, value);
          await tx.userSecret.upsert({ where: { userId_name: { userId: uid, name } }, create: { userId: uid, name, value: sealed }, update: { value: sealed } });
        }
      }
      return { saved: true };
    });
  }

  async emailTaken(email: string): Promise<boolean> {
    return (await this.prisma.user.count({ where: { email: { equals: email, mode: "insensitive" } } })) > 0;
  }

  async removeUser(uid: string): Promise<void> {
    if (uid === this.env.OWNER_UID) throw new ForbiddenException("owner");
    await this.prisma.user.deleteMany({ where: { id: uid } });
  }
}
