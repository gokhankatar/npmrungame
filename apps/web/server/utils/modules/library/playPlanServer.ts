/**
 * Oynama planı (sunucu): oyuncunun planı, aday oyunları (Şu an oynadıklarım + Radar + adıyla eklediği), oyun başına
 * ortalama süreler ve oynanan süre, bitirme hızı ve tempo profili. Takvim sayfada kurulur (playPlan.ts):
 * sıra / hedef değişince anında güncellensin.
 *
 * Oynanan süre: takip cron'unun son ölçümü (Steam / PSN / Xbox, en fazla 15 dk eski) + masaüstü senkronu (Epic / Nintendo / Ubisoft).
 * Plan: play_plans/{uid} (yalnızca sunucu yazar).
 */
import { apiFetch } from "../../integrations/api/apiClient";
import { docGet, docList, type WriteOp } from "../../infra/docStore";
import { gameFacts, igdbCardGames, normName, steamToIgdb, type GameFacts } from "./timeToBeat";
import { listItemKey } from "~/utils/games/autoListId";
import { extractSteamAppId } from "~/utils/platforms/steamMatch";
import { cleanTtb, type TtbTimes } from "~/utils/games/completion";
import { finishSpeed, type PlanGoal } from "~/utils/games/playPlan";
import { readTempo, tempoProfile, type TempoProfile } from "~/utils/games/playTempo";

export const PLAN_COLL = "play_plans";
export const PLAN_MAX_ITEMS = 30;
const SPEED_SAMPLE_MAX = 60;

export type PlanItem = { key: string; goal: PlanGoal; hours: number | null };
export type StoredPlan = { v: 1; items: PlanItem[]; breakDays: number; updatedAt: number };

export type PlanCandidate = {
  key: string;
  /** other: listelerinde yok, oyuncu adını yazarak plana ekledi */
  list: "current" | "radar" | "other";
  name: string;
  cover: string | null;
  release: string | null;
  igdbId: number;
  ttb: TtbTimes | null;
  kind: GameFacts["kind"] | null;
  /** Platformlardaki en yüksek oynama (dakika); null: bilinmiyor */
  playedMin: number | null;
};

export type PlanPayload = {
  plan: StoredPlan;
  candidates: PlanCandidate[];
  /** Bitirdiği oyunlar (liste anahtarı ve IGDB numarası): plana eklenmez */
  done: string[];
  profile: TempoProfile;
  speed: { factor: number; samples: number };
  now: number;
};

const GOALS: PlanGoal[] = ["main", "extra", "full"];

export function cleanPlan(raw: any): StoredPlan {
  const seen = new Set<string>();
  const items: PlanItem[] = [];
  for (const x of Array.isArray(raw?.items) ? raw.items : []) {
    const key = String(x?.key || "").slice(0, 80);
    if (!/^(\d+|steam_\d+)$/.test(key) || seen.has(key)) continue;
    seen.add(key);
    const h = Number(x?.hours);
    items.push({ key, goal: GOALS.includes(x?.goal) ? x.goal : "main", hours: Number.isFinite(h) && h > 0 ? Math.min(2000, Math.round(h * 10) / 10) : null });
    if (items.length >= PLAN_MAX_ITEMS) break;
  }
  const b = Number(raw?.breakDays);
  return {
    v: 1,
    items,
    breakDays: Number.isFinite(b) ? Math.min(7, Math.max(0, Math.round(b))) : 1,
    updatedAt: Number(raw?.updatedAt) || 0,
  };
}

export const planWriteOp = (uid: string, plan: StoredPlan): WriteOp => ({
  type: "set",
  path: `${PLAN_COLL}/${uid}`,
  data: { ...plan, updatedAt: Date.now() },
});

type Row = { itemId: string; game: Record<string, any> };
type Played = { steam: Map<number, number>; named: Map<string, number> };

/** Oyuncunun platform süreleri (en yüksek) */
async function playedOf(uid: string, scan: Record<string, any> | null): Promise<Played> {
  const steam = new Map<number, number>();
  const named = new Map<string, number>();
  const put = (k: string, m: number) => named.set(k, Math.max(named.get(k) || 0, m));
  for (const [k, raw] of Object.entries((scan?.track?.snap || {}) as Record<string, number>)) {
    const m = Math.max(0, Number(raw) || 0);
    const app = Number(k.match(/^steam:(\d+)$/)?.[1] || 0);
    const c = k.match(/^(psn|xbox):(.+)$/);
    if (app) steam.set(app, Math.max(steam.get(app) || 0, m));
    else if (c) put(normName(c[2]!.replace(/_/g, " ")), m);
  }
  const imports = await Promise.all(
    (["epic", "nintendo", "ubisoft"] as const).map((p) => docList(`user_platform_games/${uid}/${p}`, ["title", "playtimeSeconds"]).catch(() => []))
  );
  for (const rows of imports) {
    for (const { data: d } of rows) {
      const name = normName(String(d.title || ""));
      if (name && typeof d.playtimeSeconds === "number") put(name, Math.round(d.playtimeSeconds / 60));
    }
  }
  return { steam, named };
}

