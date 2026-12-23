/**
 * Kayıt kodu.
 *
 * - `referral_codes/{KOD}` { uid, code, at }: üyenin kodu, ilk istendiğinde üretilir.
 * - `referral_joins/{uid}` { uid, by, code, at, xp0, status }: kodla katılan üye. `status: "pending"` iken site sahibi
 *   hesabı inceler (sahte hesap / bot); onaylanınca "approved" olur, reddedilince kayıt `referral_bans`a taşınır.
 *   Bekleyen sıralamada görünmez, sayıya girmez. Karar üyeye e-posta ve bildirimle gider.
 *   Bunun dışında: kodla katılan üye. Hesap açıldıktan sonra REF_CLAIM_DAYS gün
 *   içinde, bir kez girilebilir; kendi kodu ve aynı kişiyi çağıranın kodu sayılmaz. REF_MEMBER_CODE (eski üyeler) her zaman girilir.
 * - Kampanya tablosu: katıldıktan sonra kazanılan rozet puanı (badgeXp − xp0) sırası; 60 sn saklanır.
 * - `referral_bans/{uid}` { uid, at, name, photo, join }: site sahibinin elediği katılımcı; yeniden katılamaz.
 *   Geri alınınca eski katılım kaydı (`join`, xp0 dahil) aynen geri yazılır.
 * - Kampanya duyurulunca (GIFT_LIVE) katılmamış her üyeye bir kez "katılmak ister misin" bildirimi gider.
 * Hesap silinince kod ve katılım kaydı da gider (`uid` alanı).
 */
import { randomInt } from "node:crypto";
import { GIFT_ENDS_AT, GIFT_LIVE, GIFT_PAGE_SIZE, REF_ALPHABET, REF_CAMPAIGN_CODE, REF_MEMBER_CODE, REF_CLAIM_DAYS, REF_LEN, REF_MIN_PLAYERS, giftRejectReason, isDisposableEmail, isGiftRejectReason, type GiftBoard, type GiftRejectReasonId, type GiftRow, type PendingEntrant, type PublicGiftBoard, type PublicGiftRow, type RemovedEntrant } from "~/utils/referral/referral";
import { levelFromXp, parseBadgeMap } from "~/utils/badges/badges";
import { sendGiftDecision, sendGiftWarn } from "../auth/authMail";
import { getUser } from "../users/privateFields";
import { SERVER_OWNER_UID } from "../../integrations/ga4/ga4";
import { cacheDel, cached } from "../../infra/cache";
import { docBatchGet, docCommit, docGet, docGetMeta, docList, docQueryEq } from "../../infra/docStore";

const codePath = (code: string) => `referral_codes/${code}`;
const joinPath = (uid: string) => `referral_joins/${uid}`;
const banPath = (uid: string) => `referral_bans/${uid}`;
const BOARD_KEY = "referral:board:v1";

const newCode = () => Array.from({ length: REF_LEN }, () => REF_ALPHABET[randomInt(REF_ALPHABET.length)]).join("");

/** Üyenin kodu (yoksa üretir) */
export async function myCode(uid: string): Promise<string> {
  if (SERVER_OWNER_UID && uid === SERVER_OWNER_UID) return REF_CAMPAIGN_CODE;
  const have = await docQueryEq("referral_codes", "uid", uid);
  if (have.length) return String(have.sort((a, b) => Number(a.data.at) - Number(b.data.at))[0]!.id);
  for (let i = 0; i < 6; i++) {
    const code = newCode();
    if (code === REF_CAMPAIGN_CODE || code === REF_MEMBER_CODE) continue;
    try {
      await docCommit([{ type: "set", path: codePath(code), data: { uid, code, at: Date.now() }, mustNotExist: true }]);
      return code;
    } catch {
      // Aynı kod (çok düşük ihtimal) ya da aynı anda iki istek: yeniden bak
      const again = await docQueryEq("referral_codes", "uid", uid);
      if (again.length) return String(again[0]!.id);
    }
  }
  throw createError({ statusCode: 503, statusMessage: "code_unavailable" });
}

