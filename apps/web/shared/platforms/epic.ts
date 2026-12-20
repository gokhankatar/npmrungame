import {
  asIso,
  toSeconds,
  type AchievementSummary,
  type CoverageInfo,
  type PlatformAdapter,
  type ProviderAchievement,
  type ProviderGame,
  type ReadTransport,
  type Snapshot,
  type SourceKind,
  type ValueState,
} from "./types";

/**
 * Epic Store okuma modeli (resmi olmayan launcher servisleri; yanıt şekilleri
 * Trophy Locker docs/PROVIDERS.md (2026-09-25) ve gaming-stats-api docs/epic.md'den).
 * Bu dosya yalnızca NORMALİZASYON içerir; kimlik doğrulama/taşıma ayrı katmandır.
 */

export interface EpicLibraryRecord {
  namespace?: string;
  catalogItemId?: string;
  appName?: string;
  sandboxName?: string;
  productId?: string;
  sandboxType?: string;
  recordType?: string;
  platform?: string[];
  acquisitionDate?: string;
}
export interface EpicLibraryPage {
  responseMetadata?: { nextCursor?: string | null } | null;
  records?: EpicLibraryRecord[] | null;
}
export interface EpicPlaytimeRecord {
  accountId?: string;
  artifactId?: string;
  totalTime?: number;
}
export interface EpicCatalogItem {
  title?: string;
  keyImages?: Array<{ type?: string; url?: string }>;
  mainGameItem?: unknown;
  categories?: Array<{ path?: string }>;
}
export type EpicCatalogMap = Record<string, EpicCatalogItem>;

const bump = (o: Record<string, number>, k: string) => {
  o[k] = (o[k] || 0) + 1;
};

const EPIC_IMG_HOST = /(^|\.)(epicgames\.com|unrealengine\.com|epicgames\.dev)$/i;

function safeEpicImage(images?: EpicCatalogItem["keyImages"]): string | null {
  if (!Array.isArray(images)) return null;
  const pick =
    images.find((i) => i?.type === "DieselGameBoxTall") ||
    images.find((i) => i?.type === "DieselGameBox") ||
    images[0];
  if (!pick?.url) return null;
  try {
    const u = new URL(pick.url);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    if (!EPIC_IMG_HOST.test(u.hostname)) return null;
    return `${u.origin}${u.pathname}`; // query/fragment atılır
  } catch {
    return null;
  }
}

function isDlc(item: EpicCatalogItem) {
  if (item.mainGameItem) return true;
  return (item.categories || []).some((c) =>
    /addon|digitalextra|dlc/i.test(String(c?.path || ""))
  );
}

function isEngineAsset(r: EpicLibraryRecord) {
  return (
    r.namespace === "ue" ||
    /ue marketplace|fab-listing/i.test(String(r.sandboxName || ""))
  );
}

export interface EpicAssembleInput {
  pages: EpicLibraryPage[];
  /** null = playtime çağrısı BAŞARISIZ oldu (unavailable) */
  playtime: EpicPlaytimeRecord[] | null;
  /** null = katalog alınamadı; {} = alındı ama öğe yok */
  catalog: EpicCatalogMap | null;
  accountId?: string;
  source: SourceKind;
  observedAt?: string;
}

