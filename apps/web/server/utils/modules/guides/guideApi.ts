/**
 * Oyun rehberleri: veri ve üretim apps/api'de (docs/oyun-rehberi.md). Burada önbellek, Steam araması ve oyunculara bildirim.
 */
import type { H3Event } from "h3";
import { igdbGuideShots } from "./guideIgdb";
import { GUIDE_ANALYZE_MAX, guideIgdbId, guideVideos, type GuideAdminRow, type GuideAdminView, type GuideAnalyzeVideo, type GuideCard, type GuideView } from "../../../../../../packages/shared/src/guide";
import { parseYtDurationSec } from "../../integrations/youtube/youtubeApi";
import { apiFetch } from "../../integrations/api/apiClient";
import { cached, cacheDelPrefix } from "../../infra/cache";
import { docBatchGet, docCommit, docList, type WriteOp } from "../../infra/docStore";
import { GUIDE_MIN_LEVEL, xpForLevel } from "~/utils/badges/badges";

const PUBLIC_TTL = 5 * 60;
const PREFIX = "guides:v1:";
/** Yayın bildirimi: oyunu en az bu kadar dakika oynamış oyuncular (sıralama cron'unun sakladığı Steam saatleri) */
const PLAYED_MIN = 60;
const NOTIFY_MAX = 3_000;

export const guideList = () => cached(`${PREFIX}list`, PUBLIC_TTL, () => apiFetch<GuideCard[]>("/guides")).then((r) => r.data);
export const guideBySlug = (slug: string) =>
  cached(`${PREFIX}slug:${slug}`, PUBLIC_TTL, async () => {
    const g = await apiFetch<GuideView>(`/guides/${encodeURIComponent(slug)}`);
    return { ...g, shots: await guideShots(g.appId) };
  }).then((r) => r.data);

