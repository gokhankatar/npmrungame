// Firestore'a yalnızca OKUMA isteği atan küçük istemci.
import { createSign } from "node:crypto";
const env = (k: string) => String(process.env[k] || "").trim().replace(/^(["'])(.*)\1$/s, "$2").replace(/\\n/g, "\n").trim();
const cfg = { projectId: env("FIREBASE_PROJECT_ID") || "npmrungame-cc969", clientEmail: env("FIREBASE_ADMIN_CLIENT_EMAIL"), privateKey: env("FIREBASE_ADMIN_PRIVATE_KEY") };
if (!cfg.clientEmail || !cfg.privateKey) throw new Error("ayar yok");
export const ROOT = `projects/${cfg.projectId}/databases/(default)/documents`;
const BASE = `https://firestore.googleapis.com/v1/`;
let tok = { t: "", exp: 0 };
async function token() {
  if (tok.exp > Date.now() + 60_000) return tok.t;
  const now = Math.floor(Date.now() / 1000), b = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const u = `${b({ alg: "RS256", typ: "JWT" })}.${b({ iss: cfg.clientEmail, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${u}.${createSign("RSA-SHA256").update(u).sign(cfg.privateKey).toString("base64url")}` }) });
  if (!r.ok) throw new Error("token " + r.status);
  const j: any = await r.json(); tok = { t: j.access_token, exp: Date.now() + j.expires_in * 1000 }; return tok.t;
}
const READS = /:(listCollectionIds|runAggregationQuery|batchGet)$/;
export async function call(path: string, body?: unknown): Promise<any> {
  if (body && !READS.test(path)) throw new Error("yalnızca okuma");
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000) });
      if (r.ok) return await r.json();
      const t = await r.text();
      if (r.status === 429 || r.status >= 500) throw new Error(`gecici ${r.status}`);
      throw Object.assign(new Error(`${r.status} ${t.slice(0, 300)}`), { kalici: true });
    } catch (e: any) { if (e.kalici || i >= 5) throw e; await new Promise((x) => setTimeout(x, 500 * 2 ** i)); }
  }
}
export const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
export async function subs(doc: string, readTime: string): Promise<string[]> {
  const out: string[] = []; let pageToken: string | undefined;
  do { const r = await call(`${ROOT}${doc ? "/" + enc(doc) : ""}:listCollectionIds`, { pageSize: 300, pageToken, readTime }); out.push(...(r.collectionIds || [])); pageToken = r.nextPageToken; } while (pageToken);
  return out;
}
export async function count(id: string, all: boolean, readTime: string): Promise<number> {
  const r = await call(`${ROOT}:runAggregationQuery`, { readTime, structuredAggregationQuery: { aggregations: [{ alias: "n", count: {} }], structuredQuery: { from: [{ collectionId: id, allDescendants: all }] } } });
  return Number(r.find((x: any) => x.result)?.result.aggregateFields.n.integerValue ?? 0);
}
