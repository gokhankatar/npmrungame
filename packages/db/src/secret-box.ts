import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Gizli alanların veritabanındaki hali: [sürüm 1][iv 12][etiket 16][şifreli JSON], AES-256-GCM */
const VERSION = 1;

/** keyHex: 64 hex karakter (SECRETS_KEY). Veritabanında durmaz; kaybolursa kayıtlar açılamaz */
export function secretBox(keyHex: string) {
  if (!/^[0-9a-f]{64}$/i.test(keyHex)) throw new Error("SECRETS_KEY 64 hex karakter olmalı");
  const key = Buffer.from(keyHex, "hex");
  // Kime ve hangi alana ait olduğu da imzalı: satırlar yer değiştirirse açılmaz
  const aad = (userId: string, name: string) => Buffer.from(`${userId}/${name}`);
  return {
    seal(userId: string, name: string, value: string | number): Uint8Array<ArrayBuffer> {
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", key, iv).setAAD(aad(userId, name));
      const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
      return new Uint8Array(Buffer.concat([Buffer.from([VERSION]), iv, c.getAuthTag(), body]));
    },
    open(userId: string, name: string, sealed: Uint8Array): string | number {
      const b = Buffer.from(sealed);
      if (b[0] !== VERSION || b.length < 30) throw new Error("gizli kayıt biçimi tanınmadı");
      const d = createDecipheriv("aes-256-gcm", key, b.subarray(1, 13), { authTagLength: 16 }).setAAD(aad(userId, name));
      d.setAuthTag(b.subarray(13, 29));
      return JSON.parse(Buffer.concat([d.update(b.subarray(29)), d.final()]).toString("utf8"));
    },
  };
}
export type SecretBox = ReturnType<typeof secretBox>;
