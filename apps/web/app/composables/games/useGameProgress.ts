/**
 * Listedeki oyunlar için "ortalama süreye göre oynama oranı" ve tamamlanma durumu.
 *
 * Platform verisi (Steam, PlayStation, Xbox, Epic, Nintendo) panelin zaten kullandığı uçlardan alınır (sharedFetch ile
 * tekrar istek atılmaz); ortalama süreler ve eşleştirme sunucuda (/api/games/progress, IGDB önbellekli).
 * Aynı oyun birden fazla platformda oynandıysa süreler toplanmaz: en çok oynanan platform esas alınır
 * (ilerleme platformlar arasında taşınmaz).
 */
import { evaluateCompletion, normName, type CompletionResult, type GameKind, type TtbTimes } from "~/utils/games/completion";
import { sharedFetch } from "~/utils/common/sharedFetch";
import { listItemKey } from "~/utils/games/autoListId";
import store from "~/store/store";

export type GameProgress = {
  id: number;
  ttb: TtbTimes | null;
  kind: GameKind;
  /** Esas alınan platform ve oynama süresi (dakika; null: bilinmiyor) */
  platform: Platform | null;
  minutes: number | null;
  ach: { got: number; total: number } | null;
  /** Oyunun bulunduğu bütün platformlar, en çok oynanan önce */
  sources: readonly ProgressSource[];
  /** Platformların bildirdiği en son oynama zamanı (ms; null: bilinmiyor) */
  lastPlayedAt: number | null;
  result: CompletionResult;
  /** Bitiş başarımı. Boşsa sorulmadı ya da şu an okunamadı */
  finale?: FinaleState;
  /** Kayıtta eksikse IGDB'den gelen kapak, çıkış tarihi ve türler */
  card: GameCardInfo | null;
};

export type FinaleState = { known: boolean; done: boolean; at: number | null; name: string | null };
export type GameCardInfo = { cover: string | null; released: string | null; genres: readonly { name: string; slug?: string }[] };

type Platform = "steam" | "psn" | "xbox" | "epic" | "nintendo" | "ubisoft";
export type ProgressSource = { platform: Platform; name?: string; minutes: number | null; appId?: number; ach?: { got: number; total: number } | null; last?: number | null };
type Row = { key: string; id: number; facts: { ttb: TtbTimes | null; kind: GameKind } | null; sources: ProgressSource[]; card?: GameCardInfo };

/** PSN süre biçimi: PT12H34M56S / P1DT2H */
function isoMinutes(raw: unknown): number | null {
  const m = String(raw || "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!m) return null;
  return Number(m[1] || 0) * 1440 + Number(m[2] || 0) * 60 + Number(m[3] || 0) + Math.round(Number(m[4] || 0) / 60);
}
/** ISO tarih → ms (geçersizse null) */
const ms = (raw: unknown) => {
  const t = Date.parse(String(raw || ""));
  return Number.isFinite(t) ? t : null;
};
/** Yavaş ya da yanıt vermeyen bir platform tüm ilerlemeyi bekletmesin: süre dolunca boş döner */
function within<T>(p: Promise<T>, ms: number, fallback: T, tag: string, timings: Record<string, number | string>): Promise<T> {
  const t0 = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      timings[tag] = `zaman aşımı (${ms} ms)`;
      resolve(fallback);
    }, ms);
  });
  const done = p.then(
    (v) => {
      timings[tag] ??= Date.now() - t0;
      return v;
    },
    () => {
      timings[tag] ??= "hata";
      return fallback;
    }
  );
  return Promise.race([done, late]).finally(() => clearTimeout(timer));
}
const PLATFORM_MS = 15_000;

/** Steam'den eklenen oyunlarda yalnızca yatay görsel olur; yıl ve tür yazılmaz */
export const lacksPoster = (i: any) => !i?.cover_image || /steamstatic|steamcdn/i.test(String(i.cover_image));
const isBare = (i: any) => lacksPoster(i) || !(i?.released || i?.releaseDate) || !i?.genres?.length;

