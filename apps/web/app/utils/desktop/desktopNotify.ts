/** Masaüstü uygulamasında hangi olaylar Windows bildirimi olur. "Profiline bakıldı" bilerek yok, yalnızca zilde durur. */
import { formatReleaseDate } from "~/utils/games/upcomingGames";
import type { DesktopApp } from "~/utils/desktop/desktopApp";

export const NOTIFY_GROUPS = ["message", "live", "friend", "quiz", "badge", "suggestion", "library"] as const;
export type NotifyGroup = (typeof NOTIFY_GROUPS)[number];
export type Toast = Parameters<DesktopApp["notify"]>[0];

const PREF_KEY = "npmrungame.desktop.notify-off";

/** Kapatılan gruplar bu bilgisayarda saklanır */
export function notifyOff(): NotifyGroup[] {
  try {
    const v = JSON.parse(localStorage.getItem(PREF_KEY) || "[]");
    return NOTIFY_GROUPS.filter((g) => v.includes(g));
  } catch {
    return [];
  }
}
export function setNotify(group: NotifyGroup, on: boolean) {
  const off = new Set(notifyOff());
  if (on) off.delete(group);
  else off.add(group);
  localStorage.setItem(PREF_KEY, JSON.stringify([...off]));
}

/** Zil kaydı → bildirim. Gösterilmeyecekse null */
export function toastFor(n: Record<string, any>, tx: (key: string) => string): (Toast & { group: NotifyGroup }) | null {
  const title = String(n.fromName || "npmrungame");
  const uid = encodeURIComponent(String(n.fromUid || ""));
  switch (n.type) {
    case "friend_live":
      return { group: "live", title, body: `${tx("panel.notify.friendLiveShort")}: ${n.game || ""}`, path: `/oyuncu/${uid}` };
    case "friend_request":
      return { group: "friend", title, body: tx("panel.notify.friendRequest"), path: "/dashboard/friends" };
    case "friend_accepted":
      return { group: "friend", title, body: tx("panel.notify.friendAccepted"), path: `/oyuncu/${uid}` };
    case "quiz_invite":
      return { group: "quiz", title: tx("panel.notify.quizInviteTitle"), body: tx("panel.notify.quizInviteText"), path: "/dashboard/quiz" };
    case "badge":
      return { group: "badge", title, body: tx("panel.notify.badgeEarned"), path: "/dashboard/rozetler" };
    case "forum_review":
      return { group: "suggestion", title, body: tx("panel.notify.forumReview"), path: "/dashboard/forum-yonetimi" };
    case "link_claim":
      return { group: "suggestion", title, body: tx("panel.notify.linkClaim").replace("{game}", n.gameName || ""), path: "/dashboard/jeton-talepleri" };
    case "translate_request":
      return { group: "suggestion", title, body: tx("panel.notify.translateRequest").replace("{game}", n.gameName || ""), path: "/dashboard/oyun-cevirisi" };
    case "translate_ok":
    case "translate_no":
      return { group: "library", title: "npmrungame", body: tx(n.type === "translate_ok" ? "panel.notify.translateOk" : "panel.notify.translateNo").replace("{game}", n.gameName || ""), path: "/turkce-altyazi" };
    case "tokens":
      return n.games?.length
        ? { group: "badge", title, body: tx("panel.notify.linkTokens").replace("{n}", String(n.count || 1)).replace("{p}", n.games.join(", ")), path: "/dashboard/rozetler#jeton" }
        : { group: "badge", title, body: tx("panel.notify.tokens").replace("{n}", String(n.count || 1)), path: "/dashboard/ne-oynasam" };
    case "suggestion_reply":
      return { group: "suggestion", title, body: `${tx("panel.notify.suggestionReply")} ${n.message || ""}`, path: "/dashboard/notifications" };
    case "finished_sync":
      return {
        group: "library",
        title: tx("panel.notify.finishedSyncTitle"),
        body: tx("panel.notify.finishedSyncText").replace("{n}", String(n.count || "")),
        path: "/dashboard",
      };
    case "release_date":
      return {
        group: "library",
        title: tx("panel.notify.releaseTitle"),
        body: tx(n.moved ? "panel.notify.releaseMoved" : "panel.notify.releaseSet").replace("{game}", n.gameName || "").replace("{date}", n.date ? formatReleaseDate(n.date) : ""),
        path: "/dashboard/radar",
      };
    case "year_recap":
      return { group: "library", title: tx("panel.notify.recapTitle"), body: tx("panel.notify.recapText").replace("{n}", String(n.count || "")), path: "/dashboard/yil-ozeti" };
    default:
      return null;
  }
}

/** Aynı anda gelenler tek kartta toplanır */
export function mergeToasts(list: Toast[], title: (n: number) => string): Toast | null {
  if (list.length < 2) return list[0] ?? null;
  return {
    title: title(list.length),
    body: list.slice(0, 3).map((t) => `${t.title} ${t.body}`.slice(0, 60)).join("\n"),
    path: "/dashboard/notifications",
  };
}
