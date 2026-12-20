/** Yoğunluk (5xx) ve biçim hatalarını ayırabilmek için durum kodu taşır */
export class GeminiError extends Error {
  constructor(readonly code: string) {
    super(`gemini:${code}`);
  }
}

export type GeminiCall = { key: string; model: string; prompt: string; schema: object; timeoutMs: number };
type Reply = { status?: string; steps?: { type?: string; content?: { text?: string }[] }[] };

/** Tek soru, şemaya uyan JSON yanıt */
export async function askGemini({ key, model, prompt, schema, timeoutMs }: GeminiCall): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
      body: JSON.stringify({
        model,
        input: prompt,
        store: false,
        // "low" ile Türkçe ve şıklar belirgin biçimde bozuluyor
        generation_config: { thinking_level: "high" },
        response_format: { type: "text", mime_type: "application/json", schema },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new GeminiError(String(res.status));
    const r = (await res.json()) as Reply;
    const text = (r.steps ?? [])
      .filter((s) => s.type === "model_output")
      .flatMap((s) => s.content ?? [])
      .map((c) => c.text ?? "")
      .join("");
    if (!text) throw new GeminiError(`empty_${r.status ?? "unknown"}`);
    return JSON.parse(text);
  } catch (e) {
    if (e instanceof GeminiError) throw e;
    const name = (e as Error).name;
    throw new GeminiError(name === "TimeoutError" ? "timeout" : name === "SyntaxError" ? "bad_json" : "network");
  }
}
