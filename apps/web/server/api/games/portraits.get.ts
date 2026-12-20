/** GET /api/games/portraits?steam=1,2&igdb=3 → { steam: { [appId]: url }, igdb: { [id]: url } } — oyunların dikey kapakları */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { fitGames } from "../../utils/modules/play-fit/playFitLibrary";
import { steamToIgdb } from "../../utils/modules/library/timeToBeat";

const MAX = 40;
const ids = (v: unknown) =>
  [...new Set(String(v || "").split(",").map(Number))].filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, MAX);

export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  rateLimit(`portraits:${me}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, max-age=3600");
  const q = getQuery(event);
  const steam = ids(q.steam);
  const igdb = ids(q.igdb);
  const map = steam.length ? await steamToIgdb(steam).catch(() => new Map<number, number>()) : new Map<number, number>();
  const games = await fitGames([...igdb, ...map.values()]).catch(() => new Map());
  const cover = (id: number | undefined) => String((id && games.get(id)?.cover) || "").replace("/t_cover_big/", "/t_cover_big_2x/");
  const pick = (rows: [number, string][]) => Object.fromEntries(rows.filter(([, url]) => url));
  return { steam: pick(steam.map((a) => [a, cover(map.get(a))])), igdb: pick(igdb.map((i) => [i, cover(i)])) };
});
