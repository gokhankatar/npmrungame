/**
 * POST /api/steam/link { params } — Steam OpenID dönüşünü doğrulayıp Steam hesabını üyeye bağlar.
 *
 * Adresteki `openid.claimed_id` tek başına kanıt değildir (herkes yazabilir): imzayı Steam'e
 * `check_authentication` ile sordururuz. Ayrıca dönüş adresi bizim callback'imiz olmalı ve aynı yanıt
 * ikinci kez kullanılamaz. steamId yalnızca burada yazılır (docs.rules: tarayıcı yalnızca kaldırabilir).
 */
import { requireUser, siteOrigin } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { cacheSetNx } from "../../utils/infra/cache";
import { grantLinkTokensSafe } from "../../utils/modules/play-fit/linkTokens";
import { docCommit } from "../../utils/infra/docStore";

const OP = "https://steamcommunity.com/openid/login";
const CLAIMED = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;
const NS = "http://specs.openid.net/auth/2.0";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`steam-link:${uid}`, 10, 10 * 60_000);

  const raw = ((await readBody(event).catch(() => null)) || {}).params;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  // Yalnızca openid.* alanları, düz metin
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k.startsWith("openid.") && typeof v === "string" && k.length <= 64 && v.length <= 2048) p[k] = v;
  }

  const claimed = CLAIMED.exec(p["openid.claimed_id"] || "");
  const back = `${siteOrigin(event)}/auth/steam/callback`;
  const returnTo = p["openid.return_to"] || "";
  if (
    p["openid.mode"] !== "id_res" ||
    p["openid.ns"] !== NS ||
    p["openid.op_endpoint"] !== OP ||
    !claimed ||
    p["openid.identity"] !== p["openid.claimed_id"] ||
    !(returnTo === back || returnTo.startsWith(`${back}?`)) ||
    !p["openid.sig"] ||
    !p["openid.signed"] ||
    !p["openid.response_nonce"]
  ) {
    throw createError({ statusCode: 400, statusMessage: "bad_response" });
  }
  // İmzalı alanlar arasında kimlik ve dönüş adresi olmalı (yoksa imza onları korumaz)
  const signed = new Set(p["openid.signed"].split(","));
  if (!["claimed_id", "identity", "return_to", "response_nonce", "op_endpoint"].every((f) => signed.has(f))) {
    throw createError({ statusCode: 400, statusMessage: "bad_response" });
  }

  const body = new URLSearchParams({ ...p, "openid.mode": "check_authentication" });
  let text = "";
  try {
    const res = await fetch(OP, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    text = res.ok ? await res.text() : "";
  } catch {
    throw createError({ statusCode: 502, statusMessage: "steam_unavailable" });
  }
  if (!/^is_valid\s*:\s*true\s*$/m.test(text)) throw createError({ statusCode: 400, statusMessage: "invalid_signature" });

  // Aynı Steam yanıtı ikinci kez kullanılamaz
  if (!(await cacheSetNx(`steam-link:nonce:${p["openid.response_nonce"]}`, 24 * 3600))) {
    throw createError({ statusCode: 400, statusMessage: "replayed" });
  }

  const steamId = claimed[1]!;
  await docCommit([
    { type: "set", path: `registered_users/${uid}`, data: { steamId, updatedAt: new Date() }, mask: ["steamId", "updatedAt"], mustExist: true },
  ]);
  await grantLinkTokensSafe(uid, { platform: "steam", accountId: steamId });
  return { steamId };
});
