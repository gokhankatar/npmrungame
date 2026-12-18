import { createSign } from "node:crypto";

/**
 * Minimal Firestore REST yönetici istemcisi (firebase-admin bağımlılığı olmadan).
 * - Üretim: servis hesabı JWT (FIREBASE_ADMIN_CLIENT_EMAIL / FIREBASE_ADMIN_PRIVATE_KEY)
 * - Test: FIRESTORE_EMULATOR_HOST ayarlıysa emülatöre `Bearer owner` ile yazar (kurallar atlanır)
 * Yalnızca sunucu tarafından kullanılır; hiçbir kimlik bilgisi loglanmaz.
 */

export interface AdminConfig {
  projectId: string;
  emulatorHost?: string;
  clientEmail?: string;
  privateKey?: string;
}

/** Çevre değişkenine yapıştırılırken eklenen tırnak/boşlukları ve `\n` kaçışlarını temizler */
function cleanSecret(raw: string | undefined): string | undefined {
  let v = String(raw || "").trim();
  if (
    v.length > 1 &&
    ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
  ) {
    v = v.slice(1, -1).trim();
  }
  v = v.replace(/\\n/g, "\n").replace(/\r/g, "").trim();
  return v || undefined;
}

export function adminConfig(env: Record<string, string | undefined> = process.env): AdminConfig {
  return {
    projectId: cleanSecret(env.FIREBASE_PROJECT_ID) || "npmrungame-cc969",
    emulatorHost: env.FIRESTORE_EMULATOR_HOST || undefined,
    clientEmail: cleanSecret(env.FIREBASE_ADMIN_CLIENT_EMAIL),
    privateKey: cleanSecret(env.FIREBASE_ADMIN_PRIVATE_KEY),
  };
}

export function firestoreAdminConfigured(cfg = adminConfig()) {
  return !!cfg.emulatorHost || !!(cfg.clientEmail && cfg.privateKey);
}

let tokenCache: { token: string; exp: number } | null = null;

async function accessToken(cfg: AdminConfig): Promise<string> {
  if (cfg.emulatorHost) return "owner";
  if (tokenCache && tokenCache.exp > Date.now() + 60_000) return tokenCache.token;
  if (!cfg.clientEmail || !cfg.privateKey) throw new Error("firestore_admin_not_configured");
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: cfg.clientEmail,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(cfg.privateKey).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${sig}`,
    }),
  });
  if (!res.ok) throw new Error(`firestore_admin_token_${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

// ---------------------------------------------------------------- değer kodlama

export function encodeValue(v: unknown): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  if (typeof v === "object") {
    const fields: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (val !== undefined) fields[k] = encodeValue(val);
    }
    return { mapValue: { fields } };
  }
  throw new Error("unsupported_value");
}

export function decodeValue(v: any): any {
  if (!v || typeof v !== "object") return null;
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  return null;
}

export function decodeFields(fields: Record<string, any>): Record<string, any> {
  const o: Record<string, any> = {};
  for (const [k, val] of Object.entries(fields)) o[k] = decodeValue(val);
  return o;
}

// ---------------------------------------------------------------- işlemler

export type WriteOp =
  | {
      type: "set";
      path: string;
      data: Record<string, unknown>;
      /** Verilirse yalnızca bu alanlar güncellenir (doc silinmez) */
      updateMask?: string[];
      mustExist?: boolean;
      mustNotExist?: boolean;
      ifUpdateTime?: string;
    }
  | { type: "delete"; path: string; mustExist?: boolean };

export class FirestoreError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function endpoints(cfg: AdminConfig) {
  const root = `projects/${cfg.projectId}/databases/(default)/documents`;
  const origin = cfg.emulatorHost ? `http://${cfg.emulatorHost}` : "https://firestore.googleapis.com";
  return { root, base: `${origin}/v1/${root}`, origin };
}

