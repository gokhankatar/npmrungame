import { analyzeFit } from "~/utils/playFit";
import { analyzeTaste, type Taste } from "~/utils/playFitTaste";
import { cacheDel, cacheSetNx } from "./cache";
import { controllerSupport, fitGames, fitLibrary } from "./playFitLibrary";
import { fitMe, savedFit, spendFit } from "./playFitQuota";
import { suggestFit, suggestTaste } from "./playFitSuggest";

/** Bundan az oyunla profil çıkmaz; hak boşa gitmesin */
const MIN_PLAYS = 5;
const LOCK_SEC = 60;

const fail = (statusCode: number, statusMessage: string, data?: unknown) =>
  createError({ statusCode, statusMessage, data });

/** Oynama verisi yetersiz: profil yerine zevk anketi kullanılır. Kaydetmez, hak düşmez. */
export async function runTaste(taste: Taste, igdbId: number | null, analysed: number[] = []) {
  const games = await fitGames([...taste.favs, ...(igdbId == null ? [] : [igdbId])]);
  const favs = taste.favs.map((id) => games.get(id)).filter((g) => !!g);
  if (igdbId != null && !games.has(igdbId)) throw fail(404, "game_not_found");
  const found = igdbId == null ? await suggestTaste(taste, favs, analysed) : null;
  const target = igdbId == null ? found?.target : games.get(igdbId);
  if (!target) throw fail(404, "nothing_to_suggest");
  const result = analyzeTaste(target, taste, favs, { controller: await controllerSupport(target.steamAppId) });
  return found ? { ...result, pick: found.pick } : result;
}

/** igdbId null: oyunu biz seçeriz ("Bana oyun öner"), o da 1 hak. Hak yalnızca analiz tamamlanıp kaydedilince düşer; aynı oyun ikinci kez hak harcamaz. */
export async function runFit(uid: string, igdbId: number | null, partial: boolean) {
  const me = await fitMe(uid);
  if (igdbId != null && me.list.some((g) => g.igdbId === igdbId)) {
    const old = await savedFit(uid, igdbId);
    if (old) return { result: old, me };
  }
  if (me.left <= 0) throw fail(403, "no_rights");

  // Kilit yalnızca boşa hesap yapılmasını önler; hakkı koruyan, spendFit'teki koşullu yazmadır
  const lock = `playfit:lock:${uid}`;
  if (!(await cacheSetNx(lock, LOCK_SEC))) throw fail(409, "busy");
  try {
    const [lib, targets] = await Promise.all([fitLibrary(uid), igdbId == null ? null : fitGames([igdbId])]);
    if (targets && !targets.has(igdbId!)) throw fail(404, "game_not_found");
    if (lib.missing.length && !partial) throw fail(409, "platform_unavailable", { platforms: lib.missing });
    if (lib.plays.filter((p) => p.game.id !== igdbId).length < MIN_PLAYS) {
      if (!me.taste) throw fail(409, "not_enough_games");
      return await spendFit(uid, await runTaste(me.taste, igdbId, me.list.map((g) => g.igdbId)));
    }
    const found = targets ? null : await suggestFit(uid, lib.plays, me.list.map((g) => g.igdbId));
    const target = targets ? targets.get(igdbId!)! : found?.target;
    if (!target) throw fail(404, "nothing_to_suggest");
    const controller = await controllerSupport(target.steamAppId);
    const result = analyzeFit(target, lib.plays, { controller, missing: lib.missing });
    return await spendFit(uid, found ? { ...result, pick: found.pick } : result);
  } finally {
    await cacheDel(lock);
  }
}