export async function invitedCount(uid: string) {
  return (await docQueryEq("referral_joins", "by", uid)).length;
}

/** Kodla katılım. Hata kodları: bad_code, own_code, already, too_late */
export async function claimCode(uid: string, code: string, site = "") {
  const [found, mine, profile, banned] = await Promise.all([docGet(codePath(code)), docGet(joinPath(uid)), docGetMeta(`registered_users/${uid}`), docGet(banPath(uid))]);
  if (banned) throw createError({ statusCode: 403, statusMessage: "banned" });
  // Kampanya kodları ayrıca kayıtlı değil: site sahibine bağlanır
  const member = code === REF_MEMBER_CODE;
  const owner = code === REF_CAMPAIGN_CODE || member ? (SERVER_OWNER_UID ? { uid: SERVER_OWNER_UID } : null) : found;
  if (!owner?.uid) throw createError({ statusCode: 404, statusMessage: "bad_code" });
  if (owner.uid === uid) throw createError({ statusCode: 400, statusMessage: "own_code" });
  if (mine) return { ok: true, already: true };
  const created = Date.parse(String(profile?.createTime || ""));
  if (Date.now() >= GIFT_ENDS_AT) throw createError({ statusCode: 400, statusMessage: "ended" });
  if (!member && (!Number.isFinite(created) || Date.now() - created > REF_CLAIM_DAYS * 86_400_000)) throw createError({ statusCode: 400, statusMessage: "too_late" });
  // Birbirini çağırma döngüsü sayılmaz
  if ((await docGet(joinPath(String(owner.uid))))?.by === uid) throw createError({ statusCode: 400, statusMessage: "own_code" });
  try {
    await docCommit([{ type: "set", path: joinPath(uid), data: { uid, by: String(owner.uid), code, at: Date.now(), xp0: Number(profile?.data?.badgeXp) || 0, status: "pending" }, mustNotExist: true }]);
  } catch {
    return { ok: true, already: true, pending: false };
  }
  // Temiz hesap kendiliğinden onaylanır; şüpheli olan site sahibinin onayına kalır
  const auto = await autoReview(uid).catch(() => ({ ok: false, flags: ["check_failed"] }));
  if (auto.ok) {
    await docCommit([{ type: "set", path: joinPath(uid), data: { ...(await docGet(joinPath(uid))), status: "approved", auto: true, decidedAt: Date.now() }, mustExist: true }]);
    await cacheDel(BOARD_KEY);
    await tellDecision(uid, true, site);
    return { ok: true, already: false, pending: false };
  }
  await docCommit([{ type: "set", path: joinPath(uid), data: { ...(await docGet(joinPath(uid))), flags: auto.flags }, mustExist: true }]).catch(() => {});
  await notifyOwnerPending().catch(() => {});
  return { ok: true, already: false, pending: true };
}

/** Oyun platformları (YouTube sayılmaz): hesabın gerçek bir oyuncuya ait olduğunun en güçlü işareti */
function gamePlatforms(uid: string, d: Record<string, any>, links: Map<string, unknown>) {
  return [
    d.steamId && "Steam",
    (d.psnOnlineId || d.psnRefreshToken) && "PlayStation",
    (d.xboxGamertag || d.xboxRefreshToken) && "Xbox",
    links.has(`platform_connections/${uid}_epic`) && "Epic",
    links.has(`platform_connections/${uid}_nintendo`) && "Nintendo",
  ].filter(Boolean) as string[];
}

/**
 * Otomatik ön inceleme. Hepsi tutarsa onay: Steam bağlı (hediye Steam üzerinden gider), e-posta kalıcı,
 * son 10 dakikada olağan dışı yığılma yok (20+ istek; paylaşım sonrası doğal artışı engellemesin diye yüksek), bağlı Steam / PSN / Xbox hesabı başka bir katılımcıda yok.
 * Biri bile tutmazsa istek bekler ve nedenleri (`flags`) site sahibine gösterilir.
 */
