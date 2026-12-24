import type { AiUsageEvent } from "@npmrungame/shared/aiUsage";

/** Yoğunluk (5xx) ve biçim hatalarını ayırabilmek için durum kodu taşır */
export class GeminiError extends Error {
  constructor(readonly code: string) {
    super(`gemini:${code}`);
  }
}

/** Metinle birlikte giden ek: herkese açık YouTube videosu (resolution: low → saniyede ~95 jeton) */
export type GeminiVideo = { type: "video"; uri: string; resolution?: "low" | "medium" | "high" };
export type GeminiCall = {
  key: string;
  model: string;
  prompt: string;
  schema: object;
  timeoutMs: number;
  media?: GeminiVideo[];
  /** Her çağrının sonucu ve jetonları (kullanım sayacı) */
  meter?: (e: Omit<AiUsageEvent, "kind">) => void;
};
type Usage = { total_input_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number };
type Reply = { status?: string; usage?: Usage; steps?: { type?: string; content?: { text?: string }[] }[] };

/** Tek soru, şemaya uyan JSON yanıt */
export async function askGemini(call: GeminiCall): Promise<unknown> {
  let usage: Usage | undefined;
  try {
    const out = await send(call, (u) => (usage = u));
    call.meter?.({ model: call.model, ok: true, ...tokens(usage) });
    return out;
  } catch (e) {
    call.meter?.({ model: call.model, ok: false, code: e instanceof GeminiError ? e.code : "unknown", ...tokens(usage) });
    throw e;
  }
}

const tokens = (u?: Usage) => ({ inTok: u?.total_input_tokens, outTok: u?.total_output_tokens, thinkTok: u?.total_thought_tokens });

async function send({ key, model, prompt, schema, timeoutMs, media }: GeminiCall, onUsage: (u?: Usage) => void): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
      body: JSON.stringify({
        model,
        input: media?.length ? [{ type: "text", text: prompt }, ...media] : prompt,
        store: false,
        // "low" ile Türkçe ve şıklar belirgin biçimde bozuluyor
        generation_config: { thinking_level: "high" },
        response_format: { type: "text", mime_type: "application/json", schema },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new GeminiError(String(res.status));
    const r = (await res.json()) as Reply;
    onUsage(r.usage);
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
