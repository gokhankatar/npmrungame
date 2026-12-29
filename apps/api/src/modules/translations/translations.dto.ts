import { z } from "zod";

export const slugParam = z.string().regex(/^[a-z0-9-]{1,120}$/);
export const uidParam = z.string().regex(/^[\w-]{1,128}$/);
export const openBody = z.strictObject({ uid: uidParam });
export const decideBody = z.strictObject({ uid: uidParam, approve: z.boolean() });
export const usageBody = z.strictObject({ uid: uidParam, minutes: z.number().int().min(1).max(10) });
const text = z.string().min(1).max(4000);
export const importBody = z.strictObject({
  name: z.string().min(1).max(200),
  processes: z.array(z.string().min(1).max(120)).min(1).max(5),
  lines: z.array(z.strictObject({ key: text, en: text, tr: text })).min(1).max(20_000),
});
export const publishBody = z.strictObject({ published: z.boolean() });
export type ImportBody = z.infer<typeof importBody>;
