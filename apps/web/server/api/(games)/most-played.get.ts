import { cacheDel, cached, cacheSet, wantsFresh } from "../../utils/infra/cache";

/** appId → sitede o oyunu (≥1 sa) oynamış görünür oyuncu sayısı; /api/trending okur */
const SITE_PLAYER_COUNTS_KEY = "most-played:site-counts:v2";
import {
  firestoreAdminConfigured,
  fsGet,
  fsList,
} from "../../utils/infra/firestoreAdmin";
import {
  fetchSteamStoreHeader,
  steamHeaderUrl,
  steamLibraryHeroUrl,
} from "../../utils/integrations/steam/steamApi";

/**
 * Herkese açık "En çok oynananlar" — sitede Steam bağlı ve profili açık
 * kullanıcıların toplam oynama sürelerini oyun bazında toplar.
 *
 * Gizlilik: Keşfet'te listelenmeyi kapatanlar (discoverVisible=false),
 * platform rozetlerini kapatanlar (discoverShowPlatforms=false) ve
 * moderasyonla gizlenenler dahil edilmez. Yalnızca görünen ad / avatar / uid
 * (zaten herkese açık profil) ve oyun başına saat paylaşılır.
 */

type OwnedGame = {
  appId: number;
  name: string;
  playtimeForeverMin: number;
};

type MostPlayedPlayer = {
  uid: string;
  name: string;
  photo: string | null;
  hours: number;
};

export type MostPlayedGame = {
  appId: number;
  name: string;
  header: string;
  hero: string;
  totalHours: number;
  playerCount: number;
  players: MostPlayedPlayer[];
};

type MostPlayedPayload = {
  success: true;
  generatedAt: string;
  playersCounted: number;
  totalHours: number;
  games: MostPlayedGame[];
};

const MAX_USERS = 80;
const MAX_GAMES = 10;
const MAX_PLAYERS_PER_GAME = 8;
/** Bir oyuncunun listeye girmesi için en az oynama süresi (dk) */
const MIN_MINUTES = 60;
const TTL_SEC = 30 * 60;
const CONCURRENCY = 5;
/** Oyun olmayan Steam uygulamaları (yazılım / araç) */
const NOT_GAMES =
  /soundpad|wallpaper engine|steam link|livesplit|blender|obs studio|rpg maker|aseprite|krita|vrchat creator|spacewar|source sdk|dedicated server|\bsdk\b/i;

function flag(raw: unknown, fallback = true) {
  if (raw === false || raw === 0 || raw === "false" || raw === "0") return false;
  if (raw === true || raw === 1 || raw === "true" || raw === "1") return true;
  return fallback;
}

function displayName(d: Record<string, any>) {
  const full = [d.firstName, d.lastName].filter(Boolean).join(" ").trim();
  return (
    full ||
    String(d.displayName || d.username || "").trim() ||
    "Oyuncu"
  );
}

async function mapPool<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  });
  await Promise.all(workers);
  return out;
}