async function call(cfg: AdminConfig, url: string, init: RequestInit = {}) {
  const token = await accessToken(cfg);
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (res.status === 404) return null;
  const text = await res.text();
  if (!res.ok) {
    // ayrıntı (ham yanıt) loglanmaz/yansıtılmaz
    throw new FirestoreError(res.status, `firestore_${res.status}`);
  }
  return text ? JSON.parse(text) : {};
}

export async function fsGet(path: string, cfg = adminConfig()): Promise<Record<string, any> | null> {
  const { base } = endpoints(cfg);
  const j = await call(cfg, `${base}/${path}`);
  return j && j.fields ? decodeFields(j.fields) : j ? {} : null;
}

/** updateTime ile birlikte (iyimser eşzamanlılık için) */
export async function fsGetMeta(
  path: string,
  cfg = adminConfig()
): Promise<{ data: Record<string, any>; updateTime: string } | null> {
  const { base } = endpoints(cfg);
  const j = await call(cfg, `${base}/${path}`);
  if (!j) return null;
  return { data: j.fields ? decodeFields(j.fields) : {}, updateTime: j.updateTime };
}

/** Eşitlik sorgusu: collection içinde field == value */
export async function fsQueryEq(
  collection: string,
  field: string,
  value: string,
  cfg = adminConfig()
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const { origin } = endpoints(cfg);
  const j = await call(cfg, `${origin}/v1/projects/${cfg.projectId}/databases/(default)/documents:runQuery`, {
    method: "POST",
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } } },
        limit: 100,
      },
    }),
  });
  const rows = Array.isArray(j) ? j : [];
  return rows
    .filter((r: any) => r.document)
    .map((r: any) => ({
      id: String(r.document.name).split("/").pop()!,
      data: decodeFields(r.document.fields || {}),
    }));
}

export async function fsCommit(ops: WriteOp[], cfg = adminConfig()): Promise<void> {
  if (!ops.length) return;
  const { base, root, origin } = endpoints(cfg);
  const writes = ops.map((op) => {
    const name = `${root}/${op.path}`;
    const precondition =
      (op as any).ifUpdateTime
        ? { currentDocument: { updateTime: (op as any).ifUpdateTime } }
        : op.mustExist
          ? { currentDocument: { exists: true } }
          : (op as any).mustNotExist
            ? { currentDocument: { exists: false } }
            : {};
    if (op.type === "delete") return { delete: name, ...precondition };
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(op.data)) if (v !== undefined) fields[k] = encodeValue(v);
    const maskPaths =
      Array.isArray(op.updateMask) && op.updateMask.length
        ? op.updateMask
        : Object.keys(fields);
    return {
      update: { name, fields },
      updateMask: { fieldPaths: maskPaths },
      ...precondition,
    };
  });
  void base;
  await call(cfg, `${origin}/v1/projects/${cfg.projectId}/databases/(default)/documents:commit`, {
    method: "POST",
    body: JSON.stringify({ writes }),
  });
}

/**
 * Çoklu okuma (documents:batchGet): 100'lük gruplar halinde.
 * Dönüş: bulunan dokümanlar, yol ("koleksiyon/kimlik") → veri. Olmayanlar haritada yer almaz.
 */
export async function fsBatchGet(
  paths: string[],
  cfg = adminConfig()
): Promise<Map<string, Record<string, any>>> {
  const { root, origin } = endpoints(cfg);
  const out = new Map<string, Record<string, any>>();
  const prefix = `${root}/`;
  for (let i = 0; i < paths.length; i += 100) {
    const part = paths.slice(i, i + 100);
    const j = await call(cfg, `${origin}/v1/projects/${cfg.projectId}/databases/(default)/documents:batchGet`, {
      method: "POST",
      body: JSON.stringify({ documents: part.map((p) => `${root}/${p}`) }),
    });
    for (const r of Array.isArray(j) ? j : []) {
      if (!r?.found?.name) continue;
      const name = String(r.found.name);
      out.set(name.startsWith(prefix) ? name.slice(prefix.length) : name, decodeFields(r.found.fields || {}));
    }
  }
  return out;
}

