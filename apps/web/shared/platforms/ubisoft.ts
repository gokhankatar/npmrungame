import { asDateOnly, asIso, toSeconds, type AchievementSummary, type ProviderAchievement, type ProviderGame, type Snapshot } from "./types";

/**
 * Ubisoft: masaüstü uygulaması kurulu oyunları okur, süreyi kendisi ölçer (Ubisoft'un bildirdiği süre DEĞİL).
 * Bağlamadan önceki süre, Windows'un oyun penceresi için tuttuğu kayıttan gelir; uygulama ikisini toplayıp yollar.
 * Başarımlar: uygulama kazanılanların numarasını ve tarihini yollar; adlar ve toplam sunucuda eklenir (ubisoftAchievements.ts).
 * Süre bilgisayara ait olduğu için her bilgisayarın payı ayrı saklanır ve toplanır.
 */
const MAX_SECONDS = 100_000 * 3600;
/** Bir üyenin en fazla bu kadar bilgisayarı ayrı sayılır */
const MAX_PCS = 10;

const PC_ID = /^[0-9a-f-]{36}$/;

const MAX_ACH = 300;

const earnedOnly = (id: string, unlockedAt: string | null): ProviderAchievement => ({
  id,
  name: null,
  description: null,
  hidden: false,
  xp: null,
  tier: null,
  rarityPercent: null,
  iconUrl: null,
  unlocked: true,
  unlockedAt,
});

/** Yalnızca kazanılanlar biliniyor: toplam null */
function earnedSummary(items: ProviderAchievement[]): AchievementSummary {
  return items.length ? { state: "known", total: null, unlocked: items.length, items } : { state: "unknown", total: null, unlocked: null };
}

function readUnlocked(raw: unknown): AchievementSummary {
  const out = new Map<string, ProviderAchievement>();
  for (const u of Array.isArray(raw) ? raw.slice(0, MAX_ACH) : []) {
    const id = Number(u?.[0]);
    const at = Number(u?.[1]);
    if (!Number.isInteger(id) || id < 1 || id >= 1e6) continue;
    out.set(String(id), earnedOnly(String(id), at > 1e9 && at < 1e10 ? new Date(at * 1000).toISOString() : null));
  }
  return earnedSummary([...out.values()]);
}

/** Kazanılmış başarım geri gitmez: önceki kayıttakiler eklenir, erken tarih kalır */
function mergeEarned(cur: AchievementSummary | undefined, prev: AchievementSummary | null | undefined): AchievementSummary {
  const out = new Map<string, ProviderAchievement>();
  for (const a of [...(cur?.items || []), ...(prev?.items || [])]) {
    if (a.unlocked !== true) continue;
    const id = String(a.id);
    out.set(id, earnedOnly(id, earlier(out.get(id)?.unlockedAt, a.unlockedAt)));
  }
  return earnedSummary([...out.values()].slice(0, MAX_ACH));
}

export type UbisoftAchMeta = { id: string; name: string; description: string | null; hidden: boolean; iconUrl: string | null };

/** Ubisoft oyunları Steam'de başarımları aynı numarayla taşır: FC5_Ach_12, 012, 12… Düzen tutmazsa null */
export function steamAchNumbers(names: string[]): number[] | null {
  const parts = names.map((n) => /^(.*?)(\d+)$/.exec(n));
  const prefix = parts[0]?.[1];
  if (!names.length || parts.some((p) => !p || p[1] !== prefix)) return null;
  const ids = parts.map((p) => Number(p![2]));
  return new Set(ids).size === ids.length ? ids : null;
}

/** Kazanılanlar + oyunun tam listesi. Listede olmayan numara varsa liste bu oyuna ait değildir: dokunulmaz */
export function fillAchievements(a: AchievementSummary, list: UbisoftAchMeta[]): AchievementSummary {
  const earned = new Map((a.items || []).map((i) => [i.id, i]));
  const ids = new Set(list.map((m) => m.id));
  if (!earned.size || [...earned.keys()].some((id) => !ids.has(id))) return a;
  return {
    state: "known",
    total: list.length,
    unlocked: earned.size,
    items: list.map((m) => {
      const e = earned.get(m.id);
      // Kilitli gizli başarımın metni gösterilmez
      const secret = m.hidden && !e;
      return {
        ...earnedOnly(m.id, e?.unlockedAt ?? null),
        name: secret ? null : m.name,
        description: secret ? null : m.description,
        hidden: m.hidden,
        iconUrl: secret ? null : m.iconUrl,
        unlocked: !!e,
      };
    }),
  };
}