/** Oyunun Steam ekran görüntüleri (en fazla 12; 7 gün saklanır). Steam'de olmayan oyunda boş */
export async function guideShots(appId: number): Promise<string[]> {
  if (!(appId > 0)) return [];
  if (guideIgdbId(appId)) return igdbGuideShots(appId);
  const { data } = await cached(`guides:shots:v1:${appId}`, 7 * 24 * 3600, async () => {
    const r = await $fetch<Record<string, { success?: boolean; data?: { screenshots?: { path_full?: string }[] } }>>("https://store.steampowered.com/api/appdetails", {
      query: { appids: appId, filters: "screenshots" },
      timeout: 6_000,
      retry: 0,
    }).catch(() => null);
    return (r?.[String(appId)]?.data?.screenshots || [])
      .map((x) => String(x.path_full || "").split("?")[0]!)
      .filter((u) => /^https:\/\/[\w.-]+\.(steamstatic|akamaihd)\.(com|net)\//.test(u))
      .slice(0, 12);
  });
  return data;
}
/** Herkese giden hali: bölüm başlıkları ve kısa girişler; içerik ve videolar üyelere (GUIDE_MIN_LEVEL) */
export const guideTeaser = (g: GuideView): GuideView & { locked: true } => ({
  ...g,
  playlist: "",
  body: g.body.map((s) => ({ key: s.key, title: s.title, spoiler: s.spoiler, intro: s.spoiler ? "" : s.intro, blocks: [], sources: [] })),
  locked: true,
});
/** Rehberi okuyabilir mi: rozet XP'si GUIDE_MIN_LEVEL'e yetiyor mu */
export const guideReaderXp = () => xpForLevel(GUIDE_MIN_LEVEL);

/** Yayın, gizleme ya da düzeltme: herkes hemen yeni halini görsün */
export const clearGuides = () => cacheDelPrefix(PREFIX);

export const adminGuides = (event: H3Event) => apiFetch<GuideAdminRow[]>("/admin/guides", { event });
export const adminGuide = (event: H3Event, appId: number) => apiFetch<GuideAdminView>(`/admin/guides/${appId}`, { event });
export const adminPreview = async (event: H3Event, slug: string) => {
  const g = await apiFetch<GuideView>(`/admin/guides/preview/${encodeURIComponent(slug)}`, { event });
  return { ...g, shots: await guideShots(g.appId) };
};
export const adminGuideCall = <T = GuideAdminView>(event: H3Event, path: string, method: "POST" | "PATCH" | "DELETE", body?: Record<string, unknown>) =>
  apiFetch<T>(`/admin/guides/${path}`, { event, method, body, timeout: 20_000 });

/** İlk yayında: oyunu oynamış herkese "rehber hazır" bildirimi (bir kez; kimlik oyuna bağlı, tekrar yazılsa da çoğalmaz) */
export async function notifyGuidePlayers(g: { appId: number; slug: string; name: string; header?: string }, skipUid?: string): Promise<number> {
  const docs = await docList("rank_scan_state", ["steam"]);
  const played = docs
    .filter((d) => d.id !== skipUid)
    .filter((d) => {
      const st = (d.data.steam as Record<string, unknown> | undefined)?.[String(g.appId)];
      return Array.isArray(st) && (Number(st[0]) || 0) >= PLAYED_MIN;
    })
    .map((d) => d.id);
  // Rehberi açamayacak oyuncuya (rozet seviyesi yetmeyen) bildirim gitmesin
  const users = await docBatchGet(played.map((uid) => `registered_users/${uid}`));
  const need = guideReaderXp();
  const uids = played.filter((uid) => (Number(users.get(`registered_users/${uid}`)?.badgeXp) || 0) >= need).slice(0, NOTIFY_MAX);
  const now = Date.now();
  for (let i = 0; i < uids.length; i += 300) {
    const ops: WriteOp[] = uids.slice(i, i + 300).map((uid) => ({
      type: "set",
      path: `registered_users/${uid}/notifications/guide_ready_${g.appId}`,
      data: { type: "guide_ready", appId: g.appId, slug: g.slug, gameName: g.name, gameImage: g.header || null, read: false, createdAtMs: now },
    }));
    await docCommit(ops).catch((e) => console.error("[guides] notify failed:", String(e?.message || e).slice(0, 160)));
  }
  return uids.length;
}

/**
 * Analize gidecek videolar: kayıtlı adreslerdeki oynatma listeleri YouTube'dan açılır (sırasıyla), her videonun başlığı ve süresi alınır.
 * Kota: liste sayfası başına 1, 50 video başına 1 birim. Herkese açık olmayan / silinmiş videolar atlanır.
 */
export async function guideAnalyzeVideos(event: H3Event, playlist: string): Promise<GuideAnalyzeVideo[]> {
  const key = String(useRuntimeConfig(event).youtube_api_key || "");
  const ids: string[] = [];
  const push = (id: string) => !ids.includes(id) && ids.length < GUIDE_ANALYZE_MAX && ids.push(id);
  for (const v of guideVideos(playlist)) {
    if (v.kind === "video") {
      push(v.id);
      continue;
    }
    if (!key) throw createError({ statusCode: 503, statusMessage: "youtube_not_configured" });
    let pageToken: string | undefined;
    do {
      const r = await $fetch<{ nextPageToken?: string; items?: { contentDetails?: { videoId?: string } }[] }>("https://www.googleapis.com/youtube/v3/playlistItems", {
        query: { part: "contentDetails", playlistId: v.id, maxResults: 50, pageToken, key },
        timeout: 12_000,
      }).catch(() => null);
      if (!r) throw createError({ statusCode: 502, statusMessage: "playlist_failed" });
      for (const it of r.items || []) {
        const id = String(it.contentDetails?.videoId || "");
        if (/^[\w-]{11}$/.test(id)) push(id);
      }
      pageToken = r.nextPageToken;
    } while (pageToken && ids.length < GUIDE_ANALYZE_MAX);
  }
  if (!ids.length) return [];
  if (!key) return ids.map((id) => ({ id, title: "", seconds: 0 }));
  const meta = new Map<string, GuideAnalyzeVideo>();
  for (let i = 0; i < ids.length; i += 50) {
    const r = await $fetch<{ items?: { id?: string; snippet?: { title?: string }; contentDetails?: { duration?: string }; status?: { privacyStatus?: string } }[] }>(
      "https://www.googleapis.com/youtube/v3/videos",
      { query: { part: "snippet,contentDetails,status", id: ids.slice(i, i + 50).join(","), key }, timeout: 12_000 }
    ).catch(() => null);
    for (const it of r?.items || []) {
      if (!it.id || it.status?.privacyStatus !== "public") continue;
      meta.set(it.id, { id: it.id, title: String(it.snippet?.title || "").slice(0, 200), seconds: parseYtDurationSec(it.contentDetails?.duration) });
    }
  }
  return ids.map((id) => meta.get(id)).filter((v): v is GuideAnalyzeVideo => !!v);
}
export type GuidePlaylistHit = { id: string; url: string; title: string; count: number; ids: string[] };
export type GuidePlaylistRef = { id: string; url: string; title: string; count: number };
export type GuidePlaylistOf = { hit: GuidePlaylistHit | null; related: GuidePlaylistRef[] };
const words = (s: string) => new Set(s.toLocaleLowerCase("tr").normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2));

