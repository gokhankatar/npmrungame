import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "postgresql:// ile başlamalı"),
  REDIS_URL: z.string().regex(/^rediss?:\/\//, "redis:// ile başlamalı"),
  FIREBASE_PROJECT_ID: z.string().min(1),
  /** Yönetim uçlarını kullanabilen tek hesap; boşsa o uçlar herkese kapalı */
  OWNER_UID: z.string().default(""),
});

export type Env = z.infer<typeof schema>;
export const ENV = Symbol("ENV");

/** Eksik/yanlış ayarda uygulama açılmaz. Hata mesajı değeri değil, yalnızca adı yazar. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const r = schema.safeParse(source);
  if (r.success) return r.data;
  const list = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  throw new Error(`Ortam ayarları hatalı → ${list}`);
}
