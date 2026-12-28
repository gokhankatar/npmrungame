/**
 * YouTube bölüm otomasyonu motoru — ayar, iş (job), jeton, playlist keşfi ve pipeline.
 *
 * Akış: keşfet (playlist videoları) → transkript çek → Gemini bölümleri üret → (onay-önce) kaydet →
 * sahip "Yaz" deyince açıklamaya işle. autoWrite açıksa üretim sonrası otomatik yazar.
 * Jetonlar kullanıcının gizli alanlarında (user_secrets: youtubeRefreshToken…). Yazma force-ssl ister.
 */
import { cacheDel, cacheGet, cacheSet, cacheSetNx } from "../../infra/cache";
import { docCommit, docGet, docList, docQueryEq } from "../../infra/docStore";
import { logAnalysis } from "../analysis/analysisLog";
import {
  getYoutubeOAuthConfig,
  refreshYoutubeAccessToken,
} from "../../integrations/youtube/youtubeOAuth";
import { commitUser, getUser } from "../users/privateFields";
import { AsrQuotaError, asrEnabled, asrTranscript, type AsrProgress } from "./asr";
import { ensureAsrQuota, spendAsrQuota } from "./asrQuota";
import { buildChapters, formatChapters, type Chapter, type TranscriptSegment } from "./chapters";
import { getVideoReadiness, getVideoSnippet, updateSnippet, writeChapters } from "./description";
import { buildSuggestions, gameNameFromPlaylist } from "./suggestions";
import { fetchTranscript, type TranscriptReason } from "./transcript";
import { ytBudgetExceeded, ytQuotaBlocked } from "./ytUnits";

export type ChapterPlaylist = { id: string; title: string };
export type ChapterConfig = {
  enabled: boolean;
  autoWrite: boolean;
  suggestTitle: boolean; // bölümle birlikte başlık önerisi üret
  autoWriteTitle: boolean; // öneri başlığı onaysız otomatik yaz (suggestTitle açıkken)
  suggestDesc: boolean; // bölümle birlikte açıklama (giriş+hashtag) önerisi üret
  autoWriteDesc: boolean; // öneri açıklamayı onaysız otomatik yaz (suggestDesc açıkken)
  playlists: ChapterPlaylist[];
  lastScanAt?: string | null;
};
export type ChapterJobStatus = "pending" | "queued" | "generated" | "written" | "skipped" | "error";
/** chapters: düz bölümler · auto: ayara göre, bölümler her hâlükârda · config: yalnızca otomatik ayarı açık olanlar */
export type PendingWrite = "chapters" | "auto" | "config";
export type WriteAfter = "none" | PendingWrite;
/** Kuyruktaki işin `error` değeri: YouTube günlük kotası bekleniyor (hata değil). */
const YT_QUOTA_WAIT = "yt_kota";
/** Yeni videonun otomatik altyazısı henüz çıkmamış: `nextCheckAt` gelince yeniden bakılır (hata değil). */
const CAPTION_WAIT = "altyazi_bekliyor";
/** Altyazı için yeniden bakma aralıkları (dk): ilk bakıştan 20 dk, 1 sa ve 2 sa sonra; yine yoksa sese geçilir. */
const CAPTION_RETRY_MIN = [20, 40, 60];
/** Bundan eski videoda altyazı beklenmez, doğrudan sese geçilir. */
const CAPTION_WAIT_MAX_AGE_MS = 24 * 3_600_000;
export type ChapterJob = {
  uid: string;
  videoId: string;
  title: string;
  thumb?: string | null;
  playlistId?: string | null;
  status: ChapterJobStatus;
  chapters?: Chapter[];
  chaptersText?: string;
  chapterCount?: number;
  error?: string;
  publishedAt?: string | null;
  generatedAt?: string | null;
  writtenAt?: string | null;
  progress?: AsrProgress | null; // yalnızca status "queued" iken anlamlı — çözümleme kartı
  suggestedTitle?: string | null; // öneri başlık (korunan jetonlarla kurulmuş) — onaylı yazılır
  suggestedDescription?: string | null; // öneri açıklama (giriş+bölümler+hashtag, kullanıcı metni korunur)
  titleWrittenAt?: string | null; // başlık en son ne zaman yazıldı
  descWrittenAt?: string | null; // öneri açıklama en son ne zaman yazıldı
  queuedAt?: string | null; // kuyruğa giriş anı; işler bu sırayla işlenir
  writeAfter?: WriteAfter | null; // kuyruktaki iş üretilince ne yazılacak (kullanıcının baştaki seçimi)
  pendingWrite?: PendingWrite | null; // üretildi ama kota doldu: kota açılınca yazılacak
  captionTries?: number; // altyazı çıkmadığı için kaç kez ertelendi
  nextCheckAt?: string | null; // bundan önce kuyrukta işlenmez (altyazı bekleniyor)
  tries?: number; // kuyrukta kaç kez hata aldı
  noCaptions?: boolean; // altyazı arandı, yok: kuyruktaki tekrar denemeler YouTube'a yeniden sormaz (50–250 birim)
};

const cfgPath = (uid: string) => `yt_chapter_config/${uid}`;
const jobPath = (videoId: string) => `yt_chapter_jobs/${videoId}`;

const relinkError = () =>
  createError({
    statusCode: 409,
    statusMessage: "youtube_relink",
    data: {
      code: "youtube_relink",
      message: "YouTube kanalını 'yazma izniyle' yeniden bağlaman gerekiyor.",
    },
  });

/** Google günlük YouTube Data API kotası dolu (bizim tüketimden bağımsız; projenin Google tarafı sınırı). */
const quotaError = () =>
  createError({
    statusCode: 429,
    statusMessage: "youtube_quota",
    data: {
      code: "youtube_quota",
      message:
        "YouTube Data API kotası şu an dolu (Google tarafı — bizim kullanımımız değil). " +
        "Günlük kota Pasifik gece yarısı (TR ~11:00) sıfırlanır; sonra tekrar deneyebilirsin.",
    },
  });

/**
 * Kota koruması: gerçek 403 "quota" görülmüşse (blok) ya da günlük bütçe aşılacaksa, API'ye hiç dokunmadan
 * net hatayla dur. cost: bu işin tahmini birim maliyeti. İş başlamadan çağrılır.
 */
