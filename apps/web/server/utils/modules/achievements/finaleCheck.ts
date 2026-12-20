/** Oyuncu bu oyunların bitiş başarımını almış mı? Platform oturumları sunucudaki kayıttan okunur. */
import { normName } from "~/utils/games/completion";
import { cacheGet, cacheSet } from "../../infra/cache";
import { bootstrapPsnTokens, psnTokenPatch } from "../discover/discoverAchievementCron";
import { type FinaleState, listFinale, NO_FINALE, psnEarned, steamFinale, xboxEarned } from "./finaleAchievement";
import { fsGet } from "../../infra/firestoreAdmin";
import { saveTokens } from "../play-fit/playFitLibrary";
import { fetchPsnTitles, fetchPsnTitleTrophies, type PsnStoredTokens } from "../../integrations/psn/psnApi";
import { fetchXboxAchievements, fetchXboxTitleHistory, xboxSessionFromMsa } from "../../integrations/xbox/xboxApi";

/** psn / xbox: oyunun platformdaki adı. min: oynama süresi (önbellek anahtarı: oynanmadıysa başarım da değişmemiştir) */
export type FinaleWant = { key: string; name: string; steam?: number; psn?: string; xbox?: string; min?: number };

/** Tek istekte yapay zekâya sorulacak yeni oyun; kalanlar sonraki istekte */
const ASK_MAX = 3;
const CONCURRENCY = 4;
const DONE_TTL = 30 * 24 * 3600;
const OPEN_TTL = 30 * 60;

/** Yanıtta olmayan anahtar: şu an okunamadı (karar verilmemeli) */
export async function finaleStates(uid: string, wants: FinaleWant[]): Promise<Record<string, FinaleState>> {
  const out: Record<string, FinaleState> = {};
  const cacheKey = (w: FinaleWant) => `finale:me:v3:${uid}:${w.key}:${w.min ?? ""}`;
  const todo: FinaleWant[] = [];
  await Promise.all(
    wants.map(async (w) => {
      const hit = await cacheGet<FinaleState>(cacheKey(w)).catch(() => null);
      if (hit) out[w.key] = hit;
      else todo.push(w);
    })
  );
  if (!todo.length) return out;

  const d = (await fsGet(`registered_users/${uid}`)) || {};
  const steamId = /^\d{17}$/.test(String(d.steamId || "").trim()) ? String(d.steamId).trim() : "";
  const patch: Record<string, unknown> = {};
  let asked = 0;

  const psn = await (async () => {
    if (!todo.some((w) => w.psn) || !(d.psnAccessToken || d.psnRefreshToken)) return null;
    const boot = await bootstrapPsnTokens(String(d.psnAccessToken || "").trim(), String(d.psnRefreshToken || "").trim() || null, d.psnTokenExpiresAt != null ? Number(d.psnTokenExpiresAt) : null);
    if (!boot) return null;
    let tokens: PsnStoredTokens = boot.tokens;
    if (boot.bootstrapped) psnTokenPatch(tokens, patch);
    const adopt = (r: Partial<PsnStoredTokens> | null | undefined) => {
      if (!r) return;
      tokens = { ...tokens, ...r };
      psnTokenPatch(r, patch);
    };
    const res = await fetchPsnTitles(tokens, { limit: 400 });
    adopt(res.refreshed);
    return async (name: string) => {
      // PS4 ve PS5 sürümü ayrı kayıttır: birinde bittiyse oyun bitmiştir
      const same = (res.data?.titles || []).filter((t) => t.npCommunicationId && normName(String(t.name || "")) === normName(name)).slice(0, 2);
      const states: (FinaleState | null)[] = [];
      for (const t of same) {
        const tro = await fetchPsnTitleTrophies(tokens, String(t.npCommunicationId), t.npServiceName || null);
        adopt(tro.refreshed);
        states.push(await count((o) => listFinale(`psn:${t.npCommunicationId}`, name, psnEarned(tro.data?.trophies || []), o)));
      }
      return states;
    };
  })().catch(() => undefined);

  const xbox = await (async () => {
    if (!todo.some((w) => w.xbox) || !(d.xboxAccessToken || d.xboxRefreshToken)) return null;
    const b = await xboxSessionFromMsa({
      accessToken: String(d.xboxAccessToken || "").trim(),
      refreshToken: String(d.xboxRefreshToken || "").trim() || null,
      expiresAt: d.xboxTokenExpiresAt != null ? Number(d.xboxTokenExpiresAt) : null,
    });
    if (b.refreshed) {
      patch.xboxAccessToken = b.refreshed.accessToken;
      if (b.refreshed.refreshToken != null) patch.xboxRefreshToken = b.refreshed.refreshToken;
      patch.xboxTokenExpiresAt = b.refreshed.expiresAt;
    }
    const titles = await fetchXboxTitleHistory(b.session, 200);
    return async (name: string) => {
      const t = titles.find((x) => x.titleId && normName(x.name) === normName(name));
      if (!t) return [];
      const rows = xboxEarned(await fetchXboxAchievements(b.session, String(t.titleId)));
      return [await count((o) => listFinale(`xbox:${t.titleId}`, name, rows, o))];
    };
  })().catch(() => undefined);

  /** Saklı sonuç varsa yapay zekâ hakkı harcanmaz */
  async function count(fn: (o: { ask?: boolean; timeout?: number }) => Promise<FinaleState | null>) {
    const known = await fn({ ask: false });
    if (known || asked >= ASK_MAX) return known;
    asked++;
    return fn({ timeout: 15_000 });
  }

  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, todo.length) }, async () => {
      while (i < todo.length) {
        const w = todo[i++]!;
        try {
          const states: (FinaleState | null)[] = [];
          if (w.steam && steamId) states.push(await count((o) => steamFinale(steamId, w.steam!, w.name, o)));
          if (w.psn && psn !== null) states.push(...(psn ? await psn(w.psn) : [null]));
          if (w.xbox && xbox !== null) states.push(...(xbox ? await xbox(w.xbox) : [null]));
          const state = mergeFinale(states);
          if (!state) continue;
          out[w.key] = state;
          await cacheSet(cacheKey(w), state, state.done ? DONE_TTL : OPEN_TTL).catch(() => {});
        } catch (e: any) {
          console.warn("[finale] okunamadı", w.key, String(e?.statusCode || e?.message || e).slice(0, 80));
        }
      }
    })
  );
  // Yenilenen oturum hemen kaydedilir: yenileme eskisini geçersiz kılabiliyor
  await saveTokens(uid, patch).catch(() => {});
  return out;
}

/** Herhangi bir platformda alındıysa bitmiştir; biri okunamadıysa ve alınmış görünmüyorsa karar yok (null) */
export function mergeFinale(states: (FinaleState | null)[]): FinaleState | null {
  const done = states.filter((s): s is FinaleState => !!s?.done).sort((a, b) => (a.at || Infinity) - (b.at || Infinity))[0];
  if (done) return done;
  if (states.some((s) => !s)) return null;
  return states.find((s) => s!.known) || NO_FINALE;
}
