import { createDecipheriv } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

type Raw = Record<string, unknown>;
export type BackupDoc = { path: string; data: Record<string, unknown> };
export type Backup = { readTime: string; docs: BackupDoc[]; in(collection: string): { id: string; data: Record<string, any> }[] };

/** Firestore REST değeri → düz değer. Zaman damgası Date olur; tanınmayan tür sessizce geçilmez. */
export function decode(v: Raw): unknown {
  const type = Object.keys(v)[0];
  const x = v[type ?? ""] as any;
  switch (type) {
    case "nullValue":
      return null;
    case "booleanValue":
    case "doubleValue":
    case "stringValue":
      return x;
    case "integerValue": {
      const n = Number(x);
      if (!Number.isSafeInteger(n)) throw new Error("tam sayı sınırı aşıldı");
      return n;
    }
    case "timestampValue":
      return new Date(x);
    case "arrayValue":
      return ((x.values ?? []) as Raw[]).map(decode);
    case "mapValue":
      return decodeFields(x.fields ?? {});
    default:
      throw new Error(`bilinmeyen Firestore türü: ${type}`);
  }
}
const decodeFields = (f: Record<string, Raw>) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, decode(v)]));

/** Şifreli yedeği açar (AES-256-GCM; dosya bozuksa ya da anahtar yanlışsa hata verir). */
export function openBackup(file: string, keyFile: string): Backup {
  const raw = readFileSync(file);
  if (raw.subarray(0, 4).toString() !== "NRG1") throw new Error("yedek biçimi tanınmadı");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(readFileSync(keyFile, "utf8").trim(), "hex"), raw.subarray(4, 16));
  d.setAuthTag(raw.subarray(16, 32));
  const j = JSON.parse(gunzipSync(Buffer.concat([d.update(raw.subarray(32)), d.final()])).toString()) as {
    readTime: string;
    count: number;
    docs: { path: string; fields: Record<string, Raw> }[];
  };
  if (j.docs.length !== j.count) throw new Error("yedek eksik");
  const docs = j.docs.map((x) => ({ path: x.path, data: decodeFields(x.fields) }));
  return {
    readTime: j.readTime,
    docs,
    in: (c) => docs.filter((x) => x.path.split("/").length === 2 && x.path.startsWith(`${c}/`)).map((x) => ({ id: x.path.slice(c.length + 1), data: x.data })),
  };
}
