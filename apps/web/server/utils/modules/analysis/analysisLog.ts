/**
 * Analiz kayıtları: hangi üye hangi analizi ne zaman yaptı, sonucu ne çıktı (yalnızca site sahibi görür).
 * Ne izlesem önerileri, sahne aramaları, Ne oynasam analizleri ve rehber okumaları buraya düşer. Kayıt hatası analizi asla bozmaz.
 *   analysis_log/{at}_{uid}_{rnd}  { uid, at, type, title, detail[], results[] }
 */
import { docBatchGet, docCommit, docQuery } from "../../infra/docStore";

export type AnalysisType = "watch" | "play" | "scene" | "guide" | "youtube";
export type AnalysisResultRow = { t: string; m?: number; tag?: string };
export type AnalysisLogRow = {
  id: string;
  uid: string;
  at: number;
  type: AnalysisType;
  /** Kısa özet: "Dizi · Kore dizileri" ya da analiz edilen oyun */
  title: string;
  /** Seçimler / ayrıntılar (etiket listesi) */
  detail: string[];
  results: AnalysisResultRow[];
  user?: { name: string; photo: string | null };
};

const COLL = "analysis_log";
const cut = (s: unknown, n = 120) => String(s ?? "").slice(0, n);

export async function logAnalysis(e: { uid: string; type: AnalysisType; title: string; detail?: string[]; results?: AnalysisResultRow[] }) {
  const at = Date.now();
  const id = `${at}_${e.uid}_${Math.random().toString(36).slice(2, 7)}`;
  const data = {
    uid: e.uid,
    at,
    type: e.type,
    title: cut(e.title),
    detail: (e.detail || []).slice(0, 16).map((x) => cut(x, 80)),
    results: (e.results || []).slice(0, 16).map((r) => ({ t: cut(r.t), ...(r.m != null ? { m: r.m } : {}), ...(r.tag ? { tag: cut(r.tag, 20) } : {}) })),
  };
  await docCommit([{ type: "set", path: `${COLL}/${id}`, data }]).catch(() => {});
}

const nameOf = (d: Record<string, any> | undefined) =>
  [d?.firstName, d?.lastName].filter(Boolean).join(" ").trim() || String(d?.displayName || d?.username || "").trim() || "Oyuncu";

/** En yeniden eskiye; before: önceki sayfanın son kaydının zamanı (ms) */
export async function listAnalyses(opts: { before?: number; limit?: number; type?: AnalysisType; uid?: string }) {
  const limit = Math.min(50, Math.max(1, opts.limit || 20));
  const where = [
    ...(opts.before ? [{ field: "at", op: "<" as const, value: opts.before }] : []),
    ...(opts.type ? [{ field: "type", op: "==" as const, value: opts.type }] : []),
    ...(opts.uid ? [{ field: "uid", op: "==" as const, value: opts.uid }] : []),
  ];
  const rows = await docQuery({ collection: COLL, where, orderBy: { field: "at", dir: "desc" }, limit: limit + 1 });
  const page = rows.slice(0, limit);
  const uids = [...new Set(page.map((r) => String(r.data.uid || "")).filter(Boolean))];
  const users = uids.length ? await docBatchGet(uids.map((u) => `registered_users/${u}`)).catch(() => new Map()) : new Map();
  const items: AnalysisLogRow[] = page.map((r) => {
    const d = r.data as Record<string, any>;
    const u = users.get(`registered_users/${d.uid}`) as Record<string, any> | undefined;
    return {
      id: r.id,
      uid: String(d.uid || ""),
      at: Number(d.at) || 0,
      type: d.type === "play" || d.type === "scene" || d.type === "guide" || d.type === "youtube" ? d.type : "watch",
      title: String(d.title || ""),
      detail: Array.isArray(d.detail) ? d.detail.map(String) : [],
      results: Array.isArray(d.results) ? d.results : [],
      user: { name: nameOf(u), photo: (u?.avatarUrl || u?.photoURL || null) as string | null },
    };
  });
  return { items, next: rows.length > limit ? items[items.length - 1]!.at : null };
}

export type AnalysisUserRow = { uid: string; name: string; photo: string | null; total: number; counts: Record<AnalysisType, number>; lastAt: number };
const SUMMARY_SCAN = 3000;

/** Üye başına özet: son SUMMARY_SCAN kayıttan kim hangi analizi kaç kez yaptı (en son yapan önce) */
export async function analysisUsers(): Promise<{ users: AnalysisUserRow[]; scanned: number; capped: boolean }> {
  const rows = await docQuery({ collection: COLL, where: [], fields: ["uid", "type", "at"], orderBy: { field: "at", dir: "desc" }, limit: SUMMARY_SCAN });
  const by = new Map<string, AnalysisUserRow>();
  for (const r of rows) {
    const d = r.data as Record<string, any>;
    const uid = String(d.uid || "");
    if (!uid) continue;
    const t: AnalysisType = d.type === "play" || d.type === "scene" || d.type === "guide" || d.type === "youtube" ? d.type : "watch";
    const u = by.get(uid) || { uid, name: "", photo: null, total: 0, counts: { watch: 0, play: 0, scene: 0, guide: 0, youtube: 0 }, lastAt: 0 };
    u.total++;
    u.counts[t]++;
    u.lastAt = Math.max(u.lastAt, Number(d.at) || 0);
    by.set(uid, u);
  }
  const list = [...by.values()].sort((a, b) => b.lastAt - a.lastAt);
  const docs = list.length ? await docBatchGet(list.map((u) => `registered_users/${u.uid}`)).catch(() => new Map()) : new Map();
  for (const u of list) {
    const d = docs.get(`registered_users/${u.uid}`) as Record<string, any> | undefined;
    u.name = nameOf(d);
    u.photo = (d?.avatarUrl || d?.photoURL || null) as string | null;
  }
  return { users: list, scanned: rows.length, capped: rows.length >= SUMMARY_SCAN };
}