async function build(): Promise<MostPlayedPayload> {
  if (!firestoreAdminConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "firestore_admin_not_configured",
    });
  }

  const [users, discover] = await Promise.all([
    fsList("registered_users", [
      "uid",
      "steamId",
      "firstName",
      "lastName",
      "displayName",
      "username",
      "avatarUrl",
      "photoURL",
      "discoverVisible",
      "discoverShowPlatforms",
    ]),
    fsGet("site_settings/discover").catch(() => null),
  ]);

  const hidden = new Set<string>(
    Array.isArray(discover?.hiddenUids) ? discover!.hiddenUids.map(String) : []
  );

  const eligible = users
    .map((u) => ({ id: u.id, d: u.data }))
    .filter(({ id, d }) => {
      const uid = String(d.uid || id);
      if (hidden.has(uid)) return false;
      if (!/^\d{17}$/.test(String(d.steamId || ""))) return false;
      return flag(d.discoverVisible) && flag(d.discoverShowPlatforms);
    })
    .slice(0, MAX_USERS);

  type Row = {
    uid: string;
    name: string;
    photo: string | null;
    games: OwnedGame[];
  };

  const rows = await mapPool<(typeof eligible)[number], Row | null>(
    eligible,
    CONCURRENCY,
    async ({ id, d }) => {
      try {
        const res = await $fetch<{
          data?: { games?: OwnedGame[] };
        }>("/api/steam/owned-games", {
          query: { steamId: String(d.steamId) },
        });
        const games = res?.data?.games || [];
        if (!games.length) return null;
        return {
          uid: String(d.uid || id),
          name: displayName(d),
          photo: (d.avatarUrl || d.photoURL || null) as string | null,
          games,
        };
      } catch {
        // gizli Steam profili / API hatası → atla
        return null;
      }
    }
  );

  const byApp = new Map<
    number,
    { name: string; players: MostPlayedPlayer[]; minutes: number }
  >();
  let playersCounted = 0;
  for (const row of rows) {
    if (!row) continue;
    let counted = false;
    for (const g of row.games) {
      if (!g.appId || g.playtimeForeverMin < MIN_MINUTES) continue;
      if (NOT_GAMES.test(g.name)) continue;
      counted = true;
      const cur = byApp.get(g.appId) || {
        name: g.name,
        players: [],
        minutes: 0,
      };
      cur.minutes += g.playtimeForeverMin;
      cur.players.push({
        uid: row.uid,
        name: row.name,
        photo: row.photo,
        hours: Math.round(g.playtimeForeverMin / 60),
      });
      byApp.set(g.appId, cur);
    }
    if (counted) playersCounted++;
  }

  const imageOk = async (url: string) => {
    try {
      await $fetch(url, { method: "HEAD", timeout: 5_000 });
      return true;
    } catch {
      return false;
    }
  };

  // Trend listesine "sitede N kişi oynadı" için tüm oyunların sayısı (ayrı anahtar; sayfa verisini şişirmez)
  if (playersCounted > 0) {
    // { n: kişi sayısı, p: en çok oynayan ilk 6 kişinin adı (tooltip) }
    const counts: Record<string, { n: number; p: string[] }> = {};
    for (const [appId, v] of byApp) {
      counts[String(appId)] = {
        n: v.players.length,
        p: [...v.players].sort((a, b) => b.hours - a.hours).slice(0, 6).map((x) => x.name),
      };
    }
    await cacheSet(SITE_PLAYER_COUNTS_KEY, counts, 24 * 3600).catch(() => {});
  }

  const top: MostPlayedGame[] = [...byApp.entries()]
    .sort((a, b) => b[1].minutes - a[1].minutes)
    .slice(0, MAX_GAMES)
    .map(([appId, v]) => ({
      appId,
      name: v.name,
      header: steamHeaderUrl(appId),
      hero: steamLibraryHeroUrl(appId),
      totalHours: Math.round(v.minutes / 60),
      playerCount: v.players.length,
      players: v.players
        .sort((a, b) => b.hours - a.hours)
        .slice(0, MAX_PLAYERS_PER_GAME),
    }));

  // Klasik görseli olmayan (hash'li kapak kullanan) oyunlar için store'dan gerçek URL
  const games = await mapPool(top, 6, async (g) => {
    const [headerOk, heroOk] = await Promise.all([
      imageOk(g.header),
      imageOk(g.hero),
    ]);
    if (headerOk && heroOk) return g;
    const store = headerOk ? null : await fetchSteamStoreHeader(g.appId);
    const header = headerOk ? g.header : store || "";
    return {
      ...g,
      header,
      hero: heroOk ? g.hero : header,
    };
  });

  return {
    success: true,
    generatedAt: new Date().toISOString(),
    playersCounted,
    totalHours: games.reduce((s, g) => s + g.totalHours, 0),
    games,
  };
}

export default defineEventHandler(async (event) => {
  const fresh = wantsFresh(getQuery(event) as Record<string, unknown>);
  const { data, cache } = await cached<MostPlayedPayload>(
    "most-played:v3",
    TTL_SEC,
    build,
    { fresh }
  );
  // Geçici hata / boş sonuç uzun süre cache'te kalmasın
  if (!data.games.length) await cacheDel("most-played:v3");
  setHeader(event, "X-Cache", cache);
  setHeader(
    event,
    "Cache-Control",
    "public, max-age=300, s-maxage=1800, stale-while-revalidate=3600"
  );
  return data;
});
