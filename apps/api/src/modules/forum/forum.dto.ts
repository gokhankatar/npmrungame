import { z } from "zod";

export const FORUM_KINDS = ["soru", "tartisma", "coop", "ceviri"] as const;
export const TOPICS_PER_PAGE = 20;
export const REPLIES_PER_PAGE = 20;

const uid = z.string().regex(/^[\w-]{1,128}$/);
const id = z.number().int().positive().max(2_000_000_000);
/** Satır sonları tek biçim, görünmez denetim karakterleri yok, en çok bir boş satır */
const clean = (s: string) =>
  s
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
const title = z.string().max(400).transform((s) => clean(s).replace(/\s+/g, " ")).pipe(z.string().min(8, "title_short").max(140, "title_long"));
const topicBody = z.string().max(20_000).transform(clean).pipe(z.string().min(20, "body_short").max(10_000, "body_long"));
const replyBody = z.string().max(20_000).transform(clean).pipe(z.string().min(2, "body_short").max(5_000, "body_long"));

export const idParam = z.coerce.number().int().positive().max(2_000_000_000);
export const listQuery = z.object({
  kind: z.enum(FORUM_KINDS).optional(),
  game: idParam.optional(),
  q: z.string().trim().max(80).optional(),
  sort: z.enum(["yeni", "son", "populer", "cevapsiz"]).default("son"),
  page: z.coerce.number().int().min(1).max(500).default(1),
  /** Yönetim listesi: gizli ve onay bekleyen konular da gelir */
  mod: z.literal("1").optional(),
});
export const viewQuery = z.object({ page: z.coerce.number().int().min(1).max(5000).default(1), uid: uid.optional(), mod: z.enum(["review", "all"]).optional() });
export const createBody = z.strictObject({
  uid,
  kind: z.enum(FORUM_KINDS),
  title,
  body: topicBody,
  game: z.strictObject({ id, name: z.string().min(1).max(200), cover: z.url({ protocol: /^https$/ }).max(300).nullable(), art: z.url({ protocol: /^https$/ }).max(300).nullable() }).nullable(),
  trusted: z.boolean(),
  /** 24 saatte açabileceği konu; null = sınırsız */
  topicsPerDay: z.number().int().min(0).max(1000).nullable(),
});
export const replyCreateBody = z.strictObject({ uid, body: replyBody, trusted: z.boolean() });
const target = { type: z.enum(["topic", "reply"]), id };
export const editBody = z.strictObject({ uid, ...target, title: title.optional(), body: z.string(), trusted: z.boolean() });
export const editTopicBody = topicBody;
export const editReplyBody = replyBody;
export const likeBody = z.strictObject({ uid, ...target, on: z.boolean() });
export const reportBody = z.strictObject({ uid, ...target, reason: z.string().max(1000).transform((s) => clean(s).replace(/\s+/g, " ")).pipe(z.string().min(3, "reason_short").max(300, "reason_long")) });
export const removeBody = z.strictObject({ uid, ...target });
export const moderateBody = z.strictObject({ ...target, action: z.enum(["approve", "show", "hide", "lock", "unlock", "delete", "dismiss"]) });

export type ListQuery = z.infer<typeof listQuery>;
export type CreateBody = z.infer<typeof createBody>;
export type Target = { type: "topic" | "reply"; id: number };
/** review: bekleyenleri de görür (onay yetkisi); all: gizlenenler dahil hepsi (site sahibi) */
export type Sight = z.infer<typeof viewQuery>["mod"];
export type ModAction = z.infer<typeof moderateBody>["action"];