/** Sayfalanmış kütüphane + oynama süresi + katalog → Snapshot */
export function assembleEpicLibrary(input: EpicAssembleInput): Snapshot<ProviderGame> {
  const observedAt = input.observedAt || new Date().toISOString();
  const warnings: string[] = [];
  const excluded: Record<string, number> = {};
  const rejected: Record<string, number> = {};

  const lastPage = input.pages[input.pages.length - 1];
  const complete = input.pages.length > 0 && !lastPage?.responseMetadata?.nextCursor;
  if (!complete) warnings.push("kütüphane sayfaları tamamlanmadı");

  const records: EpicLibraryRecord[] = [];
  for (const p of input.pages) for (const r of p.records || []) records.push(r);

  type Group = { ns: string; items: EpicLibraryRecord[]; titled?: string; image?: string | null; kind: "base_game" | "unknown" };
  const groups = new Map<string, Group>();

  for (const r of records) {
    if (!r?.namespace || !r?.appName) {
      bump(rejected, "missing_namespace_or_app");
      continue;
    }
    if (isEngineAsset(r)) {
      bump(excluded, "engine_asset");
      continue;
    }
    if (r.recordType && r.recordType !== "APPLICATION") {
      bump(excluded, "non_application");
      continue;
    }
    if (r.sandboxType && r.sandboxType !== "PUBLIC") {
      bump(excluded, "private_sandbox");
      continue;
    }
    const cat = r.catalogItemId && input.catalog ? input.catalog[r.catalogItemId] : undefined;
    const hasCatalog = !!cat && Object.keys(cat).length > 0;
    if (hasCatalog && isDlc(cat!)) {
      bump(excluded, "dlc");
      continue;
    }
    const kind: "base_game" | "unknown" = hasCatalog ? "base_game" : "unknown";
    let g = groups.get(r.namespace);
    if (!g) {
      g = { ns: r.namespace, items: [], kind };
      groups.set(r.namespace, g);
    }
    if (kind === "base_game" && g.kind === "unknown") {
      // Katalogla doğrulanan kayıt gelince önceki doğrulanmamış kayıtları ayır
      if (g.items.length) excluded.unclassified_in_known_namespace = (excluded.unclassified_in_known_namespace || 0) + g.items.length;
      g.items = [];
      g.kind = "base_game";
    }
    if (g.kind === "base_game" && kind === "unknown") {
      bump(excluded, "unclassified_in_known_namespace");
      continue;
    }
    g.items.push(r);
    if (hasCatalog && !g.titled && cat!.title) {
      g.titled = String(cat!.title);
      g.image = safeEpicImage(cat!.keyImages);
    }
  }

  // Oynama süresi eşlemesi
  const playMap = new Map<string, Set<number>>();
  let accountMismatch = 0;
  if (input.playtime) {
    for (const p of input.playtime) {
      if (!p?.artifactId) {
        bump(rejected, "playtime_missing_artifact");
        continue;
      }
      if (input.accountId && p.accountId && p.accountId !== input.accountId) {
        accountMismatch++;
        continue;
      }
      const s = toSeconds(p.totalTime);
      if (s === null) {
        bump(rejected, "playtime_bad_value");
        continue;
      }
      const set = playMap.get(p.artifactId) || new Set<number>();
      set.add(s);
      playMap.set(p.artifactId, set);
    }
    if (accountMismatch) rejected.playtime_account_mismatch = accountMismatch;
  }

  const games: ProviderGame[] = [];
  for (const g of groups.values()) {
    const sorted = [...g.items].sort((a, b) =>
      String(a.acquisitionDate || "").localeCompare(String(b.acquisitionDate || ""))
    );
    const artifactIds = [...new Set(sorted.map((i) => i.appName!))];
    const title = (g.titled || sorted[0]?.sandboxName || g.ns).trim().slice(0, 160);

    let playtimeSeconds: number | null = null;
    let playtimeState: ValueState = "unknown";
    let playtimeNote: string | undefined;
    if (input.playtime === null) {
      playtimeState = "unavailable";
    } else {
      const hits = artifactIds.filter((a) => playMap.has(a));
      const values = new Set<number>();
      let conflicting = false;
      for (const a of hits) {
        const set = playMap.get(a)!;
        if (set.size > 1) conflicting = true;
        set.forEach((v) => values.add(v));
      }
      if (hits.length === 0) {
        playtimeState = "unknown";
      } else if (conflicting || hits.length > 1) {
        // birden fazla artifact / çelişen kayıt: toplamak veya seçmek tahmin olur
        playtimeState = "unknown";
        playtimeNote = "ambiguous";
      } else {
        playtimeSeconds = [...values][0]!;
        playtimeState = "known";
      }
    }

    games.push({
      platform: "epic",
      externalGameId: g.ns,
      title,
      system: "",
      kind: g.kind,
      playtimeSeconds,
      playtimeState,
      playtimeNote,
      // doğrulanmış oynama yanıtında son oynama zamanı yok
      firstPlayedAt: null,
      lastPlayedAt: null,
      lastPlayedDate: null,
      imageUrl: g.image ?? null,
      artifactIds,
    });
  }
  games.sort((a, b) => a.title.localeCompare(b.title));

  const coverage: CoverageInfo = {
    rawRecords: records.length,
    published: games.length,
    excluded,
    rejected,
  };
  if (input.catalog === null) warnings.push("katalog alınamadı: oyunlar 'unknown' sınıfında");

  return {
    platform: "epic",
    source: input.source,
    observedAt,
    complete,
    records: games,
    coverage,
    capabilities: {
      library: complete ? "known" : "unavailable",
      playtime: input.playtime === null ? "unavailable" : "known",
      lastPlayed: "unsupported",
      catalog: input.catalog === null ? "unavailable" : "known",
    },
    warnings,
  };
}

