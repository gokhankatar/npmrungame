/**
 * Belge deposunun ortak dili (tablo: docs). Site, api ve aktarma betiği aynı biçimi kullanır.
 * Yol: "koleksiyon/kimlik" ya da "koleksiyon/kimlik/alt/kimlik".
 */

/** Tarih, JSON içinde { "$ts": "2026-12-20T10:00:00.000Z" } olarak durur */
export const TS = "$ts";
/** Yazarken sunucunun hesapladığı değerler: { "$op": "now" } · { "$op": "union", "values": […] } */
export const OP = "$op";

export type DocData = Record<string, unknown>;

export type DocWrite =
  | {
      type: "set";
      path: string;
      data: DocData;
      /** Yalnızca bu alanlar yazılır ("a.b" iç alan); data'da olmayan alan silinir. Verilmezse belge baştan yazılır */
      mask?: string[];
      mustExist?: boolean;
      mustNotExist?: boolean;
      /** Belge okunduğundan beri değiştiyse yazılmaz (409) */
      ifRev?: string;
    }
  | { type: "delete"; path: string; mustExist?: boolean };

export type DocFilter = { field: string; op: "==" | ">" | ">=" | "<" | "<="; value: unknown };
export type DocQuery = { collection: string; where?: DocFilter[]; orderBy?: { field: string; dir: "asc" | "desc" }; limit?: number; fields?: string[] };
export type DocRow = { id: string; data: DocData; rev: string; createdAt: string };

const SEGMENT = /^(?!\.{1,2}$)[^/\u0000-\u001f]{1,300}$/;
const valid = (parts: string[]) => parts.length <= 8 && parts.every((p) => SEGMENT.test(p)) && parts.join("/").length <= 400;
export const isCollectionPath = (p: string) => valid(p.split("/")) && p.split("/").length % 2 === 1;
export const isDocPath = (p: string) => valid(p.split("/")) && p.split("/").length % 2 === 0;

export function splitPath(path: string): { collection: string; id: string } {
  const i = path.lastIndexOf("/");
  return { collection: path.slice(0, i), id: path.slice(i + 1) };
}

/** "a.b" → ["a","b"]; noktalı alan adı `a.b` biçiminde ters tırnakla yazılır */
export function fieldPath(path: string): string[] {
  const out: string[] = [];
  for (const m of path.matchAll(/`((?:[^`\\]|\\.)+)`|([^.`]+)/g)) out.push(m[1] != null ? m[1].replace(/\\(.)/g, "$1") : m[2]!);
  if (!out.length || out.some((k) => k === "__proto__" || k === "constructor" || k === "prototype")) throw new Error("bad_field");
  return out;
}
export const quoteField = (name: string) => (/^[^.`\\]+$/.test(name) ? name : `\`${name.replace(/([`\\])/g, "\\$1")}\``);

export const isMap = (v: unknown): v is DocData => !!v && typeof v === "object" && !Array.isArray(v);
export const isTs = (v: unknown): v is { $ts: string } => isMap(v) && typeof v[TS] === "string";

export function getField(data: unknown, path: string[]): unknown {
  let cur = data;
  for (const k of path) {
    if (!isMap(cur) || !Object.hasOwn(cur, k)) return undefined;
    cur = cur[k];
  }
  return cur;
}

/** undefined = alanı sil */
export function setField(data: DocData, path: string[], value: unknown): void {
  let cur = data;
  for (const k of path.slice(0, -1)) {
    const next = Object.hasOwn(cur, k) ? cur[k] : undefined;
    if (isMap(next) && !isTs(next)) cur = next;
    else if (value === undefined) return;
    else cur = cur[k] = {};
  }
  const last = path[path.length - 1]!;
  if (value === undefined) delete cur[last];
  else cur[last] = value;
}

/** Aynı veri mi (anahtar sırası önemsiz) */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  if (!isMap(a) || !isMap(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && sameValue(a[k], b[k]));
}

/** Date → { $ts }, undefined alanlar atılır */
export function encodeDoc(v: unknown): unknown {
  if (v instanceof Date) return { [TS]: v.toISOString() };
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : encodeDoc(x)));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, encodeDoc(x)]));
  return v;
}

/** { $ts } → f(ISO) */
export function decodeDoc(v: unknown, f: (iso: string) => unknown): unknown {
  if (isTs(v)) return f(v.$ts);
  if (Array.isArray(v)) return v.map((x) => decodeDoc(x, f));
  if (isMap(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decodeDoc(x, f)]));
  return v;
}
