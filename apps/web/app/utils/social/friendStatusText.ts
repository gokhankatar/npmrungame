/** Arkadaş durumunun tek satırlık yazısı (Arkadaşlarım sayfası ve sağ alttaki arkadaş listesi) */
import type { FriendStatus } from "~/utils/social/friendStatus";
import { formatNotifTime } from "~/utils/social/notifTime";

export const FRIEND_STATE_RANK = { playing: 0, online: 1, away: 2 } as const;

export function friendStatusText(s: FriendStatus, en: boolean, nowMs: number) {
  if (s.state === "online") return en ? "Online" : "Çevrimiçi";
  if (s.state === "away") {
    const ago = formatNotifTime(s.seenMs || 0, en ? "en" : "tr", nowMs);
    return en ? `Last online: ${ago}` : `${ago.charAt(0).toLocaleUpperCase("tr")}${ago.slice(1)} çevrimiçiydi`;
  }
  const min = s.sinceMs ? Math.floor((nowMs - s.sinceMs) / 60_000) : 0;
  if (min < 1) return en ? "In game now" : "Şu an oyunda";
  const t = min < 60 ? `${min} ${en ? "min" : "dakika"}` : `${Math.floor(min / 60)} ${en ? "h" : "saat"}`;
  return en ? `Playing for ${t}` : `${t}${min < 60 ? "dır" : "tir"} oyunda`;
}