async function autoReview(uid: string): Promise<{ ok: boolean; flags: string[] }> {
  const [u, links, joins] = await Promise.all([
    getUser(uid),
    docBatchGet([`platform_connections/${uid}_epic`, `platform_connections/${uid}_nintendo`]).catch(() => new Map()),
    docList("referral_joins", ["uid", "at"]),
  ]);
  const d = (u || {}) as Record<string, any>;
  const flags: string[] = [];
  if (!gamePlatforms(uid, d, links).length) flags.push("no_platform");
  if (!d.steamId) flags.push("no_steam");
  if (isDisposableEmail(String(d.email || ""))) flags.push("disposable");
  const now = Date.now();
  if (joins.filter((j) => j.id !== uid && now - (Number(j.data.at) || 0) <= 10 * 60_000).length >= 20) flags.push("burst");
  const ids = { steamId: d.steamId, psnOnlineId: d.psnOnlineId, xboxGamertag: d.xboxGamertag };
  const others = joins.map((j) => String(j.data.uid || j.id)).filter((x) => x !== uid);
  if (Object.values(ids).some(Boolean) && others.length) {
    const users = await docBatchGet(others.map((x) => `registered_users/${x}`));
    const clash = [...users.values()].some((o: any) => o && Object.entries(ids).some(([k, v]) => v && String(o[k] || "").toLowerCase() === String(v).toLowerCase()));
    if (clash) flags.push("same_platform");
  }
  return { ok: !flags.length, flags };
}

const isPending = (d: Record<string, unknown> | null | undefined) => d?.status === "pending";

/** Site sahibinin zilinde tek bildirim: kaç istek onay bekliyor (her yeni istekte güncellenir, hiç kalmayınca silinir) */
async function notifyOwnerPending() {
  if (!SERVER_OWNER_UID) return;
  const n = (await docList("referral_joins", ["status"])).filter((j) => isPending(j.data)).length;
  const path = `registered_users/${SERVER_OWNER_UID}/notifications/gift_requests`;
  await docCommit([
    n
      ? { type: "set", path, data: { type: "gift_request", count: n, fromUid: "", fromName: "npmrungame", fromPhoto: null, read: false, createdAtMs: Date.now() } }
      : { type: "delete", path },
  ]);
}

const profileName = (d: Record<string, any> | undefined) =>
  [d?.firstName, d?.lastName].filter(Boolean).join(" ").trim() || String(d?.displayName || d?.username || "").trim() || "Oyuncu";

async function boardRows(): Promise<GiftRow[]> {
  const joins = (await docList("referral_joins", ["uid", "at", "xp0", "status"])).filter((j) => !isPending(j.data));
  const ids = joins.map((j) => String(j.data.uid || j.id));
  const users = ids.length ? await docBatchGet(ids.map((id) => `registered_users/${id}`)) : new Map();
  return joins
    .flatMap((j) => {
      const id = String(j.data.uid || j.id);
      const d = users.get(`registered_users/${id}`) as Record<string, any> | undefined;
      if (!d) return [];
      const total = Number(d.badgeXp) || 0;
      // Katıldıktan sonra kazanılan puan; seviye toplam puandan
      const xp = Math.max(0, total - (Number(j.data.xp0) || 0));
      return [{ uid: id, name: profileName(d), photo: (d.avatarUrl || d.photoURL || null) as string | null, xp, level: levelFromXp(total).level, joinedAt: Number(j.data.at) || 0, steam: !!String(d.steamId || "").trim() }];
    })
    // Eşit puanda önce katılan önde
    .sort((a, b) => b.xp - a.xp || a.joinedAt - b.joinedAt);
}

const RESULT = "referral_campaign/result";
type Frozen = { at: number; count: number; rows: GiftRow[]; winner: GiftRow | null };

