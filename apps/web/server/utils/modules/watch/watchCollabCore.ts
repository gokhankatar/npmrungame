/** Ne izlesem topluluk sinyalinin saf hesabı (test edilebilir, veritabanına dokunmaz). Açıklama: watchCollab.ts */
/** Olumlu işaretlerin ağırlığı: beğeni en güçlü, izledim en zayıf */
const MARK_W: Record<string, number> = { like: 1, list: 0.7, seen: 0.45 };
const SEED_W = 1;
/** Bir üyeden en fazla bu kadar yapım sayılır (çift sayısı patlamasın) */
const PER_USER = 60;
/** Sinyal için en az bu kadar farklı üye birlikte sevmiş olmalı */
export const MIN_SUPPORT = 2;

type Pair = { w: number; users: number };
export type CollabIndex = { n: Map<string, number>; co: Map<string, Map<string, Pair>>; users: number; at: number };

/** Üyenin olumlu yapımları ve ağırlıkları */
export function positives(marks: Record<string, unknown> | undefined, seeds: unknown): Map<string, number> {
  const out = new Map<string, number>();
  for (const [k, m] of Object.entries(marks || {})) {
    const w = MARK_W[String(m)];
    if (w) out.set(k, w);
  }
  for (const k of Array.isArray(seeds) ? seeds : []) out.set(String(k), Math.max(out.get(String(k)) || 0, SEED_W));
  return out;
}

export function buildIndex(users: Map<string, number>[]): CollabIndex {
  const n = new Map<string, number>();
  const co = new Map<string, Map<string, Pair>>();
  let count = 0;
  for (const u of users) {
    const items = [...u.entries()].sort((a, b) => b[1] - a[1]).slice(0, PER_USER);
    if (items.length < 2) continue;
    count++;
    for (const [k, w] of items) n.set(k, (n.get(k) || 0) + w);
    for (const [a, wa] of items) {
      let row = co.get(a);
      if (!row) co.set(a, (row = new Map()));
      for (const [b, wb] of items) {
        if (a === b) continue;
        const p = row.get(b) || { w: 0, users: 0 };
        p.w += wa * wb;
        p.users++;
        row.set(b, p);
      }
    }
  }
  return { n, co, users: count, at: Date.now() };
}

/**
 * Bir adayın, üyenin sevdikleriyle birlikte sevilme puanı (0..1) ve en güçlü bağlantı.
 * Kosinüs benzeri: birlikte sevilme / √(ikisinin ayrı ayrı sevilme sayısı).
 */
export function collabScore(idx: CollabIndex, mine: Map<string, number>, cand: string): { s: number; via: string | null } {
  let best = 0;
  let via: string | null = null;
  let sum = 0;
  const nc = idx.n.get(cand);
  if (!nc) return { s: 0, via: null };
  for (const [k, w] of mine) {
    const p = idx.co.get(k)?.get(cand);
    if (!p || p.users < MIN_SUPPORT) continue;
    const sim = (p.w / Math.sqrt((idx.n.get(k) || 1) * nc)) * w;
    sum += sim;
    if (sim > best) {
      best = sim;
      via = k;
    }
  }
  return { s: Math.min(1, sum), via };
}
