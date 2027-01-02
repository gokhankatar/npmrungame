/**
 * Oyuncunun bir oyunda ALDIĞI başarımlar (tarihleriyle), platformun kendi sayfasının kullandığı uçlardan.
 * null: bu platformdan başarım listesi okunamadı ya da oyunun başarımı yok.
 */
import { normName } from "~/utils/games/completion";
import { sharedFetch } from "~/utils/common/sharedFetch";
import type { ProgressSource } from "~/composables/games/useGameProgress";
import store from "~/store/store";

export type EarnedAchievement = {
  id: string;
  name: string;
  desc: string;
  icon: string | null;
  /** Aldığı an (ms) */
  at: number | null;
  /** Oyuncuların yüzde kaçı almış */
  rate: number | null;
  /** PlayStation kupa türü */
  tier: string | null;
};
/** href: platformdaki oyun sayfası (alınmayanlar da orada) */
export type EarnedList = { got: number; total: number; items: EarnedAchievement[]; href: string | null };

const when = (raw: unknown) => Date.parse(String(raw || "")) || null;
const pct = (raw: unknown) => {
  const n = parseFloat(String(raw ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const query = (q: Record<string, string | null | undefined>) => {
  const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])).toString();
  return s ? `?${s}` : "";
};
const newestFirst = (items: EarnedAchievement[]) => items.sort((a, b) => (b.at || 0) - (a.at || 0));

