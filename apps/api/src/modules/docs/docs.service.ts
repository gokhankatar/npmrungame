import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@npmrungame/db";
import {
  fieldPath, getField, isMap, isTs, OP, sameValue, setField, splitPath, TS,
  type DocData, type DocFilter, type DocQuery, type DocRow, type DocWrite,
} from "@npmrungame/shared/docs";
import { ENV, type Env } from "../../config/env.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { LiveService } from "../live/live.service.js";
import { canRead, canWrite, cleanValue, type Who } from "./docs.rules.js";
import { capsFor, normalizeRolePerms, staffKind, type RolePerms } from "@npmrungame/shared/rolePerms";

/** "server": sitenin sunucusu (kurallar uygulanmaz). Üye kimliği ya da null (misafir): kurallar uygulanır */
export type As = { server: true } | { uid: string | null };
type Raw = { collection: string; id: string; data: DocData; rev: bigint; created_at: Date };
const MAX_BYTES = 1_000_000;
const INBOX = /^registered_users\/([^/]+)\/(?:social|notifications)$/;

@Injectable()
export class DocsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LiveService) private readonly live: LiveService,
    @Inject(ENV) private readonly env: Env
  ) {}

  async get(as: As, paths: string[]): Promise<Record<string, DocRow>> {
    const rows = await this.load(this.prisma, paths);
    const who = await this.who(as);
    const out: Record<string, DocRow> = {};
    for (const p of paths) {
      const r = rows.get(p);
      if (who && !canRead(who, { kind: "get", path: p.split("/"), data: r?.data ?? null })) throw new ForbiddenException("forbidden");
      if (r) out[p] = toRow(r);
    }
    return out;
  }

  async list(as: As, q: DocQuery): Promise<DocRow[]> {
    await this.checkList(as, q.collection);
    const filters = (q.where ?? []).map((f) => ({ ...f, path: fieldPath(f.field) }));
    // Düz eşitlik veritabanında elenir, kalanı burada
    const eq = filters.filter((f) => f.op === "==" && f.path.length === 1 && f.value !== null);
    const contains = Prisma.sql`${JSON.stringify(Object.fromEntries(eq.map((f) => [f.path[0]!, f.value])))}::jsonb`;
    const rows = await this.prisma.$queryRaw<Raw[]>`
      SELECT collection, id, data, rev, created_at FROM docs
      WHERE collection = ${q.collection} ${eq.length ? Prisma.sql`AND data @> ${contains}` : Prisma.empty}
      ORDER BY id COLLATE "C"`;
    let hits = rows.filter((r) => filters.every((f) => matches(getField(r.data, f.path), f)));
    if (q.orderBy) {
      const path = fieldPath(q.orderBy.field), dir = q.orderBy.dir === "desc" ? -1 : 1;
      hits = hits.filter((r) => getField(r.data, path) !== undefined).sort((a, b) => dir * compare(getField(a.data, path), getField(b.data, path)));
    }
    if (q.limit) hits = hits.slice(0, q.limit);
    const fields = q.fields?.map(fieldPath);
    return hits.map((r) => toRow(fields ? { ...r, data: pick(r.data, fields) } : r));
  }

  async count(as: As, q: Pick<DocQuery, "collection" | "where">): Promise<number> {
    if (q.where?.length) return (await this.list(as, { ...q, fields: [] })).length;
    await this.checkList(as, q.collection);
    return this.prisma.doc.count({ where: { collection: q.collection } });
  }

  /** Hepsi yazılır ya da hiçbiri */
  async commit(as: As, writes: DocWrite[]): Promise<void> {
    const who = await this.who(as);
    const inbox = new Set<string>();
    await this.prisma.$transaction(
      async (tx) => {
        const paths = [...new Set(writes.map((w) => w.path))].sort();
        // Aynı belgeye aynı anda yazanlar sıraya girer (belge henüz yoksa da)
        await tx.$queryRaw`SELECT count(pg_advisory_xact_lock(hashtextextended(p, 0))) FROM unnest(${paths}::text[]) WITH ORDINALITY AS x(p, n)`;
        const before = await this.load(tx, paths);
        const now = new Map<string, DocData | null>(paths.map((p) => [p, before.get(p)?.data ?? null]));
        const at = new Date().toISOString();
        for (const w of writes) {
          const old = now.get(w.path)!;
          if (w.mustExist && !old) throw new NotFoundException("not_found");
          if (w.type === "set" && w.mustNotExist && old) throw new ConflictException("exists");
          if (w.type === "set" && w.ifRev !== undefined && String(before.get(w.path)?.rev ?? "") !== w.ifRev) throw new ConflictException("changed");
          const next = w.type === "delete" ? null : apply(old, w, at);
          if (next && JSON.stringify(next).length > MAX_BYTES) throw new BadRequestException("too_large");
          if (who && !canWrite(who, { path: w.path.split("/"), before: old, after: next })) throw new ForbiddenException("forbidden");
          now.set(w.path, next);
        }
        const gone = paths.filter((p) => !now.get(p) && before.has(p));
        // Değişmeyen belge yeniden yazılmaz; ifRev isteyen yazmalar hep sürüm artırır
        const forced = new Set(writes.filter((w) => w.type === "set" && w.ifRev !== undefined).map((w) => w.path));
        const put = paths.filter((p) => now.get(p) && (forced.has(p) || !before.has(p) || !sameValue(before.get(p)!.data, now.get(p))));
        const cols = (ps: string[]) => [ps.map((p) => splitPath(p).collection), ps.map((p) => splitPath(p).id)] as const;
        if (gone.length) {
          const [c, i] = cols(gone);
          await tx.$executeRaw`DELETE FROM docs d USING unnest(${c}::text[], ${i}::text[]) AS x(c, i) WHERE d.collection = x.c AND d.id = x.i`;
        }
        if (put.length) {
          const [c, i] = cols(put);
          const data = put.map((p) => JSON.stringify(now.get(p)));
          await tx.$executeRaw`
            INSERT INTO docs (collection, id, data) SELECT x.c, x.i, x.d::jsonb FROM unnest(${c}::text[], ${i}::text[], ${data}::text[]) AS x(c, i, d)
            ON CONFLICT (collection, id) DO UPDATE SET data = excluded.data, rev = docs.rev + 1, updated_at = now()`;
        }
        for (const p of [...gone, ...put]) {
          const uid = INBOX.exec(splitPath(p).collection)?.[1];
          if (uid) inbox.add(uid);
        }
      },
      { timeout: 20_000, maxWait: 10_000 }
    );
    // Zil, arkadaş listesi ve masaüstü bildirimi hemen yenilensin
    if (inbox.size) await this.live.publish([...inbox], { type: "inbox" });
  }

  private async who(as: As): Promise<Who | null> {
    if ("server" in as) return null;
    const { uid } = as;
    const owner = !!uid && uid === this.env.OWNER_UID;
    if (!uid || owner) return { uid, owner, caps: new Set() };
    const me = await this.prisma.doc.findUnique({ where: { collection_id: { collection: "registered_users", id: uid } }, select: { data: true } });
    const role = (me?.data as DocData | undefined)?.["role"];
    return { uid, owner, caps: new Set(staffKind(role) ? capsFor(role, await this.rolePerms()) : []) };
  }

  /** Site sahibinin yetki tablosu (ops/role_permissions); değişiklik en geç 30 sn'de geçerli olur */
  private permsCache: { at: number; perms: RolePerms } | null = null;
  private async rolePerms(): Promise<RolePerms> {
    if (this.permsCache && Date.now() - this.permsCache.at < 30_000) return this.permsCache.perms;
    const row = await this.prisma.doc.findUnique({ where: { collection_id: { collection: "ops", id: "role_permissions" } }, select: { data: true } });
    const perms = normalizeRolePerms(row?.data);
    this.permsCache = { at: Date.now(), perms };
    return perms;
  }

  private async checkList(as: As, collection: string) {
    const who = await this.who(as);
    if (who && !canRead(who, { kind: "list", path: collection.split("/"), data: null })) throw new ForbiddenException("forbidden");
  }

  private async load(db: Prisma.TransactionClient, paths: string[]): Promise<Map<string, Raw>> {
    if (!paths.length) return new Map();
    const s = paths.map(splitPath);
    const rows = await db.$queryRaw<Raw[]>`
      SELECT d.collection, d.id, d.data, d.rev, d.created_at FROM docs d
      JOIN unnest(${s.map((x) => x.collection)}::text[], ${s.map((x) => x.id)}::text[]) AS x(c, i) ON d.collection = x.c AND d.id = x.i`;
    return new Map(rows.map((r) => [`${r.collection}/${r.id}`, r]));
  }
}

