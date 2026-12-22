/**
 * Belge deposu (sunucu): profil, arkadaşlık, bildirim, platform verisi, tarama durumu…
 * Veri PostgreSQL'de, apps/api üzerinden (docs tablosu). Sunucu kuralların dışındadır; tarayıcının yolu /api/docs.
 * Tarihler ISO metni olarak döner; yazarken Date verilir.
 */
import { decodeDoc, encodeDoc, quoteField, type DocFilter, type DocQuery, type DocRow, type DocWrite } from "../../../../../packages/shared/src/docs";
import { apiFetch } from "../integrations/api/apiClient";

type Data = Record<string, any>;
const as = { server: true };
const TIMEOUT = 25_000;
const PAGE = 400;

/** 404: mustExist tutmadı · 409: belge değişmiş ya da zaten var */
export class DocError extends Error {
  constructor(readonly status: number, code: string) {
    super(code);
  }
}

async function call<T>(op: "get" | "list" | "count" | "commit", body: object): Promise<T> {
  try {
    return await apiFetch<T>(`/internal/docs/${op}`, { method: "POST", body: { as, ...body }, timeout: TIMEOUT });
  } catch (e: any) {
    throw new DocError(Number(e?.statusCode) || 502, `docs_${e?.statusMessage || "failed"}`);
  }
}
const decode = (r: DocRow) => decodeDoc(r.data, (iso) => iso) as Data;

export async function docBatchGet(paths: string[]): Promise<Map<string, Data>> {
  const out = new Map<string, Data>();
  for (let i = 0; i < paths.length; i += PAGE) {
    const rows = await call<Record<string, DocRow>>("get", { paths: paths.slice(i, i + PAGE) });
    for (const [path, r] of Object.entries(rows)) out.set(path, decode(r));
  }
  return out;
}

export async function docGet(path: string): Promise<Data | null> {
  return (await docGetMeta(path))?.data ?? null;
}

/** rev ile birlikte ("okuduğumdan beri değişmediyse yaz" için) */
export async function docGetMeta(path: string): Promise<{ data: Data; rev: string; createTime?: string } | null> {
  const r = (await call<Record<string, DocRow>>("get", { paths: [path] }))[path];
  return r ? { data: decode(r), rev: r.rev, createTime: r.createdAt } : null;
}

const query = async (q: DocQuery) => (await call<DocRow[]>("list", q)).map((r) => ({ id: r.id, data: decode(r), createTime: r.createdAt }));

/** Koleksiyonun belgeleri; fields verilirse yalnızca o alanlar */
/** Serbest sorgu (sıralama + koşul + sınır) */
export const docQuery = (q: DocQuery) => query(q);
export const docList = (collection: string, fields: string[] = []) => query({ collection, ...(fields.length ? { fields } : {}) });
export const docQueryEq = (collection: string, field: string, value: string) => query({ collection, where: [{ field, op: "==", value }], limit: 100 });
/** Metin alanında "büyük ya da eşit" (ör. ISO tarih ≥ "2026-12-15") */
export const docQueryGte = (collection: string, field: string, value: string, max = 50) =>
  query({ collection, where: [{ field, op: ">=", value }], orderBy: { field, dir: "asc" }, limit: max });

export function docCount(collection: string, whereEq?: { field: string; value: string }): Promise<number> {
  const where: DocFilter[] = whereEq ? [{ field: whereEq.field, op: "==", value: whereEq.value }] : [];
  return call<{ count: number }>("count", { collection, where }).then((r) => r.count);
}

/** set yalnızca verilen alanlara dokunur; mask'ta olup data'da olmayan alan silinir */
export type WriteOp =
  | { type: "set"; path: string; data: Record<string, unknown>; mask?: string[]; mustExist?: boolean; mustNotExist?: boolean; ifRev?: string }
  | { type: "delete"; path: string; mustExist?: boolean };

/** Hepsi yazılır ya da hiçbiri */
export async function docCommit(ops: WriteOp[]): Promise<void> {
  if (!ops.length) return;
  const writes = ops.map((op): DocWrite => {
    if (op.type === "delete") return op;
    const data = encodeDoc(op.data) as Record<string, unknown>;
    return { ...op, data, mask: op.mask?.length ? op.mask : Object.keys(data).map(quoteField) };
  });
  await call("commit", { writes });
}

export async function docCommitChunked(ops: WriteOp[], chunk = PAGE) {
  for (let i = 0; i < ops.length; i += chunk) await docCommit(ops.slice(i, i + chunk));
}
