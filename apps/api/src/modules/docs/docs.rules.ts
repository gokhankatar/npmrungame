import { PRIVATE_USER_KEYS } from "@npmrungame/shared/privateFields";
import { isMap, sameValue, type DocData } from "@npmrungame/shared/docs";

/**
 * Tarayıcıdan gelen isteğin neyi okuyup yazabileceği (eski firestore.rules'un karşılığı).
 * Listede olmayan her şey kapalı. Sitenin sunucusu (cron, platform eşitleme) bu denetimden geçmez.
 */
export type Who = { uid: string | null; staff: boolean; owner: boolean };
export type Read = { kind: "get" | "list"; path: string[]; data: DocData | null };
export type Write = { path: string[]; before: DocData | null; after: DocData | null };

const STAFF_ROLES = ["manager", "yonetici", "yönetici", "admin", "senior"];
export const isStaffRole = (role: unknown) => STAFF_ROLES.includes(String(role ?? ""));

/** Yalnızca sunucunun yazdığı profil alanları */
const SERVER_KEYS = [
  "role",
  "playerRankPoints", "playerRankUpdatedAtMs", "playerRankVersion",
  "libraryValueTryCents", "libraryValueParts", "libraryValueUpdatedAtMs",
  "psnLastTitle",
  "badges", "badgeXp", "badgeLevel", "badgesUpdatedAtMs",
];
/** Yönetimin kendi sayfalarından yazdığı herkese açık içerik */
const OPEN_READ = ["blogs", "user_top10_lists", "site_settings"];
const STAFF_ONLY = ["messages", "support_tickets", "dev_suggestions", "notifications", "recommended_games"];

const str = (d: DocData | null, k: string) => (typeof d?.[k] === "string" ? (d[k] as string) : "");
const changed = (before: DocData | null, after: DocData) =>
  [...new Set([...Object.keys(before ?? {}), ...Object.keys(after)])].filter((k) => !sameValue(before?.[k], after[k]));
const onlyKeys = (d: DocData, keys: string[]) => Object.keys(d).every((k) => keys.includes(k));

export function canRead({ uid, staff }: Who, { kind, path, data }: Read): boolean {
  const [coll, id, sub] = path;
  switch (coll) {
    case "registered_users":
      return !sub || (!!uid && (id === uid || staff));
    case "user_platform_games":
      return !!uid && (id === uid || staff);
    case "platform_connections":
      // Henüz bağlantı yoksa "yok" cevabı alınabilsin
      return !!uid && (staff || (kind === "get" && (!data || data["uid"] === uid)));
    case "banned_users":
    case "banned_emails":
      return kind === "get" || staff;
    case "lfg_posts":
      return !!uid;
    case "app_ratings":
      return !!uid && (staff || (kind === "get" && id === uid));
    default:
      return OPEN_READ.includes(coll!) || (STAFF_ONLY.includes(coll!) && staff);
  }
}

export function canWrite(who: Who, w: Write): boolean {
  const { uid, staff, owner } = who;
  const { path, before, after } = w;
  const [coll, id, sub] = path;
  if (path.length === 4 && coll === "registered_users") {
    if (!uid) return false;
    if (sub === "social") return canWriteSocial(uid, staff, id!, path[3]!, before, after);
    if (sub === "notifications") return canWriteNotification(uid, staff, owner, id!, before, after);
    return sub !== "chat_archive" && (id === uid || staff);
  }
  if (path.length === 4 && coll === "user_platform_games") return canWriteGame(uid, staff, w);
  if (path.length !== 2) return false;

  switch (coll) {
    case "registered_users":
      return canWriteProfile(who, id!, before, after);
    case "platform_connections":
      return !after && !!uid && (staff || before?.["uid"] === uid);
    case "recommended_games":
    case "blogs":
      return staff;
    case "lfg_posts":
      return !!uid && (id === uid || (!after && staff));
    case "user_top10_lists": {
      if (uid && (id === uid || (staff && before))) return true;
      // Başkaları yalnızca görüntülenme sayacını bir artırabilir
      if (!before || !after) return false;
      const keys = changed(before, after);
      return keys.length === 1 && keys[0] === "viewCount" && after["viewCount"] === Number(before["viewCount"] ?? 0) + 1;
    }
    case "site_settings":
      return id === "feature_announcements" ? owner : staff;
    case "app_ratings":
      // Uygulama puanı: herkes yalnızca kendi 1–5 yıldızını yazar
      return !!uid && id === uid && !!after && onlyKeys(after, ["uid", "stars", "updatedAt"]) && after["uid"] === uid && [1, 2, 3, 4, 5].includes(after["stars"] as number);
    case "banned_users":
    case "banned_emails":
    case "notifications":
      return staff;
    case "messages":
      // İletişim formu: misafir de yollar, yönetim okur ve siler
      if (staff) return true;
      return !before && !!after && onlyKeys(after, ["name", "email", "message", "createdAt", "updatedAt"]) && typeof after["message"] === "string" && after["message"].length <= 5000 && str(after, "name").length <= 200 && str(after, "email").length <= 320;
    case "support_tickets":
    case "dev_suggestions":
      return before ? staff : !!uid && !!after && after["uid"] === uid;
    default:
      return false;
  }
}

