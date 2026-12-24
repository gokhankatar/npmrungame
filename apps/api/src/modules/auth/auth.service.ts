import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { hashPassword, verifyPassword, type User } from "@npmrungame/db";
import geoip from "geoip-country";
import type { DesktopUserRow, DeviceRow, SessionGrant, SessionUser } from "@npmrungame/shared/session";
import { AccessTokenService, type AuthUser } from "../../common/auth/access-token.service.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { RedisService } from "../../infra/redis/redis.service.js";
import { LiveService } from "../live/live.service.js";
import type { Device } from "./auth.dto.js";
import { LegacyFirebaseService } from "./legacy-firebase.js";

/** Cihaz bu kadar süre hiç açılmazsa yeniden giriş ister; her açılışta uzar */
const SESSION_DAYS = 60;
const SEEN_EVERY_MS = 5 * 60_000;
const MAX_SESSIONS = 30;
const CODE_TTL = 10 * 60, TICKET_TTL = 15 * 60, RESET_TTL = 60 * 60, HANDOFF_TTL = 2 * 60;
const CODE_TRIES = 6, CODE_WAIT = 45;
/** Tanınmayan cihaz kodu: 10 dakika, 6 deneme; en fazla bu kadar cihaz hatırlanır */
const LOGIN_TTL = 10 * 60, MAX_TRUSTED = 40;