async function guardYtQuota(cost: number): Promise<void> {
  if (await ytQuotaBlocked()) throw quotaError();
  if (await ytBudgetExceeded(cost)) throw quotaError();
}

/**
 * Video işlenmeye hazır değil (hâlâ işleniyor / private / silinmiş). İŞ KAYDI OLUŞTURMAZ:
 * statusMessage "video_<durum>" ile fırlatılır; tarama bunları sessizce atlar, manuel istek net mesaj gösterir.
 */
const notReadyError = (state: "isleniyor" | "private" | "yok", msg: string) =>
  createError({ statusCode: 409, statusMessage: `video_${state}`, data: { code: `video_${state}`, message: msg } });

/* --------------------------- Transkript önbelleği ------------------------ */
// Bir videonun altyazısı değişmez; captions.download ~200 birim. Bir kez çekip 30 gün sakla →
// yeniden üretimde (ya da tekrar denemede) aynı videoya ikinci kez 200 birim ödeme.
const transcriptCacheKey = (videoId: string) => `yt:transcript:v1:${videoId}`;
const TRANSCRIPT_TTL_SEC = 30 * 86_400;

async function getCachedTranscript(videoId: string): Promise<TranscriptSegment[] | null> {
  const segs = await cacheGet<TranscriptSegment[]>(transcriptCacheKey(videoId)).catch(() => null);
  return Array.isArray(segs) && segs.length ? segs : null;
}
async function setCachedTranscript(videoId: string, segs: TranscriptSegment[]): Promise<void> {
  if (segs.length) await cacheSet(transcriptCacheKey(videoId), segs, TRANSCRIPT_TTL_SEC).catch(() => {});
}

/* ----------------------------- Ayar (config) ----------------------------- */

export async function getChapterConfig(uid: string): Promise<ChapterConfig> {
  const d = await docGet(cfgPath(uid));
  return {
    enabled: !!d?.enabled,
    autoWrite: !!d?.autoWrite,
    suggestTitle: !!d?.suggestTitle,
    autoWriteTitle: !!d?.autoWriteTitle,
    suggestDesc: !!d?.suggestDesc,
    autoWriteDesc: !!d?.autoWriteDesc,
    playlists: Array.isArray(d?.playlists)
      ? d!.playlists
          .map((p: any) => ({ id: String(p?.id || "").trim(), title: String(p?.title || "").trim() }))
          .filter((p: ChapterPlaylist) => p.id)
      : [],
    lastScanAt: d?.lastScanAt || null,
  };
}

export async function setChapterConfig(
  uid: string,
  patch: Partial<ChapterConfig>
): Promise<ChapterConfig> {
  const cur = await getChapterConfig(uid);
  const next: ChapterConfig = {
    enabled: patch.enabled ?? cur.enabled,
    autoWrite: patch.autoWrite ?? cur.autoWrite,
    suggestTitle: patch.suggestTitle ?? cur.suggestTitle,
    autoWriteTitle: patch.autoWriteTitle ?? cur.autoWriteTitle,
    suggestDesc: patch.suggestDesc ?? cur.suggestDesc,
    autoWriteDesc: patch.autoWriteDesc ?? cur.autoWriteDesc,
    playlists: patch.playlists ?? cur.playlists,
    lastScanAt: patch.lastScanAt ?? cur.lastScanAt ?? null,
  };
  await docCommit([{ type: "set", path: cfgPath(uid), data: { ...next, uid, updatedAt: new Date() } }]);
  return next;
}

/* ------------------------------- İşler (jobs) ---------------------------- */

export async function getJob(videoId: string): Promise<ChapterJob | null> {
  const d = await docGet(jobPath(videoId));
  return d ? (d as ChapterJob) : null;
}

export async function listJobs(uid: string): Promise<ChapterJob[]> {
  const rows = await docQueryEq("yt_chapter_jobs", "uid", uid);
  return rows
    .map((r) => r.data as ChapterJob)
    .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
}

async function saveJob(job: ChapterJob): Promise<ChapterJob> {
  await docCommit([{ type: "set", path: jobPath(job.videoId), data: { ...job, updatedAt: new Date() } }]);
  return job;
}

/**
 * ASR ilerlemesini job dokümanına KISMİ yazar (yalnızca `progress` alanı; işin geri kalanına dokunmaz).
 * Çözümleme sırasında pencere başına bir kez çağrılır. Hata yutulur — ilerleme kaydı kritik değil.
 */
async function saveAsrProgress(videoId: string, progress: AsrProgress): Promise<void> {
  await docCommit([
    { type: "set", path: jobPath(videoId), data: { progress, updatedAt: new Date() }, mask: ["progress", "updatedAt"] },
  ]).catch(() => {});
}

/* ------------------------------- Jeton ----------------------------------- */

/** Kullanıcının güncel access token'ı; süresi geçmişse refresh token ile yeniler ve kaydeder. */
export async function getOwnerAccessToken(uid: string): Promise<string> {
  const user = await getUser(uid);
  const refreshToken = String(user?.youtubeRefreshToken || "").trim();
  const access = String(user?.youtubeAccessToken || "").trim();
  const exp = Number(user?.youtubeTokenExpiresAt || 0);
  if (access && exp && exp - Date.now() > 60_000) return access;
  if (!refreshToken) throw relinkError();

  const { clientId, clientSecret } = getYoutubeOAuthConfig();
  let tok: { access_token: string; expires_in: number };
  try {
    tok = await refreshYoutubeAccessToken({ refreshToken, clientId, clientSecret });
  } catch {
    throw relinkError();
  }
  const newExp = Date.now() + (tok.expires_in || 3600) * 1000;
  await commitUser(uid, { youtubeAccessToken: tok.access_token, youtubeTokenExpiresAt: newExp });
  return tok.access_token;
}

/* --------------------------- Playlist keşfi ------------------------------ */

type DiscoveredVideo = { id: string; title: string; publishedAt: string | null; thumb: string };

