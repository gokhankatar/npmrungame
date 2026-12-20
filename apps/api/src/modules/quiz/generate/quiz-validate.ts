import { z } from "zod";
import { norm, type SourceText } from "./quiz-sources.js";

export type NewQuestion = {
  text: string;
  options: string[];
  answer: number;
  level: number;
  sourceTitle: string;
  sourceUrl: string;
  quote: string;
};
type Existing = Pick<NewQuestion, "text" | "quote" | "options" | "answer">;

const str = z.string().trim();
const row = z.object({
  text: str.min(10).max(240),
  options: z.array(str.min(1).max(100)).length(4),
  answer: z.number().int().min(0).max(3),
  level: z.number().int().min(1).max(3),
  source: z.number().int().min(0),
  quote: str,
});

/** Latin dışı harf (bozuk çıktı) */
const FOREIGN = /[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{M}\s]/u;
const REFERS_SOURCE = /\b(metinde|metne göre|kaynakta|kaynağa göre)\b/i;

/** Model çıktısını süzer: biçimi bozuk, kaynakta dayanağı olmayan ve tekrar eden sorular atılır */
export function validateQuestions(raw: unknown, sources: SourceText[], existing: Existing[]): NewQuestion[] {
  const list = (raw as { questions?: unknown })?.questions;
  if (!Array.isArray(list)) return [];
  const haystacks = sources.map((s) => norm(s.text));
  // Aynı cümleye dayanan ve cevabı aynı olan soru da tekrardır
  const factOf = (q: Existing) => `${norm(q.quote)}|${norm(q.options[q.answer] ?? "")}`;
  const texts = new Set(existing.map((q) => norm(q.text)));
  const facts = new Set(existing.map(factOf));
  const out: NewQuestion[] = [];
  for (const item of list) {
    const r = row.safeParse(item);
    if (!r.success) continue;
    const { source, ...q } = r.data;
    const src = sources[source];
    const quote = norm(q.quote);
    if (FOREIGN.test([q.text, ...q.options].join(" ")) || REFERS_SOURCE.test(q.text)) continue;
    if (new Set(q.options.map(norm)).size !== 4) continue;
    if (!src || quote.length < 15 || !haystacks[source]!.includes(quote)) continue;
    if (texts.has(norm(q.text)) || facts.has(factOf(q))) continue;
    texts.add(norm(q.text));
    facts.add(factOf(q));
    out.push({ ...q, quote: q.quote.slice(0, 400), sourceTitle: src.title, sourceUrl: src.url });
  }
  return out;
}
