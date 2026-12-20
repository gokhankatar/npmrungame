import { fieldPath, isCollectionPath, isDocPath } from "@npmrungame/shared/docs";
import { z } from "zod";

const bad = "bad_request";
const okField = (f: string) => {
  try {
    return f.length <= 500 && fieldPath(f).length > 0;
  } catch {
    return false;
  }
};
/** "server" kuralların dışındadır; yalnızca sitenin kendi kodu kullanır */
const as = z.union([z.object({ server: z.literal(true) }).strict(), z.object({ uid: z.string().min(1).max(128).nullable() }).strict()], bad);
const doc = z.string(bad).refine(isDocPath, "bad_path");
const collection = z.string(bad).refine(isCollectionPath, "bad_path");
const field = z.string(bad).refine(okField, "bad_field");
const value = z.json();
const filter = z.object({ field, op: z.enum(["==", ">", ">=", "<", "<="], bad), value }, bad);
const write = z.discriminatedUnion(
  "type",
  [
    z.object({
      type: z.literal("set"),
      path: doc,
      data: z.record(z.string(), value, bad),
      mask: z.array(field, bad).max(2_000, bad).optional(),
      mustExist: z.boolean().optional(),
      mustNotExist: z.boolean().optional(),
      ifRev: z.string().max(30).optional(),
    }).strict(),
    z.object({ type: z.literal("delete"), path: doc, mustExist: z.boolean().optional() }).strict(),
  ],
  bad
);

export const getBody = z.object({ as, paths: z.array(doc, bad).min(1, bad).max(500, bad) }, bad);
export const listBody = z.object(
  {
    as,
    collection,
    where: z.array(filter, bad).max(5, bad).optional(),
    orderBy: z.object({ field, dir: z.enum(["asc", "desc"], bad) }, bad).optional(),
    limit: z.number(bad).int(bad).min(1, bad).max(10_000, bad).optional(),
    fields: z.array(field, bad).max(200, bad).optional(),
  },
  bad
);
export const commitBody = z.object({ as, writes: z.array(write, bad).min(1, bad).max(500, bad) }, bad);