const sha = (s: string) => createHash("sha256").update(s).digest();
const secret = () => randomBytes(32).toString("base64url");
const key = (kind: string, value: string) => `auth:${kind}:${sha(value).toString("base64url")}`;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const newUid = () => Array.from({ length: 28 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const tooMany = () => new HttpException("too_many", 429);

/** Giriş yapıldı: token çereze konur (yalnızca site sunucusu görür), grant tarayıcıya gider */
export type SignedIn = { token: string; grant: SessionGrant };
/** Şifre doğru ama cihaz ya da ülke tanınmıyor: site kodu postayla yollar, giriş kodla biter */
export type LoginChallenge = { verify: { ticket: string; code: string; email: string; ip: string; country: string; userAgent: string } };

/** IP'nin ülkesi (yerel veritabanından; IP dışarı gönderilmez). Bilinmiyorsa boş */
export function countryOf(ip: string): string {
  try {
    return geoip.lookup(ip.replace(/^::ffff:/, ""))?.country ?? "";
  } catch {
    return "";
  }
}

/** Uygulamanın sürümü tarayıcı kimliğinde: eski adı "npmrungame/1.0.0", şimdiki "npmrungame-desktop/1.0.2" */
export const desktopVersion = (ua: string) => ua.match(/npmrungame(?:-desktop|-connector)?\/(\d+\.\d+\.\d+)/)?.[1] ?? null;

@Injectable()
export class AuthService {
  /** Olmayan hesapta da aynı süre harcansın: kayıtlı e-postalar süreden anlaşılmasın */
  private readonly dummy = hashPassword(secret());

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(AccessTokenService) private readonly tokens: AccessTokenService,
    @Inject(LiveService) private readonly live: LiveService,
    @Inject(LegacyFirebaseService) private readonly firebase: LegacyFirebaseService
  ) {}

  // ---------------------------------------------------------------- giriş yolları

  async login({ email, password, ...device }: { email: string; password: string } & Device): Promise<SignedIn | LoginChallenge> {
    await this.limit(`ip:${device.ip}`, 60, 15 * 60);
    const account = `login:${email}`;
    if (Number(await this.redis.client.get(key("rl", account))) >= 10) throw tooMany();
    const user = await this.byEmail(email);
    const { ok, renew } = await verifyPassword(password, user?.passwordHash ?? (await this.dummy));
    if (!user?.passwordHash || !ok) {
      await this.limit(account, 10, 15 * 60);
      throw new UnauthorizedException("bad_credentials");
    }
    if (renew) {
      const passwordHash = await hashPassword(password);
      // Bu arada şifre değiştiyse yenisi ezilmesin
      await this.prisma.user.updateMany({ where: { id: user.id, passwordHash: user.passwordHash }, data: { passwordHash } });
    }
    await this.redis.client.del(key("rl", account));
    return (await this.trusted(user.id, device)) ? this.open(user, device) : this.challenge(user, device);
  }

  /** Tanınmayan cihaz: kodu doğrular, cihazı hatırlar, oturumu açar. Kod yalnızca isteyen tarayıcıda geçer */
  async verifyLogin({ ticket, code, ...device }: { ticket: string; code: string } & Device): Promise<SignedIn> {
    const k = key("login", ticket), tries = key("login-tries", ticket);
    const raw = await this.redis.client.get(k);
    if (!raw) throw new BadRequestException("code_expired");
    const n = await this.redis.client.incr(tries);
    await this.redis.client.expire(tries, LOGIN_TTL);
    if (n > CODE_TRIES) {
      await this.redis.client.del(k);
      throw tooMany();
    }
    const c = JSON.parse(raw) as { uid: string; code: string; dev: string };
    const dev = device.deviceId ? sha(device.deviceId).toString("hex") : "";
    if (c.dev !== dev || !timingSafeEqual(Buffer.from(c.code, "hex"), sha(`${ticket}:${code}`))) throw new BadRequestException("bad_code");
    if (!(await this.redis.client.del(k))) throw new BadRequestException("code_expired");
    const user = await this.prisma.user.findUnique({ where: { id: c.uid } });
    if (!user) throw new BadRequestException("code_expired");
    return this.open(user, device);
  }

  /** Aynı bilet için yeni kod (45 sn arayla, en fazla 5 kez) */
  async resendLogin(ticket: string, device: Device): Promise<LoginChallenge["verify"]> {
    const k = key("login", ticket);
    const raw = await this.redis.client.get(k);
    if (!raw) throw new BadRequestException("code_expired");
    if (!(await this.redis.client.set(key("login-wait", ticket), "1", "EX", CODE_WAIT, "NX"))) throw new HttpException("wait", 429);
    await this.limit(`login-resend:${ticket}`, 5, LOGIN_TTL);
    const c = JSON.parse(raw) as { uid: string; code: string; dev: string };
    const user = await this.prisma.user.findUnique({ where: { id: c.uid } });
    if (!user?.email) throw new BadRequestException("code_expired");
    const code = String(randomInt(100_000, 1_000_000));
    await this.redis.client.multi().set(k, JSON.stringify({ ...c, code: sha(`${ticket}:${code}`).toString("hex") }), "EX", LOGIN_TTL).del(key("login-tries", ticket)).exec();
    return { ticket, code, email: user.email, ip: device.ip, country: countryOf(device.ip), userAgent: device.userAgent };
  }

  /** Google'ın doğruladığı hesap (site, Google'dan kendisi alır) */
  async google({ googleId, email, emailVerified, name, picture, ...device }: { googleId: string; email: string; emailVerified: boolean; name: string | null; picture: string | null } & Device): Promise<SignedIn> {
    const known = await this.prisma.user.findUnique({ where: { googleId } });
    if (known) return this.open(known, device);
    if (!emailVerified) throw new ForbiddenException("email_not_verified");
    const same = await this.byEmail(email);
    if (same) {
      // Adresi hiç doğrulanmamış hesabı başkası açmış olabilir: Google sahibini kanıtladı, eski şifre ve oturumlar düşer
      const takeover = !same.emailVerified;
      if (takeover) await this.signOutAll(same.id);
      const user = await this.prisma.user.update({
        where: { id: same.id },
        data: { googleId, emailVerified: true, ...(takeover ? { passwordHash: null } : {}), photoUrl: same.photoUrl ?? picture },
      });
      return this.open(user, device);
    }
    const user = await this.create({ email, emailVerified: true, googleId, displayName: name, photoUrl: picture });
    return this.open(user, device);
  }

  async legacy(idToken: string, device: Device): Promise<SignedIn> {
    await this.limit(`legacy:${device.ip}`, 30, 15 * 60);
    const f = await this.firebase.verify(idToken);
    const user = f && (await this.prisma.user.findUnique({ where: { id: f.uid } }));
    if (!user) throw new UnauthorizedException("unauthorized");
    return this.open(user, device);
  }

  // ---------------------------------------------------------------- kayıt

  /** E-postaya gidecek kod. Adres kullanımdaysa ya da çok sık istenirse hata */
  async registerCode(email: string, device: Device): Promise<{ code: string }> {
    await this.limit(`code-ip:${device.ip}`, 20, 60 * 60);
    if (await this.byEmail(email)) throw new ConflictException("email_taken");
    if (!(await this.redis.client.set(key("code-wait", email), "1", "EX", CODE_WAIT, "NX"))) throw new HttpException("wait", 429);
    await this.limit(`code:${email}`, 8, 60 * 60);
    const code = String(randomInt(100_000, 1_000_000));
    await this.redis.client.multi().set(key("code", email), sha(`${email}:${code}`).toString("hex"), "EX", CODE_TTL).del(key("code-tries", email)).exec();
    return { code };
  }

  async checkRegisterCode(email: string, code: string): Promise<{ ticket: string }> {
    const k = key("code", email), tries = key("code-tries", email);
    const want = await this.redis.client.get(k);
    if (!want) throw new BadRequestException("code_expired");
    const n = await this.redis.client.incr(tries);
    await this.redis.client.expire(tries, CODE_TTL);
    if (n > CODE_TRIES) {
      await this.redis.client.del(k);
      throw tooMany();
    }
    if (!timingSafeEqual(Buffer.from(want, "hex"), sha(`${email}:${code}`))) throw new BadRequestException("bad_code");
    if (!(await this.redis.client.del(k))) throw new BadRequestException("code_expired");
    const ticket = secret();
    await this.redis.client.set(key("ticket", ticket), email, "EX", TICKET_TTL);
    return { ticket };
  }

  async register({ email, password, ticket, ...device }: { email: string; password: string; ticket: string } & Device): Promise<SignedIn> {
    if ((await this.redis.client.getdel(key("ticket", ticket))) !== email) throw new BadRequestException("bad_ticket");
    await this.assertNotBanned(null, email);
    if (await this.byEmail(email)) throw new ConflictException("email_taken");
    return this.open(await this.create({ email, emailVerified: true, passwordHash: await hashPassword(password) }), device);
  }

  // ---------------------------------------------------------------- şifre

  /** Postadaki bağlantının anahtarı. Hesap yoksa null: site yine "gönderildi" der */
  async forgot(email: string, device: Device): Promise<{ token: string } | null> {
    await this.limit(`forgot-ip:${device.ip}`, 10, 60 * 60);
    await this.limit(`forgot:${email}`, 4, 60 * 60);
    const user = await this.byEmail(email);
    if (!user) return null;
    const token = secret();
    await this.redis.client.set(key("reset", token), user.id, "EX", RESET_TTL);
    return { token };
  }

  async resetInfo(token: string): Promise<{ email: string }> {
    const id = await this.redis.client.get(key("reset", token));
    const user = id && (await this.prisma.user.findUnique({ where: { id } }));
    if (!user || !user.email) throw new BadRequestException("bad_code");
    return { email: user.email };
  }

  /** Yeni şifre; bütün cihazlardaki oturumlar kapanır ve tanınan cihazlar unutulur (sıfırlayan cihaz hariç) */
  async reset(token: string, password: string, device?: Device): Promise<void> {
    const id = await this.redis.client.getdel(key("reset", token));
    if (!id) throw new BadRequestException("bad_code");
    const passwordHash = await hashPassword(password);
    // Bağlantı postaya gittiği için adres de doğrulanmış olur
    const { count } = await this.prisma.user.updateMany({ where: { id }, data: { passwordHash, emailVerified: true } });
    if (!count) throw new BadRequestException("bad_code");
    await this.signOutAll(id);
    await this.prisma.trustedDevice.deleteMany({ where: { userId: id } });
    // Bağlantıyı açan cihaz e-postayı kanıtladı: girişte yeniden kod istenmez
    if (device?.deviceId) await this.trust(id, device);
  }

  /** Öteki cihazlardaki oturumlar kapanır, bu cihaz açık kalır */
  async changePassword(uid: string, { sid, current, next }: { sid: string; current: string; next: string }): Promise<void> {
    await this.limit(`password:${uid}`, 10, 15 * 60);
    const user = await this.prisma.user.findUnique({ where: { id: uid } });
    if (!user?.passwordHash) throw new BadRequestException("no_password");
    if (!(await verifyPassword(current, user.passwordHash)).ok) throw new BadRequestException("bad_credentials");
    await this.prisma.user.update({ where: { id: uid }, data: { passwordHash: await hashPassword(next) } });
    await this.signOutAll(uid, sid);
  }

  // ---------------------------------------------------------------- oturum

  /** Çerezdeki anahtar → yeni 10 dakikalık jeton. Oturum kapanmışsa 401 */
  async refresh(token: string, device: Device): Promise<SessionGrant> {
    const s = await this.prisma.session.findUnique({ where: { tokenHash: bytes(token) }, include: { user: true } });
    if (!s || s.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException("unauthorized");
    await this.assertNotBanned(s.userId, s.user.email);
    if (Date.now() - s.lastSeenAt.getTime() > SEEN_EVERY_MS) {
      const now = new Date();
      await this.prisma.session.updateMany({ where: { id: s.id }, data: { lastSeenAt: now, expiresAt: expiry(), ...(device.userAgent ? { userAgent: device.userAgent } : {}) } });
      await this.prisma.user.updateMany({ where: { id: s.userId }, data: { lastSeenAt: now } });
      // Oturumu açık cihaz tanınır (bu özellik gelmeden önce giriş yapmış cihazlar da böylece kod istemez)
      if (device.deviceId) await this.trust(s.userId, device);
    }
    return this.grant(s.user, s.id);
  }

  verify(accessToken: string): Promise<AuthUser | null> {
    return this.tokens.verify(accessToken);
  }

  async logout(token: string): Promise<void> {
    const s = await this.prisma.session.findUnique({ where: { tokenHash: bytes(token) } });
    if (s) await this.close(s.userId, [s.id]);
  }

  async devices(uid: string, sid: string): Promise<DeviceRow[]> {
    const rows = await this.prisma.session.findMany({ where: { userId: uid, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } });
    return rows.map((s) => ({ id: s.id, userAgent: s.userAgent, client: s.client, createdAtMs: s.createdAt.getTime(), lastSeenAtMs: s.lastSeenAt.getTime(), current: s.id === sid }));
  }

  /**
   * Masaüstü uygulamasını kullananlar (yönetim paneli): açık oturumlarda uygulamanın tarayıcı kimliği
   * "npmrungame/1.2.3" taşır. Üye başına en son görülen oturum ve sürüm.
   */
  async desktopUsers(): Promise<DesktopUserRow[]> {
    const rows = await this.prisma.session.findMany({
      where: { expiresAt: { gt: new Date() }, OR: [{ client: "desktop" }, { userAgent: { contains: "Electron/" } }] },
      orderBy: { lastSeenAt: "desc" },
      select: { userId: true, userAgent: true, createdAt: true, lastSeenAt: true },
    });
    const out = new Map<string, DesktopUserRow>();
    for (const s of rows) {
      const version = desktopVersion(s.userAgent);
      const cur = out.get(s.userId);
      if (cur) {
        cur.firstSeenAtMs = Math.min(cur.firstSeenAtMs, s.createdAt.getTime());
        cur.version ??= version;
        continue;
      }
      out.set(s.userId, { uid: s.userId, version, firstSeenAtMs: s.createdAt.getTime(), lastSeenAtMs: s.lastSeenAt.getTime() });
    }
    return [...out.values()];
  }

  async closeDevice(uid: string, id: string): Promise<void> {
    if (!(await this.prisma.session.count({ where: { id, userId: uid } }))) throw new NotFoundException("not_found");
    await this.close(uid, [id]);
  }

  async signOutAll(uid: string, except?: string): Promise<void> {
    const rows = await this.prisma.session.findMany({ where: { userId: uid, ...(except ? { id: { not: except } } : {}) }, select: { id: true } });
    await this.close(uid, rows.map((r) => r.id));
  }

  // ---------------------------------------------------------------- masaüstü uygulaması

  /** Tarayıcıdaki oturumu uygulamaya aktaracak tek kullanımlık kod; yalnızca isteği başlatan uygulamanın sırrıyla çözülür */
  async handoff(uid: string, challenge: string): Promise<{ code: string }> {
    await this.limit(`handoff:${uid}`, 10, 10 * 60);
    const code = secret();
    await this.redis.client.set(key("handoff", code), `${uid} ${challenge}`, "EX", HANDOFF_TTL);
    return { code };
  }

  async finishHandoff({ code, verifier, ...device }: { code: string; verifier: string } & Device): Promise<SignedIn> {
    const [uid, challenge] = ((await this.redis.client.getdel(key("handoff", code))) ?? "").split(" ");
    if (!uid || !challenge) throw new BadRequestException("bad_code");
    const want = Buffer.from(challenge, "base64url"), got = sha(verifier);
    const user = want.length === got.length && timingSafeEqual(want, got) && (await this.prisma.user.findUnique({ where: { id: uid } }));
    if (!user) throw new BadRequestException("bad_code");
    return this.open(user, device, "desktop");
  }

  // ---------------------------------------------------------------- iç

  private byEmail(email: string) {
    return this.prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  }

  private async create(data: { email: string; emailVerified: boolean; passwordHash?: string; googleId?: string; displayName?: string | null; photoUrl?: string | null }): Promise<User> {
    await this.assertNotBanned(null, data.email);
    try {
      return await this.prisma.user.create({ data: { id: newUid(), ...data } });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("email_taken");
      throw e;
    }
  }

  /**
   * Cihaz tanınıyor mu: cihaz çerezi bu üyede kayıtlı olmalı; IP'nin ülkesi biliniyorsa üyenin daha önce
   * girdiği ülkelerden biri olmalı. Çerezsiz istek (ör. betik) her zaman kod ister.
   */
  private async trusted(uid: string, { deviceId, ip }: Device): Promise<boolean> {
    if (!deviceId) return false;
    const rows = await this.prisma.trustedDevice.findMany({ where: { userId: uid }, select: { deviceHash: true, country: true } });
    const hash = sha(deviceId);
    if (!rows.some((r) => Buffer.from(r.deviceHash).equals(hash))) return false;
    const country = countryOf(ip);
    return !country || rows.some((r) => r.country === country);
  }

  private async challenge(user: User, device: Device): Promise<LoginChallenge> {
    if (!user.email) throw new UnauthorizedException("bad_credentials");
    await this.assertNotBanned(user.id, user.email);
    await this.limit(`login-challenge:${user.id}`, 10, 60 * 60);
    const ticket = secret(), code = String(randomInt(100_000, 1_000_000));
    const dev = device.deviceId ? sha(device.deviceId).toString("hex") : "";
    await this.redis.client
      .multi()
      .set(key("login", ticket), JSON.stringify({ uid: user.id, code: sha(`${ticket}:${code}`).toString("hex"), dev }), "EX", LOGIN_TTL)
      .set(key("login-wait", ticket), "1", "EX", CODE_WAIT)
      .exec();
    return { verify: { ticket, code, email: user.email, ip: device.ip, country: countryOf(device.ip), userAgent: device.userAgent } };
  }

  /** Cihazı ve girdiği ülkeyi hatırla; en eski kayıtlar MAX_TRUSTED'ı aşınca silinir */
  private async trust(uid: string, { deviceId, ip }: Device): Promise<void> {
    if (!deviceId) return;
    const deviceHash = Uint8Array.from(sha(deviceId));
    const country = countryOf(ip);
    const now = new Date();
    await this.prisma.trustedDevice.upsert({
      where: { userId_deviceHash_country: { userId: uid, deviceHash, country } },
      create: { userId: uid, deviceHash, country },
      update: { lastSeenAt: now },
    });
    const extra = await this.prisma.trustedDevice.findMany({ where: { userId: uid }, orderBy: { lastSeenAt: "desc" }, skip: MAX_TRUSTED, select: { deviceHash: true, country: true } });
    for (const e of extra) await this.prisma.trustedDevice.deleteMany({ where: { userId: uid, deviceHash: e.deviceHash, country: e.country } });
  }

  private async open(user: User, device: Device, client = "web"): Promise<SignedIn> {
    const { userAgent } = device;
    await this.assertNotBanned(user.id, user.email);
    // Buraya gelen her giriş (kod, Google, kayıt, uygulama) cihazı doğrulamış sayılır
    await this.trust(user.id, device);
    const token = secret(), id = randomBytes(12).toString("base64url"), now = new Date();
    await this.prisma.session.deleteMany({ where: { userId: user.id, expiresAt: { lte: now } } });
    await this.prisma.session.create({ data: { id, userId: user.id, tokenHash: bytes(token), userAgent, client, expiresAt: expiry() } });
    const fresh = await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: now, lastSeenAt: now } });
    const extra = await this.prisma.session.findMany({ where: { userId: user.id }, orderBy: { lastSeenAt: "desc" }, skip: MAX_SESSIONS, select: { id: true } });
    await this.close(user.id, extra.map((s) => s.id));
    return { token, grant: await this.grant(fresh, id) };
  }

  private async grant(u: User, sid: string): Promise<SessionGrant> {
    const signed = await this.tokens.sign({ uid: u.id, email: u.email, emailVerified: u.emailVerified, sid });
    const user: SessionUser = {
      uid: u.id,
      email: u.email,
      emailVerified: u.emailVerified,
      displayName: u.displayName,
      photoURL: u.photoUrl,
      providers: [...(u.passwordHash ? ["password"] : []), ...(u.googleId ? ["google.com"] : [])],
      createdAtMs: u.createdAt.getTime(),
      lastLoginAtMs: u.lastLoginAt?.getTime() ?? null,
    };
    return { ...signed, sid, user };
  }

  /**
   * Hesap silme: oturumlar kapanır, sonra tek işlemde
   * - üyenin belgeleri (kimliği üye olan, "uid_…" ile başlayan, alt koleksiyonları, uid alanı üye olan),
   * - başka üyelerdeki arkadaşlık kaydı ve ondan gelen bildirimler,
   * - sohbet durumları ve kullanıcı satırı (quiz, listeler, gizli alanlar, oturumlar bağlı tablolarla birlikte gider).
   * Sohbet mesajları karşı tarafta kalır; profil olmadığı için "Silinmiş kullanıcı" görünür.
   * account_deletions kaydı (silme talebinin kendisi) yönetim geçmişi için durur.
   */
  async deleteAccount(uid: string): Promise<{ docs: number; user: boolean }> {
    await this.signOutAll(uid);
    const prefix = `${uid}_`;
    // LIKE kullanılmaz: uid'deki _ joker sayılırdı
    const sub1 = `registered_users/${uid}/`;
    const sub2 = `user_platform_games/${uid}/`;
    return this.prisma.$transaction(async (tx) => {
      const docs = await tx.$executeRaw`
        DELETE FROM docs
        WHERE collection <> 'account_deletions' AND collection <> 'blogs' AND (
          id = ${uid}
          OR left(id, ${prefix.length}) = ${prefix}
          OR left(collection, ${sub1.length}) = ${sub1}
          OR left(collection, ${sub2.length}) = ${sub2}
          OR data->>'uid' = ${uid}
          OR (collection LIKE 'registered_users/%/notifications' AND data->>'fromUid' = ${uid})
        )`;
      await tx.chatState.deleteMany({ where: { userId: uid } });
      const { count } = await tx.user.deleteMany({ where: { id: uid } });
      return { docs, user: count > 0 };
    });
  }

  private async close(uid: string, ids: string[]): Promise<void> {
    if (!ids.length) return;
    await this.prisma.session.deleteMany({ where: { userId: uid, id: { in: ids } } });
    await this.tokens.revoke(ids);
    // Açık sayfalar hemen çıkış yapsın
    await this.live.publish([uid], { type: "session.closed", sids: ids });
  }

  private async assertNotBanned(uid: string | null, email: string | null): Promise<void> {
    const or = [...(uid ? [{ collection: "banned_users", id: uid }] : []), ...(email ? [{ collection: "banned_emails", id: email.toLowerCase() }] : [])];
    if (or.length && (await this.prisma.doc.count({ where: { OR: or } }))) throw new ForbiddenException("banned");
  }

  private async limit(name: string, max: number, seconds: number): Promise<void> {
    const k = key("rl", name);
    const n = await this.redis.client.incr(k);
    if (n === 1) await this.redis.client.expire(k, seconds);
    if (n > max) throw tooMany();
  }
}

const bytes = (token: string) => Uint8Array.from(sha(token));
const expiry = () => new Date(Date.now() + SESSION_DAYS * 86_400_000);