function appOf(g: Record<string, any>) {
  return extractSteamAppId(g) || Number(String(g?.id ?? "").match(/^steam_(\d+)$/)?.[1] || 0);
}

function minutesFor(g: Record<string, any>, igdbId: number, f: GameFacts | null, played: Played, steamMap: Map<number, number>): number | null {
  let best: number | null = null;
  const app = appOf(g);
  for (const [a, m] of played.steam) {
    if ((app && a === app) || (igdbId && steamMap.get(a) === igdbId)) best = Math.max(best ?? 0, m);
  }
  for (const n of new Set([normName(String(g?.name || "")), normName(f?.name || "")].filter(Boolean))) {
    const m = played.named.get(n);
    if (m != null) best = Math.max(best ?? 0, m);
  }
  return best;
}

const releaseOf = (g: Record<string, any>) => {
  const raw = String(g?.releaseDate || g?.released || "");
  if (!raw || raw === "TBA") return null;
  const t = Date.parse(raw.length === 10 ? `${raw}T12:00:00Z` : raw);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
};

export async function loadPlan(uid: string): Promise<PlanPayload> {
  const now = Date.now();
  const [planRaw, scan, lists] = await Promise.all([
    docGet(`${PLAN_COLL}/${uid}`).catch(() => null),
    docGet(`discover_scan_state/${uid}`).catch(() => null),
    apiFetch<Record<string, Row[]>>(`/internal/lists/${encodeURIComponent(uid)}?lists=current_games,upcoming_games,completed_games`),
  ]);
  const plan = cleanPlan(planRaw);
  const played = await playedOf(uid, scan);

  const current = (lists.current_games || []).map((r) => ({ g: r.game, list: "current" as const }));
  const radar = (lists.upcoming_games || []).map((r) => ({ g: r.game, list: "radar" as const }));
  const done = (lists.completed_games || []).slice(0, SPEED_SAMPLE_MAX).map((r) => r.game);
  const doneKeys = new Set((lists.completed_games || []).map((r) => listItemKey(r.game)).filter(Boolean));

  const rows: { g: Record<string, any>; list: PlanCandidate["list"]; key: string }[] = [];
  const seen = new Set<string>();
  for (const r of [...current, ...radar]) {
    const key = listItemKey(r.g);
    if (!key || seen.has(key) || doneKeys.has(key)) continue;
    seen.add(key);
    rows.push({ ...r, key });
  }
  // Listelerinde olmayan, adıyla eklenmiş oyunlar: ad ve kapak IGDB'den
  const extra = plan.items.map((i) => i.key).filter((k) => /^\d+$/.test(k) && !seen.has(k) && !doneKeys.has(k));
  const cards = extra.length ? await igdbCardGames(extra.map(Number)) : new Map<number, Record<string, any>>();
  for (const key of extra) {
    const g = cards.get(Number(key));
    if (g) rows.push({ g, list: "other", key });
  }

  const apps = [...rows.map((r) => appOf(r.g)), ...done.map(appOf), ...played.steam.keys()].filter((a) => a > 0);
  const steamMap = await steamToIgdb([...new Set(apps)]).catch(() => new Map<number, number>());
  const igdbOf = (g: Record<string, any>) => (/^\d+$/.test(String(g?.id ?? "")) ? Number(g.id) : steamMap.get(appOf(g)) || 0);
  const ids = [...new Set([...rows.map((r) => igdbOf(r.g)), ...done.map(igdbOf)].filter((x) => x > 0))];
  const facts = await gameFacts(ids).catch(() => new Map<number, GameFacts>());

  const candidates: PlanCandidate[] = rows.map(({ g, list, key }) => {
    const igdbId = igdbOf(g);
    const f = facts.get(igdbId) || null;
    return {
      key,
      list,
      name: String(g.name || f?.name || ""),
      cover: String(g.cover_image || g.background_image || "") || null,
      release: releaseOf(g),
      igdbId,
      ttb: cleanTtb(f?.ttb || null),
      kind: f?.kind || null,
      playedMin: minutesFor(g, igdbId, f, played, steamMap),
    };
  });

  // Bitirme hızı: bitirilen oyunlarda oynanan süre / ana hikâye ortalaması
  const samples = done.flatMap((g) => {
    const id = igdbOf(g);
    const f = facts.get(id) || null;
    const ttb = cleanTtb(f?.ttb || null);
    const m = minutesFor(g, id, f, played, steamMap);
    return ttb?.main && ttb.count >= 3 && f?.kind !== "endless" && m ? [{ playedMin: m, mainHours: ttb.main }] : [];
  });

  return {
    plan,
    candidates,
    done: [...new Set([...doneKeys, ...done.map(igdbOf).filter((x) => x > 0).map(String)])],
    profile: tempoProfile(readTempo(scan?.tempo), now),
    speed: finishSpeed(samples),
    now,
  };
}
