/**
 * "Ne oynasam" hak sayacı.
 *
 * - Hak = herkese 3, 10 rozetle 5; her kullanım 30 gün sonra geri gelir. Rozetleri yalnızca sunucu yazar.
 * - Hoş geldin: FIT_WELCOME_FROM'dan sonra açılan hesaba bir kerelik ek hak (ilk dönemde toplam 5). Hesabın açılış anı
 *   profil kaydının sunucu zamanından okunur; üye kendi yazamaz. Ek hak gibi harcanır, yenilenmez.
 * - Kullanılan = play_fit/{uid}.games haritasındaki kayıtlar ve tarihleri. Ayrı bir sayaç yok; analizle sayı ayrışamaz.
 * - Analiz ve haritadaki kaydı TEK commit'te, belge son okunduğu gibi duruyorsa yazılır: aynı anda
 *   gelen istekler fazladan hak kullanamaz. Sonuç, commit başarılı olmadan oyuncuya dönmez.
 * - İki koleksiyon da firestore.rules'da yok = istemciye tamamen kapalı.
 * - `starter`: platform bağlamadan zevk anketini dolduran oyuncuya verilen tek hak. Rozet hakkına
 *   eklenmez, onun altında kalırsa 1'e tamamlar; sonradan platform bağlamak hakkı geri almaz ya da artırmaz.
 * - Ne izlesem de aynı jetonları kullanır: harcanan jeton haritada `w<zaman>` anahtarıyla durur, oyun listesinde görünmez.
 * - Site sahibinin jetonu sınırsız: harcama yine kaydedilir ama hak düşmez.
 * - `bonus`: kanal sahibinin yönetim panelinden verdiği ek hak (sayı). Yenilenmez; ondan harcanan kayıt `b: true` taşır.
 * - `links`: hesap bağlama jetonları (linkTokens.ts); ek hak gibi bir kez harcanır.
 */
import { parseBadgeMap } from "~/utils/badges/badges";
import { fitAllowance, fitNextTier, fitRights, FIT_TIERS, FIT_WELCOME_FROM, FIT_WELCOME_TOTAL, type FitAdminRow, type FitListItem, type FitMe, type FitResult } from "~/utils/play-fit/playFit";
import { linkTokensOf, parseLinks } from "~/utils/play-fit/linkTokens";
import { parseTaste, type Taste } from "~/utils/play-fit/playFitTaste";
import { docCommit, docGet, docGetMeta, docList, type WriteOp } from "../../infra/docStore";
import { ownPlatforms } from "./playFitSuggest";
import { linkState } from "./linkClaims";
import { logAnalysis } from "../analysis/analysisLog";
import { profileName } from "../friends/liveFriendNotify";
import { traitLabel } from "~/utils/play-fit/playFitText";
import { SERVER_OWNER_UID } from "../../integrations/ga4/ga4";

const userPath = (uid: string) => `play_fit/${uid}`;
const resultPath = (uid: string, igdbId: number) => `play_fit_results/${uid}_${igdbId}`;
const MAX_TRIES = 6;

type Entry = Omit<FitListItem, "igdbId"> & { b?: boolean; w?: boolean };
const gamesOf = (d: Record<string, any> | null | undefined): Record<string, Entry> =>
  d?.games && typeof d.games === "object" ? d.games : {};

const countBadges = (raw: unknown) => Object.values(parseBadgeMap(raw)).filter((b) => b.t > 0).length;
const bonusOf = (d: Record<string, any> | null | undefined) => Math.max(0, Math.floor(Number(d?.bonus) || 0));
type Who = { badges: number; linked: boolean; welcome: boolean; owner?: boolean };
/** Sınırsız jetonda gösterilen kalan (arayüz "Sınırsız" yazar) */
const UNLIMITED_LEFT = 999;
/** Hesap FIT_WELCOME_FROM'dan sonra açıldıysa bir kerelik ek hak (herkese açık hakkın üstüne, toplam FIT_WELCOME_TOTAL) */
const WELCOME_EXTRA = FIT_WELCOME_TOTAL - FIT_TIERS[FIT_TIERS.length - 1]!.analyses;
const isNew = (createTime: unknown) => Date.parse(String(createTime || "")) >= FIT_WELCOME_FROM;
async function whoIs(uid: string): Promise<Who> {
  const meta = await docGetMeta(`registered_users/${uid}`);
  const user = meta?.data || {};
  return { badges: countBadges(user.badges), linked: (await ownPlatforms(uid, user)).size > 0, welcome: isNew(meta?.createTime), owner: uid === SERVER_OWNER_UID };
}
const baseOf = (badges: number, d: Record<string, any> | null | undefined) => Math.max(fitAllowance(badges), d?.starter === true ? 1 : 0);
const rightsOf = (who: Pick<Who, "badges" | "welcome" | "owner">, d: Record<string, any> | null | undefined) => {
  const r = fitRights(baseOf(who.badges, d), bonusOf(d) + linkTokensOf(d?.links) + (who.welcome ? WELCOME_EXTRA : 0), Object.values(gamesOf(d)));
  return who.owner ? { ...r, left: UNLIMITED_LEFT, baseLeft: UNLIMITED_LEFT, renewAt: null } : r;
};

