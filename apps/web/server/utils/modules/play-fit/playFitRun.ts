import { cleanTtb } from "~/utils/games/completion";
import { analyzeFit, FIT_TIME_V, type FitPickItem, type FitPlay, type FitResult } from "~/utils/play-fit/playFit";
import { analyzeTaste, type Taste } from "~/utils/play-fit/playFitTaste";
import { cacheDel, cacheSetNx } from "../../infra/cache";
import { finaleStates } from "../achievements/finaleCheck";
import { controllerSupport, fitGames, fitLibrary } from "./playFitLibrary";
import { fitMe, savedFit, spendFit, updateFitTime } from "./playFitQuota";
import { checkList, knownGames, rankFit, rankTaste, suggestFit, suggestTaste } from "./playFitSuggest";

/** Bundan az oyunla profil çıkmaz; hak boşa gitmesin */
const MIN_PLAYS = 5;
const LOCK_SEC = 60;

const fail = (statusCode: number, statusMessage: string, data?: unknown) =>
  createError({ statusCode, statusMessage, data });

/** Analiz edilen oyunu oynadıysa bitiş başarımına bakılır; bilinmiyorsa süre esas kalır */
async function withFinale(uid: string, plays: FitPlay[], id: number): Promise<FitPlay[]> {
  const own = plays.find((p) => p.game.id === id);
  if (!own?.refs || own.allAch || own.declared || !own.got) return plays;
  const s = (await finaleStates(uid, [{ key: String(id), name: own.game.name, ...own.refs, min: own.minutes }]).catch(() => null))?.[id];
  return s?.known ? plays.map((p) => (p === own ? { ...p, finale: s.done } : p)) : plays;
}

/** Oynama verisi yetersiz: profil yerine zevk anketi kullanılır. Kaydetmez, hak düşmez. */
export async function runTaste(taste: Taste, igdbId: number | null, analysed: number[] = [], uid?: string) {
  const games = await fitGames([...taste.favs, ...(igdbId == null ? [] : [igdbId])]);
  const favs = taste.favs.map((id) => games.get(id)).filter((g) => !!g);
  if (igdbId != null && !games.has(igdbId)) throw fail(404, "game_not_found");
  const found = igdbId == null ? await suggestTaste(taste, favs, analysed, uid ? await knownGames(uid) : undefined) : null;
  const target = igdbId == null ? found?.target : games.get(igdbId);
  if (!target) throw fail(404, "nothing_to_suggest");
  const result = analyzeTaste(target, taste, favs, { controller: await controllerSupport(target.steamAppId) });
  return found ? { ...result, pick: found.pick } : result;
}

/** Öneriden önce sorulacak oyunlar: listesinde olmayan ama önerilmeye en yakın olanlar. Hak düşmez. */
export async function fitCheck(uid: string): Promise<FitPickItem[]> {
  const me = await fitMe(uid);
  if (me.left <= 0) throw fail(403, "no_rights");
  const analysed = me.list.map((g) => g.igdbId);
  const { plays } = await fitLibrary(uid);
  if (plays.length >= MIN_PLAYS) return checkList((await rankFit(uid, plays, analysed)).ranked);
  if (!me.taste) throw fail(409, "not_enough_games");
  const [games, known] = await Promise.all([fitGames(me.taste.favs), knownGames(uid)]);
  return checkList((await rankTaste(me.taste, [...games.values()], analysed, known)).ranked);
}

/** Kayıtlı analiz. Süresi eski hesapla yazılmışsa yenilenir, hak düşmez. Puan yalnızca bozuk süreyle hesaplanmışsa düzelir. */
export async function openFit(uid: string, igdbId: number): Promise<FitResult | null> {
  const old = await savedFit(uid, igdbId);
  if (!old || old.timeV === FIT_TIME_V) return old;
  try {
    let fresh: FitResult;
    let whole = true;
    if (old.survey) {
      const { taste } = await fitMe(uid);
      if (!taste) return old;
      fresh = await runTaste(taste, igdbId);
    } else {
      const [lib, games] = await Promise.all([fitLibrary(uid), fitGames([igdbId])]);
      const target = games.get(igdbId);
      if (!target) return old;
      fresh = analyzeFit(target, await withFinale(uid, lib.plays, igdbId), { daily: lib.daily });
      whole = !lib.missing.length;
    }
    const wrong = !!old.time.main && !old.time.manual && !cleanTtb({ ...old.time, updatedAt: null });
    const result: FitResult = {
      ...old,
      ...(wrong ? { score: fresh.score, parts: fresh.parts } : {}),
      time: fresh.time,
      played: fresh.played,
      timeV: FIT_TIME_V,
    };
    // Okunamayan platform varsa kaydedilmez, sonraki açılışta tamamlanır
    if (whole) await updateFitTime(uid, result);
    return result;
  } catch (e) {
    console.warn("[play-fit] süre yenilenemedi", e instanceof Error ? e.message : e);
    return old;
  }
}

/** igdbId null: oyunu biz seçeriz ("Bana oyun öner"), o da 1 hak. Hak yalnızca analiz tamamlanıp kaydedilince düşer; aynı oyun ikinci kez hak harcamaz. */
export async function runFit(uid: string, igdbId: number | null, partial: boolean) {
  const me = await fitMe(uid);
  if (igdbId != null && me.list.some((g) => g.igdbId === igdbId)) {
    const old = await openFit(uid, igdbId);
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
      return await spendFit(uid, await runTaste(me.taste, igdbId, me.list.map((g) => g.igdbId), uid));
    }
    const found = targets ? null : await suggestFit(uid, lib.plays, me.list.map((g) => g.igdbId));
    const target = targets ? targets.get(igdbId!)! : found?.target;
    if (!target) throw fail(404, "nothing_to_suggest");
    const [controller, plays] = await Promise.all([controllerSupport(target.steamAppId), withFinale(uid, lib.plays, target.id)]);
    const result = analyzeFit(target, plays, { controller, missing: lib.missing, daily: lib.daily });
    return await spendFit(uid, found ? { ...result, pick: found.pick } : result);
  } finally {
    await cacheDel(lock);
  }
}