/**
 * Tek videonun ait olduğu oynatma listesi: YouTube "bu video hangi listede" sorusunu yanıtlamıyor,
 * o yüzden videonun kanalındaki listelere bakılır (başlığı en çok benzeyenler önce) ve videoyu içeren ilk liste döner.
 * Kota: video 1 + kanal listeleri 1–2 + en fazla 12 liste kontrolü + liste içeriği (50 video başına 1). Bir gün önbellekte.
 */
export async function guidePlaylistOf(event: H3Event, videoId: string, game = ""): Promise<GuidePlaylistOf | null> {
  const key = String(useRuntimeConfig(event).youtube_api_key || "");
  if (!key || !/^[\w-]{11}$/.test(videoId)) return null;
  const yt = <T>(path: string, query: Record<string, unknown>) =>
    $fetch<T>(`https://www.googleapis.com/youtube/v3/${path}`, { query: { ...query, key }, timeout: 12_000 }).catch(() => null);
  return (
    await cached(`guides:playlist-of:v3:${videoId}:${[...words(game)].join("-").slice(0, 80)}`, 86_400, async () => {
      const v = await yt<{ items?: { snippet?: { channelId?: string; title?: string } }[] }>("videos", { part: "snippet", id: videoId });
      const sn = v?.items?.[0]?.snippet;
      if (!sn?.channelId) return null;
      const lists: { id: string; title: string; count: number }[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 2; page++) {
        const r = await yt<{ nextPageToken?: string; items?: { id?: string; snippet?: { title?: string }; contentDetails?: { itemCount?: number } }[] }>("playlists", {
          part: "snippet,contentDetails",
          channelId: sn.channelId,
          maxResults: 50,
          pageToken,
        });
        for (const it of r?.items || []) if (it.id && (it.contentDetails?.itemCount || 0) > 1) lists.push({ id: it.id, title: String(it.snippet?.title || ""), count: it.contentDetails?.itemCount || 0 });
        pageToken = r?.nextPageToken;
        if (!pageToken) break;
      }
      const vw = words(sn.title || "");
      const score = (t: string) => [...words(t)].filter((w) => vw.has(w)).length;
      lists.sort((a, b) => score(b.title) - score(a.title) || b.count - a.count);
      // Aynı oyunun kanaldaki diğer listeleri: oyun adındaki bütün kelimeler başlıkta geçmeli ("Türkçe rehber" gibi ortak kelimeler sayılmaz)
      const gw = [...words(game)].filter((w) => !/^(ii|iii|iv|vi|vii|viii|ix|xi|xii|\d+)$/.test(w));
      const sameGame = (t: string) => {
        const tw = words(t);
        return gw.length > 0 && gw.every((w) => tw.has(w));
      };
      const near = (skip: string) =>
        lists.filter((l) => l.id !== skip && sameGame(l.title)).slice(0, 4).map((l) => ({ id: l.id, url: `https://www.youtube.com/playlist?list=${l.id}`, title: l.title.slice(0, 160), count: l.count }));
      let hit: GuidePlaylistHit | null = null;
      for (const l of lists.slice(0, 12)) {
        const has = await yt<{ items?: unknown[] }>("playlistItems", { part: "id", playlistId: l.id, videoId, maxResults: 1 });
        if (!has?.items?.length) continue;
        const ids: string[] = [];
        let tok: string | undefined;
        do {
          const r = await yt<{ nextPageToken?: string; items?: { contentDetails?: { videoId?: string } }[] }>("playlistItems", { part: "contentDetails", playlistId: l.id, maxResults: 50, pageToken: tok });
          for (const it of r?.items || []) {
            const id = String(it.contentDetails?.videoId || "");
            if (/^[\w-]{11}$/.test(id) && !ids.includes(id)) ids.push(id);
          }
          tok = r?.nextPageToken;
        } while (tok && ids.length < GUIDE_ANALYZE_MAX);
        hit = { id: l.id, url: `https://www.youtube.com/playlist?list=${l.id}`, title: l.title.slice(0, 160), count: Math.max(l.count, ids.length), ids };
        break;
      }
      const related = near(hit?.id || "");
      return hit || related.length ? { hit, related } : null;
    })
  ).data;
}
