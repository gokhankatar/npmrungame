/**
 * Epic / Nintendo / Ubisoft sağlayıcı sözleşmesi (taşıma katmanından bağımsız).
 * Hem sunucu (Nitro) hem istemci ve testler tarafından göreli import ile kullanılır.
 */

export type Platform = "epic" | "nintendo" | "ubisoft";

/** Verinin nereden geldiği. Sadece sunucu `provider_api` / `companion_sync` yazabilir. */
export type SourceKind = "provider_api" | "companion_sync" | "manual_import";

export type AccessState =
  | "unconfigured"
  | "permission_required"
  | "connected"
  | "reauth_required"
  | "temporarily_unavailable"
  | "disabled";

/** known=değer var (0 dahil) · unknown=kaynak vermedi · unsupported=platformda yok · unavailable=çağrı başarısız */
export type ValueState = "known" | "unknown" | "unsupported" | "unavailable";

export type GameKind = "base_game" | "dlc" | "engine_asset" | "unknown";

export type NintendoSystem = "switch" | "switch2" | "unknown";

export interface ProviderGame {
  platform: Platform;
  /** Epic: sandbox namespace · Nintendo: titleId · Ubisoft: kurulum kimliği */
  externalGameId: string;
  title: string;
  /** Nintendo: switch | switch2 | unknown · Epic: "" */
  system: string;
  /** Sağlayıcının ham sistem etiketi (tahmin edilmez, olduğu gibi saklanır) */
  systemRaw?: string;
  kind: GameKind;
  /** tam sayı saniye; null = bilinmiyor/yok (0 ile karıştırılmaz) */
  playtimeSeconds: number | null;
  playtimeState: ValueState;
  /** ambiguous gibi ayrıntılar */
  playtimeNote?: string;
  /** Sürenin kaynağı: sağlayıcı raporu değil, Playnite'ın yerel sayacı olabilir (ayrı etiketlenir) */
  playtimeSource?: "provider" | "playnite_local" | "app_measured";
  /** Ubisoft: süreyi ölçen bilgisayar → saniye */
  byPc?: Record<string, number>;
  /** ISO 8601 (Nintendo ham zaman damgası) */
  firstPlayedAt?: string | null;
  lastPlayedAt?: string | null;
  /** YYYY-MM-DD (sadece gün) */
  lastPlayedDate: string | null;
  imageUrl?: string | null;
  /** Epic: oyuna ait artifact (appName) kimlikleri */
  artifactIds?: string[];
  achievements?: AchievementSummary;
}

export interface ProviderAchievement {
  id: string;
  name: string | null;
  description: string | null;
  hidden: boolean;
  xp: number | null;
  tier: string | null;
  rarityPercent: number | null;
  iconUrl: string | null;
  /** null = bilinmiyor (kilitli sayılmaz) */
  unlocked: boolean | null;
  unlockedAt: string | null;
}

export interface AchievementSummary {
  state: ValueState;
  total: number | null;
  unlocked: number | null;
  items?: ProviderAchievement[];
}

export interface DailyPlay {
  /** YYYY-MM-DD */
  date: string;
  externalGameId: string;
  title: string;
  system: string;
  seconds: number;
}

export interface CoverageInfo {
  /** Sağlayıcıdan gelen ham kayıt sayısı */
  rawRecords: number;
  /** Oyun olarak yayımlanan */
  published: number;
  /** Kapsam dışı bırakılanlar (DLC, motor varlığı, ...) ve nedeni */
  excluded: Record<string, number>;
  /** Kayıt düşürülme nedenleri (geçersiz alan vs.) */
  rejected: Record<string, number>;
}

export interface Snapshot<T> {
  platform: Platform;
  source: SourceKind;
  /** ISO */
  observedAt: string;
  /** Yalnızca TÜM sayfalar/çağrılar başarılıysa true */
  complete: boolean;
  records: T[];
  daily?: DailyPlay[];
  coverage?: CoverageInfo;
  capabilities: Record<string, ValueState>;
  warnings: string[];
}

export interface ReadTransport {
  read<T>(operation: string, args: Record<string, unknown>): Promise<T>;
}

export interface PlatformAdapter {
  getCapabilities(): Record<string, ValueState>;
  readGames(): Promise<Snapshot<ProviderGame>>;
  readAchievements?(game: ProviderGame): Promise<Snapshot<ProviderAchievement>>;
}

export type ProviderErrorCode =
  | "permission_required"
  | "reauth_required"
  | "rate_limited"
  | "unavailable"
  | "challenge"
  | "bad_response";

export class ProviderError extends Error {
  code: ProviderErrorCode;
  retryable: boolean;
  status?: number;
  constructor(code: ProviderErrorCode, message: string, opts?: { retryable?: boolean; status?: number }) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.retryable = opts?.retryable ?? (code === "rate_limited" || code === "unavailable");
    this.status = opts?.status;
  }
}

/** Epic: saniye · Nintendo: dakika. Hepsi iç tarafta tam sayı saniye. */
export function minutesToSeconds(min: unknown): number | null {
  if (typeof min !== "number" || !Number.isFinite(min) || min < 0) return null;
  const s = Math.round(min * 60);
  return Number.isSafeInteger(s) ? s : null;
}

export function toSeconds(sec: unknown): number | null {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec < 0) return null;
  const s = Math.round(sec);
  return Number.isSafeInteger(s) ? s : null;
}

/** YYYY-MM-DD doğrular; saat dilimi kaydırması yapmaz */
export function asDateOnly(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if (!m) return null;
  const y = +m[1]!, mo = +m[2]!, d = +m[3]!;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1990 || y > 2100) return null;
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function asIso(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
