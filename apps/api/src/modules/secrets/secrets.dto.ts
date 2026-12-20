import { PRIVATE_USER_KEYS } from "@npmrungame/shared/privateFields";
import { z } from "zod";

const name = z.enum(PRIVATE_USER_KEYS, "unknown_field");

export const uidParam = z.string("bad_uid").regex(/^[A-Za-z0-9_-]{1,128}$/, "bad_uid");
export const emailBody = z.object({ email: z.string("bad_request").trim().min(3, "bad_request").max(320, "bad_request") }, "bad_request");
export const namesBody = z.object({ names: z.array(name, "bad_request").min(1, "bad_request") }, "bad_request");
/** null = alanı sil. create: hesap satırı yoksa aç (yalnızca oturumu doğrulanmış üye için) */
export const saveBody = z.object(
  {
    create: z.boolean().default(false),
    patch: z
      .record(z.string(), z.union([z.string().min(1).max(8192), z.number(), z.null()], "invalid_field"), "bad_request")
      .refine((p) => Object.keys(p).every((k) => name.safeParse(k).success), "unknown_field")
      .refine((p) => !("email" in p) || (typeof p["email"] === "string" && p["email"].length <= 320), "invalid_field"),
  },
  "bad_request"
);
export type SaveBody = z.infer<typeof saveBody>;