const trophyCount = (t: unknown) =>
  t && typeof t === "object" ? Object.values(t as Record<string, unknown>).reduce<number>((s, v) => s + (Number(v) || 0), 0) : 0;

/** Listedeki oyunun anahtarı: IGDB kimliği ya da Steam'den eklenmişse steam_<appId> */
export const progressKey = listItemKey;

export function useGameProgress() {
  const { $auth } = useNuxtApp() as any;
  const { waitForAuth } = useAuthReady();
  const _store = store();
  const psn = usePsnAuth();
  const xbox = useXboxAuth();
  const epicImp = usePlatformImport("epic");
  const nintendoImp = usePlatformImport("nintendo");
  const ubisoftImp = usePlatformImport("ubisoft");

  const byId = ref<Record<string, GameProgress>>({});
  const loading = ref(false);
  /** Üst üste çağrılırsa yalnızca en son yükleme sonucu yazar */
  let seq = 0;

  async function steamRows(steamId: string) {
    if (!/^\d{17}$/.test(steamId)) return [] as { appId: number; min: number }[];
    const r = await sharedFetch<{ data?: { games?: { appId: number; playtimeForeverMin?: number; lastPlayed?: number }[] } }>(
      "/api/steam/owned-games",
      { query: { steamId } }
    ).catch(() => null);
    return (r?.data?.games || [])
      .filter((g) => (g.playtimeForeverMin || 0) > 0)
      .sort((a, b) => (b.playtimeForeverMin || 0) - (a.playtimeForeverMin || 0))
      .slice(0, 400)
      .map((g) => ({
        appId: Number(g.appId),
        min: Number(g.playtimeForeverMin) || 0,
        last: g.lastPlayed ? Number(g.lastPlayed) * 1000 : null,
      }));
  }

  /** PlayStation: oynama süresi (played) + kupa sayısı (titles), aynı adlı kayıtlar birleşir */
  async function psnRows() {
    if (!psn.linked.value || !psn.accessToken.value) return [];
    const body = psn.authBody();
    const [played, titles] = await Promise.all([
      sharedFetch<{ data?: { titles?: { name?: string; playDuration?: string | null; lastPlayedDateTime?: string | null }[] }; refreshedToken?: any }>(
        "/api/psn/played",
        { method: "POST", body: { ...body, limit: 200 } }
      ).catch(() => null),
      sharedFetch<{ data?: { titles?: { name?: string; earnedTrophies?: unknown; definedTrophies?: unknown }[] }; refreshedToken?: any }>(
        "/api/psn/titles",
        { method: "POST", body: { ...body, limit: 200 } }
      ).catch(() => null),
    ]);
    await psn.persistRefreshed(played?.refreshedToken || titles?.refreshedToken).catch(() => {});
    const rows = new Map<string, { platform: "psn"; name: string; min: number | null; got?: number; total?: number; last?: number | null }>();
    for (const t of played?.data?.titles || []) {
      const k = normName(t.name || "");
      if (k) rows.set(k, { platform: "psn", name: t.name!, min: isoMinutes(t.playDuration), last: ms(t.lastPlayedDateTime) });
    }
    for (const t of titles?.data?.titles || []) {
      const k = normName(t.name || "");
      if (!k) continue;
      const total = trophyCount(t.definedTrophies);
      const got = trophyCount(t.earnedTrophies);
      const r = rows.get(k) || { platform: "psn" as const, name: t.name!, min: null };
      rows.set(k, { ...r, got, total });
    }
    return [...rows.values()];
  }

  async function xboxRows() {
    if (!xbox.linked.value) return [];
    const body = xbox.authBody();
    if (!body.accessToken) return [];
    const r = await sharedFetch<{
      titles?: { name?: string; minutesPlayed?: number | null; lastPlayed?: string | null; achievement?: { currentAchievements?: number; totalAchievements?: number } | null }[];
      refreshed?: any;
    }>("/api/xbox/titles", { method: "POST", body: { ...body, maxItems: 100 } }).catch(() => null);
    await xbox.persistRefreshed(r?.refreshed || null).catch(() => {});
    return (r?.titles || [])
      .filter((t) => t.name)
      .map((t) => ({
        platform: "xbox" as const,
        name: t.name!,
        min: t.minutesPlayed == null ? null : Number(t.minutesPlayed),
        got: t.achievement?.currentAchievements,
        total: t.achievement?.totalAchievements,
        last: ms(t.lastPlayed),
      }));
  }

  /** Epic / Nintendo / Ubisoft: masaüstü senkronuyla gelen oyunlar (süre saniye) */
  async function importRows(imp: ReturnType<typeof usePlatformImport>, platform: "epic" | "nintendo" | "ubisoft") {
    await imp.load().catch(() => {});
    return imp.games.value
      .filter((g) => g.title)
      .map((g) => ({
        platform,
        name: g.title,
        min: g.playtimeSeconds == null ? null : Math.round(g.playtimeSeconds / 60),
        got: g.achievements?.unlocked ?? undefined,
        total: g.achievements?.total ?? undefined,
        last: ms(g.lastPlayedDate),
      }));
  }

  /** Steam başarımları yalnızca eşleşen oyunlar için (tek istek, sunucuda önbellekli) */
  async function steamAch(steamId: string, games: [number, number][]) {
    if (!games.length) return {} as Record<string, { unlocked: number; total: number } | null>;
    const r = await $fetch<{ data?: Record<string, { unlocked: number; total: number } | null> }>(
      "/api/steam/achievement-summaries",
      { method: "POST", body: { steamId, games } }
    ).catch(() => null);
    return r?.data || {};
  }

  /** items: listedeki oyunlar (IGDB kimliği + ad). declared: oyuncunun bitirdim dediği oyunlar */
  /** items: listedeki oyun dokümanları (id: IGDB kimliği ya da steam_<appId>, steamAppId, name) */
  /** player: başka bir oyuncu (yönetim); Steam dışı süreleri sunucu kendi kayıtlarından ekler */
  async function load(
    items: any[],
    opts: { declared?: Set<number>; /** Bitiş başarımlarına da bakılsın (kendi listesi) */ finale?: boolean; player?: { uid: string; steamId: string | null } } = {}
  ) {
    const list = items
      .map((i) => {
        const key = progressKey(i);
        const id = /^\d+$/.test(key) ? Number(key) : 0;
        const appId = Number(i?.steamAppId || 0) || Number(key.match(/^steam_(\d+)$/)?.[1] || 0);
        return { key, id, appId, name: String(i?.name || ""), bare: isBare(i) };
      })
      .filter((i) => i.key)
      .slice(0, 60);
    if (!list.length) return;
    const my = ++seq;
    loading.value = true;
    try {
      await waitForAuth();
      const player = opts.player;
      const steamId = String((player ? player.steamId : (_store.user as any)?.steamId) || "").trim();
      const timings: Record<string, number | string> = {};
      const t0 = Date.now();
      const [steam, psnList, xboxList, epicList, nintendoList, ubisoftList] = await Promise.all([
        within(steamRows(steamId), PLATFORM_MS, [], "steam", timings),
        player ? [] : within(psnRows(), PLATFORM_MS, [], "psn", timings),
        player ? [] : within(xboxRows(), PLATFORM_MS, [], "xbox", timings),
        player ? [] : within(importRows(epicImp, "epic"), PLATFORM_MS, [], "epic", timings),
        player ? [] : within(importRows(nintendoImp, "nintendo"), PLATFORM_MS, [], "nintendo", timings),
        player ? [] : within(importRows(ubisoftImp, "ubisoft"), PLATFORM_MS, [], "ubisoft", timings),
      ]);
      const token = await $auth?.currentUser?.getIdToken?.();
      const res = await $fetch<{ rows: Row[] }>("/api/games/progress", {
        method: "POST",
        headers: { Authorization: `Bearer ${token || ""}` },
        body: {
          items: list,
          steam,
          steamLinked: /^\d{17}$/.test(steamId),
          named: [...psnList, ...xboxList, ...epicList, ...nintendoList, ...ubisoftList],
          player: player?.uid,
        },
        retry: 0,
        timeout: 40_000,
      });
      timings.progress = Date.now() - t0;

      // 1) Süreler hemen gösterilir; 2) Steam başarımları gelince aynı kartlar güncellenir
      if (my !== seq) return;
      byId.value = build(res.rows, {}, opts.declared);
      loading.value = false;

      const steamPairs: [number, number][] = [];
      for (const r of res.rows) for (const s of r.sources) if (s.platform === "steam" && s.appId) steamPairs.push([s.appId, s.minutes || 0]);
      const [ach, finales] = await Promise.all([
        steamPairs.length ? within(steamAch(steamId, steamPairs), 20_000, {}, "steamAch", timings) : {},
        opts.finale && !player ? within(finaleStates(res.rows, list, token), 30_000, {}, "bitiş", timings) : {},
      ]);
      if (my === seq && (Object.keys(ach).length || Object.keys(finales).length)) byId.value = build(res.rows, ach, opts.declared, finales);
      if (import.meta.dev) console.info("[ilerleme] süreler (ms)", JSON.stringify(timings));
    } catch (e) {
      if (import.meta.dev) console.warn("[ilerleme] yüklenemedi", e);
      /* ilerleme gösterilemezse liste olduğu gibi kalır */
    } finally {
      if (my === seq) loading.value = false;
    }
  }

  /** Oyunun bitiş başarımı alınmış mı (sunucu platform oturumlarıyla kendisi bakar) */
  async function finaleStates(rows: Row[], list: { key: string; name: string }[], token?: string) {
    const names = new Map(list.map((i) => [i.key, i.name]));
    const items = rows
      .map((r) => {
        const of = (p: Platform) => r.sources.find((s) => s.platform === p);
        return {
          key: r.key,
          name: names.get(r.key) || "",
          steam: of("steam")?.appId,
          psn: of("psn")?.name,
          xbox: of("xbox")?.name,
          min: r.sources.reduce((m, s) => m + (s.minutes || 0), 0),
          last: Math.max(0, ...r.sources.map((s) => s.last || 0)),
        };
      })
      .filter((i) => i.min > 0)
      .sort((a, b) => b.last - a.last);
    if (!items.length) return {} as Record<string, FinaleState>;
    const r = await $fetch<{ states: Record<string, FinaleState> }>("/api/games/finale", {
      method: "POST",
      headers: { Authorization: `Bearer ${token || ""}` },
      body: { items },
      retry: 0,
    });
    return r.states;
  }

  function build(
    rows: Row[],
    ach: Record<string, { unlocked: number; total: number } | null>,
    declared?: Set<number>,
    finales: Record<string, FinaleState> = {}
  ): Record<string, GameProgress> {
      const next: Record<string, GameProgress> = {};
      for (const r of rows) {
        const sources = r.sources.map((s) => {
          if (s.platform !== "steam" || !s.appId) return s;
          const a = ach[String(s.appId)];
          return { ...s, ach: a && a.total > 0 ? { got: a.unlocked, total: a.total } : null };
        });
        // En çok oynanan platform esas; süresi bilinmeyenler en sona
        const ranked = [...sources].sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1));
        const main = ranked[0] || null;
        const ttb = r.facts?.ttb || null;
        const kind = r.facts?.kind || "unknown";
        next[r.key] = {
          id: r.id,
          card: r.card || null,
          ttb,
          kind,
          platform: main?.platform || null,
          minutes: main ? main.minutes : null,
          ach: main?.ach || null,
          sources: ranked,
          lastPlayedAt: sources.reduce<number | null>((m, s) => (s.last && (!m || s.last > m) ? s.last : m), null),
          result: evaluateCompletion({
            minutes: main ? main.minutes : null,
            ttb,
            kind,
            ach: main?.ach || null,
            declared: declared?.has(r.id),
            finaleVerified: finales[r.key]?.done,
          }),
          finale: finales[r.key],
        };
      }
      return next;
  }

  return { byId: readonly(byId), loading: readonly(loading), load };
}
