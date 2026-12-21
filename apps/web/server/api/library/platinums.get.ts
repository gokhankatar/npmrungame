/**
 * Oturum sahibinin platinleri (paylaşım kartı için): bütün kupaları / başarımları alınmış oyunlar, yeniden eskiye.
 * PlayStation platin ya da %100, Steam / Xbox / Epic %100. Kart görseli tarayıcıda çizilir; burada yalnızca veri.
 */
import { levelFromXp } from "~/utils/badges/badges";
import type { PlatinumShare, PlatinumShareGame } from "~/utils/platinum/platinumCard";
import type { PlayerPlatformGame } from "~/utils/platforms/playerPlatform";
import { requireUser } from "../../utils/modules/auth/session";
import { cacheGet, cached } from "../../utils/infra/cache";
import { getUser } from "../../utils/modules/users/privateFields";
import { gameBannerArt, summary, SUMMARY_KEY } from "../../utils/modules/library/playerPlatform";
import { portraitCovers } from "../../utils/modules/library/portraitCovers";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

const PLATFORMS = ["psn", "steam", "xbox", "epic"] as const;
const MAX = 40;
const https = (u: unknown) => (/^https:\/\//.test(String(u || "")) ? String(u) : null);

async function listOf(uid: string, d: Record<string, any>, p: (typeof PLATFORMS)[number]): Promise<PlayerPlatformGame[]> {
  // Yerelde PlayStation / Xbox oturumu yenilenmez (gerçek oturumlar canlıyla ortak)
  if (import.meta.dev && (p === "psn" || p === "xbox")) return (await cacheGet<any>(SUMMARY_KEY(uid, p)).catch(() => null))?.list || [];
  return (await summary(uid, d, p).catch(() => null))?.list || [];
}

async function build(uid: string): Promise<PlatinumShare> {
  const d = (await getUser(uid)) || {};
  const lists = await Promise.all(PLATFORMS.map(async (p) => ({ p, list: await listOf(uid, d, p) })));
  const rows = lists
    .flatMap(({ p, list }) => list.filter((g) => g.full && (g.total || 0) > 0).map((g) => ({ p, g })))
    .sort((a, b) => (b.g.lastAchAt || b.g.lastPlayedAt || 0) - (a.g.lastAchAt || a.g.lastPlayedAt || 0))
    .slice(0, MAX);
  const covers = await portraitCovers(rows.map((r) => r.g.name)).catch(() => new Map<string, string | null>());
  const games: PlatinumShareGame[] = await Promise.all(
    rows.map(async ({ p, g }) => ({
      name: g.name,
      platform: p,
      got: g.got,
      total: g.total || g.got,
      minutes: Math.round(g.minutes || 0),
      at: g.lastAchAt || null,
      cover: covers.get(g.name) || null,
      art: (await gameBannerArt(g.name).catch(() => null)) || https(g.image),
    }))
  );
  return {
    player: {
      name: String(d.displayName || d.username || "Oyuncu"),
      photo: https(d.avatarUrl) || https(d.photoURL),
      level: levelFromXp(Number(d.badgeXp) || 0).level,
    },
    games,
  };
}

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`platinums:${uid}`, 20, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const { data } = await cached(`library:platinums:v1:${uid}`, 600, () => build(uid));
  return data;
});