function canWriteProfile({ uid, staff, owner }: Who, id: string, before: DocData | null, after: DocData | null): boolean {
  if (!uid) return false;
  if (!after) return staff || id === uid;
  const keys = changed(before, after);
  // Gizli alan herkese açık kayda yazılamaz; kalmışsa silinebilir
  if (keys.some((k) => (PRIVATE_USER_KEYS as readonly string[]).includes(k) && k in after)) return false;
  if (owner) return true;
  if (!before) return id === uid && ["", "user"].includes(str(after, "role")) && !keys.some((k) => k !== "role" && SERVER_KEYS.includes(k));
  return (id === uid || staff) && !keys.some((k) => SERVER_KEYS.includes(k));
}

/**
 * registered_users/{owner}/social/{other}. İsteği yalnızca gönderen yazar, yalnızca alan kabul eder;
 * kimse kendini tek taraflı arkadaş ilan edemez (mesajlaşma buna dayanıyor).
 */
function canWriteSocial(me: string, staff: boolean, ownerId: string, other: string, before: DocData | null, after: DocData | null): boolean {
  if (!after) return ownerId === me || other === me || staff;
  if (ownerId === other) return false;
  const was = str(before, "status"), wasBy = str(before, "initiatedBy"), next = str(after, "status"), by = str(after, "initiatedBy");
  const mine = ownerId === me;
  if (!mine && other !== me) return false;
  const peer = mine ? other : ownerId;
  if (next === "pending") return by === me && was !== "accepted";
  if (next !== "accepted") return false;
  if (was === "accepted") return mine && by === wasBy;
  return was === "pending" && wasBy === peer && by === peer;
}

function canWriteNotification(me: string, staff: boolean, owner: boolean, ownerId: string, before: DocData | null, after: DocData | null): boolean {
  if (ownerId === me) return true;
  if (!after) return staff || str(before, "fromUid") === me;
  if (!before) return owner || str(after, "fromUid") === me;
  return staff || (str(before, "fromUid") === me && str(after, "fromUid") === me);
}

/** Elle eklenen Epic / Nintendo oyunu. "c_" önekli kayıtlar yalnızca eşitlemeden gelir */
function canWriteGame(uid: string | null, staff: boolean, { path: [, owner, platform, gameId], after }: Write): boolean {
  if (!uid) return false;
  if (!after) return owner === uid || staff;
  const title = after["title"], time = after["playtimeSeconds"];
  return (
    owner === uid &&
    !gameId!.startsWith("c_") &&
    (platform === "epic" || platform === "nintendo") &&
    after["source"] === "manual_import" &&
    typeof title === "string" && title.length > 0 && title.length <= 160 &&
    (time == null || (typeof time === "number" && time >= 0))
  );
}

/** Tarayıcı "$" ile başlayan alan adı ya da bozuk tarih gönderemez */
export function cleanValue(v: unknown, depth = 0): boolean {
  if (depth > 20) return false;
  if (Array.isArray(v)) return v.every((x) => cleanValue(x, depth + 1));
  if (!isMap(v)) return v === null || ["string", "boolean"].includes(typeof v) || (typeof v === "number" && Number.isFinite(v));
  const keys = Object.keys(v);
  if (keys.length === 1 && keys[0] === "$ts") return typeof v["$ts"] === "string" && !Number.isNaN(Date.parse(v["$ts"])) && new Date(v["$ts"]).toISOString() === v["$ts"];
  if (keys.includes("$op")) return (v["$op"] === "now" && keys.length === 1) || (v["$op"] === "union" && keys.length === 2 && Array.isArray(v["values"]) && cleanValue(v["values"], depth + 1));
  return keys.every((k) => k !== "" && !k.startsWith("$") && k !== "__proto__" && cleanValue(v[k], depth + 1));
}
