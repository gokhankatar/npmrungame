/**
 * Kayıt kodu.
 *
 * - `referral_codes/{KOD}` { uid, code, at }: üyenin kodu, ilk istendiğinde üretilir.
 * - `referral_joins/{uid}` { uid, by, code, at, xp0 }: kodla katılan üye. Hesap açıldıktan sonra REF_CLAIM_DAYS gün
 *   içinde, bir kez girilebilir; kendi kodu ve aynı kişiyi çağıranın kodu sayılmaz. REF_MEMBER_CODE (eski üyeler) her zaman girilir.
 * - Kampanya tablosu: katıldıktan sonra kazanılan rozet puanı (badgeXp − xp0) sırası; 60 sn saklanır.
 * - `referral_bans/{uid}` { uid, at, name, photo, join }: site sahibinin elediği katılımcı; yeniden katılamaz.
 *   Geri alınınca eski katılım kaydı (`join`, xp0 dahil) aynen geri yazılır.
 * - Kampanya duyurulunca (GIFT_LIVE) katılmamış her üyeye bir kez "katılmak ister misin" bildirimi gider.
 * Hesap silinince kod ve katılım kaydı da gider (`uid` alanı).
 */
import { randomInt } from "node:crypto";
import { levelFromXp } from "~/utils/badges/badges";
import { GIFT_ENDS_AT, GIFT_LIVE, GIFT_PAGE_SIZE, REF_ALPHABET, REF_CAMPAIGN_CODE, REF_MEMBER_CODE, REF_CLAIM_DAYS, REF_LEN, REF_MIN_PLAYERS, type GiftBoard, type GiftRow, type PublicGiftBoard, type PublicGiftRow, type RemovedEntrant } from "~/utils/referral/referral";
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
export async function claimCode(uid: string, code: string) {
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
    await docCommit([{ type: "set", path: joinPath(uid), data: { uid, by: String(owner.uid), code, at: Date.now(), xp0: Number(profile?.data?.badgeXp) || 0 }, mustNotExist: true }]);
  } catch {
    return { ok: true, already: true };
  }
  return { ok: true, already: false };
}

const profileName = (d: Record<string, any> | undefined) =>
  [d?.firstName, d?.lastName].filter(Boolean).join(" ").trim() || String(d?.displayName || d?.username || "").trim() || "Oyuncu";

async function boardRows(): Promise<GiftRow[]> {
  const joins = await docList("referral_joins", ["uid", "at", "xp0"]);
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
      return [{ uid: id, name: profileName(d), photo: (d.avatarUrl || d.photoURL || null) as string | null, xp, level: levelFromXp(total).level, joinedAt: Number(j.data.at) || 0 }];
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
  const winner = rows.length >= REF_MIN_PLAYERS ? rows[0]! : null;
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

/** Site sahibi için: herkese açık sayfa + satırlarda uid + elenenler */
export async function ownerGiftBoard(page: number): Promise<PublicGiftBoard> {
  const [board, { rows }, bans] = await Promise.all([publicGiftBoard(page), currentRows(), docList("referral_bans", ["uid", "at", "name", "photo"])]);
  const start = (board.page - 1) * board.per;
  return {
    ...board,
    rows: board.rows.map((r, i) => ({ ...r, uid: rows[start + i]?.uid })),
    removed: bans
      .map((b): RemovedEntrant => ({ uid: String(b.data.uid || b.id), name: String(b.data.name || "Oyuncu"), photo: (b.data.photo as string | null) ?? null, at: Number(b.data.at) || 0 }))
      .sort((a, b) => b.at - a.at),
  };
}

/** Site sahibi katılımcıyı eler (yeniden katılamaz) ya da elemeyi geri alır. Kampanya bitince sıralama donduğu için kapalı. */
export async function moderateEntrant(action: "remove" | "restore", uid: string) {
  if (Date.now() >= GIFT_ENDS_AT) throw createError({ statusCode: 400, statusMessage: "ended" });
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
      { type: "set", path: joinPath(uid), data: (ban.join as Record<string, unknown>) || { uid, by: SERVER_OWNER_UID, code: REF_MEMBER_CODE, at: Date.now(), xp0: 0 }, mustNotExist: true },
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

export async function giftBoard(uid: string): Promise<GiftBoard> {
  const [{ rows, frozen }, code, invited, joined] = await Promise.all([
    currentRows(),
    myCode(uid),
    invitedCount(uid),
    docGet(joinPath(uid)),
  ]);
  const rank = rows.findIndex((r) => r.uid === uid);
  return {
    endsAt: GIFT_ENDS_AT,
    min: REF_MIN_PLAYERS,
    count: rows.length,
    rows: rows.slice(0, 50),
    me: { code, invited, joined: !!joined, rank: rank >= 0 ? rank + 1 : null, row: rank >= 50 ? rows[rank]! : null },
    ended: !!frozen,
    winner: frozen?.winner ?? null,
  };
}
