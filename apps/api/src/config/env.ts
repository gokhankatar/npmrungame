import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "postgresql:// ile başlamalı"),
  REDIS_URL: z.string().regex(/^rediss?:\/\//, "redis:// ile başlamalı"),
  FIREBASE_PROJECT_ID: z.string().min(1),
  /** Yönetim uçlarını kullanabilen tek hesap; boşsa o uçlar herkese kapalı */
  OWNER_UID: z.string().default(""),
  /** Site ile api arasındaki ortak anahtar; boşsa iç uçlar kapalı */
  INTERNAL_API_KEY: z.union([z.literal(""), z.string().min(32, "en az 32 karakter")]).default(""),
  /** Telefon ve platform oturumlarını şifreleyen anahtar (64 hex). Boşsa gizli alan uçları 503 verir */
  SECRETS_KEY: z.union([z.literal(""), z.string().regex(/^[0-9a-f]{64}$/i, "64 hex karakter")]).default(""),
  /** Oturum jetonlarını imzalar (en az 32 karakter). Değişirse açık sayfalar kendiliğinden yeni jeton alır, kimse çıkış yapmaz */
  AUTH_SECRET: z.string().min(32, "en az 32 karakter"),
  /** "on": zamanlanmış görevleri worker başlatır. Yalnızca canlıda açılır */
  SCHEDULER: z.enum(["on", "off"]).default("off"),
  /** Sitenin iç ağdaki adresi (ör. http://web:3000) */
  SITE_URL: z.union([z.literal(""), z.url()]).default(""),
  /** Boşsa quiz sorusu üretilmez */
  GEMINI_API_KEY: z.string().trim().default(""),
  GEMINI_MODEL: z.string().trim().default(""),
  /** Boşsa quizlerde Steam başarımları kaynak olarak kullanılmaz */
  STEAM_WEB_API_KEY: z.string().trim().default(""),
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
