/**
 * Yerel Connector tetikleme — yalnızca http://127.0.0.1:17432
 * Deep link yok (pencere açmasın). Ajan yoksa sessiz no-op.
 *
 * Canlı (https://www.npmrungame.com): tarayıcı localhost’u engelleyebilir
 * (Private Network Access). O zaman sayfa senkronu çalışmaz; Connector
 * tepsideyse arka plan zamanlayıcısı (Epic 20 dk, Nintendo 1 saat) yine günceller.
 */
export const CONNECTOR_LOCAL_ORIGIN = "http://127.0.0.1:17432";

/** Aynı platform için sayfa tetiklemeleri arası minimum süre */
export const PAGE_SYNC_COOLDOWN_MS = 5 * 60 * 1000;

const SESSION_AGENT = "npmrg.connector.localAgent";
const SESSION_SYNC_AT = "npmrg.connector.syncAt.";

export type ConnectorLocalHealth = {
  ok: boolean;
  version?: string;
  platforms?: string[];
  /** 1.2.0+: bu sürümün bağlayabildiği platformlar */
  supports?: string[];
  epicLoggedIn?: boolean;
  nintendoLoggedIn?: boolean;
  busy?: boolean;
  lastSyncAtMs?: number;
  /** 0.2.3+: panelden tek tıkla güncellenebilir */
  canUpdate?: boolean;
  /** 0.2.3+: tüm platformları tek istekle senkronlar */
  canSyncAll?: boolean;
  /** 1.0.1+: "Güncellemeleri kontrol et" (yalnızca bakar, kurmaz) */
  canCheckUpdate?: boolean;
  update?: ConnectorUpdateState | null;
};

/** idle · checking · latest · downloading · downloaded · installing · error */
export type ConnectorUpdateState = { state: string; version: string; percent?: number; error?: string };

/** "0.2.10" > "0.2.9" — eksik/bozuk sürüm 0 sayılır */
export function compareVersions(a: string, b: string): number {
  const pa = String(a || "").replace(/^v/i, "").split(".").map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "").replace(/^v/i, "").split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Sayfada ajanı yeniden yokla (oturumdaki "kapalı" önbelleğini unut) */
export function forgetConnectorLocalState() {
  try {
    sessionStorage.removeItem(SESSION_AGENT);
  } catch {
    /* ignore */
  }
}

/** Bağlı tüm platformları sırayla senkronlat (0.2.3+) */
export async function requestConnectorLocalSyncAll(): Promise<{
  started: boolean;
  skipped?: boolean;
  reason?: string;
} | null> {
  if (!import.meta.client) return null;
  try {
    const res = await fetch(`${CONNECTOR_LOCAL_ORIGIN}/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform: "all" }),
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) return null;
    const d = (await res.json()) as { ok?: boolean; started?: boolean; skipped?: boolean; reason?: string };
    if (!d?.ok) return null;
    return { started: !!d.started, skipped: !!d.skipped, reason: d.reason };
  } catch {
    return null;
  }
}

/** Connector'a "güncellemeyi indir, kur, yeniden başla" der (0.2.3+) */
export async function requestConnectorLocalUpdate(): Promise<{
  ok: boolean;
  state?: string;
} | null> {
  if (!import.meta.client) return null;
  try {
    const res = await fetch(`${CONNECTOR_LOCAL_ORIGIN}/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) return null;
    return (await res.json()) as { ok: boolean; state?: string };
  } catch {
    return null;
  }
}

/** Uygulamaya "yeni sürüm var mı" diye sor (1.0.1+). Varsa arka planda iner, kurmaz */
export async function requestConnectorLocalUpdateCheck(): Promise<ConnectorUpdateState | null> {
  if (!import.meta.client) return null;
  try {
    const res = await fetch(`${CONNECTOR_LOCAL_ORIGIN}/update/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) return null;
    return (await res.json()) as ConnectorUpdateState;
  } catch {
    return null;
  }
}

/** "Ajan yok" kararı kısa süre geçerli: Connector sonradan açılabilir, ilk istek gecikebilir */
const AGENT_DOWN_TTL_MS = 30_000;

function sessionGetAgent(): "ok" | "down" | null {
  try {
    const v = sessionStorage.getItem(SESSION_AGENT) || "";
    if (v === "ok") return "ok";
    if (v.startsWith("down:")) {
      const at = Number(v.slice(5)) || 0;
      if (Date.now() - at < AGENT_DOWN_TTL_MS) return "down";
      sessionStorage.removeItem(SESSION_AGENT);
    }
  } catch {
    /* ignore */
  }
  return null;
}

function sessionSetAgent(v: "ok" | "down") {
  try {
    sessionStorage.setItem(SESSION_AGENT, v === "down" ? `down:${Date.now()}` : "ok");
  } catch {
    /* ignore */
  }
}

function lastClientSyncAt(platform: string): number {
  try {
    return Number(sessionStorage.getItem(SESSION_SYNC_AT + platform) || 0);
  } catch {
    return 0;
  }
}

function markClientSyncAt(platform: string) {
  try {
    sessionStorage.setItem(SESSION_SYNC_AT + platform, String(Date.now()));
  } catch {
    /* ignore */
  }
}

/** Sunucu lastSync veya bu oturumdaki son istek çok yeniyse true */
export function isPageSyncOnCooldown(
  platform: "epic" | "nintendo" | "ubisoft",
  lastSyncAtMs?: number | null
): boolean {
  const now = Date.now();
  if (
    lastSyncAtMs &&
    lastSyncAtMs > 0 &&
    now - lastSyncAtMs < PAGE_SYNC_COOLDOWN_MS
  ) {
    return true;
  }
  return now - lastClientSyncAt(platform) < PAGE_SYNC_COOLDOWN_MS;
}

export async function pingConnectorLocal(
  timeoutMs = 600
): Promise<ConnectorLocalHealth | null> {
  if (!import.meta.client) return null;
  if (sessionGetAgent() === "down") return null;
  try {
    const res = await fetch(`${CONNECTOR_LOCAL_ORIGIN}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      sessionSetAgent("down");
      return null;
    }
    const data = (await res.json()) as ConnectorLocalHealth;
    sessionSetAgent("ok");
    return data;
  } catch {
    sessionSetAgent("down");
    return null;
  }
}

/**
 * Sessiz senkron. Ajan yoksa / cooldown’daysa null.
 */
export async function requestConnectorLocalSync(
  platform: "epic" | "nintendo" | "ubisoft",
  opts?: { lastSyncAtMs?: number | null }
): Promise<{ started: boolean; skipped?: boolean; reason?: string; via?: string } | null> {
  if (!import.meta.client) return null;
  if (sessionGetAgent() === "down") return null;

  if (isPageSyncOnCooldown(platform, opts?.lastSyncAtMs)) {
    return { started: false, skipped: true, reason: "cooldown", via: "local" };
  }

  const health = await pingConnectorLocal();
  if (!health?.ok) return null;

  // İstek atıldığı anda işaretle — hızlı geri dönüşlerde çift POST olmasın
  markClientSyncAt(platform);

  try {
    const res = await fetch(`${CONNECTOR_LOCAL_ORIGIN}/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform }),
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      started?: boolean;
      skipped?: boolean;
      reason?: string;
    };
    if (!data?.ok) return null;
    return {
      started: Boolean(data.started),
      skipped: Boolean(data.skipped),
      reason: data.reason,
      via: "local",
    };
  } catch {
    sessionSetAgent("down");
    return null;
  }
}
