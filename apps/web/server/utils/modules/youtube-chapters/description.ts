/**
 * Video açıklamasını bölümlerle güncelleme (videos.update, youtube.force-ssl).
 * Kullanıcının kendi metnine dokunmaz; bölüm bloğunu işaretler arasına yazar/günceller.
 */
import { mergeIntoDescription, type Chapter, formatChapters } from "./chapters";
import { markYtQuotaBlocked, spendYtUnits } from "./ytUnits";

type VideoSnippet = {
  title: string;
  description: string;
  categoryId?: string;
  tags?: string[];
  defaultLanguage?: string;
  defaultAudioLanguage?: string;
};

/**
 * Bir YouTube API hatasını tek kelimelik sebebe indirger: "quota" (günlük Data API kotası, geçici),
 * "rate" (hız limiti), "forbidden" (izin/scope yok → relink), ya da ham mesaj.
 */
export function ytErrorReason(e: any): string {
  const apiReason = String(e?.data?.error?.errors?.[0]?.reason || e?.data?.error?.status || "");
  const msg = String(e?.data?.error?.message || e?.message || "");
  const status = Number(e?.data?.error?.code || e?.statusCode || e?.status || 0);
  if (apiReason === "quotaExceeded" || apiReason === "dailyLimitExceeded" || /exceeded your .*quota/i.test(msg)) return "quota";
  if (apiReason === "rateLimitExceeded" || apiReason === "userRateLimitExceeded") return "rate";
  if (status === 401 || apiReason === "authError") return "forbidden";
  if (status === 403) return "forbidden";
  return msg || "update_failed";
}

export type VideoReadiness = {
  state: "ready" | "processing" | "private" | "missing";
  reason?: string;
  /** Video süresi (sn); okunamazsa yok */
  durationSec?: number;
};

/** ISO 8601 süre ("PT2H3M4S", "P1DT2H") → saniye; tanınmazsa 0 */
export function isoDurationSec(raw: string): number {
  const m = raw.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  return m ? Number(m[1] || 0) * 86_400 + Number(m[2] || 0) * 3600 + Number(m[3] || 0) * 60 + Number(m[4] || 0) : 0;
}

/**
 * Videonun işlenmeye hazır olup olmadığını söyler ve süresini söyler (videos.list part=status,contentDetails, 1 birim).
 *  - ready: işlenmiş + public/unlisted → işlenebilir
 *  - processing: YouTube hâlâ işliyor (yeni yükleme) → bekle, sonra dene
 *  - private: özel → public/unlisted olunca işlenir
 *  - missing: silinmiş/başarısız/bulunamadı
 * Durum okunamazsa (geçici hata) "ready" döner ki üretim gereksiz durmasın; kota hatası bloklar.
 */
export async function getVideoReadiness(videoId: string, accessToken: string): Promise<VideoReadiness> {
  try {
    const data = await $fetch<{ items?: Array<{ status?: { uploadStatus?: string; privacyStatus?: string }; contentDetails?: { duration?: string } }> }>(
      "https://www.googleapis.com/youtube/v3/videos",
      { query: { part: "status,contentDetails", id: videoId }, headers: { Authorization: `Bearer ${accessToken}` }, timeout: 12_000 }
    );
    await spendYtUnits(1); // videos.list
    const st = data?.items?.[0]?.status;
    if (!st) return { state: "missing" };
    const up = String(st.uploadStatus || "").toLowerCase();
    const pv = String(st.privacyStatus || "").toLowerCase();
    if (up === "deleted" || up === "failed" || up === "rejected") return { state: "missing", reason: up };
    if (pv === "private") return { state: "private" };
    if (up && up !== "processed") return { state: "processing", reason: up };
    return { state: "ready", durationSec: isoDurationSec(String(data?.items?.[0]?.contentDetails?.duration || "")) || undefined };
  } catch (e: any) {
    const reason = ytErrorReason(e);
    if (reason === "quota") await markYtQuotaBlocked();
    return { state: "ready", reason }; // bilinmiyorsa engelleme; asıl sorun transkript adımında yakalanır
  }
}

/** Videonun güncel snippet'ini okur (açıklamayı korumak için). Hata olursa sebebi de döner (ör. "quota"). */
export async function getVideoSnippet(
  videoId: string,
  accessToken: string
): Promise<{ snippet: VideoSnippet | null; reason?: string }> {
  try {
    const data = await $fetch<{ items?: Array<{ snippet?: VideoSnippet }> }>(
      "https://www.googleapis.com/youtube/v3/videos",
      {
        query: { part: "snippet", id: videoId },
        headers: { Authorization: `Bearer ${accessToken}` },
        timeout: 12_000,
      }
    );
    await spendYtUnits(1); // videos.list
    const s = data?.items?.[0]?.snippet;
    return { snippet: s ? { ...s, description: s.description || "" } : null };
  } catch (e: any) {
    const reason = ytErrorReason(e);
    if (reason === "quota") await markYtQuotaBlocked();
    console.error("[yt-chapters-write] snippet okunamadı", { videoId, status: e?.data?.error?.code || e?.statusCode, reason });
    return { snippet: null, reason };
  }
}

