import { AI_USAGE_KEEP_DAYS, AI_USAGE_LAST, aiDay, aiUsageIncrements, aiUsageKey, type AiKind, type AiUsageEvent } from "../../../../../../packages/shared/src/aiUsage";
import { cacheHincr, cacheSet } from "../../infra/cache";

/** Google Gemini: ücretsiz katman. Quiz soruları apps/api'de üretilir; burada yalnızca kısa sorular için */
export const geminiKey = () => String(process.env.GEMINI_API_KEY || "").trim();

/** Yoğunlukta (503) sırayla denenir */
export const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

/**
 * Tek soru, şemaya uyan JSON yanıt. Hata ya da boş yanıtta fırlatır.
 * Servis yoğunsa (503) 2–5 sn bekleyip bir kez daha dener; toplam süre yine `timeout`u aşmaz.
 */
export async function askModel(
  model: string,
  prompt: string,
  timeout: number,
  schema: object,
  thinking: "low" | "medium" | "high" = "high",
  kind: AiKind = "other"
): Promise<unknown> {
  const start = Date.now();
  try {
    return await askOnce(model, prompt, timeout, schema, thinking, kind);
  } catch (e) {
    const wait = 2_000 + Math.random() * 3_000;
    const left = timeout - (Date.now() - start) - wait;
    if ((e as { statusCode?: number }).statusCode !== 503 || left < 8_000) throw e;
    await new Promise((r) => setTimeout(r, wait));
    return askOnce(model, prompt, Math.round(left), schema, thinking, kind);
  }
}

async function askOnce(
  model: string,
  prompt: string,
  timeout: number,
  schema: object,
  thinking: "low" | "medium" | "high",
  kind: AiKind
): Promise<unknown> {
  let usage: Usage | undefined;
  try {
    const out = await send(model, prompt, timeout, schema, thinking, (u) => (usage = u));
    meter({ model, kind, ok: true, ...tokens(usage) });
    return out;
  } catch (e) {
    const status = (e as { statusCode?: number; name?: string }).statusCode;
    const code = status ? String(status) : /timeout|abort/i.test(String((e as Error)?.name || e)) ? "timeout" : (e as Error)?.message?.startsWith("gemini_empty") ? "empty" : (e as Error)?.name === "SyntaxError" ? "bad_json" : "network";
    meter({ model, kind, ok: false, code, ...tokens(usage) });
    throw e;
  }
}

type Usage = { total_input_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number };
const tokens = (u?: Usage) => ({ inTok: u?.total_input_tokens, outTok: u?.total_output_tokens, thinkTok: u?.total_thought_tokens });

/** Kullanım sayacı (bkz. packages/shared/src/aiUsage.ts) */
function meter(e: AiUsageEvent) {
  const now = Date.now();
  void cacheHincr(aiUsageKey(aiDay(now)), aiUsageIncrements(e, now), AI_USAGE_KEEP_DAYS * 86_400);
  if (!e.ok) void cacheSet(AI_USAGE_LAST, { code: e.code || "unknown", model: e.model, kind: e.kind, atMs: now }, AI_USAGE_KEEP_DAYS * 86_400);
}

async function send(
  model: string,
  prompt: string,
  timeout: number,
  schema: object,
  thinking: "low" | "medium" | "high",
  onUsage: (u?: Usage) => void
): Promise<unknown> {
  const res = await $fetch<{
    status?: string;
    usage?: Usage;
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
  onUsage(res.usage);
  const text = (res.steps || [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content || [])
    .map((c) => c.text || "")
    .join("");
  if (!text) throw new Error(`gemini_empty_${res.status || "unknown"}`);
  return JSON.parse(text);
}
