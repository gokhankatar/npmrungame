/** Google Gemini: ücretsiz katman. Quiz soruları apps/api'de üretilir; burada yalnızca kısa sorular için */
export const geminiKey = () => String(process.env.GEMINI_API_KEY || "").trim();

/** Yoğunlukta (503) sırayla denenir */
export const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

/** Tek soru, şemaya uyan JSON yanıt. Hata ya da boş yanıtta fırlatır. */
export async function askModel(
  model: string,
  prompt: string,
  timeout: number,
  schema: object,
  thinking: "low" | "medium" | "high" = "high"
): Promise<unknown> {
  const res = await $fetch<{
    status?: string;
    steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
  }>("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "x-goog-api-key": geminiKey(), "Api-Revision": "2026-05-20" },
    body: {
      model,
      input: prompt,
      store: false,
      // "low" ile Türkçe ve şıklar belirgin biçimde bozuluyor
      generation_config: { thinking_level: thinking },
      response_format: { type: "text", mime_type: "application/json", schema },
    },
    timeout,
    retry: 0,
  });
  const text = (res.steps || [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content || [])
    .map((c) => c.text || "")
    .join("");
  if (!text) throw new Error(`gemini_empty_${res.status || "unknown"}`);
  return JSON.parse(text);
}
