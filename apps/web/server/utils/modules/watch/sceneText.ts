/**
 * Sahne aramasının saf metin işleri (test edilebilir): kelime örtüşmesi için kökler.
 * Ayrıntı: sceneSearch.ts
 */
const STOP = new Set(
  "bir ve ile ama için gibi olan olur onun bu şu çok daha en de da ki ne mi ya veya kadar sonra önce her hiç kendi kendine the and of to in a is his her".split(" ")
);

/**
 * Kelime kökleri: küçük harf, 3+ harf, ilk 5 harf (Türkçede ekleri kabaca atar: "aşık olur" ~ "aşıktır").
 * Anlam vektörünü destekler; aynı kelimeyi kullanan özetler biraz öne geçer.
 */
export function sceneTokens(s: string): string[] {
  const out = new Set<string>();
  for (const w of String(s || "").toLocaleLowerCase("tr").replace(/[^a-zçğıöşü0-9 ]+/g, " ").split(/\s+/)) {
    if (w.length >= 3 && !STOP.has(w)) out.add(w.slice(0, 5));
  }
  return [...out];
}

/** Örtüşme puanı (0..1): sorgu köklerinin, nadirlik ağırlığıyla, ne kadarı özette geçiyor */
export function lexScore(q: string[], doc: Set<string>, idf: (w: string) => number): number {
  let all = 0;
  let hit = 0;
  for (const w of q) {
    const x = idf(w);
    all += x;
    if (doc.has(w)) hit += x;
  }
  return all ? hit / all : 0;
}
