/**
 * "Ne oynasam" hak sayacı.
 *
 * - Hak = oyuncunun kazandığı rozet sayısına göre toplam (yenilenmez). Rozetleri yalnızca sunucu yazar.
 * - Kullanılan = play_fit/{uid}.games haritasının boyu. Ayrı bir sayaç yok; analizle sayı ayrışamaz.
 * - Analiz ve haritadaki kaydı TEK commit'te, belge son okunduğu gibi duruyorsa yazılır: aynı anda
 *   gelen istekler fazladan hak kullanamaz. Sonuç, commit başarılı olmadan oyuncuya dönmez.
 * - İki koleksiyon da firestore.rules'da yok = istemciye tamamen kapalı.
 * - `starter`: platform bağlamadan zevk anketini dolduran oyuncuya verilen tek hak. Rozet hakkına
 *   eklenmez, onun altında kalırsa 1'e tamamlar; sonradan platform bağlamak hakkı geri almaz ya da artırmaz.
 * - `bonus`: kanal sahibinin yönetim panelinden verdiği ek hak (sayı).
 */
import { parseBadgeMap } from "~/utils/badges";
import { fitAllowance, fitNextTier, type FitAdminRow, type FitListItem, type FitMe, type FitResult } from "~/utils/playFit";
import { parseTaste, type Taste } from "~/utils/playFitTaste";
import { fsCommit, fsGet, fsGetMeta, fsList } from "./firestoreAdmin";
import { ownPlatforms } from "./playFitSuggest";

const userPath = (uid: string) => `play_fit/${uid}`;
const resultPath = (uid: string, igdbId: number) => `play_fit_results/${uid}_${igdbId}`;
const MAX_TRIES = 6;

type Entry = Omit<FitListItem, "igdbId">;
const gamesOf = (d: Record<string, any> | null | undefined): Record<string, Entry> =>
  d?.games && typeof d.games === "object" ? d.games : {};

const countBadges = (raw: unknown) => Object.values(parseBadgeMap(raw)).filter((b) => b.t > 0).length;
const bonusOf = (d: Record<string, any> | null | undefined) => Math.max(0, Math.floor(Number(d?.bonus) || 0));
type Who = { badges: number; linked: boolean };
async function whoIs(uid: string): Promise<Who> {
  const user = (await fsGet(`registered_users/${uid}`)) || {};
  return { badges: countBadges(user.badges), linked: (await ownPlatforms(uid, user)).size > 0 };
}
const allowanceOf = (badges: number, d: Record<string, any> | null | undefined) =>
  Math.max(fitAllowance(badges), d?.starter === true ? 1 : 0) + bonusOf(d);

function toMe({ badges, linked }: Who, d: Record<string, any> | null | undefined): FitMe {
  const games = gamesOf(d);
  const used = Object.keys(games).length;
  const allowance = allowanceOf(badges, d);
  return {
    badges,
    allowance,
    used,
    left: Math.max(0, allowance - used),
    next: fitNextTier(badges),
    list: Object.entries(games)
      .map(([id, g]) => ({ igdbId: Number(id), name: g.name, cover: g.cover ?? null, score: g.score, at: g.at }))
      .sort((a, b) => b.at - a.at),
    linked,
    taste: parseTaste(d?.taste),
  };
}

export async function fitMe(uid: string): Promise<FitMe> {
  const [who, d] = await Promise.all([whoIs(uid), fsGet(userPath(uid))]);
  return toMe(who, d);
}

/** Anket cevaplarını saklar; platformu bağlı değilse başlangıç hakkı açılır (bir kez) */
export async function saveTaste(uid: string, taste: Taste): Promise<FitMe> {
  const who = await whoIs(uid);
  const patch = { taste, tasteAtMs: Date.now(), ...(who.linked ? {} : { starter: true }) };
  await fsCommit([{ type: "set", path: userPath(uid), data: patch, updateMask: Object.keys(patch) }]);
  return toMe(who, await fsGet(userPath(uid)));
}