/** Koleksiyon dokümanlarını (kimlik + seçili alanlar) sayfalayarak listeler */
export async function fsList(
  collectionPath: string,
  fieldMask: string[] = [],
  cfg = adminConfig()
): Promise<Array<{ id: string; data: Record<string, any>; createTime?: string }>> {
  const { base } = endpoints(cfg);
  const out: Array<{ id: string; data: Record<string, any>; createTime?: string }> = [];
  let pageToken = "";
  for (let i = 0; i < 100; i++) {
    const q = new URLSearchParams({ pageSize: "300" });
    for (const f of fieldMask) q.append("mask.fieldPaths", f);
    if (pageToken) q.set("pageToken", pageToken);
    const j = await call(cfg, `${base}/${collectionPath}?${q}`);
    if (!j) break;
    for (const d of j.documents || []) {
      out.push({
        id: String(d.name).split("/").pop()!,
        data: decodeFields(d.fields || {}),
        createTime: d.createTime ? String(d.createTime) : undefined,
      });
    }
    pageToken = j.nextPageToken || "";
    if (!pageToken) break;
  }
  return out;
}

/**
 * Sayım (aggregation): belge başına değil, 1000 dizin girdisi başına 1 okuma ücretlenir.
 * collectionPath: "user_games/UID/completed_games" gibi; whereEq: isteğe bağlı alan == değer.
 */
export async function fsCount(
  collectionPath: string,
  whereEq?: { field: string; value: string },
  cfg = adminConfig()
): Promise<number> {
  const { base } = endpoints(cfg);
  const parts = collectionPath.split("/");
  const collectionId = parts.pop()!;
  const parent = parts.length ? `${base}/${parts.join("/")}` : base;
  const structuredQuery: Record<string, unknown> = { from: [{ collectionId }] };
  if (whereEq) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: whereEq.field },
        op: "EQUAL",
        value: { stringValue: whereEq.value },
      },
    };
  }
  const j = await call(cfg, `${parent}:runAggregationQuery`, {
    method: "POST",
    body: JSON.stringify({
      structuredAggregationQuery: { structuredQuery, aggregations: [{ alias: "n", count: {} }] },
    }),
  });
  const row = Array.isArray(j) ? j.find((r: any) => r?.result) : null;
  const v = row?.result?.aggregateFields?.n?.integerValue;
  return Number(v || 0) || 0;
}

/**
 * Metin alanında "büyük ya da eşit" sorgusu (ör. ISO tarih ≥ "2026-12-15").
 * collectionPath: "user_platform_games/UID/epic" gibi; yalnızca eşleşen dokümanlar okunur (ücretlenir).
 */
export async function fsQueryGte(
  collectionPath: string,
  field: string,
  value: string,
  max = 50,
  cfg = adminConfig()
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const { base } = endpoints(cfg);
  const parts = collectionPath.split("/");
  const collectionId = parts.pop()!;
  const parent = parts.length ? `${base}/${parts.join("/")}` : base;
  const j = await call(cfg, `${parent}:runQuery`, {
    method: "POST",
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: { field: { fieldPath: field }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: value } },
        },
        limit: max,
      },
    }),
  });
  const rows = Array.isArray(j) ? j : [];
  return rows
    .filter((r: any) => r.document)
    .map((r: any) => ({
      id: String(r.document.name).split("/").pop()!,
      data: decodeFields(r.document.fields || {}),
    }));
}

/** 400'lük gruplar halinde yazar (REST commit sınırı 500) */
export async function fsCommitChunked(ops: WriteOp[], chunk = 400, cfg = adminConfig()) {
  for (let i = 0; i < ops.length; i += chunk) await fsCommit(ops.slice(i, i + chunk), cfg);
}