const toRow = (r: Raw): DocRow => ({ id: r.id, data: r.data, rev: String(r.rev), createdAt: r.created_at.toISOString() });

function pick(data: DocData, fields: string[][]): DocData {
  const out: DocData = {};
  for (const f of fields) {
    const v = getField(data, f);
    if (v !== undefined) setField(out, f, v);
  }
  return out;
}

function resolve(v: unknown, old: unknown, at: string): unknown {
  if (Array.isArray(v)) return v.map((x) => resolve(x, undefined, at));
  if (!isMap(v) || isTs(v)) return v;
  if (v[OP] === "now") return { [TS]: at };
  if (v[OP] === "union") {
    const out = Array.isArray(old) ? [...old] : [];
    for (const x of v["values"] as unknown[]) if (!out.some((y) => sameValue(x, y))) out.push(x);
    return out;
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x, isMap(old) ? old[k] : undefined, at)]));
}

function apply(old: DocData | null, w: Extract<DocWrite, { type: "set" }>, at: string): DocData {
  if (!w.mask) return resolve(w.data, old, at) as DocData;
  const next = structuredClone(old ?? {});
  for (const m of w.mask) {
    const path = fieldPath(m), v = getField(w.data, path);
    setField(next, path, v === undefined ? undefined : resolve(v, getField(old, path), at));
  }
  return next;
}

const RANK = (v: unknown) => (v === null ? 0 : typeof v === "boolean" ? 1 : typeof v === "number" ? 2 : isTs(v) ? 3 : typeof v === "string" ? 4 : 5);
const scalar = (v: unknown) => (isTs(v) ? v.$ts : (v as string | number | boolean));
function compare(a: unknown, b: unknown): number {
  const d = RANK(a) - RANK(b);
  if (d || RANK(a) === 5 || a === null) return d;
  const x = scalar(a), y = scalar(b);
  return x < y ? -1 : x > y ? 1 : 0;
}
function matches(v: unknown, { op, value }: DocFilter): boolean {
  if (v === undefined) return false;
  if (op === "==") return sameValue(v, value);
  if (RANK(v) !== RANK(value)) return false;
  const c = compare(v, value);
  return op === ">" ? c > 0 : op === ">=" ? c >= 0 : op === "<" ? c < 0 : c <= 0;
}

/** Tarayıcıdan gelen yazmalar için ek sınırlar */
export function checkClientWrites(writes: DocWrite[]): void {
  for (const w of writes) if (w.type === "set" && (w.ifRev !== undefined || !Object.keys(w.data).every((k) => !k.startsWith("$")) || !cleanValue(w.data))) throw new BadRequestException("bad_value");
}