export function normalizeUbisoftLocal(body: any, observedAt: string): Snapshot<ProviderGame> | null {
  if (!Array.isArray(body?.games) || typeof body?.pcId !== "string" || !PC_ID.test(body.pcId)) return null;
  const rejected: Record<string, number> = {};
  const byId = new Map<string, ProviderGame>();
  for (const g of body.games) {
    const id = typeof g?.id === "string" ? g.id : "";
    const title = typeof g?.title === "string" ? g.title.trim().slice(0, 160) : "";
    if (!/^\d{1,10}$/.test(id) || !title || byId.has(id)) {
      rejected.invalid = (rejected.invalid || 0) + 1;
      continue;
    }
    const sec = Math.min(toSeconds(g.seconds) ?? 0, MAX_SECONDS);
    const achievements = readUnlocked(g.unlocked);
    const firstPlayedAt = sec > 0 ? asIso(g.firstPlayedAt) : null;
    byId.set(id, {
      platform: "ubisoft",
      externalGameId: id,
      title,
      system: "",
      kind: "base_game",
      ...measured(sec > 0 ? { [body.pcId]: sec } : {}),
      firstPlayedAt,
      lastPlayedAt: null,
      lastPlayedDate: sec > 0 || achievements.unlocked ? asDateOnly(g.lastPlayedDate) : null,
      imageUrl: null,
      achievements,
    });
  }
  const records = [...byId.values()];
  return {
    platform: "ubisoft",
    source: "companion_sync",
    observedAt,
    complete: true,
    records,
    coverage: { rawRecords: body.games.length, published: records.length, excluded: {}, rejected },
    capabilities: { library: "known", playtime: "known", lastPlayed: "known", achievements: "known" },
    warnings: [],
  };
}

/** Ölçülmemiş oyunun süresi 0 değil, bilinmiyor: bağlamadan önce oynanmış olabilir */
function measured(byPc: Record<string, number>) {
  const total = Object.values(byPc).reduce((s, x) => s + x, 0);
  return {
    byPc,
    playtimeSeconds: total > 0 ? total : null,
    playtimeState: total > 0 ? ("known" as const) : ("unknown" as const),
    playtimeSource: "app_measured" as const,
  };
}

const later = (a?: string | null, b?: string | null) => ((a || "") > (b || "") ? a : b) || null;
const earlier = (a?: string | null, b?: string | null) => (a && b ? (a < b ? a : b) : a || b || null);

/** Diğer bilgisayarların süreleri ve daha önce kazanılan başarımlar yeni görüntüye eklenir */
export function mergeUbisoftPcs(records: ProviderGame[], pcId: string, previous: Record<string, any>[]): ProviderGame[] {
  const out = new Map(records.map((r) => [r.externalGameId, r]));
  for (const p of previous) {
    const id = String(p.externalGameId || "");
    const others = Object.entries((p.byPc || {}) as Record<string, number>).filter(([pc, s]) => pc !== pcId && Number(s) > 0);
    const cur = out.get(id);
    const achievements = mergeEarned(cur?.achievements, p.achievements);
    if (!id || (!others.length && !achievements.unlocked)) continue;
    const byPc = Object.fromEntries([...Object.entries(cur?.byPc || {}), ...others].slice(0, MAX_PCS));
    out.set(id, {
      platform: "ubisoft",
      externalGameId: id,
      title: cur?.title || String(p.title || ""),
      system: "",
      kind: "base_game",
      ...measured(byPc),
      firstPlayedAt: earlier(cur?.firstPlayedAt, p.firstPlayedAt),
      lastPlayedAt: null,
      lastPlayedDate: later(cur?.lastPlayedDate, p.lastPlayedDate),
      imageUrl: cur?.imageUrl || p.imageUrl || null,
      achievements,
    });
  }
  return [...out.values()];
}