/**
 * Süre bitince sıralamayı bir kez dondurur (rozet puanı sonra da artar; kazanan bitiş anına göre belirlenir).
 * Sıralama cron'u rozet puanlarını yeniden hesaplamadan önce çağırır; ilk istek de çağırabilir. Site sahibine bildirim gider.
 */
export async function freezeGiftResult(now = Date.now()): Promise<Frozen | null> {
  if (now < GIFT_ENDS_AT) return null;
  const have = (await docGet(RESULT).catch(() => null)) as Frozen | null;
  if (have) return have;
  const rows = await boardRows();
  // Hediye Steam'den gider: Steam bağlantısını kaldıran kazanamaz, sıradaki Steam'i bağlı katılımcı kazanır
  const winner = rows.length >= REF_MIN_PLAYERS ? (rows.find((r) => r.steam !== false) ?? null) : null;
  const data: Frozen = { at: now, count: rows.length, rows, winner };
  try {
    await docCommit([{ type: "set", path: RESULT, data: data as unknown as Record<string, unknown>, mustNotExist: true }]);
  } catch {
    // Aynı anda başka bir kopya dondurdu: onunkini kullan
    return ((await docGet(RESULT).catch(() => null)) as Frozen | null) || data;
  }
  if (SERVER_OWNER_UID) {
    await docCommit([{
      type: "set",
      path: `registered_users/${SERVER_OWNER_UID}/notifications/gift_result`,
      data: { type: "gift_result", count: rows.length, fromUid: winner?.uid || "", fromName: winner?.name || "Oyun hediyesi", fromPhoto: winner?.photo ?? null, read: false, createdAtMs: now },
    }]).catch(() => {});
  }
  return data;
}

const ANNOUNCE = "referral_campaign/announce";

/**
 * Kampanya duyurulunca (GIFT_LIVE) katılmamış her üyeye bir kez davet bildirimi. Sıralama cron'u çağırır;
 * işaret belgesi önce yazılır, ikinci kopya ya da sonraki tur bir şey göndermez.
 */
export async function announceGift(now = Date.now()) {
  if (!GIFT_LIVE || now >= GIFT_ENDS_AT) return 0;
  try {
    await docCommit([{ type: "set", path: ANNOUNCE, data: { at: now }, mustNotExist: true }]);
  } catch {
    return 0;
  }
  const [users, joins] = await Promise.all([docList("registered_users", ["uid"]), docList("referral_joins", ["uid"])]);
  const joined = new Set(joins.map((j) => String(j.data.uid || j.id)));
  const ids = users.map((u) => u.id).filter((id) => !joined.has(id) && id !== SERVER_OWNER_UID);
  for (let i = 0; i < ids.length; i += 400) {
    await docCommit(ids.slice(i, i + 400).map((id) => ({
      type: "set" as const,
      path: `registered_users/${id}/notifications/gift_invite`,
      data: { type: "gift_invite", count: REF_MIN_PLAYERS, fromUid: "", fromName: "npmrungame", fromPhoto: null, read: false, createdAtMs: now },
    })));
  }
  return ids.length;
}

/** Bitti ise dondurulmuş, değilse 60 sn saklanan anlık sıralama */
async function currentRows(): Promise<{ rows: GiftRow[]; frozen: Frozen | null }> {
  const frozen = Date.now() >= GIFT_ENDS_AT ? await freezeGiftResult() : null;
  return { rows: frozen ? frozen.rows : (await cached(BOARD_KEY, 60, boardRows)).data, frozen };
}

const publicRow = (r: GiftRow, i: number): PublicGiftRow => ({ rank: i + 1, name: r.name, photo: r.photo, xp: r.xp, level: r.level });

/** Onay bekleyenler: site sahibinin karar vermesi için hesap bilgileriyle (en eski önce, en çok 200) */
const PENDING_PER = 20;

