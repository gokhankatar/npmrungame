/**
 * Tarayıcının belge deposu: profil, arkadaşlık, bildirim, blog, ayarlar… (PostgreSQL, apps/api docs tablosu).
 * Bütün istekler /api/docs'tan geçer; kimin neyi okuyup yazabileceğine sunucu karar verir (docs.rules.ts).
 * Yol parçaları sırayla verilir: doc(db, "registered_users", uid, "social", other)
 */
import { decodeDoc, quoteField, setField, fieldPath, type DocFilter, type DocQuery, type DocRow, type DocWrite } from "../../../../packages/shared/src/docs";

/** Depo yalnızca tarayıcıda vardır; sunucu çiziminde $db boştur */
export type Db = { readonly kind: "db" };
export const db: Db = { kind: "db" };
type Data = Record<string, any>;

export class CollectionReference {
  constructor(readonly path: string) {}
  get id() {
    return this.path.slice(this.path.lastIndexOf("/") + 1);
  }
}
export class DocumentReference {
  constructor(readonly path: string) {}
  get id() {
    return this.path.slice(this.path.lastIndexOf("/") + 1);
  }
}
export class Query {
  constructor(readonly q: DocQuery) {}
}
type Parent = Db | CollectionReference | DocumentReference;
const join = (p: Parent, parts: string[]) => {
  if (parts.some((x) => !x || x.includes("/"))) throw new DocsError("invalid-argument", "bad_path");
  return [...("path" in p ? [p.path] : []), ...parts].join("/");
};
const ID = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => ID[b % ID.length]).join("");

export const collection = (parent: Parent, ...parts: string[]) => new CollectionReference(join(parent, parts));
/** doc(koleksiyon) yeni kimlik üretir */
export const doc = (parent: Parent, ...parts: string[]) => new DocumentReference(join(parent, parts.length || !(parent instanceof CollectionReference) ? parts : [newId()]));

// ---------------------------------------------------------------- değerler

export class Timestamp {
  constructor(readonly seconds: number, readonly nanoseconds: number) {}
  static fromMillis(ms: number) {
    const seconds = Math.floor(ms / 1000);
    return new Timestamp(seconds, Math.round((ms - seconds * 1000) * 1e6));
  }
  static fromDate(d: Date) {
    return Timestamp.fromMillis(d.getTime());
  }
  static now() {
    return Timestamp.fromMillis(Date.now());
  }
  toMillis() {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6);
  }
  toDate() {
    return new Date(this.toMillis());
  }
}

class FieldOp {
  constructor(readonly op: "now" | "union" | "delete", readonly values: unknown[] = []) {}
}
/** Yazıldığı andaki sunucu saati */
export const serverTimestamp = (): any => new FieldOp("now");
export const deleteField = (): any => new FieldOp("delete");
/** Listede yoksa ekler */
export const arrayUnion = (...values: unknown[]): any => new FieldOp("union", values);

/** Yerel saat karşılığı: sunucuya giden sunucu saati işaretini ekranda kullanmak için */
export const isServerTimestamp = (v: unknown) => v instanceof FieldOp && v.op === "now";

function encode(v: unknown): unknown {
  if (v instanceof Timestamp) return { $ts: v.toDate().toISOString() };
  if (v instanceof Date) return { $ts: v.toISOString() };
  if (v instanceof FieldOp) {
    if (v.op === "delete") throw new DocsError("invalid-argument", "deleteField yalnızca güncellemede kullanılır");
    return v.op === "now" ? { $op: "now" } : { $op: "union", values: v.values.map(encode) };
  }
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : encode(x)));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, encode(x)]));
  return v;
}
const isDelete = (v: unknown) => v instanceof FieldOp && v.op === "delete";
const isMap = (v: unknown): v is Data => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Timestamp) && !(v instanceof Date) && !(v instanceof FieldOp);

function setOp(ref: DocumentReference, data: Data, merge: boolean): DocWrite {
  if (!merge) return { type: "set", path: ref.path, data: encode(data) as Data };
  const mask: string[] = [], out: Data = {};
  const walk = (v: Data, path: string[]) => {
    for (const [k, x] of Object.entries(v)) {
      if (x === undefined) continue;
      const at = [...path, k];
      if (isMap(x) && Object.keys(x).length) walk(x, at);
      else {
        mask.push(at.map(quoteField).join("."));
        if (!isDelete(x)) setField(out, at, encode(x));
      }
    }
  };
  walk(data, []);
  return { type: "set", path: ref.path, data: out, mask };
}
/** "a.b" iç alanı değiştirir; belge yoksa hata verir */
function updateOp(ref: DocumentReference, data: Data): DocWrite {
  const mask: string[] = [], out: Data = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    mask.push(k);
    if (!isDelete(v)) setField(out, fieldPath(k), encode(v));
  }
  return { type: "set", path: ref.path, data: out, mask, mustExist: true };
}

// ---------------------------------------------------------------- istekler

const CODES: Record<number, string> = { 400: "invalid-argument", 401: "unauthenticated", 403: "permission-denied", 404: "not-found", 409: "already-exists", 429: "resource-exhausted" };
export class DocsError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

