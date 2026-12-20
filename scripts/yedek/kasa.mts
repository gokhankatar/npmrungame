// Yedek dosyaları: ~/npmrungame-yedek, AES-256-GCM ile şifreli. Anahtar ~/.npmrungame/yedek.key (kaybolursa yedek açılamaz)
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const dir = join(homedir(), "npmrungame-yedek");
export const keyDir = join(homedir(), ".npmrungame");
const MAGIC = Buffer.from("NRG1");

function key(): Buffer {
  mkdirSync(keyDir, { recursive: true });
  const file = join(keyDir, "yedek.key");
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString("hex") + "\n", { mode: 0o600, flag: "wx" });
  const k = Buffer.from(readFileSync(file, "utf8").trim(), "hex");
  if (k.length !== 32) throw new Error("anahtar bozuk");
  return k;
}

/** Şifreleyip yazar, diskten geri açar. Dönen içerik çağıranın elindekiyle karşılaştırılmalı */
export function seal(name: string, plain: Buffer): { back: Buffer; bytes: number } {
  const k = key(), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  writeFileSync(file, Buffer.concat([MAGIC, iv, c.getAuthTag(), body]), { flag: "wx" });
  return { back: unseal(file), bytes: readFileSync(file).length };
}

export function unseal(file: string): Buffer {
  const f = readFileSync(file);
  if (!f.subarray(0, 4).equals(MAGIC)) throw new Error("yedek biçimi tanınmadı");
  const d = createDecipheriv("aes-256-gcm", key(), f.subarray(4, 16));
  d.setAuthTag(f.subarray(16, 32));
  return Buffer.concat([d.update(f.subarray(32)), d.final()]);
}
