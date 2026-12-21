import { GameList } from "@npmrungame/db";
import { z } from "zod";

const list = z.enum(GameList, "unknown_list");
const itemId = z.string("bad_item").regex(/^[^/]{1,200}$/, "bad_item");
/** Alanlar kaynağa göre değişir; tarih ve kimlik sunucunundur */
const game = z
  .record(z.string().max(100), z.unknown(), "bad_game")
  .refine((g) => typeof g["name"] === "string" && g["name"].trim().length > 0, "bad_game")
  .transform(({ createdAt: _, ...g }) => g);
const entry = z.object({ list, itemId: itemId.optional(), game }, "bad_request");

export const listParam = list;
export const itemParam = itemId;
/** ?lists=a,b — boşsa hepsi */
export const listsQuery = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(",") : Object.values(GameList)))
  .pipe(z.array(list).max(10, "unknown_list"));
export const addBody = entry.omit({ list: true });
/** Yalnızca site (iç uç): geçmişe dönük ekleme, ör. eskiden bitirilmiş oyun listenin başına düşmesin. 2000'den bugüne */
export const internalAddBody = addBody.extend({
  at: z.number("bad_at").int("bad_at").min(Date.UTC(2000, 0, 1), "bad_at").refine((t) => t <= Date.now() + 60_000, "bad_at").optional(),
});
export const patchBody = z
  .record(z.string().max(100), z.unknown(), "bad_game")
  .refine((g) => !("name" in g) || (typeof g["name"] === "string" && g["name"].trim().length > 0), "bad_game")
  .transform(({ createdAt: _, ...g }) => g);
export const moveBody = z.object({ from: z.object({ list, itemId }, "bad_request"), to: z.array(entry).min(1, "bad_request").max(3, "bad_request") }, "bad_request");

export type Entry = z.infer<typeof entry>;
export type MoveBody = z.infer<typeof moveBody>;