// ---------------------------------------------------------------- achievements

export interface EpicAchievementSchemaResp {
  /** HTTP/GraphQL sonucu: ok | forbidden (401/403/challenge) | error */
  status: "ok" | "forbidden" | "error";
  data?: {
    productId?: string | null;
    totalAchievements?: number | null;
    achievements?: Array<{
      achievement?: {
        name?: string | null;
        hidden?: boolean | null;
        unlockedDisplayName?: string | null;
        lockedDisplayName?: string | null;
        unlockedDescription?: string | null;
        lockedDescription?: string | null;
        unlockedIconLink?: string | null;
        lockedIconLink?: string | null;
        XP?: number | null;
        tier?: string | null;
        rarity?: { percent?: number | null } | null;
      } | null;
    }> | null;
  } | null;
}
export interface EpicUnlockResp {
  status: "ok" | "forbidden" | "error";
  /** records: null = hiç oynanmamış; dizi veya tek kayıt */
  records?: unknown;
}

export function normalizeEpicAchievements(
  schema: EpicAchievementSchemaResp,
  unlocks: EpicUnlockResp
): AchievementSummary {
  // 403 / hata "unsupported" DEĞİL, "unavailable"
  if (schema.status !== "ok") return { state: "unavailable", total: null, unlocked: null };

  const list = schema.data?.achievements;
  if (!Array.isArray(list) || list.length === 0) {
    // 200 + tüm alanlar null → oyunun Epic başarımı yok (doğrulanmış)
    return { state: "unsupported", total: 0, unlocked: null };
  }

  const unlockMap = new Map<string, string | null>();
  const unlocksOk = unlocks.status === "ok";
  if (unlocksOk) {
    const recs = unlocks.records == null ? [] : Array.isArray(unlocks.records) ? unlocks.records : [unlocks.records];
    for (const rec of recs as any[]) {
      for (const pa of rec?.playerAchievements || []) {
        const a = pa?.playerAchievement;
        if (a?.achievementName && a.unlocked !== false) {
          unlockMap.set(String(a.achievementName), asIso(a.unlockDate));
        }
      }
    }
  }

  const items: ProviderAchievement[] = [];
  for (const row of list) {
    const a = row?.achievement;
    if (!a?.name) continue;
    const id = String(a.name);
    const unlocked = unlocksOk ? unlockMap.has(id) : null;
    const hidden = !!a.hidden;
    const showText = !hidden || unlocked === true;
    const pick = (u: string | null | undefined, l: string | null | undefined) =>
      showText ? (unlocked ? u : l) || u || l || null : null;
    items.push({
      id,
      name: showText ? pick(a.unlockedDisplayName, a.lockedDisplayName) : null,
      description: showText ? pick(a.unlockedDescription, a.lockedDescription) : null,
      hidden,
      xp: typeof a.XP === "number" ? a.XP : null,
      tier: a.tier ? String(a.tier) : null,
      rarityPercent: typeof a.rarity?.percent === "number" ? a.rarity.percent : null,
      iconUrl: (unlocked ? a.unlockedIconLink : a.lockedIconLink) || a.unlockedIconLink || null,
      unlocked,
      unlockedAt: unlocked ? unlockMap.get(id) ?? null : null,
    });
  }

  return {
    state: unlocksOk ? "known" : "unavailable",
    total: items.length,
    unlocked: unlocksOk ? items.filter((i) => i.unlocked).length : null,
    items,
  };
}

/**
 * Legendary `achievements <oyun> --json` çıktısından companion'ın küçülttüğü biçim:
 * { status: "ok"|"none"|"error", items?: [{name, display_name, description, xp, unlocked,
 *   progress, unlock_date, hidden, tier, rarity_percent, icon_link}] }
 * "none" = Legendary "No achievements found" dedi (oyunda Epic başarımı yok), "error" = alınamadı.
 */
