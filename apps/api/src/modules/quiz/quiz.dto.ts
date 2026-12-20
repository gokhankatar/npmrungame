import { QUIZ_LENGTH, type QuizLevel } from "@npmrungame/shared/quiz";
import { z } from "zod";

const appId = z.coerce.number("bad_app_id").int("bad_app_id").positive("bad_app_id").max(2 ** 31 - 1, "bad_app_id");
const attemptId = z.string("no_session").min(1, "no_session").max(200, "no_session");
const level = z.union([z.literal(1), z.literal(2), z.literal(3)], "bad_level");

export const startBody = z.object({ appId, level }, "bad_request") satisfies z.ZodType<{ appId: number; level: QuizLevel }>;
export const nextBody = z.object({ attemptId }, "bad_request");
/** choice null: boş bırakıldı ya da süre doldu */
export const answerBody = z.object(
  {
    attemptId,
    index: z.number("out_of_order").int("out_of_order").min(0, "out_of_order").max(QUIZ_LENGTH - 1, "out_of_order"),
    choice: z.number("bad_choice").int("bad_choice").min(0, "bad_choice").max(3, "bad_choice").nullable(),
  },
  "bad_request"
);
export const appIdParam = appId;
export const reviewBody = z.object(
  {
    status: z.enum(["approved", "rejected"], "bad_action"),
    /** "pending": onay bekleyenlerin hepsi */
    ids: z.union([z.literal("pending"), z.array(z.string().max(64)).min(1).max(400)], "bad_ids"),
  },
  "bad_request"
);
export const visibilityBody = z.object({ hidden: z.boolean("bad_action") }, "bad_request");

const name = z.string("bad_name").trim().min(1, "bad_name").max(120, "bad_name");
const header = z.string("bad_header").max(500, "bad_header").default("");
export const generateBody = z.object({ name, header }, "bad_request");
export const roundBody = z.object({ targets: z.array(z.object({ appId, name, header }), "bad_targets").max(100, "bad_targets") }, "bad_request");

export type RoundBody = z.infer<typeof roundBody>;
export type AnswerBody = z.infer<typeof answerBody>;
export type ReviewBody = z.infer<typeof reviewBody>;
