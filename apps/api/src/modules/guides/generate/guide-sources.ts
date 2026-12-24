import { GUIDE_KINDS, guideIgdbId, type GuideKindKey, type GuideSource } from "@npmrungame/shared/guide";
import { findWiki, wikiPageUrl, wikiText, wikiTitles } from "../../../integrations/fandom.js";
import { steamAchievements } from "../../../integrations/steam.js";
import { wikiPage, wikiSearch, wikiUrl } from "../../../integrations/wikipedia.js";
import { cleanName, gamePages } from "../../quiz/generate/quiz-sources.js";

export type GuideTarget = { appId: number; name: string; header: string };
export type GuideText = GuideSource & { text: string };

/** Plan isteğine giden Wikipedia metni ve bölüm başına okunacak sayfa metni */
const WIKIPEDIA_CHARS = 18_000;
const PAGE_CHARS = 9_000;
const SECTION_CHARS = 48_000;
const PAGES_MAX = 6;

/** Bölüm türü başına wiki araması (İngilizce wiki) */
const SEARCH: Record<GuideKindKey, string[]> = {
  start: ["beginner guide", "tips"],
  mechanics: ["combat", "stealth"],
  progression: ["skills", "perks"],
  builds: ["builds", "attributes"],
  gear: ["weapons", "armor"],
  economy: ["crafting", "money", "alchemy"],
  world: ["locations", "map"],
  story: ["main quests", "walkthrough"],
  side: ["side quests", "secrets"],
  achievements: [],
  tips: ["tips", "guide"],
};

/** Oyunun Wikipedia sayfaları (oynanış ve hikâye) */
export async function wikipediaText(name: string): Promise<GuideText[]> {
  const clean = cleanName(name);
  const out: GuideText[] = [];
  let left = WIKIPEDIA_CHARS;
  for (const title of gamePages(await wikiSearch(`${clean} video game`, 8), clean).slice(0, 2)) {
    const page = await wikiPage(title).catch(() => null);
    if (!page || page.text.length < 800 || left <= 0) continue;
    const text = page.text.slice(0, left);
    left -= text.length;
    out.push({ title: `Wikipedia: ${page.title}`, url: wikiUrl(page.title), text });
  }
  return out;
}

/** Plan için: wiki adresi ve bölüm türü başına wikideki aday sayfa başlıkları */
export async function wikiCandidates(name: string): Promise<{ wiki: string; titles: Partial<Record<GuideKindKey, string[]>> }> {
  const wiki = await findWiki(cleanName(name)).catch(() => "");
  const titles: Partial<Record<GuideKindKey, string[]>> = {};
  if (!wiki) return { wiki, titles };
  const short = cleanName(name);
  for (const k of GUIDE_KINDS) {
    const found = new Set<string>();
    for (const q of SEARCH[k.key]) {
      for (const t of await wikiTitles(wiki, `${short} ${q}`, 8).catch(() => [])) found.add(t);
      for (const t of await wikiTitles(wiki, q, 5).catch(() => [])) found.add(t);
    }
    if (found.size) titles[k.key] = [...found].slice(0, 14);
  }
  return { wiki, titles };
}

/** Bölümün kaynakları: plandaki wiki sayfaları (+ hikâyede Wikipedia, başarımlarda Steam) */
export async function sectionSources(t: GuideTarget, key: string, wiki: string, pages: string[], steamKey: string): Promise<GuideText[]> {
  const out: GuideText[] = [];
  if (key === "achievements" && steamKey && !guideIgdbId(t.appId)) {
    const list = (await steamAchievements(steamKey, t.appId).catch(() => [])).slice(0, 150);
    if (list.length >= 8) {
      out.push({
        title: `Steam başarımları: ${t.name}`,
        url: `https://steamcommunity.com/stats/${t.appId}/achievements`,
        text: list.map((a) => `"${a.name}": ${a.description}`).join("\n"),
      });
    }
  }
  if (wiki) {
    for (const title of pages.slice(0, PAGES_MAX)) {
      const page = await wikiText(wiki, title).catch(() => null);
      if (page && page.text.length > 300) out.push({ title: `Wiki: ${page.title}`, url: wikiPageUrl(wiki, page.title), text: page.text.slice(0, PAGE_CHARS) });
    }
  }
  if (key === "story" || key === "start" || !out.length) out.push(...(await wikipediaText(t.name).catch(() => [])));
  let left = SECTION_CHARS;
  return out
    .map((s) => {
      const text = s.text.slice(0, Math.max(0, left));
      left -= text.length;
      return { ...s, text };
    })
    .filter((s) => s.text.length > 200);
}
