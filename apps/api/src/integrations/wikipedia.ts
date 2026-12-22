const UA = "npmrungame-quiz/1.0 (https://www.npmrungame.com)";

async function wiki<T>(params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ format: "json", formatversion: "2", ...params });
  const r = await fetch(`https://en.wikipedia.org/w/api.php?${query}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8_000) });
  if (!r.ok) throw new Error(`wikipedia ${r.status}`);
  return (await r.json()) as T;
}

export const wikiUrl = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

/** Sayfanın düz metni (kaynakça ve dış bağlantılar hariç); sayfa yoksa metin boş */
export async function wikiPage(title: string): Promise<{ title: string; text: string } | null> {
  // extracts düz metin modunda istek başına tek sayfa döndürür
  const r = await wiki<{ query?: { pages?: { title: string; extract?: string }[] } }>({
    action: "query", prop: "extracts", explaintext: "1", redirects: "1", titles: title,
  });
  const page = r.query?.pages?.[0];
  return page ? { title: page.title, text: (page.extract ?? "").split(/\n== (?:References|Notes|External links|See also) ==/)[0]! } : null;
}

/** Sayfa numarasıyla (film ve dizi quizlerinin numarası buradan gelir) */
export async function wikiPageById(pageId: number): Promise<{ title: string; text: string } | null> {
  const r = await wiki<{ query?: { pages?: { title: string; extract?: string; missing?: boolean }[] } }>({
    action: "query", prop: "extracts", explaintext: "1", pageids: String(pageId),
  });
  const page = r.query?.pages?.[0];
  return page && !page.missing ? { title: page.title, text: (page.extract ?? "").split(/\n== (?:References|Notes|External links|See also) ==/)[0]! } : null;
}

export async function wikiSearch(text: string, limit: number): Promise<string[]> {
  const r = await wiki<{ query?: { search?: { title: string }[] } }>({ action: "query", list: "search", srsearch: text, srlimit: String(limit) });
  return (r.query?.search ?? []).map((s) => s.title);
}
