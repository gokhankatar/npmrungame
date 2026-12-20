import type { H3Event } from "h3";
import { requireUser } from "../auth/session";
import { SERVER_OWNER_UID } from "../../integrations/ga4/ga4";

/** Oturum + yapılandırma kontrolü; beklenmeyen hatayı ayrıntı sızdırmadan 502'ye çevirir */
export async function quizHandler<T>(
  event: H3Event,
  fn: (uid: string) => Promise<T>,
  opts: { owner?: boolean } = {}
): Promise<T> {
  const uid = await requireUser(event);
  if (opts.owner && uid !== SERVER_OWNER_UID) {
    throw createError({ statusCode: 403, statusMessage: "forbidden" });
  }
  setHeader(event, "Cache-Control", "private, no-store");
  try {
    return await fn(uid);
  } catch (e: any) {
    if (e?.statusCode && e?.statusMessage) throw e;
    console.error("[quiz] failed:", String(e?.message || e).slice(0, 160));
    throw createError({ statusCode: 502, statusMessage: "quiz_failed" });
  }
}
