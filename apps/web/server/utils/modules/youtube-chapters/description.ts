/**
 * Video açıklamasını bölümlerle güncelleme (videos.update, youtube.force-ssl).
 * Kullanıcının kendi metnine dokunmaz; bölüm bloğunu işaretler arasına yazar/günceller.
 */
import { mergeIntoDescription, type Chapter, formatChapters } from "./chapters";

type VideoSnippet = {
  title: string;
  description: string;
  categoryId?: string;
  tags?: string[];
  defaultLanguage?: string;
  defaultAudioLanguage?: string;
};

/** Videonun güncel snippet'ini okur (açıklamayı korumak için). */
export async function getVideoSnippet(videoId: string, accessToken: string): Promise<VideoSnippet | null> {
  const data = await $fetch<{ items?: Array<{ snippet?: VideoSnippet }> }>(
    "https://www.googleapis.com/youtube/v3/videos",
    {
      query: { part: "snippet", id: videoId },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 12_000,
    }
  ).catch((e: any) => {
    console.error("[yt-chapters-write] snippet okunamadı", { videoId, status: e?.data?.error?.code || e?.statusCode, reason: e?.data?.error?.message || e?.message });
    return null;
  });
  const s = data?.items?.[0]?.snippet;
  return s ? { ...s, description: s.description || "" } : null;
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
  const snippet = await getVideoSnippet(videoId, accessToken);
  if (!snippet) return { ok: false, changed: false, reason: "video_not_found" };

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
    return { ok: true, changed: true };
  } catch (e: any) {
    const reason = e?.data?.error?.message || e?.message || "update_failed";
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
  const snippet = await getVideoSnippet(videoId, accessToken);
  if (!snippet) return { ok: false, changed: false, reason: "video_not_found" };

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
    return { ok: true, changed: true, description: nextDesc };
  } catch (e: any) {
    const reason = e?.data?.error?.message || e?.message || "update_failed";
    const status = e?.data?.error?.code || e?.statusCode || e?.status;
    console.error("[yt-chapters-write] videos.update başarısız", { videoId, status, reason, descLen: nextDesc.length });
    return { ok: false, changed: false, reason };
  }
}