let token: () => Promise<string | null> = async () => null;
/** Uygulama açılırken bir kez (plugins/1.session.client.ts) */
export function setupDocs(o: { token: typeof token }) {
  token = o.token;
}

async function call<T>(op: "get" | "list" | "count" | "commit", body: Data): Promise<T> {
  const t = await token();
  try {
    return (await $fetch(`/api/docs/${op}`, { method: "POST", body, headers: t ? { Authorization: `Bearer ${t}` } : {}, timeout: 25_000, retry: 0 })) as T;
  } catch (e: any) {
    const status = Number(e?.statusCode || e?.response?.status) || 0;
    throw new DocsError(CODES[status] || "unavailable", String(e?.data?.statusMessage || e?.statusMessage || e?.message || "docs_failed"));
  }
}

export class DocumentSnapshot {
  constructor(readonly ref: DocumentReference, private readonly row: DocRow | undefined) {}
  get id() {
    return this.ref.id;
  }
  exists() {
    return !!this.row;
  }
  data(): any {
    return this.row && decodeDoc(this.row.data, (iso) => Timestamp.fromMillis(Date.parse(iso)));
  }
}
export class QuerySnapshot {
  constructor(readonly docs: DocumentSnapshot[]) {}
  get size() {
    return this.docs.length;
  }
  get empty() {
    return !this.docs.length;
  }
  forEach(fn: (d: DocumentSnapshot) => void) {
    this.docs.forEach(fn);
  }
}

/** Aynı anda istenen belgeler tek istekte gider */
let waiting: { path: string; ok: (r: DocRow | undefined) => void; no: (e: unknown) => void }[] = [];
async function flush() {
  const jobs = waiting;
  waiting = [];
  for (let i = 0; i < jobs.length; i += 100) void load(jobs.slice(i, i + 100));
}
async function load(jobs: typeof waiting) {
  try {
    const rows = await call<Record<string, DocRow>>("get", { paths: [...new Set(jobs.map((j) => j.path))] });
    for (const j of jobs) j.ok(rows[j.path]);
  } catch (e) {
    // Birine izin yoksa ötekiler etkilenmesin
    if (jobs.length > 1 && (e as DocsError).code === "permission-denied") jobs.forEach((j) => void load([j]));
    else jobs.forEach((j) => j.no(e));
  }
}
export async function getDoc(ref: DocumentReference): Promise<DocumentSnapshot> {
  const row = await new Promise<DocRow | undefined>((ok, no) => {
    if (!waiting.length) queueMicrotask(flush);
    waiting.push({ path: ref.path, ok, no });
  });
  return new DocumentSnapshot(ref, row);
}

const toQuery = (x: Query | CollectionReference): DocQuery => (x instanceof Query ? x.q : { collection: x.path });
export async function getDocs(source: Query | CollectionReference): Promise<QuerySnapshot> {
  const q = toQuery(source);
  const rows = await call<DocRow[]>("list", q);
  return new QuerySnapshot(rows.map((r) => new DocumentSnapshot(new DocumentReference(`${q.collection}/${r.id}`), r)));
}
export async function getCountFromServer(source: Query | CollectionReference) {
  const { count } = await call<{ count: number }>("count", toQuery(source));
  return { data: () => ({ count }) };
}

type Constraint = (q: DocQuery) => DocQuery;
export const where = (field: string, op: DocFilter["op"], value: unknown): Constraint => (q) => ({ ...q, where: [...(q.where ?? []), { field, op, value: encode(value) }] });
export const orderBy = (field: string, dir: "asc" | "desc" = "asc"): Constraint => (q) => ({ ...q, orderBy: { field, dir } });
export const limit = (n: number): Constraint => (q) => ({ ...q, limit: n });
export const query = (source: Query | CollectionReference, ...parts: Constraint[]) => new Query(parts.reduce((q, f) => f(q), toQuery(source)));

// ---------------------------------------------------------------- yazma

/** Hepsi yazılır ya da hiçbiri (en çok 500) */
export function writeBatch(_: Db) {
  const writes: DocWrite[] = [];
  const batch = {
    set: (ref: DocumentReference, data: Data, o?: { merge?: boolean }) => (writes.push(setOp(ref, data, !!o?.merge)), batch),
    update: (ref: DocumentReference, data: Data) => (writes.push(updateOp(ref, data)), batch),
    delete: (ref: DocumentReference) => (writes.push({ type: "delete", path: ref.path }), batch),
    commit: async (): Promise<void> => {
      if (writes.length) await call("commit", { writes });
    },
  };
  return batch;
}
export const setDoc = (ref: DocumentReference, data: Data, o?: { merge?: boolean }) => writeBatch(db).set(ref, data, o).commit();
export const updateDoc = (ref: DocumentReference, data: Data) => writeBatch(db).update(ref, data).commit();
export const deleteDoc = (ref: DocumentReference) => writeBatch(db).delete(ref).commit();
export async function addDoc(col: CollectionReference, data: Data): Promise<DocumentReference> {
  const ref = doc(col);
  await call("commit", { writes: [{ type: "set", path: ref.path, data: encode(data), mustNotExist: true }] });
  return ref;
}
