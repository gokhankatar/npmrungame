/**
 * Hesap bağlama jetonlarını verir (tutarlar: app/utils/play-fit/linkTokens.ts).
 *
 * - Kayıt play_fit/{uid}.links içinde: platform başına bir kez. `bonus`tan ayrı durur, yönetimdeki "geri al" buna dokunmaz.
 * - Aynı platform hesabı ikinci bir üyeye jeton kazandırmaz: link_rewards/{platform}_{özet}. Özet tek yönlüdür ve üye
 *   kimliği tutulmaz; hesap silinip yeniden açılınca da geçerli kalır.
 * - Epic, Nintendo ve Ubisoft hesabının kimliği bize gelmiyor (yalnızca oyun listesi), onlarda yalnızca üye başına sınır var.
 * - Ubisoft'ta ayrıca en az bir oyun oynanmış olmalı (süresi ya da başarımı gelmiş): hesaba girilmeden bağlanıyor.
 * - Hesap kimliği SUNUCUNUN doğruladığı yerden verilmeli. Profildeki psnAccountId, xboxXuid ve youtubeChannelId'yi tarayıcı
 *   yazar, kanıt değildir; bu yüzden onlara yalnızca eski üyelerin tek seferlik taramasında bakılır.
 */
import { createHash } from "node:crypto";
import { LINK_NAMES, LINK_TOKENS, parseLinks, type LinkPlatform } from "~/utils/play-fit/linkTokens";
import { docBatchGet, docCommit, docGet, docGetMeta, DocError, type WriteOp } from "../../infra/docStore";

export type LinkedAccount = { platform: LinkPlatform; accountId?: string };

const MAX_TRIES = 5;
const STATE_PATH = "ops/link_tokens";
export const rewardPath = ({ platform, accountId }: LinkedAccount) =>
  `link_rewards/${platform}_${createHash("sha256").update(`${platform}:${accountId}`).digest("hex").slice(0, 40)}`;

/** Verilen jeton toplamı (0: hepsi önceden verilmiş). Kayıtlar ve bildirim tek commit'te */
export async function grantLinkTokens(uid: string, accounts: LinkedAccount[]): Promise<number> {
  const path = `play_fit/${uid}`;
  for (let attempt = 1; ; attempt++) {
    const [meta, used] = await Promise.all([docGetMeta(path), docBatchGet(accounts.filter((a) => a.accountId).map(rewardPath))]);
    const links = parseLinks(meta?.data.links);
    const fresh = accounts.filter((a) => !links[a.platform] && !(a.accountId && used.has(rewardPath(a))));
    if (!fresh.length) return 0;
    const now = Date.now();
    const total = fresh.reduce((n, a) => n + LINK_TOKENS[a.platform], 0);
    const next = { ...links, ...Object.fromEntries(fresh.map((a) => [a.platform, { n: LINK_TOKENS[a.platform], at: now }])) };
    const ops: WriteOp[] = [
      { type: "set", path, data: { links: next }, mask: ["links"], ...(meta ? { ifRev: meta.rev } : { mustNotExist: true }) },
      ...fresh.filter((a) => a.accountId).map((a): WriteOp => ({ type: "set", path: rewardPath(a), data: { platform: a.platform, atMs: now }, mustNotExist: true })),
      {
        type: "set",
        path: `registered_users/${uid}/notifications/tokens_${now}`,
        data: { type: "tokens", fromUid: "", fromName: "npmrungame", fromPhoto: null, count: total, games: fresh.map((a) => LINK_NAMES[a.platform]), read: false, createdAtMs: now },
      },
    ];
    try {
      await docCommit(ops);
      return total;
    } catch (e) {
      // Araya başka bir yazım girdi: baştan oku
      if (!(e instanceof DocError) || e.status !== 409 || attempt >= MAX_TRIES) throw e;
      await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 60));
    }
  }
}

/** Bağlantı anında: jeton verilemezse bağlama işi bozulmaz */
export const grantLinkTokensSafe = (uid: string, account: LinkedAccount) =>
  grantLinkTokens(uid, [account]).catch((e) => {
    console.error("[link-tokens] verilemedi:", account.platform, String(e?.message || e).slice(0, 160));
    return 0;
  });

type Member = { uid: string; d: Record<string, any>; createTime?: string };
const text = (v: unknown) => String(v || "").trim();

/** Profilinde görünen bağlantılar. `all` yalnızca ilk taramada: PlayStation, Xbox ve YouTube alanları da sayılır */
/** ubisoft: bağlı ve en az bir oyunu oynanmış */
export type CompanionLinks = { epic: boolean; nintendo: boolean; ubisoft: boolean };

export function linkedAccounts(d: Record<string, any>, companion: CompanionLinks, all: boolean): LinkedAccount[] {
  const out: LinkedAccount[] = [];
  if (/^\d{17}$/.test(text(d.steamId))) out.push({ platform: "steam", accountId: text(d.steamId) });
  if (companion.epic) out.push({ platform: "epic" });
  if (companion.nintendo) out.push({ platform: "nintendo" });
  if (companion.ubisoft) out.push({ platform: "ubisoft" });
  if (!all) return out;
  const psn = text(d.psnAccountId) || (text(d.psnOnlineId) && `ad:${text(d.psnOnlineId).toLowerCase()}`);
  if (psn) out.push({ platform: "psn", accountId: psn });
  if (text(d.xboxXuid)) out.push({ platform: "xbox", accountId: text(d.xboxXuid) });
  if (text(d.youtubeChannelId).startsWith("UC")) out.push({ platform: "youtube", accountId: text(d.youtubeChannelId) });
  return out;
}

/**
 * Rozet turunda: özellikten önce bağlanmış hesaplar (ilk turda hepsi) ve bağlantı anında jetonu verilememiş olanlar.
 * Aynı platform hesabı iki üyede varsa önce kayıt olan alır.
 */
export async function sweepLinkTokens(members: Member[], fits: Map<string, any>, epic: Map<string, number>, nintendo: Map<string, number>, ubisoft: Set<string>, deadline: number) {
  const first = !(await docGet(STATE_PATH))?.firstScanAtMs;
  const errors: string[] = [];
  let given = 0, skipped = 0;
  const age = (m: Member) => Date.parse(m.createTime || "") || Date.now();
  for (const m of [...members].sort((a, b) => age(a) - age(b))) {
    const have = parseLinks(fits.get(m.uid)?.links);
    const todo = linkedAccounts(m.d, { epic: epic.has(m.uid), nintendo: nintendo.has(m.uid), ubisoft: ubisoft.has(m.uid) }, first).filter((a) => !have[a.platform]);
    if (!todo.length) continue;
    if (Date.now() > deadline) {
      skipped++;
      continue;
    }
    try {
      given += await grantLinkTokens(m.uid, todo);
    } catch (e: any) {
      errors.push(`link:${String(e?.message || e).slice(0, 60)}`);
    }
  }
  if (first && !errors.length && !skipped) await docCommit([{ type: "set", path: STATE_PATH, data: { firstScanAtMs: Date.now() } }]);
  return { given, skipped, errors };
}
