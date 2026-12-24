import { GUIDE_KINDS, type GuideBlock, type GuideFact, type GuideKindKey, type GuideSource } from "@npmrungame/shared/guide";
import { norm } from "../../quiz/generate/quiz-sources.js";
import type { GuideText } from "./guide-sources.js";

export type PlannedSection = { key: GuideKindKey; goal: string; pages: string[] };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, max) : "");

/** Plan: bilinen türler, rehber sırasıyla, her tür bir kez; sayfalar yalnızca aday listesinden */
export function cleanPlan(raw: unknown, titles: Partial<Record<GuideKindKey, string[]>>, achievements: boolean): PlannedSection[] {
  const list = (raw as { sections?: unknown[] })?.sections;
  if (!Array.isArray(list)) return [];
  const known = new Set(Object.values(titles).flat());
  const byKey = new Map<GuideKindKey, PlannedSection>();
  for (const item of list) {
    const o = item as { key?: unknown; goal?: unknown; pages?: unknown };
    const kind = GUIDE_KINDS.find((k) => k.key === o.key);
    if (!kind || byKey.has(kind.key) || (kind.key === "achievements" && !achievements)) continue;
    const pages = Array.isArray(o.pages) ? [...new Set(o.pages.filter((p): p is string => typeof p === "string" && known.has(p)))].slice(0, 6) : [];
    byKey.set(kind.key, { key: kind.key, goal: str(o.goal, 400) || kind.goal, pages });
  }
  if (achievements && !byKey.has("achievements")) byKey.set("achievements", { key: "achievements", goal: GUIDE_KINDS.find((k) => k.key === "achievements")!.goal, pages: [] });
  return GUIDE_KINDS.filter((k) => byKey.has(k.key)).map((k) => byKey.get(k.key)!);
}

export type WrittenSection = { empty: boolean; intro: string; blocks: GuideBlock[]; facts: GuideFact[]; sources: GuideSource[]; unverified: string[] };

/** Bölüm yazımı: biçim süzgeci + kaynakta geçmeyen özel adlar */
export function cleanSection(raw: unknown, sources: GuideText[]): WrittenSection {
  const o = raw as { empty?: unknown; intro?: unknown; blocks?: unknown; facts?: unknown; sources?: unknown };
  const blocks: GuideBlock[] = (Array.isArray(o?.blocks) ? o.blocks : [])
    .map((b) => {
      const x = b as { heading?: unknown; body?: unknown; tips?: unknown };
      return {
        heading: str(x.heading, 120).replace(/^#+\s*/, ""),
        body: str(x.body, 6_000).replace(/^#+\s*/gm, ""),
        tips: (Array.isArray(x.tips) ? x.tips : []).map((t) => str(t, 300)).filter(Boolean).slice(0, 4),
      };
    })
    .filter((b) => b.heading && b.body.length >= 40)
    .slice(0, 10);
  const intro = str(o?.intro, 1_200);
  const facts: GuideFact[] = (Array.isArray(o?.facts) ? o.facts : [])
    .map((f) => ({ label: str((f as GuideFact)?.label, 24), value: str((f as GuideFact)?.value, 48) }))
    .filter((f) => f.label && f.value)
    .slice(0, 4);
  const used = Array.isArray(o?.sources) ? o.sources.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < sources.length) : [];
  const cited = (used.length ? [...new Set(used)].map((n) => sources[n]!) : sources).map(({ title, url }) => ({ title, url }));
  const empty = o?.empty === true || blocks.length === 0;
  const text = [intro, ...blocks.flatMap((b) => [b.heading, b.body, ...b.tips])].join("\n");
  return { empty, intro, blocks: empty ? [] : blocks, facts: empty ? [] : facts, sources: empty ? [] : cited, unverified: empty ? [] : unverifiedNames(text, sources) };
}

/** Cümle başı dışında büyük harfle başlayan sözcük öbekleri (İngilizce özel adlar) kaynakta geçiyor mu */
export function unverifiedNames(text: string, sources: GuideText[]): string[] {
  const hay = ` ${norm(sources.map((s) => s.text).join(" "))} `;
  const out = new Set<string>();
  const re = /(?<![.!?:\n]\s|^|["'“(*-]\s?)\b([A-Z][a-zA-Z'’-]+(?:\s+(?:of|the|de|von|van)?\s*[A-Z][a-zA-Z'’-]+)*)/g;
  for (const line of text.split("\n")) {
    for (const m of line.matchAll(re)) {
      // Türkçe ek: "Kuttenberg'e" → "Kuttenberg"
      const name = m[1]!.trim().replace(/['’][a-zçğıöşü]{1,6}$/u, "");
      if (name.length < 4 || COMMON.has(name)) continue;
      if (!hay.includes(` ${norm(name)} `)) out.add(name);
    }
  }
  return [...out].slice(0, 40);
}

/** Türkçe metinde büyük harfle sık geçen, özel ad olmayan sözcükler */
const COMMON = new Set(["Steam", "Wiki", "Wikipedia", "DLC", "NPC", "Boss", "Bossu", "Ayrıca", "Ancak", "Eğer", "Bunun", "Böylece", "Özellikle", "Örneğin", "Unutma", "İpucu", "Not", "Bu", "Bir", "Her", "Bunu", "Şunu", "Önce", "Sonra", "Kısacası"]);
