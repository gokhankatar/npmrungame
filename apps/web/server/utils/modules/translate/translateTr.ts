/**
 * İngilizce metinleri Türkçeye çevirir (Gemini, toplu). Sonuç çağıran tarafından veritabanına yazılır;
 * aynı metin bir daha çevrilmez, ziyaretçi Türkçesini bizden okur.
 *
 * Kullananlar: film / dizi konuları (mediaCatalog, alan: ovTrAi) ve oyun özeti / hikâyesi (gameTextTr).
 * Yapay zekâ çevirileri ayrı alanlarda durur: gerekirse hepsi tek seferde silinebilir.
 */
import { askModel, geminiKey, MODELS } from "../../integrations/gemini/gemini";

export type TrItem = { id: string; text: string; /** Bağlam: "film", "dizi", "oyun" + adı */ about: string };

const SCHEMA = {
  type: "object",
  properties: { items: { type: "array", items: { type: "object", properties: { id: { type: "string" }, tr: { type: "string" } }, required: ["id", "tr"] } } },
  required: ["items"],
};

export const translateConfigured = () => !!geminiKey();

/** En fazla ~25 metin; dönen eşleşme: id → Türkçe. Çevrilemeyen id sonuçta yer almaz. */
export async function translateToTurkish(items: TrItem[], timeout = 25_000): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const list = items.filter((x) => x.text.trim()).map((x) => ({ id: x.id, about: x.about.slice(0, 120), text: x.text.slice(0, 1800) }));
  if (!list.length || !geminiKey()) return out;
  const prompt = [
    "Aşağıdaki İngilizce film, dizi ve oyun tanıtım metinlerini Türkçeye çevir.",
    "Kurallar:",
    "- Doğal, akıcı, günlük Türkçe kullan; kelimesi kelimesine çevirme.",
    "- Anlamı değiştirme, bilgi ekleme ya da çıkarma; spoiler ekleme.",
    "- Karakter, yer, kurum ve yapım adlarını olduğu gibi bırak (Türkçede yerleşmiş karşılığı varsa onu kullan).",
    "- Paragraf sayısını koru. Tırnak ve kısaltmaları Türkçe yazım kurallarına uydur.",
    '- Yanıt: {"items":[{"id":"…","tr":"…"}]} — her girdi için bir tane, aynı id ile.',
    "",
    JSON.stringify(list),
  ].join("\n");
  let lastErr: unknown = null;
  for (const model of MODELS) {
    try {
      const r = (await askModel(model, prompt, timeout, SCHEMA, "medium", "translate")) as { items?: { id?: string; tr?: string }[] };
      const ids = new Set(list.map((x) => x.id));
      for (const x of r.items || []) {
        const tr = String(x.tr || "").trim();
        if (x.id && ids.has(x.id) && tr.length > 10) out.set(x.id, tr.slice(0, 2400));
      }
      return out;
    } catch (e) {
      lastErr = e;
    }
  }
  console.warn("[translate]", (lastErr as Error)?.message || lastErr);
  return out;
}