/** Onay bekleyenler sayfa sayfa (en eski önce); ayrıntılar yalnızca o sayfadakiler için okunur */
async function pendingEntrants(page: number): Promise<{ list: PendingEntrant[]; count: number; page: number; pages: number }> {
  const joins = (await docList("referral_joins", ["uid", "at", "code", "status", "flags", "warnedAt"])).filter((j) => isPending(j.data));
  const times = joins.map((j) => Number(j.data.at) || 0);
  const pages = Math.max(1, Math.ceil(joins.length / PENDING_PER));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const list = joins.sort((a, b) => (Number(a.data.at) || 0) - (Number(b.data.at) || 0)).slice((p - 1) * PENDING_PER, p * PENDING_PER);
  const companions = list.flatMap((j) => [`platform_connections/${j.id}_epic`, `platform_connections/${j.id}_nintendo`]);
  const [metas, links] = await Promise.all([
    Promise.all(list.map((j) => Promise.all([docGetMeta(`registered_users/${j.id}`), getUser(j.id).catch(() => null)]))),
    companions.length ? docBatchGet(companions).catch(() => new Map()) : new Map(),
  ]);
  const out = list.map((j, i) => {
    const [meta, full] = metas[i]!;
    const d = (full || meta?.data || {}) as Record<string, any>;
    const at = Number(j.data.at) || 0;
    const email = String(d.email || "").trim().toLowerCase();
    const platforms = [...gamePlatforms(j.id, d, links), ...(d.youtubeChannelId ? ["YouTube"] : [])];
    const xp = Number(d.badgeXp) || 0;
    return {
      uid: j.id,
      name: profileName(d),
      username: String(d.username || ""),
      photo: (d.avatarUrl || d.photoURL || null) as string | null,
      email,
      disposable: isDisposableEmail(email),
      createdAt: Date.parse(String(meta?.createTime || "")) || 0,
      at,
      code: String(j.data.code || ""),
      platforms,
      badges: Object.values(parseBadgeMap(d.badges)).filter((b) => b.t > 0).length,
      xp,
      level: levelFromXp(xp).level,
      flags: Array.isArray(j.data.flags) ? (j.data.flags as unknown[]).map(String) : [],
      warnedAt: Number(j.data.warnedAt) || 0,
      burst: times.filter((t) => t !== at && Math.abs(t - at) <= 10 * 60_000).length,
    };
  });
  return { list: out, count: joins.length, page: p, pages };
}

/** Site sahibi için: herkese açık sayfa + satırlarda uid + elenenler + onay bekleyenler */
export async function ownerGiftBoard(page: number, pendingPage = 1): Promise<PublicGiftBoard> {
  const [board, { rows }, bans, pending] = await Promise.all([publicGiftBoard(page), currentRows(), docList("referral_bans", ["uid", "at", "name", "photo", "reason", "rejectReason"]), pendingEntrants(pendingPage)]);
  const start = (board.page - 1) * board.per;
  return {
    ...board,
    rows: board.rows.map((r, i) => ({ ...r, uid: rows[start + i]?.uid, steam: rows[start + i]?.steam !== false })),
    removed: bans
      .map((b): RemovedEntrant => ({ uid: String(b.data.uid || b.id), name: String(b.data.name || "Oyuncu"), photo: (b.data.photo as string | null) ?? null, at: Number(b.data.at) || 0, reason: b.data.reason === "rejected" ? "rejected" : "removed", rejectReason: isGiftRejectReason(b.data.rejectReason) ? b.data.rejectReason : undefined }))
      .sort((a, b) => b.at - a.at),
    pending: pending.list,
    pendingCount: pending.count,
    pendingPage: pending.page,
    pendingPages: pending.pages,
  };
}

