import { argon2, createCipheriv, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

/**
 * Şifre özetleri. Yeni şifreler Argon2id; Firebase'den gelenler eski biçimiyle doğrulanır ve
 * üye ilk girişinde Argon2id'ye çevrilir (kimse şifresini yenilemez).
 */
const argon = promisify(argon2);
const scryptAsync = promisify(scrypt) as (pw: Buffer, salt: Buffer, len: number, o: object) => Promise<Buffer>;
const MEMORY = 19_456, PASSES = 2, LANES = 1;
const b64 = (s: string) => Buffer.from(s, "base64");

const argonRaw = (password: string, nonce: Buffer, memory: number, passes: number, parallelism: number): Promise<Buffer> =>
  argon("argon2id", { message: Buffer.from(password.normalize("NFKC")), nonce, memory, passes, parallelism, tagLength: 32 });

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const out = await argonRaw(password, salt, MEMORY, PASSES, LANES);
  return `argon2id$${MEMORY}$${PASSES}$${LANES}$${salt.toString("base64")}$${out.toString("base64")}`;
}

export type FirebaseScrypt = { signerKey: string; saltSeparator: string; rounds: number; memCost: number };
export const firebaseHash = (p: FirebaseScrypt, salt: string, hash: string) =>
  ["firebase", p.rounds, p.memCost, p.saltSeparator, p.signerKey, b64(salt).toString("base64"), b64(hash).toString("base64")].join("$");

async function firebaseRaw(password: string, [rounds, mem, sep, signer, salt]: string[]): Promise<Buffer> {
  const N = 2 ** Number(mem), r = Number(rounds);
  const key = await scryptAsync(Buffer.from(password), Buffer.concat([b64(salt!), b64(sep!)]), 32, { N, r, p: 1, maxmem: 256 * N * r });
  const c = createCipheriv("aes-256-ctr", key, Buffer.alloc(16));
  return Buffer.concat([c.update(b64(signer!)), c.final()]);
}

/** renew: doğru, ama eski biçim; Argon2id ile yeniden yazılmalı */
export async function verifyPassword(password: string, stored: string): Promise<{ ok: boolean; renew: boolean }> {
  const [kind, ...rest] = stored.split("$");
  const want = b64(rest.at(-1) ?? "");
  let got: Buffer;
  if (kind === "argon2id") got = await argonRaw(password, b64(rest[3]!), Number(rest[0]), Number(rest[1]), Number(rest[2]));
  else if (kind === "firebase") got = await firebaseRaw(password, rest);
  else throw new Error("bilinmeyen şifre biçimi");
  const ok = got.length === want.length && timingSafeEqual(got, want);
  return { ok, renew: ok && kind !== "argon2id" };
}
