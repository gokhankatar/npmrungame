/** Arkadaşlar arası mesajlaşma — ortak tipler ve yardımcılar */

export const CHAT_MAX_LEN = 1000;
export const CHAT_SEND_COOLDOWN_MS = 800;
/** Sohbet açılınca en fazla bu kadar son mesaj gelir */
export const CHAT_THREAD_LIMIT = 150;

export type ChatConversation = {
  id: string;
  otherUid: string;
  lastText: string;
  lastFrom: string;
  lastAtMs: number;
  unread: boolean;
  /** O ana kadarki sohbet bende arşivde / silinmiş; 0: değil */
  archivedAtMs: number;
  clearedAtMs: number;
};

export type ChatMessage = {
  id: string;
  from: string;
  text: string;
  createdAtMs: number;
  pending?: boolean;
};

/** İki uid için sabit konuşma id'si (sıralı birleşim) */
export function chatConversationId(a: string, b: string) {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function normalizeChatText(raw: string) {
  return String(raw || "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
