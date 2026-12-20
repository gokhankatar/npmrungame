/** Yönetici operasyonları — öneri / destek / Keşfet */

export type SuggestionKind = "bug" | "idea";
export type SuggestionPriority = "low" | "medium" | "high";

export type SupportCategory =
  | "steam"
  | "psn"
  | "score"
  | "account"
  | "other";

export type SupportStatus = "new" | "open" | "done";

export const SUGGESTION_KINDS: SuggestionKind[] = ["bug", "idea"];
export const SUGGESTION_PRIORITIES: SuggestionPriority[] = [
  "low",
  "medium",
  "high",
];

export const SUPPORT_CATEGORIES: SupportCategory[] = [
  "steam",
  "psn",
  "score",
  "account",
  "other",
];

export const DISCOVER_SETTINGS_DOC = "discover";
export const SITE_SETTINGS_COLLECTION = "site_settings";

export type DiscoverReport = {
  uid: string;
  byUid: string;
  byName: string;
  note: string;
  atMs: number;
};

export type DiscoverModSettings = {
  hiddenUids: string[];
  reports: DiscoverReport[];
  featuredUid: string | null;
  weekScoreUid: string | null;
};

export function emptyDiscoverModSettings(): DiscoverModSettings {
  return {
    hiddenUids: [],
    reports: [],
    featuredUid: null,
    weekScoreUid: null,
  };
}

export function parseDiscoverModSettings(
  raw: Record<string, unknown> | null | undefined
): DiscoverModSettings {
  if (!raw) return emptyDiscoverModSettings();
  const hidden = Array.isArray(raw.hiddenUids)
    ? raw.hiddenUids.map((u) => String(u || "").trim()).filter(Boolean)
    : [];
  const reports: DiscoverReport[] = [];
  if (Array.isArray(raw.reports)) {
    for (const r of raw.reports) {
      if (!r || typeof r !== "object") continue;
      const row = r as Record<string, unknown>;
      const uid = String(row.uid || "").trim();
      if (!uid) continue;
      reports.push({
        uid,
        byUid: String(row.byUid || "").trim(),
        byName: String(row.byName || "").trim() || "Yönetici",
        note: String(row.note || "").trim().slice(0, 500),
        atMs: Number(row.atMs) || Date.now(),
      });
    }
  }
  const featuredUid = String(raw.featuredUid || "").trim() || null;
  const weekScoreUid = String(raw.weekScoreUid || "").trim() || null;
  return {
    hiddenUids: [...new Set(hidden)],
    reports,
    featuredUid,
    weekScoreUid,
  };
}

export function normalizeSuggestionKind(raw: unknown): SuggestionKind {
  return raw === "bug" ? "bug" : "idea";
}

export function normalizeSuggestionPriority(raw: unknown): SuggestionPriority {
  if (raw === "high" || raw === "low") return raw;
  return "medium";
}

export function normalizeSupportCategory(raw: unknown): SupportCategory {
  const v = String(raw || "");
  if (
    v === "steam" ||
    v === "psn" ||
    v === "score" ||
    v === "account" ||
    v === "other"
  ) {
    return v;
  }
  return "other";
}

export function normalizeSupportStatus(raw: unknown): SupportStatus {
  if (raw === "open" || raw === "done") return raw;
  return "new";
}
