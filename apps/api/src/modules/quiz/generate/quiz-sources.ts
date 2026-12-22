import type { QuizSource } from "@npmrungame/shared/quiz";
import { quizKind, quizWikiPageId } from "@npmrungame/shared/quizMedia";
import { QUIZ_MEDIA_PAGES } from "@npmrungame/shared/quizMediaPages";
import { steamAchievements } from "../../../integrations/steam.js";
import { wikiPage, wikiPageById, wikiSearch, wikiUrl } from "../../../integrations/wikipedia.js";

export type QuizTarget = { appId: number; name: string; header: string };
export type SourceText = QuizSource & { text: string };

const WIKI_CHARS = 24_000;
const SOURCE_CHARS = 48_000;

/** Karşılaştırma biçimi. "ELDEN RING" = "Elden Ring" olsun diye ı/İ → i (tr küçük harf kuralı kullanılmaz) */
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** "Grand Theft Auto V Legacy" → "Grand Theft Auto V" (Wikipedia'daki ad) */
export const cleanName = (name: string) =>
  name
    .replace(/[™®©]/g, "")
    .replace(/[\s:–—-]+(legacy|enhanced|definitive edition|game of the year edition|goty( edition)?|complete edition|deluxe edition|ultimate edition|director'?s cut|remastered)$/i, "")
    .trim();

/** Oyunun kendi sayfası + "Ad: …" / "Ad – …" ek paketleri; film, müzik ve "Ad Nightreign" gibi başka oyunlar alınmaz */
export function gamePages(titles: string[], name: string): string[] {
  const base = norm(name);
  return titles
    .filter((t) => {
      if (/\((film|soundtrack|album|tv series|esports|disambiguation)\)/i.test(t)) return false;
      const main = t.replace(/\(.*?\)/g, "");
      if (norm(main) === base) return true;
      return [": ", " – ", " - "].some((sep) => {
        const i = main.lastIndexOf(sep);
        return i > 0 && norm(main.slice(0, i)) === base;
      });
    })
    .sort((a, b) => norm(a).length - norm(b).length)
    .slice(0, 3);
}

/** Hikâye ve karakter bölümleri; yapım, gişe ve ödül bölümleri sorulara girmesin */
const STORY_SECTIONS = /^(plot|premise|synopsis|summary|story|setting|overview|cast|cast and characters|characters|episodes|main|recurring|voice cast)\b/i;
export function storyOnly(text: string): string {
  const parts = text.split(/\n(?=== [^=])/);
  const kept = parts.filter((p, i) => i === 0 || STORY_SECTIONS.test(p.replace(/^== /, "")));
  const story = kept.join("\n");
  return kept.length > 1 && story.length >= 3_000 ? story : text;
}

const wikiSource = (page: { title: string }, text: string): SourceText => ({ title: `Wikipedia: ${page.title}`, url: wikiUrl(page.title), text });

async function gameWiki(name: string): Promise<SourceText[]> {
  const clean = cleanName(name);
  const out: SourceText[] = [];
  for (const title of gamePages(await wikiSearch(`${clean} video game`, 8), clean)) {
    const page = await wikiPage(title);
    if (!page || page.text.length < 800 || !/\bgame\b/i.test(page.text.slice(0, 600))) continue;
    out.push(wikiSource(page, page.text.slice(0, WIKI_CHARS)));
  }
  return out;
}

/** Film / dizi: listede elle seçilmiş Wikipedia sayfaları (seride her film ayrı); listede yoksa (kendiliğinden eklenen yeni yapım) numaradaki tek sayfa */
async function mediaWiki(id: number): Promise<SourceText[]> {
  const titles = QUIZ_MEDIA_PAGES[id] ?? [];
  if (!titles.length) {
    const page = await wikiPageById(quizWikiPageId(id)).catch(() => null);
    return page && page.text.length >= 800 ? [wikiSource(page, storyOnly(page.text).slice(0, SOURCE_CHARS))] : [];
  }
  const each = Math.floor(SOURCE_CHARS / Math.max(1, titles.length));
  const out: SourceText[] = [];
  for (const title of titles) {
    const page = await wikiPage(title).catch(() => null);
    if (page && page.text.length >= 800) out.push(wikiSource(page, storyOnly(page.text).slice(0, each)));
  }
  return out;
}

async function gameSteam(key: string, { appId, name }: QuizTarget): Promise<SourceText[]> {
  if (!key) return [];
  const list = (await steamAchievements(key, appId)).slice(0, 120);
  if (list.length < 8) return [];
  return [
    {
      title: `Steam başarımları: ${name}`,
      url: `https://steamcommunity.com/stats/${appId}/achievements`,
      text: list.map((a) => `"${a.name}" başarımı: ${a.description}`).join("\n"),
    },
  ];
}

export async function collectSources(t: QuizTarget, steamKey: string): Promise<SourceText[]> {
  if (quizKind(t.appId) !== "game") return mediaWiki(t.appId);
  const none = () => [] as SourceText[];
  const all = (await Promise.all([gameWiki(t.name).catch(none), gameSteam(steamKey, t).catch(none)])).flat();
  let left = SOURCE_CHARS;
  return all
    .map((s) => {
      const text = s.text.slice(0, left);
      left -= text.length;
      return { ...s, text };
    })
    .filter((s) => s.text.length > 200);
}
