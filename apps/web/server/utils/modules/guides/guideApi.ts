/**
 * Oyun rehberleri: veri ve üretim apps/api'de (docs/oyun-rehberi.md). Burada önbellek, Steam araması ve oyunculara bildirim.
 */
import type { H3Event } from "h3";
import { GUIDE_ANALYZE_MAX, guideVideos, type GuideAdminRow, type GuideAdminView, type GuideAnalyzeVideo, type GuideCard, type GuideView } from "../../../../../../packages/shared/src/guide";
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