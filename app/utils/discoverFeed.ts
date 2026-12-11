import type { DiscoverFeedItem } from "~/composables/useDiscoverSocial";

export type DiscoverFeedFilter =
  | "all"
  | "radar"
  | "completed"
  | "playing"
  | "steam_live"
  | "achievement";

export const DISCOVER_FEED_FILTERS: Array<{
  id: DiscoverFeedFilter;
  label: string;
}> = [
  { id: "all", label: "Tümü" },
  { id: "radar", label: "Radar" },
  { id: "completed", label: "Bitirme" },
  { id: "achievement", label: "Başarım" },
  { id: "playing", label: "Liste" },
  { id: "steam_live", label: "Canlı" },
];

export function formatDiscoverFeedRelative(atMs: number) {
  const diff = Date.now() - atMs;
  if (!Number.isFinite(diff) || diff < 0) return "";
  if (diff < 45_000) return "az önce";
  if (diff < 3_600_000) return `${Math.max(1, Math.floor(diff / 60_000))} dk önce`;
  if (diff < 86_400_000)
    return `${Math.max(1, Math.floor(diff / 3_600_000))} sa önce`;
  if (diff < 7 * 86_400_000)
    return `${Math.max(1, Math.floor(diff / 86_400_000))} gün önce`;
  return new Date(atMs).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
  });
}

export function filterDiscoverFeed(
  items: DiscoverFeedItem[],
  filter: DiscoverFeedFilter
) {
  if (filter === "all") return items;
  return items.filter((item) => item.type === filter);
}

export const DISCOVER_FEED_PREVIEW = 10;
export const DISCOVER_FEED_PAGE_SIZE = 20;
