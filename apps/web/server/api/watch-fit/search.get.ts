/**
 * GET /api/watch-fit/search?q=&kind= — "Sevdiklerin" adımı: kendi kataloğumuzda başlık araması (dışarıya gitmez).
 * Türkçe, İngilizce ve orijinal adla eşleşir; çok oylananlar önce gelir. Katalogda yoksa TMDB'den bulunup eklenir.
 */
import { mediaKey, posterUrl, type WatchSearchHit } from "~/utils/watch/watchFit";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { findOnTmdb, loadCatalog } from "../../utils/modules/watch/mediaCatalog";

const norm = (s: string) =>
  String(s || "")
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export default defineEventHandler(async (event): Promise<WatchSearchHit[]> => {
  const uid = await requireUser(event);
  rateLimit(`watchfit:search:${uid}`, 90, 60_000);
  const q = norm(String(getQuery(event).q || "")).slice(0, 60);
  const kind = String(getQuery(event).kind || "");
  if (q.length < 2) return [];
  // "Home town" ↔ "Hometown", "chacha" ↔ "Cha-Cha": boşluksuz hâli de karşılaştırılır.
  const qc = q.replace(/ /g, "");
  const cat = await loadCatalog();
  const hits: { key: string; score: number; d: any }[] = [];
  for (const [key, d] of cat) {
    if (kind === "film" || kind === "series") {
      if (d.kind !== kind) continue;
    }
    const names = [d.title, d.titleEn, d.orig].map(norm);
    let score = 0;
    for (const n of names) {
      if (!n) continue;
      const nc = n.replace(/ /g, "");
      if (n === q || nc === qc) score = Math.max(score, 3);
      else if (n.startsWith(q) || nc.startsWith(qc)) score = Math.max(score, 2);
      else if (n.includes(q) || (qc.length >= 4 && nc.includes(qc))) score = Math.max(score, 1);
    }
    if (score) hits.push({ key, score: score * 10 + Math.log10(Math.max(1, d.votes)), d });
  }
  // Katalogda az sonuç varsa TMDB'ye de bakılır; bulunanlar kataloğa eklenir
  if (hits.length < 3) {
    const seen = new Set(hits.map((h) => h.key));
    for (const d of await findOnTmdb(q, kind === "film" || kind === "series" ? kind : "")) {
      const key = mediaKey(d.kind, d.tmdb);
      if (!seen.has(key)) hits.push({ key, score: 5 + Math.log10(Math.max(1, d.votes)), d });
    }
  }
  // Önce isim eşleşmesi (skor); başlık birebir aynıysa en yeni yıl en üstte
  hits.sort((a, b) => {
    const an = norm(a.d.title);
    const bn = norm(b.d.title);
    if (an && an === bn) return (Number(b.d.year) || 0) - (Number(a.d.year) || 0);
    return b.score - a.score;
  });
  return hits.slice(0, 8).map(({ key, d }) => ({ key, kind: d.kind, title: d.title, year: d.year, poster: posterUrl(d.poster, "w92") }));
});
