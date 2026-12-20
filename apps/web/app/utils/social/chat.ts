/** Arkadaşlar arası mesajlaşma — ortak tipler ve yardımcılar */

export const CHAT_MAX_LEN = 1000;
export const CHAT_SEND_COOLDOWN_MS = 800;
/** Sohbette en fazla bu kadar son mesaj dinlenir */
export const CHAT_THREAD_LIMIT = 150;

export type ChatConversation = {
  id: string;
  otherUid: string;
  lastText: string;
  lastFrom: string;
  lastAtMs: number;
  unread: boolean;
};

export type ChatMessage = {
  id: string;
  from: string;
  text: string;
  createdAtMs: number;
  pending?: boolean;
};

/** İki uid için sabit konuşma id'si (sıralı birleşim — rules ile aynı kural) */
export function chatConversationId(a: string, b: string) {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function normalizeChatText(raw: string) {
  return String(raw || "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
