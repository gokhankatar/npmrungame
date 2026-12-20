// node dist/import/accounts.js [--yaz] [--sifresiz]
// Firebase'deki giriş hesaplarını (e-posta, Google bağlantısı, şifre özeti) users tablosuna taşır. Firebase'den yalnızca okur.
// Şifre özetleri servis hesabında "Firebase Authentication Admin" rolü ister; yoksa durur (--sifresiz yalnızca yerel deneme için).
// Ekrana e-posta, özet ya da anahtar yazmaz.
import { createSign } from "node:crypto";
import { createPrisma, firebaseHash, type FirebaseScrypt } from "../index.js";

type Account = {
  localId: string; email?: string; emailVerified?: boolean; displayName?: string; photoUrl?: string; passwordHash?: string; salt?: string;
  createdAt?: string; lastLoginAt?: string; disabled?: boolean; providerUserInfo?: { providerId: string; federatedId?: string; rawId?: string }[];
};
const env = (name: string) => {
  const v = String(process.env[name] ?? "").trim().replace(/^(["'])(.*)\1$/s, "$2").replace(/\\n/g, "\n").trim();
  if (!v) throw new Error(`${name} gerekli`);
  return v;
};
async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(`${new URL(url).pathname.split("/").pop()} → ${r.status}`);
  return (await r.json()) as T;
}
async function login(): Promise<Record<string, string>> {
  const now = Math.floor(Date.now() / 1000), aud = "https://oauth2.googleapis.com/token";
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const body = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: env("FIREBASE_ADMIN_CLIENT_EMAIL"), scope: "https://www.googleapis.com/auth/cloud-platform", aud, iat: now, exp: now + 3600 })}`;
  const assertion = `${body}.${createSign("RSA-SHA256").update(body).sign(env("FIREBASE_ADMIN_PRIVATE_KEY")).toString("base64url")}`;
  const { access_token } = await json<{ access_token: string }>(aud, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  return { Authorization: `Bearer ${access_token}` };
}

const write = process.argv.includes("--yaz"), noPasswords = process.argv.includes("--sifresiz");
const headers = await login();
const root = "https://identitytoolkit.googleapis.com", project = env("FIREBASE_PROJECT_ID");
const accounts: Account[] = [];
for (let page = ""; ; ) {
  const r = await json<{ users?: Account[]; nextPageToken?: string }>(`${root}/v1/projects/${project}/accounts:batchGet?maxResults=500&nextPageToken=${encodeURIComponent(page)}`, { headers });
  accounts.push(...(r.users ?? []));
  page = r.nextPageToken ?? "";
  if (!page || !r.users?.length) break;
}

const hasPassword = (a: Account) => !!a.providerUserInfo?.some((p) => p.providerId === "password");
const real = (a: Account) => !!a.salt && !!a.passwordHash && Buffer.from(a.passwordHash, "base64").length >= 32;
const withPassword = accounts.filter(hasPassword), readable = withPassword.filter(real);
let scrypt: FirebaseScrypt | null = null;
if (readable.length) {
  const c = await json<{ signIn?: { hashConfig?: { algorithm: string; signerKey?: string; saltSeparator?: string; rounds?: number; memoryCost?: number } } }>(`${root}/admin/v2/projects/${project}/config`, { headers });
  const h = c.signIn?.hashConfig;
  if (h?.algorithm !== "SCRYPT" || !h.signerKey || !h.rounds || !h.memoryCost) throw new Error("şifre ayarı okunamadı");
  scrypt = { signerKey: h.signerKey, saltSeparator: h.saltSeparator ?? "", rounds: h.rounds, memCost: h.memoryCost };
}
const google = (a: Account) => a.providerUserInfo?.find((p) => p.providerId === "google.com");
const rows = accounts.map((a) => ({
  id: a.localId,
  email: a.email?.toLowerCase() ?? null,
  emailVerified: !!a.emailVerified,
  displayName: a.displayName?.slice(0, 200) ?? null,
  photoUrl: a.photoUrl && a.photoUrl.length <= 1000 ? a.photoUrl : null,
  googleId: google(a)?.rawId ?? google(a)?.federatedId?.split("/").pop() ?? null,
  passwordHash: scrypt && real(a) ? firebaseHash(scrypt, a.salt!, a.passwordHash!) : null,
  createdAt: new Date(Number(a.createdAt ?? 0)),
  lastLoginAt: a.lastLoginAt ? new Date(Number(a.lastLoginAt)) : null,
}));
const emails = rows.map((r) => r.email).filter(Boolean);
if (new Set(emails).size !== emails.length) throw new Error("iki hesapta aynı e-posta var");
console.log([`hesap: ${rows.length}`, `Google: ${rows.filter((r) => r.googleId).length}`, `şifreli: ${withPassword.length}, özeti okunabilen: ${readable.length}`, `kapatılmış: ${accounts.filter((a) => a.disabled).length}`].join("\n  "));
if (readable.length < withPassword.length && !noPasswords) throw new Error('şifre özetleri okunamıyor: servis hesabına "Firebase Authentication Admin" rolü gerekli');

const prisma = createPrisma(env("DATABASE_URL"));
try {
  const before = new Map((await prisma.user.findMany()).map((u) => [u.id, u]));
  const fresh = rows.filter((r) => !before.has(r.id)).length;
  console.log(`  kaydı olmayan hesap: ${fresh}, hesabı olmayan kayıt: ${[...before.keys()].filter((id) => !rows.some((r) => r.id === id)).length}`);
  console.log(`  e-postası farklı: ${rows.filter((r) => before.has(r.id) && (before.get(r.id)!.email ?? "").toLowerCase() !== (r.email ?? "")).length}`);
  if (write) {
    await prisma.$transaction(async (tx) => {
      // Adres giriş hesabınındır: başka kayıtta kalmışsa oradan düşer
      for (const r of rows) if (r.email) await tx.user.updateMany({ where: { email: { equals: r.email, mode: "insensitive" }, id: { not: r.id } }, data: { email: null } });
      for (const { displayName, createdAt, ...r } of rows) {
        const old = before.get(r.id);
        // Geçişten sonra yeniden çalıştırılırsa bizde değişmiş şifre ve son giriş ezilmez
        const keep = old?.passwordHash?.startsWith("argon2id$") ? { passwordHash: old.passwordHash } : {};
        const last = old?.lastLoginAt && r.lastLoginAt && old.lastLoginAt > r.lastLoginAt ? { lastLoginAt: old.lastLoginAt } : {};
        await tx.user.upsert({ where: { id: r.id }, create: { ...r, displayName, createdAt }, update: { ...r, ...keep, ...last, displayName: old?.displayName ?? displayName } });
      }
    }, { timeout: 60_000 });
    const after = new Map((await prisma.user.findMany()).map((u) => [u.id, u]));
    const bad = rows.filter((r) => {
      const u = after.get(r.id);
      return !u || u.email !== r.email || u.googleId !== r.googleId || u.emailVerified !== r.emailVerified || (!!r.passwordHash && !u.passwordHash);
    });
    if (bad.length) throw new Error(`karşılaştırma tutmadı: ${bad.length}`);
    console.log("yazıldı ve karşılaştırıldı, fark yok");
  }
} finally {
  await prisma.$disconnect();
}