/** Bir playlist'in videolarını (API anahtarı ile, kota: sayfa başı 1) listeler. */
export async function fetchPlaylistVideos(
  apiKey: string,
  playlistId: string,
  max = 50
): Promise<DiscoveredVideo[]> {
  const out: DiscoveredVideo[] = [];
  let pageToken: string | undefined;
  do {
    const r = await $fetch<{
      nextPageToken?: string;
      items?: Array<{
        contentDetails?: { videoId?: string };
        snippet?: {
          title?: string;
          publishedAt?: string;
          resourceId?: { videoId?: string };
          thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
        };
      }>;
    }>("https://www.googleapis.com/youtube/v3/playlistItems", {
      query: { part: "snippet,contentDetails", playlistId, maxResults: 50, pageToken, key: apiKey },
      timeout: 12_000,
    });
    for (const it of r.items || []) {
      const id = String(it.contentDetails?.videoId || it.snippet?.resourceId?.videoId || "").trim();
      if (!/^[\w-]{11}$/.test(id)) continue;
      out.push({
        id,
        title: String(it.snippet?.title || "").trim(),
        publishedAt: it.snippet?.publishedAt || null,
        thumb:
          it.snippet?.thumbnails?.medium?.url ||
          it.snippet?.thumbnails?.default?.url ||
          `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      });
    }
    pageToken = r.nextPageToken;
  } while (pageToken && out.length < max);
  return out;
}

/**
 * Bir açıklama metninde bölüm (chapter) amaçlı zaman damgası listesi var mı?
 * Gevşek kural: her satırdaki damgaları sırayla topla; en uzun **kesintisiz artan** dizi ≥3 ise
 * o bir bölüm listesidir (serpiştirilmiş tek tük damgaları elemek için). Bulunan damga sayısını döndürür.
 * Not: YouTube'un bölüm çubuğunu GÖSTERMESİ için ilk damga 0:00 olmalı; burada onu şart koşmuyoruz
 * çünkü 0:00'sız da olsa kullanıcı açıklamaya damga eklemişse "var" sayıyoruz.
 */
export function countDescriptionChapters(desc: string): number {
  if (!desc) return 0;
  const stamps: number[] = [];
  for (const line of desc.split(/\r?\n/)) {
    // satırda m:ss veya h:mm:ss biçiminde bir zaman damgası ara
    const m = line.match(/(?:^|\s)(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?=\s|$)/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const c = m[3] != null ? Number(m[3]) : null;
    const secs = c != null ? a * 3600 + b * 60 + c : a * 60 + b;
    stamps.push(secs);
  }
  if (stamps.length < 3) return 0;
  // en uzun kesintisiz artan diziyi bul
  let best = 1;
  let run = 1;
  for (let i = 1; i < stamps.length; i++) {
    if (stamps[i]! > stamps[i - 1]!) {
      run++;
      if (run > best) best = run;
    } else {
      run = 1;
    }
  }
  return best >= 3 ? best : 0;
}

/** Verilen video id'leri için açıklamaları çeker (videos.list: 50 id = 1 kota). id → açıklama. */
export async function fetchVideoDescriptions(
  apiKey: string,
  ids: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const uniq = Array.from(new Set(ids.filter((x) => /^[\w-]{11}$/.test(x))));
  for (let i = 0; i < uniq.length; i += 50) {
    const batch = uniq.slice(i, i + 50);
    const r = await $fetch<{
      items?: Array<{ id?: string; snippet?: { description?: string } }>;
    }>("https://www.googleapis.com/youtube/v3/videos", {
      query: { part: "snippet", id: batch.join(","), maxResults: 50, key: apiKey },
      timeout: 12_000,
    });
    for (const it of r.items || []) {
      const id = String(it.id || "").trim();
      if (id) out.set(id, String(it.snippet?.description || ""));
    }
  }
  return out;
}

export type PlaylistStampGauge = { total: number; withStamps: number; missing: number };

/**
 * Bir playlist'te kaç videoda zaman damgası var/yok? (gauge için)
 * "var" = bizim yazdığımız (written) VEYA açıklamada mevcut (countDescriptionChapters≥3).
 * jobMap verilirse iş listesi tekrar çekilmez (toplu çağrıda kota tasarrufu).
 */
export async function playlistStampGauge(
  apiKey: string,
  playlistId: string,
  jobMap: Map<string, ChapterJob>
): Promise<PlaylistStampGauge> {
  const vids = await fetchPlaylistVideos(apiKey, playlistId, 50);
  let withStamps = 0;
  const checkIds: string[] = [];
  for (const v of vids) {
    const job = jobMap.get(v.id);
    if (job?.status === "written") withStamps++;
    else checkIds.push(v.id);
  }
  if (checkIds.length) {
    try {
      const descs = await fetchVideoDescriptions(apiKey, checkIds);
      for (const id of checkIds) {
        if (countDescriptionChapters(descs.get(id) || "") >= 3) withStamps++;
      }
    } catch {
      /* açıklama çekilemezse sadece written sayılır */
    }
  }
  const total = vids.length;
  return { total, withStamps, missing: Math.max(0, total - withStamps) };
}

/** Kanalın herkese açık playlist'leri (seçim ekranı için). */
export async function fetchChannelPlaylists(
  apiKey: string,
  channelId: string,
  max = 50
): Promise<Array<{ id: string; title: string; itemCount: number; thumb: string }>> {
  const out: Array<{ id: string; title: string; itemCount: number; thumb: string }> = [];
  let pageToken: string | undefined;
  do {
    const r = await $fetch<{
      nextPageToken?: string;
      items?: Array<{
        id?: string;
        snippet?: { title?: string; thumbnails?: { medium?: { url?: string }; default?: { url?: string } } };
        contentDetails?: { itemCount?: number };
      }>;
    }>("https://www.googleapis.com/youtube/v3/playlists", {
      query: { part: "snippet,contentDetails", channelId, maxResults: 50, pageToken, key: apiKey },
      timeout: 12_000,
    });
    for (const it of r.items || []) {
      const id = String(it.id || "").trim();
      if (!id) continue;
      out.push({
        id,
        title: String(it.snippet?.title || "").trim(),
        itemCount: Number(it.contentDetails?.itemCount || 0),
        thumb: it.snippet?.thumbnails?.medium?.url || it.snippet?.thumbnails?.default?.url || "",
      });
    }
    pageToken = r.nextPageToken;
  } while (pageToken && out.length < max);
  return out;
}

/* ------------------------------- Pipeline -------------------------------- */

/**
 * Bir video için transkript çekip bölümleri üretir, işi "generated" (ya da "error") olarak kaydeder. YAZMAZ.
 * YouTube kotası doluysa hata vermez: işi "queued" kaydeder, processChapterQueue kota açılınca sırayla işler.
 */
export async function generateJob(
  uid: string,
  videoId: string,
  meta: GenerateMeta = {},
  opts: GenerateOpts = {}
): Promise<ChapterJob> {
  // Aynı videoyu iki iş (elle + tarama/kuyruk) birden almasın: kota iki kez harcanırdı.
  const lock = `yt:job-lock:v1:${videoId}`;
  if (!(await cacheSetNx(lock, JOB_LOCK_SEC))) {
    throw createError({
      statusCode: 423,
      statusMessage: "video_mesgul",
      data: { code: "video_mesgul", message: "Bu video şu an zaten işleniyor." },
    });
  }
  try {
    return await generateUnlocked(uid, videoId, meta, opts);
  } finally {
    await cacheDel(lock).catch(() => {});
  }
}

type GenerateMeta = { title?: string; playlistId?: string | null; thumb?: string | null; publishedAt?: string | null };
type GenerateOpts = { allowAsr?: boolean; noCaptions?: boolean; writeAfter?: WriteAfter | null };
const JOB_LOCK_SEC = 20 * 60; // iş çökerse kilit en geç bu sürede düşer

async function generateUnlocked(uid: string, videoId: string, meta: GenerateMeta, opts: GenerateOpts): Promise<ChapterJob> {
  // Aylık ücretsiz kota (sahip sınırsız). Hak yoksa iş yapılmadan 403.
  await ensureAsrQuota(uid);
  const token = await getOwnerAccessToken(uid);

  const existing = await getJob(videoId);
  const queuedAt = (existing?.status === "queued" && existing.queuedAt) || new Date().toISOString();
  const writeAfter = opts.writeAfter ?? null;
  const waitForQuota = () =>
    saveJob({
      ...(existing?.uid === uid ? existing : {}),
      uid,
      videoId,
      title: meta.title || existing?.title || "",
      thumb: meta.thumb ?? existing?.thumb ?? null,
      playlistId: meta.playlistId ?? existing?.playlistId ?? null,
      publishedAt: meta.publishedAt ?? existing?.publishedAt ?? null,
      status: "queued",
      error: YT_QUOTA_WAIT,
      progress: null,
      pendingWrite: null,
      noCaptions: !!opts.noCaptions,
      queuedAt,
      writeAfter,
    });

  // Transkript önbellekte varsa YouTube kotası harcanmaz (en pahalı adım). Önce oraya bak.
  let segs: TranscriptSegment[] = (await getCachedTranscript(videoId)) || [];
  // captions.list + download ≈ 250; ardından yazılacaksa onun payı da (51) baştan ayrılır.
  const cost = (segs.length || opts.noCaptions ? 1 : 250) + (writeAfter && writeAfter !== "none" ? 51 : 0);
  if ((await ytQuotaBlocked()) || (await ytBudgetExceeded(cost))) return waitForQuota();

  // Durum kapısı: yarı yüklenmiş/private/silinmiş videoyu İŞLEME ALMA (boşuna ASR + çöp kayıt olmasın).
  // İş kaydı oluşturmadan fırlatır; tarama atlar, video hazır/public olunca sonraki turda işlenir.
  const vr = await getVideoReadiness(videoId, token);
  if (vr.reason === "quota") return waitForQuota();
  if (vr.state === "missing") throw notReadyError("yok", "Video bulunamadı (silinmiş ya da erişilemez olabilir).");
  if (vr.state === "private") throw notReadyError("private", "Video özel (private). Herkese açık ya da liste dışı olunca işlenir.");
  if (vr.state === "processing") throw notReadyError("isleniyor", "Video YouTube'da hâlâ işleniyor; işlenince otomatik denenecek.");

  const base: ChapterJob = {
    uid,
    videoId,
    title: meta.title || "",
    thumb: meta.thumb ?? null,
    playlistId: meta.playlistId ?? null,
    status: "pending",
    publishedAt: meta.publishedAt ?? null,
    generatedAt: new Date().toISOString(),
    queuedAt,
    writeAfter,
    progress: null, // terminal durumlarda eski ilerleme kartını temizle (queued kaydı override eder)
  };

  let reason: TranscriptReason = null;
  if (!segs.length && !opts.noCaptions) {
    const r = await fetchTranscript(videoId, token, "tr");
    reason = r.reason;
    if (reason === "forbidden") throw relinkError();
    segs = r.segments;
    // İndirme sırasında kota dolduysa sonuç "empty" görünür; altyazı yok sanıp sese geçme.
    if (reason === "quota" || (!segs.length && (await ytQuotaBlocked()))) return waitForQuota();
    if (segs.length) await setCachedTranscript(videoId, segs);
  }
  if (!segs.length && !opts.noCaptions && reason === "no_track") {
    const tries = (existing?.status === "queued" && existing.captionTries) || 0;
    const age = Date.now() - Date.parse(base.publishedAt || existing?.publishedAt || "");
    if (tries < CAPTION_RETRY_MIN.length && age < CAPTION_WAIT_MAX_AGE_MS) {
      return saveJob({
        ...base,
        status: "queued",
        error: CAPTION_WAIT,
        captionTries: tries + 1,
        nextCheckAt: new Date(Date.now() + CAPTION_RETRY_MIN[tries]! * 60_000).toISOString(),
      });
    }
  }
  if (!segs.length) {
    base.noCaptions = true;
    // Altyazı yok/indirilemedi → ASR fallback'i (sesi çözümleme) devreye girebilir.
    if (asrEnabled()) {
      if (!opts.allowAsr) {
        // İstek-anında ASR yapma (dakikalar sürer, isteği kilitler). Kuyruğa al; arka plan işler.
        return saveJob({ ...base, status: "queued" });
      }
      // Kuyruk işini "çözümleniyor" olarak işaretle (panel kartı için başlangıç ilerlemesi).
      await saveJob({
        ...base,
        status: "queued",
        progress: { stage: "hazirlik", window: 0, windows: 0, pct: 1, startedAt: new Date().toISOString(), etaSec: null, segs: 0 },
      });
      try {
        segs = await asrTranscript(videoId, vr.durationSec || 0, (p) => saveAsrProgress(videoId, p));
      } catch (e) {
        // Kota/yoğunluk → error değil; "queued" bırak, bir sonraki turda tekrar denensin.
        if (e instanceof AsrQuotaError) return saveJob({ ...base, status: "queued", error: "kota_bekliyor" });
        throw e;
      }
      if (!segs.length) return saveJob({ ...base, status: "error", error: "altyazi_yok" });
      await setCachedTranscript(videoId, segs); // ASR pahalı; yeniden çözümleme olmasın
    } else {
      // no_track: YouTube bu videoda altyazı üretmemiş/kapalı; empty: parça indirilemedi
      return saveJob({ ...base, status: "error", error: reason === "empty" ? "altyazi_inemedi" : "altyazi_yok" });
    }
  }

  const durationSec = Math.floor(segs[segs.length - 1]!.s) + 10;
  // Yoğunluk bazlı: ~6 dakikada bir dönüm noktası. 2 sa ≈ 20, 4 sa ≈ 40, 8 sa ≈ 80.
  // En az 8; tavan 100 (uzun gameplay'de bile patlamaz ama 2 saatte 145 gibi saçmalık da olmaz).
  const target = Math.min(100, Math.max(8, Math.round(durationSec / 360)));
  const chapters = await buildChapters(segs, { durationSec, target, emoji: true, lang: "tr" });
  if (chapters.length < 3) return saveJob({ ...base, status: "error", error: "bolum_uretilemedi" });

  const chaptersText = formatChapters(chapters);
  const finalJob: ChapterJob = {
    ...base,
    status: "generated",
    chapters,
    chaptersText,
    chapterCount: chapters.length,
  };

  // Öneri (başlık/açıklama) — config açıksa aynı transkriptten tek Gemini çağrısı. Başarısızlık bölümleri etkilemez.
  try {
    const cfg = await getChapterConfig(uid);
    if (cfg.suggestTitle || cfg.suggestDesc) {
      const plTitle = cfg.playlists.find((p) => p.id === base.playlistId)?.title || base.title || "";
      const { snippet } = await getVideoSnippet(videoId, token);
      // Mevcut metin okunamadıysa öneri kurma: kullanıcının açıklaması boş sanılıp üzerine yazılırdı.
      if (!snippet) throw new Error("snippet_okunamadi");
      const sug = await buildSuggestions(segs, {
        gameName: gameNameFromPlaylist(plTitle),
        origTitle: snippet.title || base.title || "",
        origDesc: snippet.description || "",
        chaptersText,
        lang: "tr",
      });
      if (cfg.suggestTitle) finalJob.suggestedTitle = sug.title;
      if (cfg.suggestDesc) finalJob.suggestedDescription = sug.description;
    }
  } catch (e) {
    console.error("[yt-chapters] oneri uretilemedi", { videoId, msg: String((e as Error)?.message || e).slice(0, 120) });
  }

  // Başarılı bölümleme: aylık kotadan bir hak düş (sahip sınırsız → no-op).
  try {
    await spendAsrQuota(uid);
  } catch (e) {
    console.error("[yt-chapters] kota dusulemedi", { uid, msg: String((e as Error)?.message || e).slice(0, 120) });
  }

  return saveJob(finalJob);
}

/** Sahibin yazım/otomatik-tamamlama geçmişi: Analiz kayıtları'na düşer (owner-only). Log hatası yazımı bozmaz. */
function logYtWrite(uid: string, job: ChapterJob, action: string, auto: boolean, results: { t: string }[] = []) {
  void logAnalysis({
    uid,
    type: "youtube",
    title: job.title || job.videoId,
    detail: [action, auto ? "Otomatik" : "Elle"],
    results,
  });
}

/** Üretilmiş bölümleri videonun açıklamasına yazar; işi "written" yapar. (Dışa dönük: sahip onaylı tetikler.) */
export async function writeJob(uid: string, videoId: string, auto = false): Promise<ChapterJob> {
  const job = await getJob(videoId);
  if (!job || job.uid !== uid) throw createError({ statusCode: 404, statusMessage: "job_yok" });
  if (!job.chapters?.length || job.chapters.length < 3) {
    throw createError({ statusCode: 400, statusMessage: "once_uret" });
  }
  await guardYtQuota(51); // videos.list(1) + videos.update(50)
  const token = await getOwnerAccessToken(uid);
  const res = await writeChapters(videoId, job.chapters, token, {});
  if (!res.ok) {
    const reason = String(res.reason || "").toLowerCase();
    if (reason === "quota" || reason === "rate" || reason.includes("exceeded your")) throw quotaError();
    if (reason.includes("scope") || reason.includes("permission") || reason.includes("insufficient") || reason.includes("forbidden")) {
      throw relinkError();
    }
    throw createError({ statusCode: 502, statusMessage: "yazilamadi", data: { message: res.reason || "Açıklama güncellenemedi" } });
  }
  // Kartın "damga yok" sayacı 6 saat cache'li; yazınca hemen tazelensin
  if (job.playlistId) await cacheDel(`yt:chap-gauge:${job.playlistId}`).catch(() => {});
  logYtWrite(uid, job, "Bölümler yazıldı", auto, [{ t: `${job.chapters.length} bölüm` }]);
  return saveJob({ ...job, status: "written", pendingWrite: null, writtenAt: new Date().toISOString() });
}

/** Snippet yazımında kota → 429, izin/kapsam → relink, diğerini 502'ye çevirir. */
function throwWriteError(reason?: string): never {
  const r = String(reason || "").toLowerCase();
  if (r === "quota" || r === "rate" || r.includes("exceeded your")) throw quotaError();
  if (r.includes("scope") || r.includes("permission") || r.includes("insufficient") || r.includes("forbidden")) {
    throw relinkError();
  }
  throw createError({ statusCode: 502, statusMessage: "yazilamadi", data: { message: reason || "Güncellenemedi" } });
}

/** Önerilen başlığı videoya yazar (her zaman sahip onaylı). Açıklamaya DOKUNMAZ. */
export async function writeTitle(uid: string, videoId: string, auto = false): Promise<ChapterJob> {
  const job = await getJob(videoId);
  if (!job || job.uid !== uid) throw createError({ statusCode: 404, statusMessage: "job_yok" });
  if (!job.suggestedTitle) throw createError({ statusCode: 400, statusMessage: "baslik_yok" });
  await guardYtQuota(51);
  const token = await getOwnerAccessToken(uid);
  const res = await updateSnippet(videoId, token, { title: job.suggestedTitle });
  if (!res.ok) throwWriteError(res.reason);
  logYtWrite(uid, job, "Başlık yazıldı", auto, [{ t: job.suggestedTitle }]);
  return saveJob({ ...job, titleWrittenAt: new Date().toISOString() });
}

/** Önerilen açıklamayı (giriş+bölümler+hashtag, kullanıcı metni korunarak) videoya yazar. */
export async function writeSuggestedDescription(uid: string, videoId: string, auto = false, title: string | null = null): Promise<ChapterJob> {
  const job = await getJob(videoId);
  if (!job || job.uid !== uid) throw createError({ statusCode: 404, statusMessage: "job_yok" });
  if (!job.suggestedDescription) throw createError({ statusCode: 400, statusMessage: "aciklama_yok" });
  await guardYtQuota(51);
  const token = await getOwnerAccessToken(uid);
  const res = await updateSnippet(videoId, token, { description: job.suggestedDescription, ...(title ? { title } : {}) });
  if (!res.ok) throwWriteError(res.reason);
  // Öneri açıklama bölümleri de içerir → "damga yok" sayacı tazelensin, iş yazıldı sayılsın.
  if (job.playlistId) await cacheDel(`yt:chap-gauge:${job.playlistId}`).catch(() => {});
  const now = new Date().toISOString();
  if (title) logYtWrite(uid, job, "Başlık yazıldı", auto, [{ t: title }]);
  logYtWrite(uid, job, "Açıklama + bölümler yazıldı", auto, job.chapters?.length ? [{ t: `${job.chapters.length} bölüm` }] : []);
  return saveJob({ ...job, status: "written", pendingWrite: null, writtenAt: job.writtenAt || now, descWrittenAt: now, ...(title ? { titleWrittenAt: now } : {}) });
}

/**
 * Config'e göre onaysız otomatik yazar (cron ve "Tümünü üret & yaz" ortak yolu):
 *  - suggestTitle + autoWriteTitle → öneri başlığı yaz
 *  - suggestDesc + autoWriteDesc → öneri açıklamayı yaz (bölümleri de içerir, düz bölüm-yazmanın yerine geçer)
 *  - aksi hâlde autoWrite ya da forceChapters ise → düz bölümleri açıklamaya yaz
 * forceChapters: kullanıcı "üret & yaz"a bastıysa açıklama/başlık otomatikleri kapalı olsa da bölümler yazılır.
 */
export async function autoWriteJob(
  uid: string,
  videoId: string,
  opts: { forceChapters?: boolean } = {}
): Promise<ChapterJob | null> {
  const cfg = await getChapterConfig(uid);
  const job = await getJob(videoId);
  if (!job || job.uid !== uid) return null;

  const title = cfg.suggestTitle && cfg.autoWriteTitle ? job.suggestedTitle : null;
  if (cfg.suggestDesc && cfg.autoWriteDesc && job.suggestedDescription) {
    return writeSuggestedDescription(uid, videoId, true, title); // bölümleri de içerir; başlık aynı istekte (51 birim tasarruf)
  }
  if (title) await writeTitle(uid, videoId, true);
  if (cfg.autoWrite || opts.forceChapters) {
    return writeJob(uid, videoId, true);
  }
  return getJob(videoId);
}

/** Hazır bölümleri yazar; YouTube kotası doluysa hata vermek yerine işi "kota açılınca yaz" diye işaretler. */
export async function writeOrQueue(
  uid: string,
  videoId: string,
  mode: PendingWrite,
  auto = false
): Promise<{ job: ChapterJob; queued: boolean }> {
  try {
    const job =
      mode === "chapters"
        ? await writeJob(uid, videoId, auto)
        : await autoWriteJob(uid, videoId, { forceChapters: mode === "auto" });
    if (!job) throw createError({ statusCode: 404, statusMessage: "job_yok" });
    return { job: job.pendingWrite ? await saveJob({ ...job, pendingWrite: null }) : job, queued: false };
  } catch (e: any) {
    if (e?.statusMessage !== "youtube_quota") throw e;
    const job = await getJob(videoId);
    if (!job || job.uid !== uid) throw e;
    return { job: await saveJob({ ...job, pendingWrite: mode }), queued: true };
  }
}

/** Bir videoyu "atla" (ya da atlamayı geri al). */
export async function skipJob(
  uid: string,
  videoId: string,
  skip: boolean,
  meta: { title?: string; playlistId?: string | null; thumb?: string | null; publishedAt?: string | null } = {}
): Promise<ChapterJob> {
  const job = (await getJob(videoId)) || {
    uid,
    videoId,
    title: meta.title || "",
    thumb: meta.thumb ?? null,
    playlistId: meta.playlistId ?? null,
    status: "pending" as ChapterJobStatus,
    publishedAt: meta.publishedAt ?? null,
  };
  if (job.uid !== uid) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  return saveJob({ ...job, status: skip ? "skipped" : "pending" });
}

/** Bir işi kuyruktan tamamen siler (job dokümanını kaldırır). */
export async function dismissJob(uid: string, videoId: string): Promise<void> {
  const job = await getJob(videoId);
  if (!job) return;
  if (job.uid !== uid) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  await docCommit([{ type: "delete", path: jobPath(videoId) }]);
  if (job.playlistId) await cacheDel(`yt:chap-gauge:${job.playlistId}`).catch(() => {});
}

/**
 * Çöp işleri toplu temizler: hatalılar ve "Private video" (silinmiş/özel placeholder) kayıtları.
 * Döndürür: silinen iş sayısı.
 */
export async function clearStaleJobs(uid: string): Promise<number> {
  const jobs = await listJobs(uid);
  const targets = jobs.filter(
    (j) => j.status === "error" || String(j.title || "").trim() === "Private video"
  );
  if (!targets.length) return 0;
  await docCommit(targets.map((j) => ({ type: "delete" as const, path: jobPath(j.videoId) })));
  const pls = new Set(targets.map((j) => j.playlistId).filter(Boolean) as string[]);
  await Promise.all([...pls].map((p) => cacheDel(`yt:chap-gauge:${p}`).catch(() => {})));
  return targets.length;
}

/* --------------------------- Tarama (cron) ------------------------------- */

/**
 * Bir tarama turunda işlenecek en çok YENİ video sayısı. Her yeni video bir transkript çekimi +
 * (autoWrite ise) bir videos.update (~50 birim) demek; bu kap kota yakışını tur başına sınırlar.
 */
const MAX_NEW_PER_RUN = 6;

/** Etkin playlist'leri tarar, yeni videolar için bölüm üretir; autoWrite açıksa yazar. */
export async function scanAndProcess(
  uid: string
): Promise<{ scanned: number; created: number; written: number; errors: number }> {
  const cfg = await getChapterConfig(uid);
  if (!cfg.enabled || !cfg.playlists.length) return { scanned: 0, created: 0, written: 0, errors: 0 };
  const { apiKey } = getYoutubeOAuthConfig();
  if (!apiKey) return { scanned: 0, created: 0, written: 0, errors: 0 };
  // Kota bloktaysa (gerçek 403 görülmüş) ya da günlük bütçe dolduysa bu turu hiç başlatma.
  if ((await ytQuotaBlocked()) || (await ytBudgetExceeded(250))) return { scanned: 0, created: 0, written: 0, errors: 0 };

  const existing = new Set((await listJobs(uid)).map((j) => j.videoId));
  let scanned = 0;
  let created = 0;
  let written = 0;
  let errors = 0;
  let processedNew = 0;

  outer: for (const pl of cfg.playlists) {
    let vids: DiscoveredVideo[] = [];
    try {
      vids = await fetchPlaylistVideos(apiKey, pl.id, 50);
    } catch {
      continue;
    }
    for (const v of vids) {
      scanned++;
      if (existing.has(v.id)) continue;
      // Tur başına en çok MAX_NEW_PER_RUN yeni video işle; kalanlar sonraki cron turunda.
      // Kota patlamasını böler (ilk açılışta 50 videoyu tek seferde üretip yazmaz).
      if (processedNew >= MAX_NEW_PER_RUN) break outer;
      // Tur ortasında kota dolduysa (ör. bir video ASR değil caption çekip tükettiyse) dur.
      if (await ytQuotaBlocked()) break outer;
      existing.add(v.id);
      if (await getJob(v.id)) continue; // tarama sürerken elle işlenmiş olabilir
      processedNew++;
      try {
        const job = await generateJob(uid, v.id, {
          title: v.title,
          playlistId: pl.id,
          thumb: v.thumb,
          publishedAt: v.publishedAt,
        }, { writeAfter: "config" });
        if (job.status === "queued") {
          if (job.error === YT_QUOTA_WAIT) break outer; // kalanlar sonraki turda
        } else if (job.status === "generated") {
          created++;
          // Otomatik yazma: bölüm / başlık / açıklama anahtarlarından biri açıksa config'e göre yaz.
          if (cfg.autoWrite || cfg.autoWriteTitle || cfg.autoWriteDesc) {
            try {
              const w = await writeOrQueue(uid, v.id, "config", true);
              if (!w.queued) written++;
            } catch {
              errors++;
            }
          }
        } else {
          errors++;
        }
      } catch (e: any) {
        // Hazır değil/private/silinmiş video → iş kaydı yok, hata sayma, sessizce atla.
        const sm = String(e?.statusMessage || e?.data?.code || "");
        if (sm.startsWith("video_")) continue;
        errors++;
      }
    }
  }

  await setChapterConfig(uid, { lastScanAt: new Date().toISOString() });
  return { scanned, created, written, errors };
}

/* ------------------------------- Kuyruk özeti ---------------------------- */

export type ChapterQueueItem = {
  uid: string;
  videoId: string;
  title: string;
  thumb?: string | null;
  status: ChapterJobStatus;
  playlistId?: string | null;
  error?: string | null;
  chapterCount?: number;
  publishedAt?: string | null;
  generatedAt?: string | null;
  updatedAt?: string | null;
};
export type ChapterQueueOverview = {
  counts: Record<ChapterJobStatus, number>;
  pending: number; // terminal olmayan toplam (queued+pending+generated+error)
  active: ChapterQueueItem[]; // terminal olmayan işler, en yeni önce (limit uygulanmış)
  truncated: boolean; // active, pending'den kısa mı (limit aşıldı mı)
};

/** Terminal olmayan durumlar = "kuyrukta bekleyen iş" (atla/yazıldı hariç). */
const ACTIVE_STATUSES: ChapterJobStatus[] = ["queued", "pending", "generated", "error"];

/**
 * Tüm kullanıcıların bölüm işlerini durumlara göre özetler ve bekleyen (terminal olmayan) işleri listeler.
 * Admin "Dış Servisler" paneli ve sahip kuyruk görünümü için. Yalnızca DB okur (YouTube kotası harcamaz).
 */
export async function queueOverview(limit = 100): Promise<ChapterQueueOverview> {
  const rows = await docList("yt_chapter_jobs");
  const counts: Record<ChapterJobStatus, number> = {
    pending: 0,
    queued: 0,
    generated: 0,
    written: 0,
    skipped: 0,
    error: 0,
  };
  const active: ChapterQueueItem[] = [];
  for (const r of rows) {
    const j = r.data as ChapterJob;
    const st = j.status;
    if (st && st in counts) counts[st]++;
    if (ACTIVE_STATUSES.includes(st)) {
      active.push({
        uid: String(j.uid || r.id),
        videoId: j.videoId,
        title: j.title || "",
        thumb: j.thumb ?? null,
        status: st,
        playlistId: j.playlistId ?? null,
        error: j.error ?? null,
        chapterCount: j.chapterCount ?? 0,
        publishedAt: j.publishedAt ?? null,
        generatedAt: j.generatedAt ?? null,
        updatedAt: (j as { updatedAt?: string }).updatedAt ?? null,
      });
    }
  }
  // En yeni önce (generatedAt yoksa updatedAt'e düş)
  active.sort((a, b) =>
    String(b.generatedAt || b.updatedAt || "").localeCompare(String(a.generatedAt || a.updatedAt || ""))
  );
  const pending = active.length;
  return { counts, pending, active: active.slice(0, limit), truncated: pending > limit };
}

/** Bölüm otomasyonunu açmış (ve playlist seçmiş) tüm kullanıcılar. */
export async function listEnabledChapterUsers(): Promise<string[]> {
  const rows = await docList("yt_chapter_config");
  return rows
    .filter((r) => r.data?.enabled && Array.isArray(r.data?.playlists) && r.data.playlists.length)
    .map((r) => String(r.data?.uid || r.id));
}

/** Cron girişi: etkin tüm kullanıcıları tarar. */
export async function runChapterCron(): Promise<{
  users: number;
  created: number;
  written: number;
  errors: number;
}> {
  const uids = await listEnabledChapterUsers();
  let created = 0;
  let written = 0;
  let errors = 0;
  for (const uid of uids) {
    try {
      const r = await scanAndProcess(uid);
      created += r.created;
      written += r.written;
      errors += r.errors;
    } catch {
      errors++;
    }
  }
  return { users: uids.length, created, written, errors };
}

/** Kuyruk sırası: önce giren önce işlenir. */
const queueOrder = (a: ChapterJob, b: ChapterJob) =>
  String(a.queuedAt || a.generatedAt || "").localeCompare(String(b.queuedAt || b.generatedAt || ""));

const MAX_QUEUE_TRIES = 5;

/**
 * Bekleyen işleri arka planda, giriş sırasına göre işler. Üç adım:
 *  1) Kota yüzünden yazılamamış hazır bölümler (video başına ~51 birim)
 *  2) Kota bekleyen üretimler (altyazıdan, hızlı)
 *  3) Altyazısı olmayanlar (ASR: ağır, tur başına az iş)
 * YouTube kotası doluysa tur hiçbir şeye dokunmadan biter; işler sırasını korur.
 */
export async function processChapterQueue(
  maxAsr = 2,
  maxCaption = MAX_NEW_PER_RUN,
  maxWrites = 20
): Promise<{ processed: number; created: number; written: number; errors: number }> {
  const out = { processed: 0, created: 0, written: 0, errors: 0 };
  if (await ytQuotaBlocked()) return out;

  const cfgs = new Map<string, ChapterConfig>();
  const cfgOf = async (uid: string) => {
    if (!cfgs.has(uid)) cfgs.set(uid, await getChapterConfig(uid));
    return cfgs.get(uid)!;
  };
  const load = async (pick: (j: ChapterJob) => boolean) =>
    (await docList("yt_chapter_jobs"))
      .map((r) => r.data as ChapterJob)
      .filter((j) => !!j?.uid && !!j.videoId && pick(j))
      .sort(queueOrder);
  // Taramadan gelen işler otomasyon kapatılınca bekler; elle başlatılanlar her durumda işlenir.
  const allowed = async (mode: WriteAfter | null | undefined, uid: string) =>
    (!!mode && mode !== "config") || (await cfgOf(uid)).enabled;

  /** false = kota doldu, turu bitir. */
  const write = async (uid: string, videoId: string, mode: PendingWrite): Promise<boolean> => {
    try {
      const r = await writeOrQueue(uid, videoId, mode, true);
      if (r.queued) return false;
      if (r.job.status === "written") out.written++;
    } catch (e: any) {
      console.error("[yt-queue] yazma hata", { videoId, msg: String(e?.message || e).slice(0, 160) });
      out.errors++;
      // Kota dışı hata: sonsuz denemesin, iş "onay bekliyor"da kalsın.
      const job = await getJob(videoId);
      if (job?.pendingWrite) await saveJob({ ...job, pendingWrite: null });
    }
    return true;
  };

  for (const job of (await load((j) => j.status === "generated" && !!j.pendingWrite)).slice(0, maxWrites)) {
    if (!(await allowed(job.pendingWrite, job.uid))) continue;
    if (!(await write(job.uid, job.videoId, job.pendingWrite!))) return out;
  }

  const runLane = async (asr: boolean, max: number) => {
    let n = 0;
    for (const listed of await load(
      (j) => j.status === "queued" && !!j.noCaptions === asr && !(Date.parse(j.nextCheckAt || "") > Date.now())
    )) {
      if (n >= max) break;
      const job = await getJob(listed.videoId); // tur sürerken kaldırılmış/atlanmış olabilir
      if (!job || job.status !== "queued" || !(await allowed(job.writeAfter, job.uid))) continue;
      n++;
      out.processed++;
      try {
        const r = await generateJob(
          job.uid,
          job.videoId,
          { title: job.title, playlistId: job.playlistId, thumb: job.thumb, publishedAt: job.publishedAt },
          { allowAsr: asr, noCaptions: job.noCaptions, writeAfter: job.writeAfter }
        );
        if (r.status === "queued") {
          if (r.error && r.error !== CAPTION_WAIT) break; // YouTube ya da ses çözümleme kotası dolu: sıradakiler de geçemez
        } else if (r.status === "generated") {
          out.created++;
          const mode = job.writeAfter;
          if (mode && mode !== "none" && !(await write(job.uid, job.videoId, mode))) break;
        } else {
          out.errors++;
        }
      } catch (e: any) {
        const code = String(e?.statusMessage || "");
        if (code === "video_mesgul") continue; // başka bir iş zaten ilgileniyor, sırası bozulmasın
        console.error("[yt-queue] is hata", { videoId: job.videoId, msg: String(e?.message || e).slice(0, 160) });
        out.errors++;
        // Kalıcı sorunlu iş kuyruğun başını tıkamasın: ya hataya düşer ya sona geçer.
        const waiting = code === "video_isleniyor" || code === "youtube_relink" || code === "asr_quota_exceeded";
        const tries = (job.tries || 0) + (waiting ? 0 : 1);
        const dead = code === "video_yok" || code === "video_private" || tries >= MAX_QUEUE_TRIES;
        await saveJob(
          dead
            ? { ...job, status: "error", error: code || "uretilemedi", progress: null }
            : { ...job, tries, progress: null, queuedAt: new Date().toISOString() }
        );
      }
    }
  };
  await runLane(false, maxCaption);
  if (asrEnabled() && !(await ytQuotaBlocked())) await runLane(true, maxAsr);
  return out;
}
