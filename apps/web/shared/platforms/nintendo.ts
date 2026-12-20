import {
  asDateOnly,
  asIso,
  minutesToSeconds,
  type CoverageInfo,
  type DailyPlay,
  type NintendoSystem,
  type PlatformAdapter,
  type ProviderGame,
  type ReadTransport,
  type Snapshot,
  type SourceKind,
} from "./types";

/**
 * Nintendo "play_histories" (ZNEJ) okuma modeli.
 * Şema: nintendo-go (Apache-2.0) `playhistory.go` + Raycast eklentisi ile uyumlu.
 * Not: hiddenTitleList bilinçli olarak OKUNMAZ.
 */
export interface NintendoPlayHistoryRaw {
  playHistories?: unknown;
  recentPlayHistories?: unknown;
  lastUpdatedAt?: unknown;
  [k: string]: unknown;
}

/** Demo / deneyim sürümü — kütüphanede gösterme (app/utils ile aynı kural) */
export function isNintendoDemoTitle(title: string): boolean {
  const t = String(title || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
  return (
    /\bdemo\b/.test(t) ||
    t.includes("demo version") ||
    t.includes("(demo)") ||
    t.includes("【demo】") ||
    t.includes("体験版") ||
    t.includes("デモ")
  );
}

export function mapNintendoSystem(raw: unknown): { system: NintendoSystem; raw: string } {
  const r = typeof raw === "string" ? raw.trim() : "";
  const l = r
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/™|®/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // API bazen "Nintendo Switch™", "SWITCH 2", "NX" / "HAC" gönderir
  if (/switch\s*2|switch2/.test(l)) return { system: "switch2", raw: r };
  if (l.includes("switch") || l === "nx" || l === "hac" || l === "oled") {
    return { system: "switch", raw: r };
  }
  return { system: "unknown", raw: r };
}

const bump = (o: Record<string, number>, k: string) => {
  o[k] = (o[k] || 0) + 1;
};

export function normalizeNintendoHistory(
  raw: NintendoPlayHistoryRaw,
  opts: { source: SourceKind; observedAt?: string }
): Snapshot<ProviderGame> {
  const observedAt = opts.observedAt || new Date().toISOString();
  const warnings: string[] = [];
  const rejected: Record<string, number> = {};
  const games: ProviderGame[] = [];
  const seen = new Set<string>();

  const titles = Array.isArray(raw?.playHistories) ? (raw.playHistories as any[]) : null;
  if (!titles) {
    return {
      platform: "nintendo",
      source: opts.source,
      observedAt,
      complete: false,
      records: [],
      capabilities: caps(),
      warnings: ["playHistories alanı yok veya dizi değil"],
    };
  }

  for (const t of titles) {
    const titleId = typeof t?.titleId === "string" ? t.titleId.trim() : "";
    const title = typeof t?.titleName === "string" ? t.titleName.trim() : "";
    if (!titleId || !title) {
      bump(rejected, "missing_id_or_title");
      continue;
    }
    if (isNintendoDemoTitle(title)) {
      bump(rejected, "demo");
      continue;
    }
    const sys = mapNintendoSystem(t.platform ?? t.deviceType);
    const key = `${titleId}__${sys.system}__${sys.raw}`;
    if (seen.has(key)) {
      bump(rejected, "duplicate");
      continue;
    }
    seen.add(key);

    const hasMinutes = t.totalPlayedMinutes !== undefined && t.totalPlayedMinutes !== null;
    const seconds = hasMinutes ? minutesToSeconds(t.totalPlayedMinutes) : null;
    if (hasMinutes && seconds === null) bump(rejected, "bad_minutes");

    const firstPlayedAt = asIso(t.firstPlayedAt);
    const lastPlayedAt = asIso(t.lastPlayedAt);
    games.push({
      platform: "nintendo",
      externalGameId: titleId,
      title: title.slice(0, 160),
      system: sys.system,
      systemRaw: sys.raw || undefined,
      kind: "base_game",
      playtimeSeconds: seconds,
      playtimeState: seconds === null ? "unknown" : "known",
      firstPlayedAt,
      lastPlayedAt,
      // zaman damgasının UTC günü; gün kayması yok, saat uydurulmaz
      lastPlayedDate: asDateOnly(lastPlayedAt),
      imageUrl: safeHttps(t.imageUrl),
      achievements: { state: "unsupported", total: null, unlocked: null },
    });
  }

  // Son günler (tam yaşam boyu çizelge DEĞİL; yaşam boyu toplamlara eklenmez)
  const daily: DailyPlay[] = [];
  const recent = Array.isArray(raw?.recentPlayHistories) ? (raw.recentPlayHistories as any[]) : [];
  for (const day of recent) {
    const date = asDateOnly(day?.playedDate);
    if (!date) {
      bump(rejected, "bad_daily_date");
      continue;
    }
    const entries = Array.isArray(day?.dailyPlayHistories) ? day.dailyPlayHistories : [];
    for (const e of entries) {
      const secs = minutesToSeconds(e?.totalPlayedMinutes);
      const id = typeof e?.titleId === "string" ? e.titleId.trim() : "";
      if (!id || secs === null) {
        bump(rejected, "bad_daily_entry");
        continue;
      }
      daily.push({
        date,
        externalGameId: id,
        title: String(e?.titleName || "").slice(0, 160),
        system: mapNintendoSystem(e?.platform).system,
        seconds: secs,
      });
    }
  }

  const coverage: CoverageInfo = {
    rawRecords: titles.length,
    published: games.length,
    excluded: {},
    rejected,
  };
  return {
    platform: "nintendo",
    source: opts.source,
    observedAt,
    complete: true,
    records: games,
    daily,
    coverage,
    capabilities: caps(),
    warnings,
  };
}

function caps() {
  return {
    library: "known",
    lifetimePlaytime: "known",
    recentDaily: "known",
    firstLastPlayed: "known",
    nativeAchievements: "unsupported",
  } as Snapshot<ProviderGame>["capabilities"];
}

function safeHttps(u: unknown): string | null {
  if (typeof u !== "string") return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Taşıma katmanından okuyan adapter. Kimlik doğrulama taşıma katmanındadır. */
export class NintendoAdapter implements PlatformAdapter {
  constructor(
    private transport: ReadTransport,
    private source: SourceKind = "provider_api"
  ) {}

  getCapabilities() {
    return caps();
  }

  async readGames() {
    const raw = await this.transport.read<NintendoPlayHistoryRaw>("nintendo.playHistories", {});
    return normalizeNintendoHistory(raw, { source: this.source });
  }
}