export function summarizeLegendaryAchievements(input: any): AchievementSummary | null {
  const status = input?.status;
  if (status === "none") return { state: "unsupported", total: 0, unlocked: null };
  if (status === "error") return { state: "unavailable", total: null, unlocked: null };
  if (status !== "ok" || !Array.isArray(input.items)) return null;

  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const items: ProviderAchievement[] = [];
  for (const it of input.items.slice(0, 500)) {
    const id = str(it?.name, 120);
    if (!id) continue;
    const unlocked = it.unlocked === true;
    const hidden = !!it.hidden && !unlocked;
    items.push({
      id,
      // kilitli gizli başarımın metni gösterilmez
      name: hidden ? null : str(it.display_name, 120),
      description: hidden ? null : str(it.description, 300),
      hidden: !!it.hidden,
      xp: typeof it.xp === "number" && it.xp >= 0 ? it.xp : null,
      tier: str(it.tier, 20),
      rarityPercent: typeof it.rarity_percent === "number" ? it.rarity_percent : null,
      iconUrl: safeIcon(it.icon_link),
      unlocked,
      unlockedAt: unlocked ? asIso(it.unlock_date) : null,
    });
  }
  return {
    state: "known",
    total: items.length,
    unlocked: items.filter((i) => i.unlocked).length,
    items,
  };
}

function safeIcon(u: unknown): string | null {
  if (typeof u !== "string") return null;
  try {
    const url = new URL(u);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    return EPIC_IMG_HOST.test(url.hostname) ? `${url.origin}${url.pathname}` : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- adapter

/** Kütüphane sayfalama koruması */
const MAX_PAGES = 200;

export class EpicAdapter implements PlatformAdapter {
  constructor(
    private transport: ReadTransport,
    private opts: { accountId: string; source?: SourceKind; locale?: string }
  ) {}

  getCapabilities() {
    return {
      library: "known",
      playtime: "known",
      lastPlayed: "unsupported",
      achievements: "known",
    } as Snapshot<ProviderGame>["capabilities"];
  }

  async readGames(): Promise<Snapshot<ProviderGame>> {
    const pages: EpicLibraryPage[] = [];
    const seenCursors = new Set<string>();
    let cursor: string | undefined;
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await this.transport.read<EpicLibraryPage>("epic.library", { cursor });
      pages.push(page);
      const next = page?.responseMetadata?.nextCursor || undefined;
      if (!next) break;
      if (seenCursors.has(next)) throw new Error("epic library cursor döngüsü");
      seenCursors.add(next);
      cursor = next;
    }

    let playtime: EpicPlaytimeRecord[] | null = null;
    try {
      const resp = await this.transport.read<EpicPlaytimeRecord[]>("epic.playtime", {
        accountId: this.opts.accountId,
      });
      playtime = Array.isArray(resp) ? resp : null;
    } catch (e: any) {
      if (e?.code === "reauth_required" || e?.code === "permission_required") throw e;
      playtime = null; // yalnızca bu yetenek unavailable
    }

    // Katalog: namespace başına toplu
    let catalog: EpicCatalogMap | null = {};
    try {
      const byNs = new Map<string, string[]>();
      for (const p of pages)
        for (const r of p.records || [])
          if (r.namespace && r.catalogItemId)
            byNs.set(r.namespace, [...(byNs.get(r.namespace) || []), r.catalogItemId]);
      for (const [namespace, ids] of byNs) {
        const part = await this.transport.read<EpicCatalogMap>("epic.catalog", {
          namespace,
          ids: [...new Set(ids)],
        });
        Object.assign(catalog, part || {});
      }
    } catch (e: any) {
      if (e?.code === "reauth_required" || e?.code === "permission_required") throw e;
      catalog = null;
    }

    return assembleEpicLibrary({
      pages,
      playtime,
      catalog,
      accountId: this.opts.accountId,
      source: this.opts.source || "provider_api",
    });
  }

  async readAchievements(game: ProviderGame) {
    const schema = await this.safe<EpicAchievementSchemaResp>("epic.achievementSchema", {
      sandboxId: game.externalGameId,
      locale: this.opts.locale || "en-US",
    });
    const unlocks = await this.safe<EpicUnlockResp>("epic.achievementUnlocks", {
      sandboxId: game.externalGameId,
      accountId: this.opts.accountId,
    });
    const summary = normalizeEpicAchievements(schema, unlocks);
    return {
      platform: "epic" as const,
      source: this.opts.source || "provider_api",
      observedAt: new Date().toISOString(),
      complete: summary.state === "known",
      records: summary.items || [],
      capabilities: { achievements: summary.state } as Record<string, ValueState>,
      warnings: [] as string[],
    } satisfies Snapshot<ProviderAchievement>;
  }

  private async safe<T extends { status: "ok" | "forbidden" | "error" }>(op: string, args: Record<string, unknown>): Promise<T> {
    try {
      return await this.transport.read<T>(op, args);
    } catch (e: any) {
      const forbidden = e?.code === "permission_required" || e?.code === "reauth_required" || e?.code === "challenge";
      return { status: forbidden ? "forbidden" : "error" } as T;
    }
  }
}