export function useEarnedAchievements() {
  const _store = store();
  const psn = usePsnAuth();
  const xbox = useXboxAuth();
  const imports = { epic: usePlatformImport("epic"), nintendo: usePlatformImport("nintendo"), ubisoft: usePlatformImport("ubisoft") };

  async function steam(appId: number): Promise<EarnedList | null> {
    const steamId = String((_store.user as any)?.steamId || "").trim();
    if (!/^\d{17}$/.test(steamId)) return null;
    const href = `/dashboard/platforms/steam/games/${appId}`;
    const [r, world] = await Promise.all([
      sharedFetch<{ data?: { unlocked: number; total: number; achievements: any[] } | null }>("/api/steam/player-achievements", { query: { steamId, appId } }),
      sharedFetch<{ data?: { achievements: { name: string; percent: number }[] } | null }>("/api/steam/global-achievements", { query: { appId } }).catch(() => null),
    ]);
    const rate = new Map((world?.data?.achievements || []).map((a) => [a.name, a.percent]));
    if (!r.data?.total) return { got: 0, total: 0, items: [], href };
    const items = r.data.achievements
      .filter((a) => a.achieved)
      .map((a) => ({ id: a.apiName, name: a.displayName, desc: a.description, icon: a.icon || null, at: a.unlockTime ? a.unlockTime * 1000 : null, rate: rate.get(a.apiName) ?? null, tier: null }));
    return { got: r.data.unlocked, total: r.data.total, items: newestFirst(items), href };
  }

  async function playstation(name: string): Promise<EarnedList | null> {
    if (!psn.linked.value || !psn.accessToken.value) return null;
    const titles = await sharedFetch<{ data?: { titles?: any[] }; refreshedToken?: any }>("/api/psn/titles", { method: "POST", body: { ...psn.authBody(), limit: 200 } });
    await psn.persistRefreshed(titles.refreshedToken).catch(() => {});
    // PS4 ve PS5 sürümü ayrı kayıttır: en çok kupa alınanı gösterilir
    const same = (titles.data?.titles || []).filter((t) => t.npCommunicationId && normName(t.name || "") === normName(name)).slice(0, 2);
    let best: EarnedList | null = null;
    for (const t of same) {
      const r = await sharedFetch<{ data?: { trophies?: any[] }; refreshedToken?: any }>("/api/psn/title-trophies", {
        method: "POST",
        body: { ...psn.authBody(), npCommunicationId: t.npCommunicationId, npServiceName: t.npServiceName || null },
      });
      await psn.persistRefreshed(r.refreshedToken).catch(() => {});
      const all = r.data?.trophies || [];
      const items = all
        .filter((x) => x.earned)
        .map((x) => ({
          id: String(x.trophyId),
          name: String(x.trophyName || ""),
          desc: String(x.trophyDetail || ""),
          icon: x.trophyIconUrl || null,
          at: when(x.earnedDateTime),
          rate: pct(x.trophyEarnedRate),
          tier: String(x.trophyType || "") || null,
        }));
      if (best && best.got >= items.length) continue;
      best = {
        got: items.length,
        total: all.length,
        items: newestFirst(items),
        href: `/dashboard/platforms/playstation/games/${encodeURIComponent(t.npCommunicationId)}${query({ name: t.name, service: t.npServiceName, platform: t.platform })}`,
      };
    }
    return best;
  }

  async function xboxLive(name: string): Promise<EarnedList | null> {
    if (!xbox.linked.value || !xbox.authBody().accessToken) return null;
    const titles = await sharedFetch<{ titles?: any[]; refreshed?: any }>("/api/xbox/titles", { method: "POST", body: { ...xbox.authBody(), maxItems: 100 } });
    await xbox.persistRefreshed(titles.refreshed || null).catch(() => {});
    const t = (titles.titles || []).find((x) => x.titleId && normName(x.name || "") === normName(name));
    if (!t) return null;
    const r = await sharedFetch<{ unlocked?: number; total?: number; achievements?: any[]; refreshed?: any }>("/api/xbox/achievements", {
      method: "POST",
      body: { ...xbox.authBody(), titleId: String(t.titleId) },
    });
    await xbox.persistRefreshed(r.refreshed || null).catch(() => {});
    const items = (r.achievements || [])
      .filter((a) => a.unlocked)
      .map((a) => ({ id: String(a.id), name: a.name, desc: a.description || a.lockedDescription || "", icon: a.iconUrl || null, at: when(a.unlockedAt), rate: pct(a.rarityPercent), tier: null }));
    return {
      got: Number(r.unlocked || 0),
      total: Number(r.total || 0),
      items: newestFirst(items),
      href: `/dashboard/platforms/xbox/games/${encodeURIComponent(t.titleId)}${query({ name: t.name })}`,
    };
  }

  async function imported(platform: keyof typeof imports, name: string): Promise<EarnedList | null> {
    const imp = imports[platform];
    await imp.load();
    const g = imp.games.value.find((x) => normName(x.title) === normName(name));
    if (!g) return null;
    const items = (g.achievements?.items || [])
      .filter((a) => a.unlocked)
      .map((a) => ({ id: a.id, name: a.name || a.id, desc: a.description || "", icon: a.iconUrl || null, at: when(a.unlockedAt), rate: a.rarityPercent, tier: null }));
    return {
      got: g.achievements?.unlocked || 0,
      total: g.achievements?.total || 0,
      items: newestFirst(items),
      href: `/dashboard/platforms/${platform}/games/${encodeURIComponent(g.id)}`,
    };
  }

  /** Hangi platformlar bağlı */
  async function linkedPlatforms(): Promise<Record<ProgressSource["platform"], boolean>> {
    await Promise.all(Object.values(imports).map((i) => i.load().catch(() => {})));
    const has = (p: keyof typeof imports) => imports[p].games.value.length > 0;
    return {
      steam: /^\d{17}$/.test(String((_store.user as any)?.steamId || "").trim()),
      psn: psn.linked.value,
      xbox: xbox.linked.value,
      epic: has("epic"),
      nintendo: has("nintendo"),
      ubisoft: has("ubisoft"),
    };
  }

  /** Okunamazsa hata fırlatır */
  async function earned(s: ProgressSource): Promise<EarnedList | null> {
    if (s.platform === "steam") return s.appId ? steam(s.appId) : null;
    if (!s.name) return null;
    if (s.platform === "psn") return playstation(s.name);
    if (s.platform === "xbox") return xboxLive(s.name);
    return imported(s.platform, s.name);
  }

  return { earned, linkedPlatforms };
}