/* ---- yönetim ---- */
export const FIT_MAX_BONUS = 1000;
function toAdminRow(badges: number, d: Record<string, any> | null | undefined): FitAdminRow {
  const { allowance, used, left } = toMe({ badges, linked: true }, d);
  return { badges, allowance, used, left, bonus: bonusOf(d) };
}

/** uid verilirse yalnızca o oyuncu, yoksa tüm kayıtlı oyuncular */
export async function fitAdminRows(uid?: string): Promise<Record<string, FitAdminRow>> {
  if (uid) {
    const [user, d] = await Promise.all([fsGet(`registered_users/${uid}`), fsGet(userPath(uid))]);
    return user ? { [uid]: toAdminRow(countBadges(user.badges), d) } : {};
  }
  const [users, fits] = await Promise.all([fsList("registered_users", ["badges"]), fsList("play_fit", ["games", "bonus"])]);
  const byUid = new Map(fits.map((f) => [f.id, f.data]));
  return Object.fromEntries(users.map((u) => [u.id, toAdminRow(countBadges(u.data.badges), byUid.get(u.id))]));
}

/** Ek hakkı `was` değerinden `bonus` değerine çeker; o sırada yapılan analiz kaydı korunur */
export async function setFitBonus(uid: string, bonus: number, was: number): Promise<FitAdminRow> {
  const user = await fsGet(`registered_users/${uid}`);
  if (!user) throw createError({ statusCode: 404, statusMessage: "player_not_found" });
  const badges = countBadges(user.badges);
  for (let attempt = 1; ; attempt++) {
    const meta = await fsGetMeta(userPath(uid));
    // İlk denemede yazılmış ama cevabı kaybolmuş commit de buraya düşer
    if (bonusOf(meta?.data) === bonus) return toAdminRow(badges, meta?.data);
    if (bonusOf(meta?.data) !== was) throw createError({ statusCode: 409, statusMessage: "bonus_changed" });
    try {
      await fsCommit([
        {
          type: "set",
          path: userPath(uid),
          data: { bonus, bonusAtMs: Date.now() },
          updateMask: ["bonus", "bonusAtMs"],
          ...(meta ? { ifUpdateTime: meta.updateTime } : { mustNotExist: true }),
        },
      ]);
      return toAdminRow(badges, { ...meta?.data, bonus });
    } catch (e) {
      if (attempt >= MAX_TRIES) throw e;
      await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 60));
    }
  }
}

/** Daha önce yapılmış analiz (hak harcamaz) */
export async function savedFit(uid: string, igdbId: number): Promise<FitResult | null> {
  return (await fsGet(resultPath(uid, igdbId)))?.result ?? null;
}

/** Analizi kaydeder ve bir hak düşer. Aynı oyun zaten varsa kayıtlı sonuç döner, hak düşmez. */
export async function spendFit(uid: string, result: FitResult): Promise<{ result: FitResult; me: FitMe }> {
  const id = result.game.id;
  const who = await whoIs(uid);
  for (let attempt = 1; ; attempt++) {
    const meta = await fsGetMeta(userPath(uid));
    const games = gamesOf(meta?.data);
    // Aynı oyun için paralel istek ya da cevabı kaybolmuş commit
    if (games[id]) return { result: (await savedFit(uid, id)) ?? result, me: toMe(who, meta!.data) };
    if (toMe(who, meta?.data).left <= 0) throw createError({ statusCode: 403, statusMessage: "no_rights" });

    const next = {
      ...games,
      [id]: { name: result.game.name, cover: result.game.cover, score: result.score, at: result.at },
    };
    try {
      await fsCommit([
        {
          type: "set",
          path: userPath(uid),
          data: { games: next, updatedAtMs: Date.now() },
          updateMask: ["games", "updatedAtMs"], // bonus korunur
          ...(meta ? { ifUpdateTime: meta.updateTime } : { mustNotExist: true }),
        },
        { type: "set", path: resultPath(uid, id), data: { uid, result }, mustNotExist: true },
      ]);
      return { result, me: toMe(who, { ...meta?.data, games: next }) };
    } catch (e) {
      // Araya başka bir analiz girdi: baştan oku, hak hâlâ varsa yeniden dene
      if (attempt >= MAX_TRIES) throw e;
      await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 60));
    }
  }
}
