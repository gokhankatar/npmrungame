/**
 * HOKS POKS hak sayacı. "Ne oynasam" jetonlarını paylaşır: 1 jeton = HOKS_ROUNDS_PER_TOKEN sorgu.
 * Kredi (kalan sorgu) hoks_poks/{uid}.credits'te durur; bitince bir jeton harcanır (spendWatchToken).
 * Site sahibi sınırsız (spendWatchToken owner'da hak düşmez). Desen: watchFitEngine.takeRound.
 */
import { docCommit, docGet, docGetMeta } from "../../infra/docStore";
import { spendWatchToken } from "../play-fit/playFitQuota";

const statePath = (uid: string) => `hoks_poks/${uid}`;

/** Bir jeton bu kadar HOKS POKS sorgusu açar */
export const HOKS_ROUNDS_PER_TOKEN = 5;

const taking = new Map<string, Promise<number>>();

/** Bir sorgu hakkı düşer; kredi kalmadıysa Ne oynasam jetonlarından biri harcanır. Dönen: kalan kredi. */
export function takeHoksRound(uid: string): Promise<number> {
  const prev = taking.get(uid) || Promise.resolve(0);
  const p = prev.catch(() => 0).then(() => takeOnce(uid));
  taking.set(uid, p);
  p.finally(() => taking.get(uid) === p && taking.delete(uid)).catch(() => {});
  return p;
}

async function takeOnce(uid: string): Promise<number> {
  for (let attempt = 1; ; attempt++) {
    const meta = await docGetMeta(statePath(uid));
    const have = Math.max(0, Math.floor(Number(meta?.data.credits) || 0));
    if (have <= 0) {
      // Önce jeton (hak yoksa burada 403 no_rights), sonra krediler yazılır
      await spendWatchToken(uid);
      await docCommit([{ type: "set", path: statePath(uid), data: { credits: HOKS_ROUNDS_PER_TOKEN - 1, creditsAt: Date.now() }, mask: ["credits", "creditsAt"] }]);
      return HOKS_ROUNDS_PER_TOKEN - 1;
    }
    try {
      await docCommit([{ type: "set", path: statePath(uid), data: { credits: have - 1 }, mask: ["credits"], ifRev: meta!.rev }]);
      return have - 1;
    } catch (e) {
      if (attempt >= 5) throw e;
      await new Promise((r) => setTimeout(r, 50 * attempt));
    }
  }
}

/** Kalan sorgu kredisi (jeton harcamaz) */
export async function hoksCredits(uid: string): Promise<number> {
  const d = (await docGet(statePath(uid)).catch(() => null)) || {};
  return Math.max(0, Math.floor(Number(d.credits) || 0));
}