/** Karar üyeye: zilde bildirim + e-posta (e-posta gitmezse karar yine geçerli) */
async function tellDecision(uid: string, approved: boolean, site: string, reason?: GiftRejectReasonId) {
  await docCommit([{
    type: "set",
    path: `registered_users/${uid}/notifications/gift_decision`,
    data: { type: approved ? "gift_approved" : "gift_rejected", fromUid: "", fromName: "npmrungame", fromPhoto: null, read: false, createdAtMs: Date.now() },
  }]).catch(() => {});
  const u = await getUser(uid).catch(() => null);
  const to = String(u?.email || "").trim();
  if (to) await sendGiftDecision(to, profileName(u ?? undefined), approved, site, reason ? giftRejectReason(reason).text.tr : "").catch((e) => console.warn("[gift] karar maili gitmedi:", (e as Error)?.message));
}

export type GiftAction = "approve" | "reject" | "remove" | "restore" | "warn";

/** Uyarı üyeye: zilde bildirim + e-posta. İstek beklemede kalır. */
async function tellWarn(uid: string, site: string) {
  await docCommit([{
    type: "set",
    path: `registered_users/${uid}/notifications/gift_decision`,
    data: { type: "gift_warn", fromUid: "", fromName: "npmrungame", fromPhoto: null, read: false, createdAtMs: Date.now() },
  }]).catch(() => {});
  const u = await getUser(uid).catch(() => null);
  const to = String(u?.email || "").trim();
  if (to) await sendGiftWarn(to, profileName(u ?? undefined), site).catch((e) => console.warn("[gift] uyarı maili gitmedi:", (e as Error)?.message));
}

/**
 * Uyarılmış ve hâlâ bekleyen istek: üye kampanya sayfasını açınca ön inceleme yeniden çalışır.
 * Hepsi tutarsa kendiliğinden onaylanır (onay bildirimi ve e-postası gider), tutmazsa güncel nedenler yazılır.
 */
async function recheckWarned(uid: string, join: Record<string, unknown>, site: string): Promise<boolean> {
  const auto = await autoReview(uid).catch(() => ({ ok: false, flags: ["check_failed"] }));
  if (!auto.ok) {
    await docCommit([{ type: "set", path: joinPath(uid), data: { ...join, flags: auto.flags }, mustExist: true }]).catch(() => {});
    return false;
  }
  await docCommit([{ type: "set", path: joinPath(uid), data: { ...join, flags: [], status: "approved", auto: true, decidedAt: Date.now() }, mustExist: true }]);
  await Promise.all([cacheDel(BOARD_KEY), notifyOwnerPending().catch(() => {})]);
  await tellDecision(uid, true, site);
  return true;
}

/**
 * Site sahibinin kararı: bekleyeni onayla / reddet, katılımcıyı ele, elemeyi geri al.
 * Reddedilen ve elenen yeniden katılamaz. Kampanya bitince sıralama donduğu için kapalı.
 */