export type WriteResult = { ok: boolean; changed: boolean; reason?: string };

/**
 * Videonun snippet'ini kısmi günceller (başlık ve/veya açıklama). Diğer alanlar (categoryId, tags, dil)
 * korunur. videos.update snippet'i bütün ister; mevcut snippet okunup üstüne yama yazılır.
 * YouTube başlıkta/açıklamada `<` `>` yasak → strip edilir. Boş başlık gönderilmez (YouTube reddeder).
 */
export async function updateSnippet(
  videoId: string,
  accessToken: string,
  patch: { title?: string; description?: string }
): Promise<WriteResult> {
  const { snippet, reason: readReason } = await getVideoSnippet(videoId, accessToken);
  if (!snippet) return { ok: false, changed: false, reason: readReason || "video_not_found" };

  const nextTitle = patch.title != null ? patch.title.replace(/[<>]/g, "").trim() : snippet.title;
  const nextDesc = patch.description != null ? patch.description.replace(/[<>]/g, "") : snippet.description;
  if (!nextTitle) return { ok: false, changed: false, reason: "empty_title" };
  if (nextTitle === snippet.title && nextDesc === snippet.description) return { ok: true, changed: false };

  try {
    await $fetch("https://www.googleapis.com/youtube/v3/videos", {
      method: "PUT",
      query: { part: "snippet" },
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: {
        id: videoId,
        snippet: {
          title: nextTitle,
          description: nextDesc,
          categoryId: snippet.categoryId || "20",
          ...(snippet.tags ? { tags: snippet.tags } : {}),
          ...(snippet.defaultLanguage ? { defaultLanguage: snippet.defaultLanguage } : {}),
        },
      },
      timeout: 15_000,
    });
    await spendYtUnits(50); // videos.update
    return { ok: true, changed: true };
  } catch (e: any) {
    const reason = ytErrorReason(e);
    if (reason === "quota") await markYtQuotaBlocked();
    const status = e?.data?.error?.code || e?.statusCode || e?.status;
    console.error("[yt-chapters-write] snippet güncellenemedi", { videoId, status, reason });
    return { ok: false, changed: false, reason };
  }
}

/**
 * Bölümleri videonun açıklamasına işler. dryRun=true ise yazmaz, sadece yeni açıklamayı döndürür.
 * videos.update snippet'i bütünüyle gönderir: mevcut title/categoryId korunur.
 */
export async function writeChapters(
  videoId: string,
  chapters: Chapter[],
  accessToken: string,
  opts: { dryRun?: boolean } = {}
): Promise<WriteResult & { description?: string }> {
  if (chapters.length < 3) return { ok: false, changed: false, reason: "too_few_chapters" };
  const { snippet, reason: readReason } = await getVideoSnippet(videoId, accessToken);
  if (!snippet) return { ok: false, changed: false, reason: readReason || "video_not_found" };

  const nextDesc = mergeIntoDescription(snippet.description, formatChapters(chapters));
  if (nextDesc === snippet.description) return { ok: true, changed: false, description: nextDesc };
  if (opts.dryRun) return { ok: true, changed: true, description: nextDesc };

  try {
    await $fetch("https://www.googleapis.com/youtube/v3/videos", {
      method: "PUT",
      query: { part: "snippet" },
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: {
        id: videoId,
        snippet: {
          title: snippet.title,
          description: nextDesc,
          categoryId: snippet.categoryId || "20", // 20 = Gaming
          ...(snippet.tags ? { tags: snippet.tags } : {}),
          ...(snippet.defaultLanguage ? { defaultLanguage: snippet.defaultLanguage } : {}),
        },
      },
      timeout: 15_000,
    });
    await spendYtUnits(50); // videos.update
    return { ok: true, changed: true, description: nextDesc };
  } catch (e: any) {
    const reason = ytErrorReason(e);
    if (reason === "quota") await markYtQuotaBlocked();
    const status = e?.data?.error?.code || e?.statusCode || e?.status;
    console.error("[yt-chapters-write] videos.update başarısız", { videoId, status, reason, descLen: nextDesc.length });
    return { ok: false, changed: false, reason };
  }
}