function toMe({ badges, linked, welcome, owner }: Who, d: Record<string, any> | null | undefined): FitMe {
  const games = gamesOf(d);
  const { allowance, left, renewAt } = rightsOf({ badges, welcome, owner }, d);
  return {
    badges,
    allowance,
    base: baseOf(badges, d),
    links: parseLinks(d?.links),
    used: Object.keys(games).length,
    left,
    renewAt,
    next: fitNextTier(badges),
    list: Object.entries(games)
      .filter(([id, g]) => !g.w && !id.startsWith("w"))
      .map(([id, g]) => ({ igdbId: Number(id), name: g.name, cover: g.cover ?? null, score: g.score, at: g.at }))
      .sort((a, b) => b.at - a.at),
    linked,
    taste: parseTaste(d?.taste),
    ...(owner ? { unlimited: true } : {}),
  };
}

export async function fitMe(uid: string): Promise<FitMe> {
  const [who, d, accounts] = await Promise.all([whoIs(uid), docGet(userPath(uid)), linkState(uid)]);
  return { ...toMe(who, d), accounts };
}

/** Anket cevaplarını saklar; platformu bağlı değilse başlangıç hakkı açılır (bir kez) */
export async function saveTaste(uid: string, taste: Taste): Promise<FitMe> {
  const who = await whoIs(uid);
  const patch = { taste, tasteAtMs: Date.now(), ...(who.linked ? {} : { starter: true }) };
  await docCommit([{ type: "set", path: userPath(uid), data: patch, mask: Object.keys(patch) }]);
  return toMe(who, await docGet(userPath(uid)));
}

/* ---- yönetim ---- */
export const FIT_MAX_BONUS = 1000;
function toAdminRow(badges: number, d: Record<string, any> | null | undefined, welcome = false, owner = false): FitAdminRow {
  const { allowance, used, left } = toMe({ badges, linked: true, welcome, owner }, d);
  return { badges, base: baseOf(badges, d), allowance, used, left, bonus: bonusOf(d), links: linkTokensOf(d?.links), ...(owner ? { unlimited: true } : {}) };
}

/** uid verilirse yalnızca o oyuncu, yoksa tüm kayıtlı oyuncular */
export async function fitAdminRows(uid?: string): Promise<Record<string, FitAdminRow>> {
  if (uid) {
    const [user, d] = await Promise.all([docGetMeta(`registered_users/${uid}`), docGet(userPath(uid))]);
    return user ? { [uid]: toAdminRow(countBadges(user.data.badges), d, isNew(user.createTime), uid === SERVER_OWNER_UID) } : {};
  }
  const [users, fits] = await Promise.all([docList("registered_users", ["badges"]), docList("play_fit", ["games", "bonus", "links", "starter"])]);
  const byUid = new Map(fits.map((f) => [f.id, f.data]));
  return Object.fromEntries(users.map((u) => [u.id, toAdminRow(countBadges(u.data.badges), byUid.get(u.id), isNew(u.createTime), u.id === SERVER_OWNER_UID)]));
}

/** Ek hakkı `was` değerinden `bonus` değerine çeker; o sırada yapılan analiz kaydı korunur. Artışta üyeye aynı commit'te bildirim gider. */
export async function setFitBonus(uid: string, bonus: number, was: number, fromUid: string): Promise<FitAdminRow> {
  const userMeta = await docGetMeta(`registered_users/${uid}`);
  if (!userMeta) throw createError({ statusCode: 404, statusMessage: "player_not_found" });
  const badges = countBadges(userMeta.data.badges);
  const welcome = isNew(userMeta.createTime);
  const notify: WriteOp[] = [];
  if (bonus > was && uid !== fromUid) {
    const from = await docGet(`registered_users/${fromUid}`);
    const now = Date.now();
    notify.push({
      type: "set",
      path: `registered_users/${uid}/notifications/tokens_${now}`,
      data: { type: "tokens", fromUid, fromName: from ? profileName(from) : "npmrungame", fromPhoto: from?.avatarUrl || from?.photoURL || null, count: bonus - was, read: false, createdAtMs: now },
    });
  }
  for (let attempt = 1; ; attempt++) {
    const meta = await docGetMeta(userPath(uid));
    // İlk denemede yazılmış ama cevabı kaybolmuş commit de buraya düşer
    if (bonusOf(meta?.data) === bonus) return toAdminRow(badges, meta?.data, welcome, uid === SERVER_OWNER_UID);
    if (bonusOf(meta?.data) !== was) throw createError({ statusCode: 409, statusMessage: "bonus_changed" });
    try {
      await docCommit([
        {
          type: "set",
          path: userPath(uid),
          data: { bonus, bonusAtMs: Date.now() },
          mask: ["bonus", "bonusAtMs"],
          ...(meta ? { ifRev: meta.rev } : { mustNotExist: true }),
        },
        ...notify,
      ]);
      return toAdminRow(badges, { ...meta?.data, bonus }, welcome, uid === SERVER_OWNER_UID);
    } catch (e) {
      if (attempt >= MAX_TRIES) throw e;
      await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 60));
    }
  }
}

