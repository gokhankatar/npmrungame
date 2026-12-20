import { CHAT_MAX_LEN, normalizeChatText } from "@npmrungame/shared/chat";
import { z } from "zod";

export const uidParam = z.string("bad_uid").regex(/^[A-Za-z0-9_-]{1,128}$/, "bad_uid");
export const messageId = z.string("bad_message").regex(/^[A-Za-z0-9_-]{8,64}$/, "bad_message");
/** id tarayıcıdan gelir: bağlantı kopup yeniden gönderilirse aynı mesaj iki kez yazılmaz */
export const sendBody = z.object(
  { id: messageId, text: z.string("bad_message").max(CHAT_MAX_LEN * 4, "too_long").transform(normalizeChatText).pipe(z.string().min(1, "empty").max(CHAT_MAX_LEN, "too_long")) },
  "bad_message"
);
export const stateBody = z.object({ action: z.enum(["read", "archive", "unarchive", "clear"], "bad_action") }, "bad_action");
export type SendBody = z.infer<typeof sendBody>;
export type StateBody = z.infer<typeof stateBody>;