export async function moderateEntrant(action: GiftAction, uid: string, site = "", reason?: GiftRejectReasonId) {
  if (Date.now() >= GIFT_ENDS_AT) throw createError({ statusCode: 400, statusMessage: "ended" });
  if (action === "warn") {
    const join = await docGet(joinPath(uid));
    if (!join || !isPending(join)) throw createError({ statusCode: 404, statusMessage: "not_pending" });
    await docCommit([{ type: "set", path: joinPath(uid), data: { ...join, warnedAt: Date.now() }, mustExist: true }]);
    await tellWarn(uid, site);
    return { ok: true };
  }
  if (action === "approve" || action === "reject") {
    const join = await docGet(joinPath(uid));
    if (!join || !isPending(join)) throw createError({ statusCode: 404, statusMessage: "not_pending" });
    if (action === "approve") {
      await docCommit([{ type: "set", path: joinPath(uid), data: { ...join, status: "approved", decidedAt: Date.now() }, mustExist: true }]);
    } else {
      const profile = (await docGet(`registered_users/${uid}`)) as Record<string, any> | null;
      await docCommit([
        { type: "delete", path: joinPath(uid), mustExist: true },
        { type: "set", path: banPath(uid), data: { uid, at: Date.now(), reason: "rejected", rejectReason: reason || "terms", name: profileName(profile ?? undefined), photo: profile?.avatarUrl || profile?.photoURL || null, join } },
      ]);
    }
    await Promise.all([cacheDel(BOARD_KEY), notifyOwnerPending().catch(() => {})]);
    await tellDecision(uid, action === "approve", site, action === "reject" ? reason || "terms" : undefined);
    return { ok: true };
  }
  if (action === "remove") {
    const join = await docGet(joinPath(uid));
    if (!join) throw createError({ statusCode: 404, statusMessage: "not_joined" });
    const profile = (await docGet(`registered_users/${uid}`)) as Record<string, any> | null;
    await docCommit([
      { type: "delete", path: joinPath(uid), mustExist: true },
      { type: "set", path: banPath(uid), data: { uid, at: Date.now(), name: profileName(profile ?? undefined), photo: profile?.avatarUrl || profile?.photoURL || null, join } },
    ]);
  } else {
    const ban = await docGet(banPath(uid));
    if (!ban) throw createError({ statusCode: 404, statusMessage: "not_removed" });
    await docCommit([
      { type: "delete", path: banPath(uid), mustExist: true },
      // Geri alınan onaylı sayılır (reddedilen geri alınırsa da)
      { type: "set", path: joinPath(uid), data: { ...((ban.join as Record<string, unknown>) || { uid, by: SERVER_OWNER_UID, code: REF_MEMBER_CODE, at: Date.now(), xp0: 0 }), status: "approved" }, mustNotExist: true },
    ]);
  }
  await cacheDel(BOARD_KEY);
  return { ok: true };
}

/** Herkese açık sıralama: sayfa sayfa, üye kimliği olmadan */
export async function publicGiftBoard(page: number): Promise<PublicGiftBoard> {
  const { rows, frozen } = await currentRows();
  const pages = Math.max(1, Math.ceil(rows.length / GIFT_PAGE_SIZE));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (p - 1) * GIFT_PAGE_SIZE;
  return {
    endsAt: GIFT_ENDS_AT,
    min: REF_MIN_PLAYERS,
    count: rows.length,
    ended: !!frozen,
    winner: frozen?.winner ? publicRow(frozen.winner, 0) : null,
    page: p,
    pages,
    per: GIFT_PAGE_SIZE,
    rows: rows.slice(start, start + GIFT_PAGE_SIZE).map((r, i) => publicRow(r, start + i)),
  };
}

export async function giftBoard(uid: string, site = ""): Promise<GiftBoard> {
  const join0 = await docGet(joinPath(uid));
  if (join0 && isPending(join0) && join0.warnedAt && Date.now() < GIFT_ENDS_AT) await recheckWarned(uid, join0, site).catch(() => false);
  const [{ rows, frozen }, code, invited, joined, banned, mine] = await Promise.all([
    currentRows(),
    myCode(uid),
    invitedCount(uid),
    docGet(joinPath(uid)),
    docGet(banPath(uid)),
    docGet(`registered_users/${uid}`).catch(() => null),
  ]);
  const rank = rows.findIndex((r) => r.uid === uid);
  return {
    endsAt: GIFT_ENDS_AT,
    min: REF_MIN_PLAYERS,
    count: rows.length,
    rows: rows.slice(0, 50),
    me: { code, invited, joined: !!joined && !isPending(joined), pending: isPending(joined), warned: isPending(joined) && !!joined?.warnedAt, steam: !!String((mine as Record<string, unknown> | null)?.steamId || "").trim(), rejected: !!banned, rejectReason: banned && isGiftRejectReason(banned.rejectReason) ? banned.rejectReason : undefined, rank: rank >= 0 ? rank + 1 : null, row: rank >= 50 ? rows[rank]! : null },
    ended: !!frozen,
    winner: frozen?.winner ?? null,
  };
}
