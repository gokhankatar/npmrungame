/** Oyun çevirisi: kimin açabileceğine site karar verir, metin ve kayıtlar apps/api'de */
import type { H3Event } from "h3";
import { levelFromXp, SUBTITLE_MIN_LEVEL, SUBTITLE_MIN_TOKENS } from "~/utils/badges/badges";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { docCommit, docGet } from "../../infra/docStore";
import { apiFetch } from "../../integrations/api/apiClient";
import { requireUser } from "../auth/session";
import { rateLimit } from "../connector/companionHttp";
import { profileName } from "../friends/liveFriendNotify";
import { fitMe } from "../play-fit/playFitQuota";

export type TranslateGame = { slug: string; name: string; processes: string[]; published: boolean; version: number; lines: number; opened: boolean; minutes: number; request: "pending" | "approved" | "rejected" | null; patch: { fileName: string; size: number } | null };

export async function translateUser(event: H3Event, max = 30) {
  const uid = await requireUser(event);
  // Sınırı farklı olan uçların sayacı ayrı: sayfayı yenilemek indirme hakkını yemesin
  rateLimit(`translate:${max}:${uid}`, max, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  return uid;
}

export function slugOf(event: H3Event): string {
  const slug = String(getRouterParam(event, "slug") || "");
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) throw createError({ statusCode: 404, statusMessage: "game_not_found" });
  return slug;
}

export const translateGames = (uid: string) => apiFetch<TranslateGame[]>(`/internal/translations?uid=${encodeURIComponent(uid)}${isChannelOwner(uid) ? "&all=1" : ""}`);

/** Yayında olmayan oyunu yalnızca kanal sahibi görür */
export async function visibleGame(uid: string, slug: string): Promise<TranslateGame> {
  const g = (await translateGames(uid)).find((x) => x.slug === slug);
  if (!g) throw createError({ statusCode: 404, statusMessage: "game_not_found" });
  return g;
}

/** Seviye ya da jeton yeter. Jeton yalnızca seviye yetmeyince okunur (yettiyse null) */
export async function translateAccess(uid: string): Promise<{ level: number; xp: number; tokens: number | null; allowed: boolean }> {
  const xp = Number((await docGet(`registered_users/${uid}`))?.badgeXp) || 0;
  const { level } = levelFromXp(xp);
  if (isChannelOwner(uid) || level >= SUBTITLE_MIN_LEVEL) return { level, xp, tokens: null, allowed: true };
  const tokens = (await fitMe(uid)).left;
  return { level, xp, tokens, allowed: tokens >= SUBTITLE_MIN_TOKENS };
}

export async function memberCard(uid: string): Promise<{ name: string; photo: string | null }> {
  const u = await docGet(`registered_users/${uid}`).catch(() => null);
  return { name: profileName(u || {}), photo: String(u?.avatarUrl || u?.photoURL || "") || null };
}

/** Zil kaydı. Bildirim gidemezse asıl işlem bozulmaz: istek zaten Servisler sayfasında durur */
export async function notifyTranslate(to: string, type: "translate_request" | "translate_ok" | "translate_no", from: string, game: string, slug: string) {
  const { name, photo } = await memberCard(from);
  const id = type === "translate_request" ? `${type}_${slug}_${from}` : `translate_result_${slug}`;
  await docCommit([
    { type: "set", path: `registered_users/${to}/notifications/${id}`, data: { type, fromUid: from, fromName: name, fromPhoto: photo, gameName: game, read: false, createdAtMs: Date.now() } },
  ]).catch((e) => console.error("[translate] notify failed:", String(e?.message || e).slice(0, 160)));
}
