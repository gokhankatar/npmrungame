/**
 * Oyun özeti / hikâyesi: IGDB'deki İngilizce metin + yapay zekâ Türkçesi, `game_text/{igdbId}` içinde.
 * Bir oyun bir kez çevrilir; İngilizce metin değişirse (IGDB güncellerse) yeniden çevrilir.
 */
import { docCommit, docGet } from "../../infra/docStore";
import { igdbFetch } from "../../integrations/igdb/igdb";
import { translateConfigured, translateToTurkish } from "./translateTr";

export type GameText = { summary: string; story: string };
type Doc = { name: string; en: GameText; tr?: GameText | null; at: number; trAt?: number };

/** İngilizce kaynağı bu süreden sonra IGDB'den tazeleriz */
const FRESH_MS = 90 * 86_400_000;
const inflight = new Map<number, Promise<{ en: GameText; tr: GameText | null; name: string } | null>>();

const same = (a?: GameText | null, b?: GameText | null) => !!a && !!b && a.summary === b.summary && a.story === b.story;

async function fromIgdb(id: number): Promise<{ name: string; en: GameText } | null> {
  const rows = await igdbFetch<{ name?: string; summary?: string; storyline?: string }[]>("games", `fields name,summary,storyline; where id = ${id}; limit 1;`);
  const g = rows?.[0];
  if (!g) return null;
  return { name: g.name || "", en: { summary: (g.summary || "").trim(), story: (g.storyline || "").trim() } };
}

/** wantTr: Türkçesi yoksa çevir (çevrilemezse tr: null döner, sayfa İngilizcesini gösterir) */
export function gameText(id: number, wantTr: boolean) {
  const key = id * 2 + (wantTr ? 1 : 0);
  let p = inflight.get(key);
  if (!p) {
    p = load(id, wantTr).finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

async function load(id: number, wantTr: boolean) {
  const path = `game_text/${id}`;
  let doc = (await docGet(path).catch(() => null)) as Doc | null;
  const now = Date.now();
  let dirty = false;

  if (!doc || now - (doc.at || 0) > FRESH_MS) {
    const src = await fromIgdb(id).catch(() => null);
    if (!src) return doc ? { en: doc.en, tr: doc.tr || null, name: doc.name } : null;
    if (!doc || !same(doc.en, src.en)) {
      doc = { name: src.name, en: src.en, tr: null, at: now };
    } else {
      doc = { ...doc, name: src.name, at: now };
    }
    dirty = true;
  }

  const hasText = !!(doc.en.summary || doc.en.story);
  if (wantTr && hasText && !doc.tr && translateConfigured()) {
    const items = [
      { id: "s", text: doc.en.summary, about: `oyun: ${doc.name} (özet)` },
      { id: "t", text: doc.en.story, about: `oyun: ${doc.name} (hikâye)` },
    ].filter((x) => x.text);
    const out = await translateToTurkish(items).catch(() => new Map<string, string>());
    if (items.every((x) => out.has(x.id))) {
      doc.tr = { summary: out.get("s") || "", story: out.get("t") || "" };
      doc.trAt = now;
      dirty = true;
    }
  }

  if (dirty) await docCommit([{ type: "set", path, data: doc as unknown as Record<string, unknown> }]).catch(() => {});
  return { en: doc.en, tr: doc.tr || null, name: doc.name };
}
