import {
  assembleEpicLibrary,
  summarizeLegendaryAchievements,
  type EpicLibraryRecord,
  type EpicCatalogMap,
  type EpicPlaytimeRecord,
} from "./epic";
import { normalizeNintendoHistory } from "./nintendo";
import { normalizeUbisoftLocal } from "./ubisoft";
import { asDateOnly, asIso, toSeconds, type Platform, type ProviderGame, type Snapshot } from "./types";

/**
 * Companion → sunucu yükü. Sunucu HER ZAMAN kendisi normalize eder
 * (cihazın bildirdiği "doğrulanmış" iddiası kabul edilmez).
 */
export const INGEST_LIMITS = {
  maxBytes: 4_000_000,
  maxGames: 5000,
} as const;

export type IngestResult =
  | { ok: true; snapshot: Snapshot<ProviderGame> }
  | { ok: false; error: string };

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function buildSnapshotFromIngest(
  platform: Platform,
  body: any,
  observedAt = new Date().toISOString()
): IngestResult {
  if (!body || typeof body !== "object") return { ok: false, error: "invalid_body" };
  if (body.platform !== platform) return { ok: false, error: "platform_mismatch" };

  if (platform === "nintendo") {
    if (body.format !== "nintendo_play_history") return { ok: false, error: "bad_format" };
    const h = body.history;
    if (!h || typeof h !== "object" || !Array.isArray(h.playHistories)) {
      return { ok: false, error: "bad_history" };
    }
    if (h.playHistories.length > INGEST_LIMITS.maxGames) return { ok: false, error: "too_many" };
    // hiddenTitleList bilinçli olarak yok sayılır
    const snap = normalizeNintendoHistory(
      { playHistories: h.playHistories, recentPlayHistories: h.recentPlayHistories },
      { source: "companion_sync", observedAt }
    );
    return snap.complete ? { ok: true, snapshot: snap } : { ok: false, error: "incomplete" };
  }

  if (platform === "ubisoft") {
    if (body.format !== "ubisoft_local") return { ok: false, error: "bad_format" };
    if (Array.isArray(body.games) && body.games.length > INGEST_LIMITS.maxGames) return { ok: false, error: "too_many" };
    const snap = normalizeUbisoftLocal(body, observedAt);
    return snap ? { ok: true, snapshot: snap } : { ok: false, error: "bad_games" };
  }

  // epic
  if (body.format !== "legendary_list") return { ok: false, error: "bad_format" };
  const games = body.games;
  if (!Array.isArray(games)) return { ok: false, error: "bad_games" };
  if (games.length > INGEST_LIMITS.maxGames) return { ok: false, error: "too_many" };

  const records: EpicLibraryRecord[] = [];
  const catalog: EpicCatalogMap = {};
  const achByApp = new Map<string, any>();
  for (const g of games) {
    const appName = str(g?.app_name, 120);
    const title = str(g?.app_title, 160);
    const namespace = str(g?.namespace, 120) || appName;
    const cid = str(g?.catalog_item_id, 120) || appName;
    if (!appName || !title) continue;
    records.push({
      namespace,
      appName,
      catalogItemId: cid,
      sandboxName: title,
      recordType: "APPLICATION",
      sandboxType: "PUBLIC",
    });
    catalog[cid] = {
      title,
      keyImages: Array.isArray(g?.key_images)
        ? g.key_images.slice(0, 6).map((i: any) => ({ type: str(i?.type, 40), url: str(i?.url, 500) }))
        : undefined,
    };
    if (g.achievements) achByApp.set(appName, g.achievements);
  }

  // Süre kaynağı (en fazla biri):
  //  - "provider": Epic'in kendi kütüphane servisi (launcher'ın kullandığı uç), yalnızca toplam süre
  //  - "playnite_local": Playnite'ın YEREL sayacı; Epic'in bildirdiği süre DEĞİLDİR, ayrı etiketlenir
  const playtime: EpicPlaytimeRecord[] = [];
  const lastByApp = new Map<string, string>();
  const psrc: "provider" | "playnite_local" | null =
    body.playtimeSource === "provider" || body.playtimeSource === "playnite_local" ? body.playtimeSource : null;
  let usedPlaynite = false;
  let usedProvider = false;
  if (psrc && Array.isArray(body.playtime)) {
    for (const p of body.playtime.slice(0, INGEST_LIMITS.maxGames)) {
      const app = str(p?.app_name, 120);
      const s = toSeconds(p?.playtime_seconds);
      if (!app || s === null) continue;
      playtime.push({ artifactId: app, totalTime: s });
      if (psrc === "playnite_local") {
        const d = asDateOnly(p?.last_played);
        if (d) lastByApp.set(app, d);
        usedPlaynite = true;
      } else {
        usedProvider = true; // Epic son oynama tarihi vermez: last_played yok sayılır
      }
    }
  }
  const usedPlaytime = usedPlaynite || usedProvider;

  const snap = assembleEpicLibrary({
    pages: [{ records, responseMetadata: { nextCursor: null } }],
    // Süre kaynağı yoksa boş dizi: süre BİLİNMİYOR (0 değil)
    playtime,
    catalog,
    source: "companion_sync",
    observedAt,
  });

  let achOk = 0;
  for (const g of snap.records) {
    if (usedProvider && g.playtimeState === "known") g.playtimeSource = "provider";
    if (usedPlaynite && g.playtimeState === "known") {
      g.playtimeSource = "playnite_local";
      const app = g.artifactIds?.find((a) => lastByApp.has(a));
      if (app) {
        g.lastPlayedDate = lastByApp.get(app)!;
        g.lastPlayedAt = asIso(`${g.lastPlayedDate}T00:00:00Z`);
      }
    }
    const raw = g.artifactIds?.map((a) => achByApp.get(a)).find(Boolean);
    const summary = raw ? summarizeLegendaryAchievements(raw) : null;
    if (summary) {
      g.achievements = summary;
      if (summary.state === "known") achOk++;
    }
  }

  snap.capabilities = {
    library: "known",
    playtime: usedPlaytime ? "known" : "unknown",
    lastPlayed: usedPlaynite ? "known" : "unsupported",
    achievements: achByApp.size ? (achOk ? "known" : "unavailable") : "unknown",
  };
  if (!usedPlaytime) snap.warnings.push("oynama süresi kaynağı yok (Legendary vermiyor); süre bilinmiyor");
  if (usedPlaynite) snap.warnings.push("süreler Epic'in değil, Playnite'ın yerel sayacıdır");
  if (!achByApp.size) snap.warnings.push("başarım verisi gönderilmedi (sync --achievements)");
  return { ok: true, snapshot: snap };
}
