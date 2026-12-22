/**
 * Film / dizi detay sayfasının ek verisi: oyuncular, yönetmen / yaratıcı, fragman, TMDB önerileri.
 * İlk görüntülemede TMDB'den bir kez alınır, `tmdb_extra/{key}` içinde saklanır (TMDB kuralı: en fazla 6 ay önbellek).
 * Sonraki ziyaretçiler bizden okur.
 */
import type { MediaPerson, WatchKind } from "~/utils/watch/watchFit";
import { docCommit, docGet } from "../../infra/docStore";
import { tmdb, tmdbConfigured } from "../../integrations/tmdb/tmdb";

export type MediaExtra = {
  tagline: string;
  status: string;
  cast: MediaPerson[];
  crew: MediaPerson[];
  trailer: { key: string; name: string; lang: string } | null;
  /** TMDB'nin önerdiği yapımlar (m123 / t456); sayfada yalnızca kataloğumuzda olanlar gösterilir */
  recs: string[];
  at: number;
};

const STALE_MS = 150 * 86_400_000;
const inflight = new Map<string, Promise<MediaExtra | null>>();
const s = (v: unknown, max = 120) => String(v ?? "").trim().slice(0, max);

function pickTrailer(videos: any[]): MediaExtra["trailer"] {
  const yt = (videos || []).filter((v) => v?.site === "YouTube" && /^[\w-]{6,20}$/.test(String(v.key || "")));
  const rank = (v: any) =>
    (v.type === "Trailer" ? 0 : v.type === "Teaser" ? 2 : 4) + (v.iso_639_1 === "tr" ? 0 : v.iso_639_1 === "en" ? 1 : 3) + (v.official ? 0 : 0.5);
  const best = yt.sort((a, b) => rank(a) - rank(b))[0];
  return best ? { key: String(best.key), name: s(best.name), lang: s(best.iso_639_1, 5) } : null;
}

async function fetchExtra(kind: WatchKind, id: number): Promise<MediaExtra> {
  const tv = kind === "series";
  const d = await tmdb(`/${tv ? "tv" : "movie"}/${id}`, {
    language: "tr-TR",
    append_to_response: `${tv ? "aggregate_credits" : "credits"},videos,recommendations`,
    include_video_language: "tr,en,null",
  });
  const credits = tv ? d.aggregate_credits : d.credits;
  const cast: MediaPerson[] = (credits?.cast || []).slice(0, 14).map((c: any) => ({
    name: s(c.name, 80),
    role: s(tv ? c.roles?.[0]?.character : c.character, 80),
    photo: c.profile_path ? String(c.profile_path) : null,
  }));
  const crew: MediaPerson[] = tv
    ? (d.created_by || []).slice(0, 4).map((c: any) => ({ name: s(c.name, 80), role: "creator", photo: c.profile_path ? String(c.profile_path) : null }))
    : (credits?.crew || [])
        .filter((c: any) => c.job === "Director" || c.job === "Screenplay" || c.job === "Writer")
        .slice(0, 5)
        .map((c: any) => ({ name: s(c.name, 80), role: c.job === "Director" ? "director" : "writer", photo: c.profile_path ? String(c.profile_path) : null }));
  const recs = (d.recommendations?.results || [])
    .slice(0, 20)
    .map((r: any) => `${(r.media_type || (tv ? "tv" : "movie")) === "tv" ? "t" : "m"}${Number(r.id)}`)
    .filter((k: string) => /^[mt]\d+$/.test(k));
  return { tagline: s(d.tagline, 200), status: s(d.status, 40), cast, crew, trailer: pickTrailer(d.videos?.results), recs, at: Date.now() };
}

/** Kayıtlı ek veri; yoksa ya da eskidiyse TMDB'den alınıp saklanır (TMDB yoksa eldeki döner) */
export function mediaExtra(key: string, kind: WatchKind, id: number): Promise<MediaExtra | null> {
  let p = inflight.get(key);
  if (!p) {
    p = (async () => {
      const path = `tmdb_extra/${key}`;
      const saved = (await docGet(path).catch(() => null)) as MediaExtra | null;
      if (saved && Date.now() - (saved.at || 0) < STALE_MS) return saved;
      if (!tmdbConfigured()) return saved;
      try {
        const fresh = await fetchExtra(kind, id);
        await docCommit([{ type: "set", path, data: fresh as unknown as Record<string, unknown> }]).catch(() => {});
        return fresh;
      } catch {
        return saved;
      }
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}
