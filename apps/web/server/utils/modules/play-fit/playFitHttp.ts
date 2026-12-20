import type { H3Event } from "h3";
import { rateLimit, requireUser } from "../connector/companionHttp";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { firestoreAdminConfigured } from "../../infra/firestoreAdmin";

export function fitOwnerOnly(uid: string) {
  if (!isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
}

/** Oturum + yapılandırma kontrolü; beklenmeyen hata ayrıntı sızdırmadan 502 olur */
export async function fitHandler<T>(event: H3Event, fn: (uid: string) => Promise<T>): Promise<T> {
  if (!firestoreAdminConfigured()) {
    throw createError({ statusCode: 503, statusMessage: "firestore_admin_not_configured" });
  }
  const uid = await requireUser(event);
  rateLimit(`play-fit:${uid}`, 40, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  try {
    return await fn(uid);
  } catch (e: any) {
    if (e?.statusMessage && e?.statusCode < 500) throw e;
    console.error("[play-fit] failed:", String(e?.message || e).slice(0, 160));
    throw createError({ statusCode: 502, statusMessage: "fit_failed" });
  }
}
