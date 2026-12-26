/**
 * HltbDurationProvider — HowLongToBeat adaptörü. docs/Hltb.md madde 2–3/5–6.
 *
 * ÖNEMLİ (izin ve etik):
 *  - Varsayılan KAPALI. Yalnızca HLTB'den yazılı izin / lisanslı veri beslemesi varken açılır.
 *  - Açılması için İKİ ortam değişkeni birden gerekir:
 *      HLTB_ENABLED=1                      (feature flag)
 *      HLTB_API_BASE=<lisanslı uç adresi>  (herkese açık site DEĞİL; izinli/partner uç)
 *      HLTB_API_KEY=<anahtar>              (gerekiyorsa)
 *  - CAPTCHA / bot-challenge / rate-limit aşma YOK. Bu adaptör onların korumalı herkese
 *    açık ucunu kazımaz; yalnızca lisanslı bir uca gider. Böyle bir uç yoksa adaptör kapalıdır.
 *  - 401/403 → dur (kalıcı). 429 → Retry-After'a uy, tekrar deneme bu adaptörün dışında (kuyrukta).
 *  - İzin doğrulanmadan toplu çekim/production yayını yapılmaz (registry kapalı sağlayıcıyı çağırmaz).
 */
import type { DurationQuery, GameDuration, GameDurationProvider } from "./types";

class HltbNotPermittedError extends Error {
  constructor() {
    super("hltb_disabled");
    this.name = "HltbNotPermittedError";
  }
}

/** 429 geldiğinde çağıranın bekleyip tekrar denemesi için taşınan bilgi. */
export class HltbRateLimited extends Error {
  retryAfterMs: number;
  constructor(retryAfterMs: number) {
    super("hltb_rate_limited");
    this.name = "HltbRateLimited";
    this.retryAfterMs = retryAfterMs;
  }
}

/** 401/403: erişim yok/engellendi — kalıcı dur. */
export class HltbForbidden extends Error {
  status: number;
  constructor(status: number) {
    super("hltb_forbidden");
    this.name = "HltbForbidden";
    this.status = status;
  }
}

type HltbRow = {
  id?: string | number;
  mainSeconds?: number | null;
  mainExtraSeconds?: number | null;
  completionistSeconds?: number | null;
  confidence?: number;
  url?: string | null;
};

export class HltbDurationProvider implements GameDurationProvider {
  readonly id = "hltb" as const;

  private base = (process.env.HLTB_API_BASE || "").replace(/\/$/, "");
  private key = process.env.HLTB_API_KEY || "";

  isEnabled(): boolean {
    // Üçü birden: flag açık + lisanslı uç tanımlı. Herkese açık siteyi ASLA kullanmaz.
    return process.env.HLTB_ENABLED === "1" && this.base.length > 0;
  }

  async search(q: DurationQuery): Promise<GameDuration[]> {
    if (!this.isEnabled()) throw new HltbNotPermittedError();
    const url = `${this.base}/search?title=${encodeURIComponent(q.title)}${q.releaseYear ? `&year=${q.releaseYear}` : ""}`;
    const rows = await this.call(url);
    return rows.map((r) => this.toDuration(q.title.toLowerCase(), r));
  }

  async getById(providerGameId: string): Promise<GameDuration | null> {
    if (!this.isEnabled()) throw new HltbNotPermittedError();
    const rows = await this.call(`${this.base}/game/${encodeURIComponent(providerGameId)}`);
    const r = rows[0];
    return r ? this.toDuration(providerGameId, r) : null;
  }

  /** Lisanslı uca tek istek. 401/403'te durur, 429'da Retry-After taşır. */
  private async call(url: string): Promise<HltbRow[]> {
    const res = await fetch(url, {
      headers: this.key ? { Authorization: `Bearer ${this.key}` } : {},
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401 || res.status === 403) throw new HltbForbidden(res.status);
    if (res.status === 429) {
      const ra = Number(res.headers.get("retry-after")) || 60;
      throw new HltbRateLimited(ra * 1000);
    }
    if (!res.ok) throw new Error(`hltb_http_${res.status}`);
    const data = (await res.json()) as HltbRow[] | { results?: HltbRow[] };
    return Array.isArray(data) ? data : data.results || [];
  }

  private toDuration(gameId: string, r: HltbRow): GameDuration {
    return {
      gameId,
      provider: "hltb",
      providerGameId: String(r.id ?? gameId),
      mainSeconds: r.mainSeconds ?? null,
      mainExtraSeconds: r.mainExtraSeconds ?? null,
      completionistSeconds: r.completionistSeconds ?? null,
      fetchedAt: Date.now(),
      matchConfidence: typeof r.confidence === "number" ? r.confidence : 0.5,
      sourceUrl: r.url ?? null,
    };
  }
}
