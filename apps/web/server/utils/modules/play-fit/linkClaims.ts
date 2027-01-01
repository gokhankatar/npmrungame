/**
 * "Jetonu talep et": hesabı bağlı görünen ama bağlama jetonu gelmemiş üye.
 *  - Steam, Epic, Nintendo ve Ubisoft bağlantısını sunucu yazar: jeton hemen verilir.
 *  - PlayStation, Xbox ve YouTube bilgisini tarayıcı yazar (kanıt değil), aynı hesap başka üyede de kullanılmış olabilir:
 *    talep site sahibine düşer, onaylayınca jeton gider.
 * link_claims/{uid}_{platform}: { uid, platform, atMs, state: "wait" | "no" }. Verilince silinir. Tarayıcıya kapalı koleksiyon.
 */
import { LINK_NAMES, LINK_PLATFORMS, parseLinks, type LinkClaimRow, type LinkClaimState, type LinkPlatform } from "~/utils/play-fit/linkTokens";
import { docBatchGet, docCommit, docGet, docList, DocError } from "../../infra/docStore";
import { SERVER_OWNER_UID } from "../../integrations/ga4/ga4";
import { memberCard } from "../translate/translate";
import { grantLinkTokens, linkedAccounts, rewardPath, type LinkedAccount } from "./linkTokens";

const claimPath = (uid: string, p: LinkPlatform) => `link_claims/${uid}_${p}`;
export const isLinkPlatform = (v: unknown): v is LinkPlatform => LINK_PLATFORMS.includes(v as LinkPlatform);

/** Üyenin profilinde bağlı görünen hesaplar; `sure` = bağlantıyı sunucu yazdı */
async function accountsOf(uid: string, user?: Record<string, any> | null) {
  const epic = `platform_connections/${uid}_epic`, nintendo = `platform_connections/${uid}_nintendo`, ubisoft = `platform_connections/${uid}_ubisoft`;
  const [d, conn] = await Promise.all([user ?? docGet(`registered_users/${uid}`), docBatchGet([epic, nintendo, ubisoft])]);
  const companion = { epic: conn.has(epic), nintendo: conn.has(nintendo), ubisoft: Number(conn.get(ubisoft)?.played) > 0 };
  const sure = new Set(linkedAccounts(d || {}, companion, false).map((a) => a.platform));
  return linkedAccounts(d || {}, companion, true).map((a) => ({ ...a, sure: sure.has(a.platform) }));
}
const usedElsewhere = async (a: LinkedAccount) => !!a.accountId && !!(await docGet(rewardPath(a)));

/** Rozetler sayfası: hangi hesap bağlı, hangisinin talebi bekliyor */
export async function linkState(uid: string, user?: Record<string, any> | null) {
  const [accounts, claims] = await Promise.all([accountsOf(uid, user), docBatchGet(LINK_PLATFORMS.map((p) => claimPath(uid, p)))]);
  const states: Partial<Record<LinkPlatform, LinkClaimState>> = {};
  for (const p of LINK_PLATFORMS) {
    const c = claims.get(claimPath(uid, p));
    if (c) states[p] = c.state === "no" ? "no" : "wait";
  }
  return { connected: accounts.map((a) => a.platform), claims: states };
}

export async function claimLinkTokens(uid: string, platform: LinkPlatform): Promise<"given" | LinkClaimState> {
  const account = (await accountsOf(uid)).find((a) => a.platform === platform);
  if (!account) throw createError({ statusCode: 409, statusMessage: "not_linked" });
  if (parseLinks((await docGet(`play_fit/${uid}`))?.links)[platform]) return "given";
  const path = claimPath(uid, platform);
  const old = await docGet(path);
  if (old) return old.state === "no" ? "no" : "wait";
  if (account.sure && !(await usedElsewhere(account)) && (await grantLinkTokens(uid, [account]))) return "given";
  const from = await memberCard(uid);
  const now = Date.now();
  try {
    await docCommit([
      { type: "set", path, data: { uid, platform, atMs: now, state: "wait" }, mustNotExist: true },
      {
        type: "set",
        path: `registered_users/${SERVER_OWNER_UID}/notifications/link_claim_${uid}_${platform}`,
        data: { type: "link_claim", fromUid: uid, fromName: from.name, fromPhoto: from.photo, gameName: LINK_NAMES[platform], read: false, createdAtMs: now },
      },
    ]);
  } catch (e) {
    // Çift tıklama: talep zaten yazılmış
    if (!(e instanceof DocError) || e.status !== 409) throw e;
  }
  return "wait";
}

/** Bekleyen talepler (en eski önce). Jetonu bu arada otomatik verilmiş olanlar silinir */
export async function pendingClaims(): Promise<LinkClaimRow[]> {
  const rows = (await docList("link_claims")).map((r) => r.data as { uid: string; platform: LinkPlatform; atMs: number; state: string }).filter((r) => r.state === "wait" && isLinkPlatform(r.platform));
  if (!rows.length) return [];
  const uids = [...new Set(rows.map((r) => r.uid))];
  const fits = await docBatchGet(uids.map((u) => `play_fit/${u}`));
  const given = rows.filter((r) => parseLinks(fits.get(`play_fit/${r.uid}`)?.links)[r.platform]);
  if (given.length) await docCommit(given.map((r) => ({ type: "delete", path: claimPath(r.uid, r.platform) })));
  const info = new Map(await Promise.all(uids.map(async (u) => [u, { card: await memberCard(u), accounts: await accountsOf(u) }] as const)));
  const out = rows
    .filter((r) => !given.includes(r))
    .sort((a, b) => a.atMs - b.atMs)
    .map(async (r): Promise<LinkClaimRow> => {
      const { card, accounts } = info.get(r.uid)!;
      const account = accounts.find((a) => a.platform === r.platform);
      return { uid: r.uid, platform: r.platform, atMs: r.atMs, ...card, linked: !!account, used: !!account && (await usedElsewhere(account)) };
    });
  return Promise.all(out);
}

export async function decideClaim(uid: string, platform: LinkPlatform, approve: boolean) {
  const path = claimPath(uid, platform);
  if ((await docGet(path))?.state !== "wait") throw createError({ statusCode: 409, statusMessage: "already_decided" });
  if (!approve) return void (await docCommit([{ type: "set", path, data: { state: "no", decidedAtMs: Date.now() }, mask: ["state", "decidedAtMs"] }]));
  const account = (await accountsOf(uid)).find((a) => a.platform === platform);
  if (!account) throw createError({ statusCode: 409, statusMessage: "not_linked" });
  // Hesap başka üyede jeton kazandırmışsa site sahibi bunu görerek onaylıyor: hesap kaydı yeniden yazılmaz
  await grantLinkTokens(uid, [(await usedElsewhere(account)) ? { platform } : account]);
  await docCommit([{ type: "delete", path }]);
}
