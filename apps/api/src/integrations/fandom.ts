/**
 * Oyun wiki'leri (Fandom, MediaWiki). Anahtar istemez; içerik CC BY-SA, rehberde kaynak gösterilir.
 * İstekler sırayla ve az: rehber başına birkaç düzine sayfa.
 */
const UA = "npmrungame-guide/1.0 (https://www.npmrungame.com)";
const TIMEOUT = 10_000;

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw new Error(`wiki ${r.status}`);
  return (await r.json()) as T;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** Seri wiki'si de sayılsın: "Kingdom Come: Deliverance II" → "kingdom come deliverance" */
const base = (s: string) =>
  norm(s.replace(/[™®©]/g, ""))
    .replace(/\b(wiki|the|ii|iii|iv|v|vi|remastered|remake|edition|definitive|enhanced|\d+)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

type Community = { name: string; language: string; url: string; hub?: string; pageCount?: number; pageViews?: number };

/** Oyunun en büyük İngilizce Fandom wiki'si: api.php adresi, yoksa boş */
export async function findWiki(game: string): Promise<string> {
  const want = base(game);
  if (!want) return "";
  const q = new URLSearchParams({ query: game.replace(/[™®©]/g, ""), lang: "en", limit: "10" });
  const r = await getJson<{ results?: Community[] }>(`https://services.fandom.com/unified-search/community-search?${q}`);
  const hits = (r.results ?? []).filter((c) => {
    if (c.language !== "en" || (c.pageCount ?? 0) < 50 || /archive|fanon|fan fiction/i.test(c.name + c.url)) return false;
    const got = base(c.name);
    return !!got && (want.startsWith(got) || got.startsWith(want));
  });
  hits.sort((a, b) => (b.pageViews ?? 0) - (a.pageViews ?? 0));
  const url = hits[0]?.url;
  return url && /^https:\/\/[a-z0-9-]+\.fandom\.com\/$/.test(url) ? `${url}api.php` : "";
}

const wikiApi = <T>(api: string, params: Record<string, string>) =>
  getJson<T>(`${api}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`);

/** Wiki içi arama: sayfa başlıkları */
export async function wikiTitles(api: string, text: string, limit = 10): Promise<string[]> {
  const r = await wikiApi<{ query?: { search?: { title: string }[] } }>(api, { action: "query", list: "search", srsearch: text, srlimit: String(limit), srnamespace: "0" });
  return (r.query?.search ?? []).map((s) => s.title);
}

export const wikiPageUrl = (api: string, title: string) => `${api.replace(/api\.php$/, "")}wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

/** HTML → okunur düz metin; tablolar "a | b" satırı olur, gezinti kutuları atılır */
export function htmlText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(table|div)[^>]*class="[^"]*\b(navbox|toc|mw-references-wrap|reference|portable-infobox-nav)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<sup[\s\S]*?<\/sup>/gi, "")
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(/<(br|\/p|\/li|\/tr|\/h\d|\/dd|\/dt)[^>]*>/gi, "\n")
    .replace(/<h(\d)[^>]*>/gi, (_m, n: string) => `\n${"#".repeat(Number(n))} `)
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/\[\]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Sayfanın düz metni (yönlendirmeler izlenir); yoksa null */
export async function wikiText(api: string, title: string): Promise<{ title: string; text: string } | null> {
  const r = await wikiApi<{ parse?: { title: string; text: string }; error?: unknown }>(api, {
    action: "parse", page: title, prop: "text", redirects: "1", disabletoc: "1", disableeditsection: "1",
  });
  if (!r.parse) return null;
  return { title: r.parse.title, text: htmlText(r.parse.text).replace(/\n(# )?(Other languages|Navigation|Gallery|References)\n[\s\S]*$/i, "") };
}
