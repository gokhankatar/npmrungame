import { cached, cacheGet, cacheKeys } from "../../utils/infra/cache";
import { LIVE_ROSTER_KEY, type LiveRoster } from "../../utils/modules/friends/liveFriendNotify";
import { steamGet, steamHeaderUrl } from "../../utils/integrations/steam/steamApi";

/**
 * Panel "Şu an canlıda".
 *
 *  - Kadro (kim canlı görünürlüğe izin veriyor + PSN/Xbox canlıları) 5 dk'lık
 *    başarım cron'unun Redis'e yazdığı listeden gelir → Firestore okuması YOK.
 *  - Steam durumu tek GetPlayerSummaries isteğiyle en fazla dakikada bir tazelenir
 *    (Steam'de oyuna giren ~1 dk içinde görünür).
 *  - Keşfet'te moderasyonla gizlenen oyuncular gösterilmez.
 */
type SteamSummariesRes = {
  response?: { players?: Array<{ steamid?: string; gameid?: string; gameextrainfo?: string }> };
};

const STEAM_TTL_SEC = 60;

async function steamNow(ids: string[]) {
  const out: Record<string, { appId: number; name: string }> = {};
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const res = await steamGet<SteamSummariesRes>("/ISteamUser/GetPlayerSummaries/v0002/", {
      steamids: chunk.join(","),
    }).catch(() => null);
    for (const p of res?.response?.players || []) {
      const appId = Number(p.gameid || 0);
      if (p.steamid && appId > 0) {
        out[p.steamid] = { appId, name: String(p.gameextrainfo || "").trim() || "Steam" };
      }
    }
  }
  return out;
}

export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "private, max-age=0");
  const roster = await cacheGet<LiveRoster>(LIVE_ROSTER_KEY).catch(() => null);
  if (!roster?.users?.length) return { atMs: Date.now(), live: [] };

  const steamIds = [...new Set(roster.users.map((u) => u.steamId).filter((x): x is string => !!x))].sort();
  const { data: steam } = await cached(
    `live:steam-now:${steamIds.length}:${steamIds.join(",").length}`,
    STEAM_TTL_SEC,
    () => steamNow(steamIds)
  ).catch(() => ({ data: {} as Record<string, { appId: number; name: string }> }));

  const home =
    (await cacheGet<{ modSettings?: { hiddenUids?: string[] } }>(cacheKeys.discoverHome()).catch(() => null)) ||
    (await cacheGet<{ modSettings?: { hiddenUids?: string[] } }>("discover:home:last-good").catch(() => null));
  const hidden = new Set(home?.modSettings?.hiddenUids || []);

  const now = Date.now();
  const live = [];
  for (const u of roster.users) {
    if (hidden.has(u.uid)) continue;
    const prev = roster.live[u.uid];
    const st = u.steamId ? steam[u.steamId] : undefined;
    if (st) {
      const same = prev?.platform === "steam" && prev.appId === st.appId;
      live.push({
        uid: u.uid,
        displayName: u.name,
        photoURL: u.photo,
        playingNow: st.name,
        playingAppId: String(st.appId),
        playingPlatform: "steam" as const,
        playingIcon: steamHeaderUrl(st.appId),
        sinceMs: same ? prev!.sinceMs : now,
      });
      continue;
    }
    // Konsol (PSN/Xbox): cron anındaki durum; Steam canlısı artık kapandıysa gösterme
    if (prev && prev.platform !== "steam") {
      live.push({
        uid: u.uid,
        displayName: u.name,
        photoURL: u.photo,
        playingNow: prev.game,
        playingAppId: null,
        playingPlatform: prev.platform,
        playingIcon: prev.image,
        sinceMs: prev.sinceMs,
      });
    }
  }
  live.sort((a, b) => b.sinceMs - a.sinceMs);
  return { atMs: now, live };
});
