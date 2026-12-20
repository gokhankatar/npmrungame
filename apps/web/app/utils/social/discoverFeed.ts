import type { DiscoverFeedItem } from "~/composables/social/useDiscoverSocial";

export type DiscoverFeedFilter = "all" | "completed" | "achievement";

/** Keşfet önizlemede hedef kart sayısı */
export const DISCOVER_FEED_PREVIEW = 8;
export const DISCOVER_FEED_PAGE_SIZE = 20;
/** Önce bu penceredeki başarımlar; yetmezse FEED penceresindeki diğerleri */
export const DISCOVER_FEED_PREFER_AGE_MS = 4 * 24 * 60 * 60 * 1000;

export const DISCOVER_FEED_FILTERS: Array<{
  id: DiscoverFeedFilter;
  label: string;
}> = [
  { id: "all", label: "Tümü" },
  { id: "achievement", label: "Başarım" },
  { id: "completed", label: "Bitirme" },
];

/** Akış yüzeyi: yalnızca başarım + bitirme */
export function feedCoreItems(items: DiscoverFeedItem[]) {
  return items.filter(
    (i) => i.type === "achievement" || i.type === "completed"
  );
}

/** @deprecated feedCoreItems kullan — canlı zaten akışa yazılmıyor */
export function feedWithoutLive(items: DiscoverFeedItem[]) {
  return feedCoreItems(items);
}

function achievementsNewestFirst(items: DiscoverFeedItem[]) {
  return feedCoreItems(items)
    .filter((i) => i.type === "achievement")
    .sort((a, b) => b.atMs - a.atMs);
}

/**
 * Ana Keşfet önizlemesi: yalnızca başarımlar.
 * Önce son 4 gün; 8 karta yetmezse penceredeki daha eski taze başarımlarla doldur.
 */
export function pickDiscoverFeedPreview(
  items: DiscoverFeedItem[],
  limit = DISCOVER_FEED_PREVIEW
) {
  const all = achievementsNewestFirst(items);
  if (all.length <= limit) return all;
  const now = Date.now();
  const preferred = all.filter(
    (i) => now - i.atMs <= DISCOVER_FEED_PREFER_AGE_MS
  );
  const out: DiscoverFeedItem[] = [...preferred];
  if (out.length < limit) {
    for (const row of all) {
      if (out.length >= limit) break;
      if (out.some((x) => x.id === row.id)) continue;
      out.push(row);
    }
  }
  return out.slice(0, limit);
}

/** “Tümünü gör” — daha fazla başarım veya bitirme varsa */
export function discoverFeedHasMore(
  items: DiscoverFeedItem[],
  previewLimit = DISCOVER_FEED_PREVIEW
) {
  const core = feedCoreItems(items);
  const achCount = core.filter((i) => i.type === "achievement").length;
  const doneCount = core.filter((i) => i.type === "completed").length;
  return achCount > previewLimit || doneCount > 0;
}

export function formatDiscoverFeedRelative(atMs: number) {
  const diff = Date.now() - atMs;
  if (!Number.isFinite(diff) || diff < 0) return "";
  if (diff < 45_000) return tt("az önce");
  if (diff < 3_600_000) return tt(`{0} dk önce`, [Math.max(1, Math.floor(diff / 60_000))]);
  if (diff < 86_400_000)
    return tt(`{0} sa önce`, [Math.max(1, Math.floor(diff / 3_600_000))]);
  if (diff < 7 * 86_400_000)
    return tt(`{0} gün önce`, [Math.max(1, Math.floor(diff / 86_400_000))]);
  return new Date(atMs).toLocaleDateString(dateLocale(), {
    day: "numeric",
    month: "short",
  });
}

export function filterDiscoverFeed(
  items: DiscoverFeedItem[],
  filter: DiscoverFeedFilter
) {
  const pool = feedCoreItems(items);
  if (filter === "all") return pool;
  return pool.filter((item) => item.type === filter);
}
