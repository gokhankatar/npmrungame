/**
 * Panel "Şu an canlıda". Kadro (kim görünür + konsoldakiler) 5 dk'lık başarım cron'undan, Steam durumu
 * 20 saniyelik live-watch görevinden gelir. Liste değişince açık sayfalara WebSocket ile haber gider ("live.now").
 */
import { cacheGet, cacheKeys, cacheSet } from "../../infra/cache";
import { apiFetch } from "../../integrations/api/apiClient";
import { steamGet, steamHeadersFor, steamHeaderUrl } from "../../integrations/steam/steamApi";
import { LIVE_ROSTER_KEY, type LiveRoster } from "./liveFriendNotify";

type LivePlayer = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  playingNow: string;
  playingAppId: string | null;
  playingPlatform: "steam" | "psn" | "xbox";
  playingIcon: string | null;
  sinceMs: number;
};
export type LiveNow = { atMs: number; live: LivePlayer[] };
type Summaries = { response?: { players?: { steamid?: string; gameid?: string; gameextrainfo?: string }[] } };

const KEY = "live:now:v2";
const KEEP_SEC = 10 * 60;
/** Görev durmuşsa sayfa isteği listeyi kendisi tazeler */
const STALE_MS = 75_000;

/** Steam cevap vermezse hata: herkes oyundan çıkmış gibi görünmesin */
async function steamNow(ids: string[]) {
  const out = new Map<string, { appId: number; name: string }>();
  for (let i = 0; i < ids.length; i += 100) {
    const r = await steamGet<Summaries>("/ISteamUser/GetPlayerSummaries/v0002/", { steamids: ids.slice(i, i + 100).join(",") });
    for (const p of r?.response?.players || []) {
      const appId = Number(p.gameid || 0);
      if (p.steamid && appId > 0) out.set(p.steamid, { appId, name: String(p.gameextrainfo || "").trim() || "Steam" });
    }
  }
  return out;
}

async function build(before: LiveNow | null): Promise<LiveNow> {
  const now = Date.now();
  const roster = await cacheGet<LiveRoster>(LIVE_ROSTER_KEY);
  if (!roster?.users?.length) return { atMs: now, live: [] };
  const [steam, home] = await Promise.all([
    steamNow([...new Set(roster.users.map((u) => u.steamId).filter((x): x is string => !!x))]),
    cacheGet<{ modSettings?: { hiddenUids?: string[] } }>(cacheKeys.discoverHome()).then((h) => h || cacheGet<{ modSettings?: { hiddenUids?: string[] } }>("discover:home:last-good")),
  ]);
  const hidden = new Set(home?.modSettings?.hiddenUids || []);
  const art = await steamHeadersFor([...steam.values()].map((s) => s.appId)).catch(() => new Map<number, string>());
  const old = new Map((before?.live ?? []).map((p) => [p.uid, p]));

  const live: LivePlayer[] = [];
  for (const u of roster.users) {
    if (hidden.has(u.uid)) continue;
    const base = { uid: u.uid, displayName: u.name, photoURL: u.photo };
    const cron = roster.live[u.uid], st = u.steamId ? steam.get(u.steamId) : undefined;
    if (st) {
      const appId = String(st.appId), seen = old.get(u.uid);
      const sinceMs = cron?.platform === "steam" && cron.appId === st.appId ? cron.sinceMs : seen?.playingAppId === appId ? seen.sinceMs : now;
      live.push({ ...base, playingNow: st.name, playingAppId: appId, playingPlatform: "steam", playingIcon: art.get(st.appId) ?? steamHeaderUrl(st.appId), sinceMs });
    } else if (cron && cron.platform !== "steam") {
      // PlayStation / Xbox: cron anındaki durum
      live.push({ ...base, playingNow: cron.game, playingAppId: null, playingPlatform: cron.platform, playingIcon: cron.image, sinceMs: cron.sinceMs });
    }
  }
  live.sort((a, b) => b.sinceMs - a.sinceMs);
  return { atMs: now, live };
}

const sign = (l: LiveNow | null) => (l?.live ?? []).map((p) => `${p.uid}:${p.playingPlatform}:${p.playingNow}`).sort().join("|");

/** Listeyi tazeler; kim ne oynuyor değiştiyse sayfalara haber verir */
export async function refreshLiveNow(): Promise<LiveNow & { changed: boolean }> {
  const before = await cacheGet<LiveNow>(KEY);
  const next = await build(before);
  await cacheSet(KEY, next, KEEP_SEC);
  const changed = sign(before) !== sign(next);
  if (changed) await apiFetch("/internal/live/changed", { method: "POST", body: { type: "live.now" } }).catch(() => {});
  return { ...next, changed };
}

export async function readLiveNow(): Promise<LiveNow> {
  const saved = await cacheGet<LiveNow>(KEY).catch(() => null);
  if (saved && Date.now() - saved.atMs < STALE_MS) return saved;
  const { changed: _, ...fresh } = await refreshLiveNow().catch(() => ({ ...(saved ?? { atMs: Date.now(), live: [] }), changed: false }));
  return fresh;
}
