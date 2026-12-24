/** Yönetim sayfasındaki rehber önerileri: üyelerin son zamanlarda oynadıkları + Steam'de çok satan yeni oyunlar */
import type { H3Event } from "h3";
import { cached } from "../../infra/cache";
import { apiFetch } from "../../integrations/api/apiClient";
import { steamHeaderUrl } from "../../integrations/steam/steamApi";
import { cleanName, storeInfo } from "../quiz/quizTargets";

export type GuidePick = { appId: number; name: string; header: string; players?: number };

/** Mağazaya sorulan en fazla aday (Steam sınırı) */
const RECENT_MAX = 20;
const FRESH_MAX = 60;

/** Steam'in en çok satanları (ilk 60); yeni olanlar mağaza bilgisindeki çıkış yılından süzülür. 6 saatte bir yenilenir */
async function steamTopSellers(): Promise<{ appId: number; name: string }[]> {
  const { data } = await cached("guides:steam-top:v1", 6 * 60 * 60, async () => {
    const r = await $fetch<{ results_html?: string }>("https://store.steampowered.com/search/results/", {
      query: { filter: "topsellers", infinite: 1, count: 60, category1: 998, cc: "us", l: "english" },
      timeout: 8_000,
      retry: 0,
    });
    const html = String(r?.results_html || "");
    const ids = [...html.matchAll(/data-ds-appid="(\d+)"/g)].map((m) => Number(m[1]));
    return [...new Set(ids)].filter((id) => id > 0).map((appId) => ({ appId, name: "" }));
  });
  return data;
}

/** Rehbere uygun mu (tek oyunculu, hikâye/aksiyon/RPG; mağaza bilgisi 30 gün saklanır) */
async function keep<T extends { appId: number }>(list: T[], ok: (info: { year: number; reviews: number }) => boolean) {
  const out: (T & { name: string })[] = [];
  for (let i = 0; i < list.length; i += 6) {
    const group = list.slice(i, i + 6);
    const infos = await Promise.all(group.map((g) => storeInfo(g.appId)));
    infos.forEach((info, j) => {
      if (info?.ok && info.name && ok(info)) out.push({ ...group[j]!, name: cleanName(info.name) });
    });
  }
  return out;
}

export async function guideSuggestions(event: H3Event, known: Set<number>) {
  const year = new Date().getFullYear();
  const [recentRaw, featured] = await Promise.all([
    apiFetch<{ appId: number; name: string; players: number }[]>("/admin/guides/recent-games", { event }).catch(() => []),
    steamTopSellers().catch(() => []),
  ]);
  const recent = await keep(recentRaw.filter((g) => !known.has(g.appId)).slice(0, RECENT_MAX), () => true);
  const taken = new Set(recent.map((g) => g.appId));
  const fresh = await keep(
    featured.filter((g) => !known.has(g.appId) && !taken.has(g.appId)).slice(0, FRESH_MAX),
    (i) => i.year >= year - 1 && i.reviews >= 500
  );
  const pick = (g: { appId: number; name: string; players?: number }): GuidePick => ({ appId: g.appId, name: g.name, header: steamHeaderUrl(g.appId), ...(g.players ? { players: g.players } : {}) });
  return { recent: recent.slice(0, 8).map(pick), fresh: fresh.slice(0, 8).map(pick) };
}
