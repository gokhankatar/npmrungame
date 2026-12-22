/**
 * TMDB (themoviedb.org) istemcisi. Yalnızca katalog doldurucu (cron) çağırır; ziyaretçi isteği TMDB'ye gitmez.
 * Anahtar: TMDB_API_TOKEN (v4 "API Read Access Token", Bearer) ya da TMDB_API_KEY (v3).
 * Kurallar: veri en fazla 6 ay saklanır (mediaCatalog 5 ayda yeniler), sayfada TMDB ve JustWatch kaynağı gösterilir.
 */
const BASE = "https://api.themoviedb.org/3";
/** Aynı anda en fazla bu kadar istek, aralarında en az bu kadar süre */
const PARALLEL = 4;
const GAP_MS = 60;

export const tmdbConfigured = () => !!(process.env.TMDB_API_TOKEN || process.env.TMDB_API_KEY);

let active = 0;
let last = 0;
const waiters: (() => void)[] = [];
async function slot() {
  if (active >= PARALLEL) await new Promise<void>((r) => waiters.push(r));
  active++;
  const wait = last + GAP_MS - Date.now();
  last = Math.max(Date.now(), last + GAP_MS);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}
function release() {
  active--;
  waiters.shift()?.();
}

export class TmdbError extends Error {
  constructor(readonly status: number, msg: string) {
    super(msg);
  }
}

export async function tmdb<T = any>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
  const token = String(process.env.TMDB_API_TOKEN || "").trim();
  const key = String(process.env.TMDB_API_KEY || "").trim();
  if (!token && !key) throw new TmdbError(503, "tmdb_not_configured");
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") u.searchParams.set(k, String(v));
  if (!token) u.searchParams.set("api_key", key);
  for (let attempt = 0; ; attempt++) {
    await slot();
    let r: Response;
    try {
      r = await fetch(u, { headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(12_000) });
    } catch (e) {
      release();
      if (attempt < 2) continue;
      throw new TmdbError(502, `tmdb_network: ${(e as Error)?.message || e}`);
    }
    release();
    if (r.status === 429 && attempt < 3) {
      const s = Math.min(10, Number(r.headers.get("retry-after")) || 2);
      await new Promise((res) => setTimeout(res, s * 1000));
      continue;
    }
    if (r.status >= 500 && attempt < 2) continue;
    if (!r.ok) throw new TmdbError(r.status, `tmdb_${r.status}`);
    return (await r.json()) as T;
  }
}