/** Daha önce yapılmış analiz (hak harcamaz) */
export async function savedFit(uid: string, igdbId: number): Promise<FitResult | null> {
  return (await docGet(resultPath(uid, igdbId)))?.result ?? null;
}

/** Kayıtlı analizin sonucunu değiştirir (haklara dokunmaz) */
export async function updateFitTime(uid: string, result: FitResult) {
  const id = result.game.id;
  const ops: WriteOp[] = [{ type: "set", path: resultPath(uid, id), data: { result }, mask: ["result"], mustExist: true }];
  const meta = await docGetMeta(userPath(uid));
  const games = gamesOf(meta?.data);
  // Puan değiştiyse listedeki de birlikte değişir; araya analiz girerse commit reddedilir, sonraki açılışta yinelenir
  if (meta && games[id] && games[id].score !== result.score) {
    ops.push({ type: "set", path: userPath(uid), data: { games: { ...games, [id]: { ...games[id], score: result.score } } }, mask: ["games"], ifRev: meta.rev });
  }
  await docCommit(ops);
}

/** Ne izlesem için bir jeton harcar (oyun listesinde görünmez). Hak yoksa 403 no_rights. */
export async function spendWatchToken(uid: string): Promise<FitMe> {
  const who = await whoIs(uid);
  for (let attempt = 1; ; attempt++) {
    const meta = await docGetMeta(userPath(uid));
    const games = gamesOf(meta?.data);
    const rights = rightsOf(who, meta?.data);
    if (rights.left <= 0) throw createError({ statusCode: 403, statusMessage: "no_rights" });
    const at = Date.now();
    const next = { ...games, [`w${at}`]: { name: "Ne izlesem", cover: null, score: 0, at, w: true, ...(rights.baseLeft ? {} : { b: true }) } };
    try {
      await docCommit([
        {
          type: "set",
          path: userPath(uid),
          data: { games: next, updatedAtMs: at },
          mask: ["games", "updatedAtMs"],
          ...(meta ? { ifRev: meta.rev } : { mustNotExist: true }),
        },
      ]);
      return toMe(who, { ...meta?.data, games: next });
    } catch (e) {
      if (attempt >= MAX_TRIES) throw e;
      await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 60));
    }
  }
}

/** Analizi kaydeder ve bir hak düşer. Aynı oyun zaten varsa kayıtlı sonuç döner, hak düşmez. */
export async function spendFit(uid: string, result: FitResult): Promise<{ result: FitResult; me: FitMe }> {
  const id = result.game.id;
  const who = await whoIs(uid);
  for (let attempt = 1; ; attempt++) {
    const meta = await docGetMeta(userPath(uid));
    const games = gamesOf(meta?.data);
    // Aynı oyun için paralel istek ya da cevabı kaybolmuş commit
    if (games[id]) return { result: (await savedFit(uid, id)) ?? result, me: toMe(who, meta!.data) };
    const rights = rightsOf(who, meta?.data);
    if (rights.left <= 0) throw createError({ statusCode: 403, statusMessage: "no_rights" });

    const next = {
      ...games,
      [id]: { name: result.game.name, cover: result.game.cover, score: result.score, at: result.at, ...(rights.baseLeft ? {} : { b: true }) },
    };
    try {
      await docCommit([
        {
          type: "set",
          path: userPath(uid),
          data: { games: next, updatedAtMs: Date.now() },
          mask: ["games", "updatedAtMs"], // bonus korunur
          ...(meta ? { ifRev: meta.rev } : { mustNotExist: true }),
        },
        { type: "set", path: resultPath(uid, id), data: { uid, result }, mustNotExist: true },
      ]);
      const conf = { high: "Güven: yüksek", mid: "Güven: orta", low: "Güven: düşük" }[result.confidence];
      void logAnalysis({
        uid,
        type: "play",
        title: result.game.name,
        detail: [
          result.pick ? "Oyunu algoritma seçti" : "Oyunu kendisi seçti",
          result.survey ? "Zevk anketinden" : `${result.basedOn.games} oyun · ${result.basedOn.hours} saat`,
          conf,
          ...result.likes.slice(0, 3).map((l) => `+ ${traitLabel(l.key) || l.key}`),
          ...result.risks.slice(0, 2).map((r) => `− ${traitLabel(r.key) || r.key}`),
        ],
        results: [{ t: result.game.name, m: result.score }, ...(result.pick?.also || []).slice(0, 4).map((x) => ({ t: x.name, tag: "alternatif" }))],
      });
      return { result, me: toMe(who, { ...meta?.data, games: next }) };
    } catch (e) {
      // Araya başka bir analiz girdi: baştan oku, hak hâlâ varsa yeniden dene
      if (attempt >= MAX_TRIES) throw e;
      await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 60));
    }
  }
}
