/**
 * Sunucudan video transkripti çekme (kendi kanalımız, izinli).
 *
 * Birincil yol: resmî YouTube Data API captions.list + captions.download (sahip + youtube.force-ssl).
 *   - Oyun videolarında altyazı genelde "ASR" (otomatik). captions.download bazı hesaplarda ASR için
 *     403 döndürebilir; o durumda caller fallback'e düşer (bkz. NOT).
 * NOT (transkript fallback): ASR indirilemezse seçenekler — (a) kanal sahibinin altyazıyı YouTube Studio'dan
 *   bir kez indirip yüklemesi, (b) ayrı bir başsız-tarayıcı işçisi. Bu modül yalnızca resmî yolu dener;
 *   başarısızlıkta boş döner, otomasyon "transkript yok" diye atlar ve loglar.
 */
import type { TranscriptSegment } from "./chapters";
import { markYtQuotaBlocked, spendYtUnits } from "./ytUnits";

type CaptionTrack = { id: string; language: string; kind: string; name: string };
export type TranscriptReason = "forbidden" | "quota" | "no_track" | "empty" | null;

/** Videonun altyazı parçalarını listeler (force-ssl erişim jetonu ister). forbidden: izin/scope yok. quota: günlük Data API kotası dolu (geçici; relink gerekmez). */
export async function listCaptions(
  videoId: string,
  accessToken: string
): Promise<{ tracks: CaptionTrack[]; forbidden: boolean; quota: boolean }> {
  try {
    const data = await $fetch<{
      items?: Array<{ id?: string; snippet?: { language?: string; trackKind?: string; name?: string } }>;
    }>("https://www.googleapis.com/youtube/v3/captions", {
      query: { part: "snippet", videoId },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 12_000,
    });
    const tracks = (data.items || [])
      .filter((i) => i.id)
      .map((i) => ({
        id: String(i.id),
        language: String(i.snippet?.language || ""),
        kind: String(i.snippet?.trackKind || "standard"),
        name: String(i.snippet?.name || ""),
      }));
    await spendYtUnits(50); // captions.list
    return { tracks, forbidden: false, quota: false };
  } catch (e: any) {
    const status = Number(e?.status || e?.statusCode || e?.response?.status || 0);
    const reason = String(e?.data?.error?.errors?.[0]?.reason || e?.data?.error?.status || "");
    // Kota/hız limiti geçicidir: relink GEREKMEZ, ASR'ye düşülür.
    const quota =
      reason === "quotaExceeded" ||
      reason === "rateLimitExceeded" ||
      reason === "userRateLimitExceeded" ||
      reason === "dailyLimitExceeded";
    if (quota) await markYtQuotaBlocked();
    // 403 (insufficientPermissions, kota değil) → force-ssl yok; 401 → jeton sorunu → relink.
    const forbidden = !quota && (status === 403 || status === 401);
    return { tracks: [], forbidden, quota };
  }
}

/** Tercih edilen parçayı seçer: dil eşleşmesi > standart > asr. */
export function pickTrack(tracks: CaptionTrack[], lang = "tr"): CaptionTrack | null {
  if (!tracks.length) return null;
  const byLang = tracks.filter((t) => t.language.startsWith(lang));
  const pool = byLang.length ? byLang : tracks;
  return pool.find((t) => t.kind !== "asr") || pool[0] || null;
}

/** SRT metnini segmentlere çevirir. */
export function parseSrt(srt: string): TranscriptSegment[] {
  const out: TranscriptSegment[] = [];
  const blocks = srt.replace(/\r/g, "").split(/\n\n+/);
  for (const b of blocks) {
    const m = b.match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->/);
    if (!m) continue;
    const s = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    const text = b
      .split("\n")
      .slice(2)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text) out.push({ s, text });
  }
  return out;
}

/** Bir altyazı parçasını SRT olarak indirip segmentlere çevirir. ASR 403 olabilir → boş. */
export async function downloadCaption(trackId: string, accessToken: string): Promise<TranscriptSegment[]> {
  try {
    const srt = await $fetch<string>(`https://www.googleapis.com/youtube/v3/captions/${encodeURIComponent(trackId)}`, {
      query: { tfmt: "srt" },
      headers: { Authorization: `Bearer ${accessToken}` },
      responseType: "text",
      timeout: 15_000,
    });
    await spendYtUnits(200); // captions.download (en pahalı çağrı)
    return typeof srt === "string" ? parseSrt(srt) : [];
  } catch (e: any) {
    const reason = String(e?.data?.error?.errors?.[0]?.reason || e?.data?.error?.status || "");
    if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") await markYtQuotaBlocked();
    else await spendYtUnits(200); // başarısız istek de kota yer; tam bedeli belirsiz, bütçe için en kötüsü sayılır
    return [];
  }
}

/** Uçtan uca: videonun transkript segmentlerini + neden bilgisini getirir. */
export async function fetchTranscript(
  videoId: string,
  accessToken: string,
  lang = "tr"
): Promise<{ segments: TranscriptSegment[]; reason: TranscriptReason }> {
  const { tracks, forbidden, quota } = await listCaptions(videoId, accessToken);
  if (forbidden) return { segments: [], reason: "forbidden" };
  if (quota) return { segments: [], reason: "quota" };
  const track = pickTrack(tracks, lang);
  if (!track) return { segments: [], reason: "no_track" };
  const segments = await downloadCaption(track.id, accessToken);
  return { segments, reason: segments.length ? null : "empty" };
}
