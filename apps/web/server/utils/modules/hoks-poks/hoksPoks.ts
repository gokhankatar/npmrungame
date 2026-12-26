/**
 * HOKS POKS — Hangi Oyun Kaç Saat · Puan Oynanış Keyif Skor.
 * Oyun adından bitirme süresi (ana/ekstra/%100), türü ve kritik puanı. Hepsi IGDB'den gelir ve
 * zaten önbelleklidir: nameToIgdb (ad→id), gameFacts (igdb_ttb: süre+tür), igdbCardGames (igdb:card: kapak+puan+tür).
 * Yani aynı oyun ikinci kez sorulunca dışarı hiç çıkılmaz; yalnızca yeni oyunda IGDB'ye gidilir.
 */
import { gameFacts, igdbCardGames, igdbQueued, nameToIgdb, normName } from "../library/timeToBeat";
import { hasIgdbCredentials } from "../../integrations/igdb/igdb";
import { askModel, geminiKey, MODELS } from "../../integrations/gemini/gemini";
import { cacheGet, cacheSet } from "../../infra/cache";
import { docCommit, docGet } from "../../infra/docStore";

export type HoksResult = {
  igdbId: number;
  name: string;
  cover: string | null;
  year: number | null;
  /** Kritik puanı (IGDB aggregated_rating / total_rating), 0-100 */
  score: number | null;
  genres: string[];
  platforms: string[];
  kind: "story" | "endless" | "unknown";
  ttb: { main: number | null; extra: number | null; full: number | null } | null;
  /** Oyunun özeti; Türkçe modda çevrilmiş (endpoint doldurur) */
  story?: string;
};

/** Oyun adını IGDB id'sine çevirir (önbellekli; bulunamazsa null). */
export async function resolveHoks(query: string): Promise<number | null> {
  const q = query.trim();
  if (!q) return null;
  const map = await nameToIgdb([q]);
  return map.get(normName(q)) ?? [...map.values()][0] ?? null;
}

/** id'den süre + tür + kritik puanı + kapak kartı. */
export async function hoksDetail(igdbId: number): Promise<HoksResult | null> {
  const [factsMap, cardMap] = await Promise.all([gameFacts([igdbId]), igdbCardGames([igdbId])]);
  const facts = factsMap.get(igdbId);
  const card = cardMap.get(igdbId) || {};
  const name = facts?.name || card.name;
  if (!name) return null;
  const genres = Array.isArray(card.genres)
    ? card.genres.map((g: any) => g?.name).filter((n: any): n is string => typeof n === "string" && !!n)
    : [];
  const platforms = Array.isArray(card.platforms)
    ? card.platforms.map((p: any) => p?.platform?.name || p?.name).filter((n: any): n is string => typeof n === "string" && !!n)
    : [];
  const y = card.released ? new Date(card.released).getFullYear() : NaN;
  return {
    igdbId,
    name,
    cover: card.cover_image || card.background_image || null,
    year: Number.isFinite(y) ? y : null,
    score: typeof card.metacritic === "number" ? card.metacritic : null,
    genres,
    kind: facts?.kind ?? "unknown",
    ttb: facts?.ttb ? { main: facts.ttb.main, extra: facts.ttb.extra, full: facts.ttb.full } : null,
  };
}

/* ------------------------------------------------------------------ hikâye (özet) */

/** IGDB'nin İngilizce özeti (Redis'te 30 gün önbellekli). */
async function fetchSummary(igdbId: number): Promise<string> {
  const key = `igdb:summary:v1:${igdbId}`;
  const hit = await cacheGet<string>(key).catch(() => null);
  if (hit != null) return hit;
  let text = "";
  if (hasIgdbCredentials()) {
    try {
      const rows = await igdbQueued<{ summary?: string }[]>("games", `fields summary; where id = (${igdbId}); limit 1;`);
      text = String(rows?.[0]?.summary || "").trim();
    } catch {
      text = "";
    }
  }
  await cacheSet(key, text, 30 * 86_400).catch(() => {});
  return text;
}

const TR_SCHEMA = { type: "object", properties: { tr: { type: "string" } }, required: ["tr"] } as const;
const trPrompt = (text: string) =>
  `Aşağıdaki video oyunu açıklamasını akıcı ve doğal bir Türkçeye çevir. Oyun, karakter ve yer adlarını çevirme, olduğu gibi bırak. Pazarlama abartısı ekleme, sadece çeviriyi döndür.\n\n"""${text}"""`;

/** Özeti kalıcı olarak (hoks_story/{id}) Türkçeye çevirir; bir oyun ömür boyu bir kez çevrilir. */
async function storyTr(igdbId: number, enText: string): Promise<string> {
  if (!enText) return "";
  const docPath = `hoks_story/${igdbId}`;
  const cached = await docGet(docPath).catch(() => null);
  if (cached?.tr) return String(cached.tr);
  if (!geminiKey()) return "";
  let tr = "";
  for (const model of MODELS) {
    try {
      const out = (await askModel(model, trPrompt(enText), 12_000, TR_SCHEMA, "low", "other")) as { tr?: string };
      tr = String(out?.tr || "").trim();
      if (tr) break;
    } catch {
      /* sıradaki modeli dene */
    }
  }
  if (tr) await docCommit([{ type: "set", path: docPath, data: { tr, at: Date.now() }, mask: ["tr", "at"] }]).catch(() => {});
  return tr;
}

/** Oyunun özeti; lang=tr ise Türkçeye çevrilmiş (çeviri yoksa İngilizcesine düşer). */
export async function hoksStory(igdbId: number, lang: "tr" | "en"): Promise<string> {
  const enText = await fetchSummary(igdbId);
  if (!enText || lang === "en") return enText;
  const tr = await storyTr(igdbId, enText);
  return tr || enText;
}
