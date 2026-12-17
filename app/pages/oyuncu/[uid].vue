<script setup lang="ts">
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  type Firestore,
} from "firebase/firestore";
import { useAuthReady } from "~/composables/useAuthReady";
import { useFriendInbox } from "~/composables/useFriendInbox";
import { useAppLocale } from "~/composables/useAppLocale";
import { playerCardTitleKey } from "~/utils/playerCardTitle";
import store from "~/store/store";
import {
  resolveGameCardImage,
  resolveGameCardImageCandidates,
} from "~/composables/data/handleData";
import { gamesCollection } from "~/utils/channelOwnerGames";
import {
  friendProfileLabel,
  friendProfilePhoto,
  writeFriendAccept,
  writeFriendRemove,
  writeFriendRequest,
} from "~/utils/friendSocial";
import { parseXboxShowcase } from "~/utils/xboxPublicShowcase";
import type { DiscoverFeedItem } from "~/composables/useDiscoverSocial";
import DiscoverFeedRow from "~/components/discover/DiscoverFeedRow.vue";
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import BadgeDetailDialog from "~/components/badges/BadgeDetailDialog.vue";
import { BADGES, badgesFor, badgeXpFor, levelFromXp, parseBadgeMap, type BadgeMap } from "~/utils/badges";
import { lastAchievementToFeedItem } from "~/utils/lastAchievement";
import { getGameTimestampMs } from "~/utils/gameYear";
import {
  parseLastAchievement,
  type LastAchievement,
} from "~/utils/lastAchievement";

definePageMeta({
  layout: false,
  ssr: false,
});

const route = useRoute();
const { $firestore } = useNuxtApp();
const { waitForAuth } = useAuthReady();
const _store = store();
const { refresh: refreshInbox } = useFriendInbox();
const { tx } = useAppLocale();

/** Kart puanına göre unvan (Harbi Oyuncu, Kral Oyuncu…) — harf notu yerine */
function cardTitle(score: number | null | undefined) {
  return tx(playerCardTitleKey(Number(score) || 0));
}

const targetUid = computed(() => String(route.params.uid || "").trim());

type FriendStatus = "none" | "pending_out" | "pending_in" | "friends";

type ProfileGame = {
  id: string;
  name: string;
  cover: string;
  coverCandidates: string[];
};

type ProfileAchievement = {
  id: string;
  kind: "psn" | "xbox" | "steam";
  title: string;
  subtitle: string;
  cover: string | null;
  /** ISO — sıralama için (Steam son başarımlar) */
  unlockedAt?: string | null;
  /** Tam genişlik (PSN özet vb.) */
  wide?: boolean;
};

type XboxShowcaseRow = {
  titleId: string;
  name: string;
  image: string | null;
  progressPercentage: number;
  currentGamerscore: number;
  totalGamerscore: number;
};

const loading = ref(true);
const errorMsg = ref("");
const busy = ref(false);
const toast = ref("");
const meUid = ref<string | null>(null);
const friendStatus = ref<FriendStatus>("none");
const coverFailIndex = ref<Record<string, number>>({});

const profile = ref<{
  uid: string;
  displayName: string;
  username: string;
  photoURL: string | null;
  steamId: string | null;
  psnOnlineId: string | null;
  youtubeChannelId: string | null;
  xboxGamertag: string | null;
  xboxGamerscore: number | null;
  xboxShowcase: XboxShowcaseRow[];
  playerCardScore: number | null;
  playerCardGrade: string | null;
  psnTrophyLevel: number | null;
  psnTrophyTotal: number | null;
  currentGames: ProfileGame[];
  completedGames: ProfileGame[];
  achievements: ProfileAchievement[];
  lastAchievement: LastAchievement | null;
  badges: BadgeMap;
  badgeXp: number;
} | null>(null);

/**
 * Profil ziyareti bildirimi: ziyaret edilene "X profiline baktı".
 * Belge kimliği ziyaretçiye sabit (view_{ben}) → aynı kişi tek satır, zamanı güncellenir.
 * Aynı profile en fazla 6 saatte bir (cihaz başına).
 */
const VIEW_NOTIFY_GAP_MS = 6 * 60 * 60 * 1000;
async function notifyProfileView(fs: Firestore, uid: string) {
  const me = meUid.value;
  if (!me || me === uid || !import.meta.client) return;
  const key = `npmrungame.pview.${uid}`;
  try {
    if (Date.now() - Number(localStorage.getItem(key) || 0) < VIEW_NOTIFY_GAP_MS) return;
    localStorage.setItem(key, String(Date.now()));
  } catch {
    /* gizli sekme: yine de gönder */
  }
  try {
    await setDoc(doc(fs, "registered_users", uid, "notifications", `view_${me}`), {
      type: "profile_view",
      fromUid: me,
      fromName: friendProfileLabel(_store.user as any, "Oyuncu"),
      fromPhoto: friendProfilePhoto(_store.user as any),
      read: false,
      createdAtMs: Date.now(),
    });
  } catch {
    /* sessiz */
  }
}

/* Rozet rafı */
const badgeOpenId = ref<string | null>(null);
const shelf = computed(() => {
  const b = profile.value?.badges || {};
  return BADGES.filter((d) => (b[d.id]?.t || 0) > 0)
    .map((d) => ({ id: d.id, t: b[d.id]!.t, w: badgeXpFor(d, b[d.id]!.t) }))
    .sort((a, z) => z.w - a.w);
});
const shelfLevel = computed(() => levelFromXp(profile.value?.badgeXp || 0));

type PlatformTab = "steam" | "psn" | "xbox" | "youtube";

type SteamRecentRow = {
  appId: number;
  name: string;
  playtime2WeeksMin: number;
  playtimeForeverMin: number;
  headerUrl: string;
  coverUrls: string[];
  iconUrl?: string | null;
};

const platformTab = ref<PlatformTab>("steam");
const steamLoading = ref(false);
/** Steam son başarımları yükleniyor (iskelet kart için) */
const steamAchLoading = ref(false);
/** Steam sekmesinde son başarımlar henüz gelmedi (önceden bilinen tek kayıt olabilir) */
const steamAchPending = computed(
  () =>
    platformTab.value === "steam" &&
    !!profile.value?.steamId &&
    (steamLoading.value || steamAchLoading.value),
);
/** Mevcut kayıtlarla birlikte en az 6 kartlık alan dolsun */
const steamAchSkelCount = computed(() =>
  Math.max(2, 6 - visibleAchievements.value.length),
);
const steamNowPlaying = ref<string | null>(null);
const steamNowAppId = ref<string | null>(null);
const steamPersona = ref<string | null>(null);
const steamRecent = ref<SteamRecentRow[]>([]);
const steamError = ref("");

/** Canlı oyun yokken: son oynanan oyunun başarım tamamlanma % */
type SteamAchProgress = {
  appId: number;
  gameName: string;
  unlocked: number;
  total: number;
  completionPct: number;
};
const steamAchProgress = ref<SteamAchProgress | null>(null);
const steamAchProgressLoading = ref(false);

const steamProgressGame = computed(() => {
  const p = steamAchProgress.value;
  if (!p) return null;
  return steamRecent.value.find((g) => g.appId === p.appId) || null;
});

/** Son kazanılan başarının oyunundaki kupa/başarım ilerlemesi */
const lastAchGameProgress = computed(() => {
  const a = profile.value?.lastAchievement;
  if (!a) return null;
  const total = Number(a.total || 0);
  if (!total) return null;
  const unlocked = Math.max(0, Number(a.unlocked || 0));
  const completionPct = Math.min(
    100,
    Number(
      a.completionPct != null
        ? a.completionPct
        : Math.round((unlocked / total) * 100)
    )
  );
  return {
    platform: a.platform,
    gameName: a.gameName,
    unlocked,
    total,
    completionPct,
    cover: a.gameIcon || a.icon || null,
  };
});

/** Canlı yoksa progress; boş “oynamıyor” metni göstermeyiz */
const activityVisible = computed(() => {
  if (steamNowPlaying.value) return true;
  if (steamAchProgressLoading.value) return true;
  if (lastAchGameProgress.value) return true;
  if (steamAchProgress.value) return true;
  return false;
});

function activityPlatformLabel(p: "steam" | "psn" | "xbox" | "epic") {
  if (p === "steam") return "Steam";
  if (p === "psn") return "PlayStation";
  if (p === "epic") return "Epic";
  return "Xbox";
}

function activityPlatformIcon(p: "steam" | "psn" | "xbox" | "epic") {
  if (p === "steam") return "mdi-steam";
  if (p === "psn") return "mdi-sony-playstation";
  if (p === "epic") return "mdi-alpha-e-circle";
  return "mdi-microsoft-xbox";
}

const isSelf = computed(
  () => !!meUid.value && meUid.value === targetUid.value
);

const linkedPlatforms = computed(() => {
  const p = profile.value;
  if (!p) return [] as PlatformTab[];
  const tabs: PlatformTab[] = [];
  if (p.steamId) tabs.push("steam");
  if (p.psnOnlineId) tabs.push("psn");
  if (p.xboxGamertag) tabs.push("xbox");
  if (p.youtubeChannelId) tabs.push("youtube");
  return tabs;
});

const defaultPlatform = computed<PlatformTab | null>(() => {
  const tabs = linkedPlatforms.value;
  if (!tabs.length) return null;
  if (tabs.includes("steam")) return "steam";
  return tabs[0] || null;
});

/** Sekmeye göre başarımlar — platformlar karışmasın */
const visibleAchievements = computed(() => {
  const list = profile.value?.achievements || [];
  const tab = platformTab.value;
  if (tab === "xbox") return list.filter((a) => a.kind === "xbox");
  if (tab === "psn") return list.filter((a) => a.kind === "psn");
  if (tab === "steam") {
    return list
      .filter((a) => a.kind === "steam")
      .slice()
      .sort((a, b) => {
        const am = Date.parse(String(a.unlockedAt || 0)) || 0;
        const bm = Date.parse(String(b.unlockedAt || 0)) || 0;
        return bm - am;
      });
  }
  return [];
});

function formatAchWhen(iso: string | null | undefined) {
  const ms = Date.parse(String(iso || ""));
  if (!Number.isFinite(ms) || ms <= 0) return "";
  return new Date(ms).toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Son başarım — Keşfet akışındaki platforma özel kartla aynı tasarım */
const lastAchFeedItem = computed<DiscoverFeedItem | null>(() => {
  const p = profile.value;
  if (!p?.lastAchievement) return null;
  return lastAchievementToFeedItem(p.lastAchievement, p);
});

const steamNowCoverCandidates = computed(() => {
  const id = steamNowAppId.value;
  if (!id) return [] as string[];
  return [
    `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_hero.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/capsule_616x353.jpg`,
  ];
});
const steamNowCover = computed(() => {
  const list = steamNowCoverCandidates.value;
  const idx = coverFailIndex.value["steam-now"] || 0;
  if (idx >= list.length) return "";
  return list[idx] || "";
});
function onSteamNowCoverError() {
  const list = steamNowCoverCandidates.value;
  const cur = coverFailIndex.value["steam-now"] || 0;
  coverFailIndex.value = {
    ...coverFailIndex.value,
    "steam-now": Math.min(cur + 1, list.length),
  };
}

useSeoMeta({
  title: () =>
    profile.value
      ? `${profile.value.displayName} · npmrungame`
      : "Oyuncu · npmrungame",
  robots: "noindex, nofollow",
});

function showToast(msg: string) {
  toast.value = msg;
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = "";
  }, 2400);
}

function psnTrophyTotalFrom(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const sum =
    Number(t.bronze || 0) +
    Number(t.silver || 0) +
    Number(t.gold || 0) +
    Number(t.platinum || 0);
  return Number.isFinite(sum) && sum > 0 ? sum : null;
}

function mapGame(d: { id: string; data: () => Record<string, any> }): ProfileGame {
  const data = { id: d.id, ...d.data() };
  const candidates = resolveGameCardImageCandidates(data);
  return {
    id: d.id,
    name: String(data.name || "İsimsiz oyun"),
    cover: resolveGameCardImage(data),
    coverCandidates: candidates,
  };
}

function coverSrc(g: ProfileGame) {
  const idx = coverFailIndex.value[g.id] || 0;
  const list = g.coverCandidates.length
    ? g.coverCandidates
    : [g.cover].filter(Boolean);
  if (idx >= list.length) return "";
  return list[idx] || "";
}

function onCoverError(g: ProfileGame) {
  const list = g.coverCandidates.length
    ? g.coverCandidates
    : [g.cover].filter(Boolean);
  const cur = coverFailIndex.value[g.id] || 0;
  // Tüm adaylar bitince index = length → coverSrc boş → yer tutucu
  coverFailIndex.value = {
    ...coverFailIndex.value,
    [g.id]: Math.min(cur + 1, list.length),
  };
}

async function loadGames(
  firestore: Firestore,
  uid: string,
  listKey: "current_games" | "completed_games",
  max = 6
) {
  try {
    // Bitirilenler: en son bitirilen başta. Firestore'da tarih alanı
    // eski/yeni kayıtlarda farklı (createdAt / added_at / completed_at),
    // bu yüzden hepsini alıp istemcide sıralıyoruz (liste küçük).
    if (listKey === "completed_games") {
      const snap = await getDocs(gamesCollection(firestore, uid, listKey));
      return snap.docs
        .map((d) => ({ d, ms: getGameTimestampMs(d.data()) ?? 0 }))
        .sort((a, b) => b.ms - a.ms)
        .slice(0, max)
        .map(({ d }) => mapGame(d));
    }
    const snap = await getDocs(
      query(gamesCollection(firestore, uid, listKey), limit(max))
    );
    return snap.docs.map((d) => mapGame(d));
  } catch {
    return [];
  }
}

async function resolveFriendStatus(
  firestore: Firestore,
  me: string,
  other: string
): Promise<FriendStatus> {
  try {
    const snap = await getDoc(
      doc(firestore, "registered_users", me, "social", other)
    );
    if (!snap.exists()) return "none";
    const data = snap.data() as { status?: string; initiatedBy?: string };
    if (data.status === "accepted") return "friends";
    if (data.status === "pending") {
      return data.initiatedBy === me ? "pending_out" : "pending_in";
    }
  } catch {
    /* ignore */
  }
  return "none";
}

async function loadProfile() {
  const firestore = $firestore as Firestore | undefined;
  const uid = targetUid.value;
  if (!firestore || !uid) {
    errorMsg.value = "Oyuncu bulunamadı.";
    loading.value = false;
    return;
  }

  loading.value = true;
  errorMsg.value = "";
  try {
    meUid.value = await waitForAuth();

    let data: Record<string, any> | null = null;
    const byId = await getDoc(doc(firestore, "registered_users", uid));
    if (byId.exists()) {
      data = byId.data() as Record<string, any>;
    } else {
      const all = await getDocs(collection(firestore, "registered_users"));
      for (const d of all.docs) {
        const row = d.data() as Record<string, any>;
        if (String(row.uid || d.id).trim() === uid) {
          data = row;
          break;
        }
      }
    }

    if (!data) {
      profile.value = null;
      errorMsg.value = "Bu oyuncu bulunamadı veya profil gizli.";
      return;
    }

    const username =
      String(data.username || "").trim() ||
      String(data.email || "")
        .split("@")[0] ||
      "oyuncu";
    const displayName = friendProfileLabel(data, username);
    const scoreRaw = Number(data.playerCardScore);
    const playerCardScore =
      Number.isFinite(scoreRaw) && scoreRaw > 0
        ? Math.min(100, Math.round(scoreRaw))
        : null;
    const gradeRaw = String(data.playerCardGrade || "").trim();

    const [currentGames, completedGames] = await Promise.all([
      loadGames(firestore, uid, "current_games", 6),
      loadGames(firestore, uid, "completed_games", 8),
    ]);

    const levelRaw = Number(data.psnTrophyLevel || 0);
    const psnTrophyLevel =
      Number.isFinite(levelRaw) && levelRaw > 0 ? levelRaw : null;
    const psnTrophyTotal = psnTrophyTotalFrom(data.psnEarnedTrophies);

    const xboxGsRaw = Number(data.xboxGamerscore);
    const xboxGamerscore =
      Number.isFinite(xboxGsRaw) && xboxGsRaw >= 0 ? xboxGsRaw : null;
    const xboxShowcase = parseXboxShowcase(data.xboxShowcase);
    const xboxGamerpic = String(data.xboxGamerpic || "").trim() || null;

    const lastAch = parseLastAchievement(data.lastAchievement);
    const achievements: ProfileAchievement[] = [];
    if (psnTrophyLevel || psnTrophyTotal) {
      // Kapak: son PSN başarımının oyunu — completed_games (Steam) karışmasın
      const psnCover =
        (lastAch?.platform === "psn" &&
          (lastAch.gameIcon || lastAch.icon)) ||
        null;
      achievements.push({
        id: `psn-${uid}`,
        kind: "psn",
        title: psnTrophyTotal
          ? `${psnTrophyTotal.toLocaleString("tr-TR")} kez başarım aldı`
          : `PSN seviye ${psnTrophyLevel}`,
        subtitle: [
          psnTrophyLevel ? `Seviye ${psnTrophyLevel}` : null,
          lastAch?.platform === "psn" ? lastAch.gameName : null,
          String(data.psnOnlineId || "").trim() || null,
        ]
          .filter(Boolean)
          .join(" · "),
        cover: psnCover,
        wide: true,
      });
    }
    if (lastAch?.platform === "psn") {
      achievements.push({
        id: `psn-last-${lastAch.gameId}-${lastAch.unlockedAt}`,
        kind: "psn",
        title: lastAch.name,
        subtitle: [
          lastAch.gameName,
          formatAchWhen(lastAch.unlockedAt),
        ]
          .filter(Boolean)
          .join(" · "),
        cover: lastAch.icon,
        unlockedAt: lastAch.unlockedAt,
      });
    }
    if (xboxGamerscore != null || xboxShowcase.length) {
      const perfect = xboxShowcase.filter((t) => t.progressPercentage >= 100)
        .length;
      achievements.push({
        id: `xbox-gs-${uid}`,
        kind: "xbox",
        title:
          xboxGamerscore != null
            ? `${xboxGamerscore.toLocaleString("tr-TR")} Gamerscore`
            : "Xbox başarımları",
        subtitle: perfect
          ? `Xbox · ${perfect} oyun %100`
          : String(data.xboxGamertag || "Xbox"),
        cover: xboxShowcase[0]?.image || xboxGamerpic,
      });
      for (const t of xboxShowcase.filter((x) => x.progressPercentage >= 100).slice(0, 6)) {
        achievements.push({
          id: `xbox-done-${t.titleId}`,
          kind: "xbox",
          title: t.name,
          subtitle: `%100 · ${t.currentGamerscore.toLocaleString("tr-TR")} GS`,
          cover: t.image,
        });
      }
    }
    if (lastAch?.platform === "xbox") {
      achievements.push({
        id: `xbox-last-${lastAch.gameId}-${lastAch.unlockedAt}`,
        kind: "xbox",
        title: lastAch.name,
        subtitle: [
          lastAch.gameName,
          formatAchWhen(lastAch.unlockedAt),
        ]
          .filter(Boolean)
          .join(" · "),
        cover: lastAch.icon,
        unlockedAt: lastAch.unlockedAt,
      });
    }
    // Steam: eski “bitirme” kartları yok — son başarımlar Steam API’den gelir
    if (lastAch?.platform === "steam") {
      achievements.push({
        id: `steam-last-${lastAch.gameId}-${lastAch.unlockedAt}`,
        kind: "steam",
        title: lastAch.name,
        subtitle: [
          lastAch.gameName,
          formatAchWhen(lastAch.unlockedAt),
        ]
          .filter(Boolean)
          .join(" · "),
        cover: lastAch.icon,
        unlockedAt: lastAch.unlockedAt,
      });
    }

    coverFailIndex.value = {};
    profile.value = {
      uid,
      displayName,
      username,
      photoURL: friendProfilePhoto(data),
      steamId: /^\d{17}$/.test(String(data.steamId || "").trim())
        ? String(data.steamId).trim()
        : null,
      psnOnlineId: String(data.psnOnlineId || "").trim() || null,
      youtubeChannelId: String(data.youtubeChannelId || "").trim().startsWith("UC")
        ? String(data.youtubeChannelId).trim()
        : null,
      xboxGamertag: String(data.xboxGamertag || "").trim() || null,
      xboxGamerscore,
      xboxShowcase,
      playerCardScore,
      playerCardGrade: gradeRaw || null,
      psnTrophyLevel,
      psnTrophyTotal,
      currentGames,
      completedGames,
      achievements,
      lastAchievement: lastAch,
      badges: parseBadgeMap(data.badges),
      badgeXp: Number(data.badgeXp || 0),
    };

    void notifyProfileView(firestore, uid);
    platformTab.value = defaultPlatform.value || "steam";
    steamNowPlaying.value = null;
    steamNowAppId.value = null;
    steamPersona.value = null;
    steamRecent.value = [];
    steamAchProgress.value = null;
    steamError.value = "";

    if (meUid.value && meUid.value !== uid) {
      friendStatus.value = await resolveFriendStatus(
        firestore,
        meUid.value,
        uid
      );
    } else {
      friendStatus.value = "none";
    }

    if (profile.value.steamId) {
      void loadSteamActivity(profile.value.steamId);
    }
  } catch (e: any) {
    errorMsg.value = e?.message || "Profil yüklenemedi.";
    profile.value = null;
  } finally {
    loading.value = false;
  }
}

/** Son oynanan oyunlardan en yeni bireysel başarımları çek */
async function loadSteamRecentAchievements(
  steamId: string,
  games: SteamRecentRow[]
) {
  if (!profile.value || !games.length) return;
  steamAchLoading.value = true;
  try {
  const targets = games.slice(0, 4);
  type Hit = {
    id: string;
    title: string;
    gameName: string;
    icon: string | null;
    unlockTime: number;
  };
  const hits: Hit[] = [];

  await Promise.all(
    targets.map(async (g) => {
      try {
        const res = await $fetch<{
          success?: boolean;
          data?: {
            gameName?: string | null;
            achievements?: Array<{
              apiName: string;
              achieved: boolean;
              unlockTime: number;
              displayName: string;
              icon: string | null;
            }>;
          } | null;
        }>("/api/steam/player-achievements", {
          query: { steamId, appId: g.appId },
        });
        if (!res?.success || !res.data?.achievements?.length) return;
        const gameName = String(res.data.gameName || g.name || "Steam").trim();
        for (const a of res.data.achievements) {
          if (!a.achieved || !a.unlockTime) continue;
          hits.push({
            id: `steam-${g.appId}-${a.apiName}`,
            title: String(a.displayName || a.apiName).trim(),
            gameName,
            icon: a.icon || g.iconUrl || null,
            unlockTime: Number(a.unlockTime) || 0,
          });
        }
      } catch {
        /* tek oyun */
      }
    })
  );

  if (!hits.length || !profile.value) return;

  hits.sort((a, b) => b.unlockTime - a.unlockTime);
  const recentRows: ProfileAchievement[] = hits.slice(0, 8).map((h) => {
    const unlockedAt = new Date(h.unlockTime * 1000).toISOString();
    return {
      id: h.id,
      kind: "steam" as const,
      title: h.title,
      subtitle: [h.gameName, formatAchWhen(unlockedAt)].filter(Boolean).join(" · "),
      cover: h.icon,
      unlockedAt,
    };
  });

  const keep = (profile.value.achievements || []).filter(
    (a) => a.kind !== "steam"
  );
  // lastAchievement seed’i varsa ve listede yoksa üste ekle
  const ids = new Set(recentRows.map((r) => r.id));
  const seed = (profile.value.achievements || []).filter(
    (a) =>
      a.kind === "steam" &&
      a.id.startsWith("steam-last-") &&
      !ids.has(a.id) &&
      !recentRows.some(
        (r) =>
          r.title === a.title &&
          r.unlockedAt === a.unlockedAt
      )
  );
  profile.value = {
    ...profile.value,
    achievements: [...keep, ...recentRows, ...seed],
  };
  } finally {
    steamAchLoading.value = false;
  }
}

async function loadSteamAchProgress(steamId: string, game: SteamRecentRow) {
  steamAchProgressLoading.value = true;
  steamAchProgress.value = null;
  try {
    const res = await $fetch<{
      success?: boolean;
      data?: {
        gameName?: string | null;
        unlocked?: number;
        total?: number;
        completionPct?: number;
      } | null;
    }>("/api/steam/player-achievements", {
      query: {
        steamId,
        appId: game.appId,
        summary: "1",
      },
    });
    const total = Number(res?.data?.total || 0);
    const unlocked = Number(res?.data?.unlocked || 0);
    if (!res?.success || !total) return;
    steamAchProgress.value = {
      appId: game.appId,
      gameName: String(res.data?.gameName || game.name || "Steam").trim(),
      unlocked,
      total,
      completionPct: Number(res.data?.completionPct ?? 0),
    };
  } catch {
    steamAchProgress.value = null;
  } finally {
    steamAchProgressLoading.value = false;
  }
}

async function loadSteamActivity(steamId: string) {
  const id = String(steamId || "").trim();
  if (!/^\d{17}$/.test(id)) return;
  steamLoading.value = true;
  steamError.value = "";
  steamAchProgress.value = null;
  try {
    const [sum, recent] = await Promise.all([
      $fetch<{
        success?: boolean;
        data?: {
          personaname?: string;
          gameextrainfo?: string;
          gameid?: string;
        } | null;
      }>("/api/steam/player-summary", {
        query: { steamId: id },
      }),
      $fetch<{
        success?: boolean;
        data?: { games?: SteamRecentRow[] };
      }>("/api/steam/recently-played", {
        query: { steamId: id },
      }),
    ]);
    steamPersona.value = String(sum?.data?.personaname || "").trim() || null;
    steamNowPlaying.value =
      String(sum?.data?.gameextrainfo || "").trim() || null;
    steamNowAppId.value = String(sum?.data?.gameid || "").trim() || null;
    steamRecent.value = Array.isArray(recent?.data?.games)
      ? recent!.data!.games!
      : [];
    // Klasik header.jpg 404 olan yeni oyunlar: store hash’li kapak
    if (steamRecent.value.length) {
      try {
        const appIds = steamRecent.value.map((g) => g.appId).join(",");
        const res = await $fetch<{
          success: boolean;
          data: Record<string, string>;
        }>("/api/steam/store-images", { query: { appIds } });
        const map = res?.data || {};
        steamRecent.value = steamRecent.value.map((g) => {
          const storeUrl = map[String(g.appId)];
          if (!storeUrl) return g;
          const rest = (g.coverUrls || []).filter((u) => u !== storeUrl);
          return {
            ...g,
            headerUrl: storeUrl,
            coverUrls: [storeUrl, ...rest],
          };
        });
      } catch {
        /* CDN / icon yedekleri kalır */
      }
    }
    // Canlı oyun yoksa: son oynanan oyunun başarım progress’i
    if (!steamNowPlaying.value && steamRecent.value[0]) {
      void loadSteamAchProgress(id, steamRecent.value[0]);
    }
    // Başarımlar: son oynanan oyunlardan en yeni unlock’lar
    if (steamRecent.value.length) {
      void loadSteamRecentAchievements(id, steamRecent.value);
    }
  } catch (e: any) {
    steamError.value =
      e?.data?.message || e?.message || "Steam aktivitesi alınamadı";
    steamRecent.value = [];
    steamAchProgress.value = null;
  } finally {
    steamLoading.value = false;
  }
}

/* YouTube sekmesi: son videolar, Shorts, en popüler video (Redis önbellekli hub, ~3 kota) */
type YtVideo = { id: string; title: string; thumb: string; url: string; publishedAt: string | null; viewCount: number; isShort: boolean };
type YtHub = {
  channel: { title: string | null; thumb: string | null; url: string; statistics: { subscriberCount?: string; videoCount?: string; hiddenSubscriberCount?: boolean } | null };
  popularVideos: YtVideo[];
  popularShorts: YtVideo[];
  recentVideos: YtVideo[];
};
const ytHub = ref<YtHub | null>(null);
const ytLoading = ref(false);
const ytError = ref("");
const ytFor = ref("");

async function loadYoutube(channelId: string) {
  if (ytFor.value === channelId && (ytHub.value || ytLoading.value)) return;
  ytFor.value = channelId;
  ytLoading.value = true;
  ytError.value = "";
  try {
    const res = await $fetch<{ data: YtHub }>("/api/youtube/channel-hub", { query: { channelId, maxResults: 8 } });
    ytHub.value = res?.data || null;
  } catch {
    ytHub.value = null;
    ytError.value = "YouTube videoları şu an alınamadı.";
  } finally {
    ytLoading.value = false;
  }
}

const ytRecent = computed(() => (ytHub.value?.recentVideos || []).filter((v) => !v.isShort).slice(0, 5));
const ytShorts = computed(() => {
  const h = ytHub.value;
  if (!h) return [];
  const recent = (h.recentVideos || []).filter((v) => v.isShort);
  const list = recent.length ? recent : h.popularShorts || [];
  return list.slice(0, 6);
});
const ytTop = computed(() => (ytHub.value?.popularVideos || []).find((v) => !v.isShort) || null);
const ytNf = new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 });
const ytViews = (n: number) => `${ytNf.format(n || 0)} görüntülenme`;
function ytAgo(iso: string | null) {
  const ms = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return "";
  const d = Math.floor((Date.now() - ms) / 86_400_000);
  if (d < 1) return "bugün";
  if (d < 30) return `${d} gün önce`;
  if (d < 365) return `${Math.floor(d / 30)} ay önce`;
  return `${Math.floor(d / 365)} yıl önce`;
}
const ytSubs = computed(() => {
  const st = ytHub.value?.channel?.statistics;
  if (!st || st.hiddenSubscriberCount || !st.subscriberCount) return "";
  return `${ytNf.format(Number(st.subscriberCount))} abone`;
});

function selectPlatform(tab: PlatformTab) {
  if (!linkedPlatforms.value.includes(tab)) return;
  platformTab.value = tab;
  if (tab === "youtube" && profile.value?.youtubeChannelId) {
    void loadYoutube(profile.value.youtubeChannelId);
  }
  if (
    tab === "steam" &&
    profile.value?.steamId &&
    !steamLoading.value &&
    (!steamRecent.value.length && !steamNowPlaying.value || steamError.value)
  ) {
    void loadSteamActivity(profile.value.steamId);
  }
}

/** Klasik header.jpg olmayan (yeni) oyunlar için tüm Steam kapak adayları */
function steamRecentCandidates(g: SteamRecentRow): string[] {
  const id = g.appId;
  const list = [
    ...(g.coverUrls || []),
    g.headerUrl,
    `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_hero.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/capsule_616x353.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900.jpg`,
    g.iconUrl || "",
  ].filter(Boolean);
  return [...new Set(list)];
}

/** Dikey kartlar için library kapak önce */
function steamPortraitCandidates(g: SteamRecentRow): string[] {
  const id = g.appId;
  const portrait = [
    `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900_2x.jpg`,
  ];
  return [...new Set([...portrait, ...steamRecentCandidates(g)].filter(Boolean))];
}

function steamRecentCover(g: SteamRecentRow) {
  const id = `st-${g.appId}`;
  const list = steamRecentCandidates(g);
  const idx = coverFailIndex.value[id] || 0;
  if (idx >= list.length) return "";
  return list[Math.min(idx, list.length - 1)] || "";
}

function onSteamRecentCoverError(g: SteamRecentRow) {
  const id = `st-${g.appId}`;
  const list = steamRecentCandidates(g);
  const cur = coverFailIndex.value[id] || 0;
  // Son adaya geçince de bir artır → boş src → yer tutucu
  coverFailIndex.value = {
    ...coverFailIndex.value,
    [id]: Math.min(cur + 1, list.length),
  };
}

/** Alt grid: Steam son 2 hafta varsa onu göster; yoksa panel oynama listesi */
const profileGameShelf = computed(() => {
  const recent = steamRecent.value;
  if (recent.length) {
    return {
      source: "steam" as const,
      title: "Son 2 haftada oynadığı oyunlar",
      items: recent.slice(0, 8).map((g) => ({
        id: String(g.appId),
        name: g.name,
        cover: steamPortraitCandidates(g)[0] || "",
        coverCandidates: steamPortraitCandidates(g),
      })),
    };
  }
  const list = profile.value?.currentGames || [];
  if (list.length) {
    return {
      source: "list" as const,
      title: "Oynama listesi",
      items: list,
    };
  }
  return {
    source: "none" as const,
    title: "",
    items: [] as ProfileGame[],
  };
});

function formatPlayHours(min: number) {
  const m = Math.max(0, Number(min) || 0);
  if (m < 60) return `${m} dk`;
  const h = Math.round((m / 60) * 10) / 10;
  return `${h} sa`;
}

async function onFriendAction(action: "add" | "accept" | "remove") {
  const firestore = $firestore as Firestore | undefined;
  const other = targetUid.value;
  let uid = meUid.value;
  if (!uid) {
    await navigateTo("/basla");
    return;
  }
  if (!firestore || !other || uid === other || busy.value) return;

  busy.value = true;
  try {
    const me = _store.user as Record<string, any> | null;
    const meProfile = {
      name: friendProfileLabel(me, "Oyuncu"),
      photo: friendProfilePhoto(me),
    };
    if (action === "add") {
      await writeFriendRequest(firestore, uid, other, meProfile, {
        name: profile.value?.displayName || "Oyuncu",
        photo: profile.value?.photoURL || null,
      });
      friendStatus.value = "pending_out";
      await refreshInbox();
      showToast("Arkadaşlık isteği gönderildi");
    } else if (action === "accept") {
      await writeFriendAccept(firestore, uid, other, meProfile);
      friendStatus.value = "friends";
      await refreshInbox();
      showToast("Artık arkadaşsınız");
    } else {
      if (!window.confirm("Bu kişiyi arkadaşlıktan çıkarmak istiyor musun?")) {
        return;
      }
      await writeFriendRemove(firestore, uid, other);
      friendStatus.value = "none";
      await refreshInbox();
      showToast("Arkadaşlıktan çıkarıldı");
    }
  } catch {
    showToast("İşlem başarısız");
  } finally {
    busy.value = false;
  }
}

watch(
  targetUid,
  () => {
    void loadProfile();
  },
  { immediate: true }
);
</script>

<template>
  <div class="oprof">
    <div class="oprof__bg" aria-hidden="true">
      <img
        src="/media/misc/auth-bg.jpg"
        alt=""
        class="oprof__bg-img"
        width="1920"
        height="1080"
      />
      <div class="oprof__veil" />
    </div>

    <header class="oprof__nav">
      <NuxtLink to="/kesfet" class="oprof__back">
        <v-icon icon="mdi-arrow-left" size="18" />
        Keşfet
      </NuxtLink>
      <NuxtLink to="/dashboard" class="oprof__panel">Panele dön</NuxtLink>
    </header>

    <main class="oprof__main">
      <div v-if="loading" class="oprof__state">
        <v-progress-circular
          indeterminate
          color="success"
          size="36"
          width="3"
        />
        <span>Profil yükleniyor…</span>
      </div>

      <div v-else-if="errorMsg || !profile" class="oprof__state">
        <v-icon icon="mdi-account-off-outline" size="40" />
        <strong>{{ errorMsg || "Oyuncu bulunamadı" }}</strong>
        <NuxtLink to="/kesfet" class="oprof__btn">Keşfet’e dön</NuxtLink>
      </div>

      <template v-else>
        <section class="oprof__card">
          <div
            v-if="profile.currentGames[0]?.cover || profile.completedGames[0]?.cover"
            class="oprof__banner"
            :style="{
              backgroundImage: `url(${
                profile.currentGames[0]?.cover ||
                profile.completedGames[0]?.cover
              })`,
            }"
          />
          <div class="oprof__head">
            <img
              v-if="profile.photoURL"
              :src="profile.photoURL"
              alt=""
              class="oprof__av"
            />
            <span v-else class="oprof__av oprof__av--fb">{{
              profile.displayName.slice(0, 1)
            }}</span>
            <div class="oprof__who">
              <h1>{{ profile.displayName }}</h1>
              <p>@{{ profile.username }}</p>
              <div
                v-if="linkedPlatforms.length"
                class="oprof__plats"
                role="tablist"
                aria-label="Platformlar"
              >
                <button
                  v-if="profile.steamId"
                  type="button"
                  class="oprof__plat"
                  :class="{ 'oprof__plat--on': platformTab === 'steam' }"
                  role="tab"
                  :aria-selected="platformTab === 'steam'"
                  @click="selectPlatform('steam')"
                >
                  <v-icon icon="mdi-steam" size="16" />
                  Steam
                </button>
                <button
                  v-if="profile.psnOnlineId"
                  type="button"
                  class="oprof__plat"
                  :class="{ 'oprof__plat--on': platformTab === 'psn' }"
                  role="tab"
                  :aria-selected="platformTab === 'psn'"
                  @click="selectPlatform('psn')"
                >
                  <v-icon icon="mdi-sony-playstation" size="16" />
                  PlayStation
                </button>
                <button
                  v-if="profile.xboxGamertag"
                  type="button"
                  class="oprof__plat"
                  :class="{ 'oprof__plat--on': platformTab === 'xbox' }"
                  role="tab"
                  :aria-selected="platformTab === 'xbox'"
                  @click="selectPlatform('xbox')"
                >
                  <v-icon icon="mdi-microsoft-xbox" size="16" />
                  Xbox
                </button>
                <button
                  v-if="profile.youtubeChannelId"
                  type="button"
                  class="oprof__plat"
                  :class="{ 'oprof__plat--on': platformTab === 'youtube' }"
                  role="tab"
                  :aria-selected="platformTab === 'youtube'"
                  @click="selectPlatform('youtube')"
                >
                  <v-icon icon="mdi-youtube" size="16" />
                  YouTube
                </button>
              </div>
            </div>
            <div
              v-if="profile.playerCardScore != null"
              class="oprof__score"
            >
              <strong>{{ profile.playerCardScore }}</strong>
              <span>{{ cardTitle(profile.playerCardScore) }}</span>
            </div>
          </div>

          <div v-if="!isSelf" class="oprof__actions">
            <button
              v-if="friendStatus === 'none'"
              type="button"
              class="oprof__btn oprof__btn--ok"
              :disabled="busy"
              @click="onFriendAction('add')"
            >
              <v-icon icon="mdi-account-plus-outline" size="16" />
              Arkadaş ekle
            </button>
            <button
              v-else-if="friendStatus === 'pending_out'"
              type="button"
              class="oprof__btn"
              disabled
            >
              İstek gönderildi
            </button>
            <button
              v-else-if="friendStatus === 'pending_in'"
              type="button"
              class="oprof__btn oprof__btn--ok"
              :disabled="busy"
              @click="onFriendAction('accept')"
            >
              <v-icon icon="mdi-check" size="16" />
              İsteği kabul et
            </button>
            <template v-else>
              <span class="oprof__friends-pill">
                <v-icon icon="mdi-account-check" size="16" />
                Arkadaşlar
              </span>
              <NuxtLink
                :to="`/dashboard/messages?with=${targetUid}`"
                class="oprof__btn oprof__btn--ok"
              >
                <v-icon icon="mdi-message-text-outline" size="16" />
                Mesaj gönder
              </NuxtLink>
              <button
                type="button"
                class="oprof__btn oprof__btn--danger"
                :disabled="busy"
                @click="onFriendAction('remove')"
              >
                <v-icon icon="mdi-account-remove-outline" size="16" />
                Arkadaşlıktan çıkar
              </button>
            </template>
          </div>
          <p v-else class="oprof__self">Bu senin profilin</p>
        </section>

        <section v-if="shelf.length" class="oprof__section oprof__badges">
          <h2>
            Rozetler
            <span class="oprof__lv">Seviye {{ shelfLevel.level }}</span>
            <small class="oprof__lv-n">{{ shelf.length }}/{{ badgesFor(targetUid).length }}</small>
          </h2>
          <div class="oprof__shelf">
            <button
              v-for="b in shelf"
              :key="b.id"
              type="button"
              class="oprof__shelf-item"
              @click="badgeOpenId = b.id"
            >
              <BadgeMedal :id="b.id" :t="b.t" :size="54" />
            </button>
          </div>
          <BadgeDetailDialog
            :id="badgeOpenId"
            :entry="badgeOpenId ? profile?.badges[badgeOpenId] || null : null"
            :owner-name="profile?.displayName || null"
            @close="badgeOpenId = null"
          />
        </section>

        <section
          v-if="lastAchFeedItem"
          class="oprof__section oprof__last-ach"
        >
          <h2>En son kazandığı başarım</h2>
          <DiscoverFeedRow :item="lastAchFeedItem!" plain />
        </section>

        <section
          v-if="activityVisible"
          class="oprof__section oprof__activity"
        >
          <h2>Aktivite</h2>
          <div class="oprof__act">
            <article v-if="steamNowPlaying" class="oprof__now">
              <img
                v-if="steamNowCover"
                :key="`now-${coverFailIndex['steam-now'] || 0}`"
                :src="steamNowCover"
                alt=""
                class="oprof__now-cover"
                loading="lazy"
                @error="onSteamNowCoverError"
              />
              <span
                v-else
                class="oprof__now-cover oprof__cover-ph"
                aria-hidden="true"
              >
                <v-icon icon="mdi-gamepad-variant-outline" size="28" />
              </span>
              <div>
                <span class="oprof__now-live">Şu an oynuyor</span>
                <strong>{{ steamNowPlaying }}</strong>
                <p v-if="steamPersona">{{ steamPersona }}</p>
              </div>
            </article>

            <article
              v-else-if="lastAchGameProgress"
              class="oprof__ach-progress"
              :data-plat="lastAchGameProgress.platform"
            >
              <img
                v-if="lastAchGameProgress.cover"
                :src="lastAchGameProgress.cover"
                :alt="lastAchGameProgress.gameName"
                class="oprof__ach-progress-cover oprof__ach-progress-cover--sq"
                loading="lazy"
                referrerpolicy="no-referrer"
              />
              <span
                v-else
                class="oprof__ach-progress-cover oprof__ach-progress-cover--sq oprof__cover-ph"
                aria-hidden="true"
              >
                <v-icon icon="mdi-trophy-outline" size="28" />
              </span>
              <div class="oprof__ach-progress-body">
                <span class="oprof__ach-progress-label">
                  <v-icon
                    :icon="activityPlatformIcon(lastAchGameProgress.platform)"
                    size="14"
                  />
                  {{ activityPlatformLabel(lastAchGameProgress.platform) }}
                  · başarım durumu
                </span>
                <strong>{{ lastAchGameProgress.gameName }}</strong>
                <p>
                  Kupaların
                  <b>%{{ lastAchGameProgress.completionPct }}</b>’ini kaptı
                  <span class="oprof__ach-progress-count">
                    ({{ lastAchGameProgress.unlocked }}/{{
                      lastAchGameProgress.total
                    }})
                  </span>
                </p>
                <div
                  class="oprof__ach-progress-bar"
                  role="progressbar"
                  :aria-valuenow="lastAchGameProgress.completionPct"
                  aria-valuemin="0"
                  aria-valuemax="100"
                >
                  <i
                    :style="{
                      width: `${Math.min(100, lastAchGameProgress.completionPct)}%`,
                    }"
                  />
                </div>
              </div>
            </article>

            <article
              v-else-if="steamAchProgress"
              class="oprof__ach-progress"
              data-plat="steam"
            >
              <img
                v-if="steamProgressGame && steamRecentCover(steamProgressGame)"
                :key="`achp-${steamAchProgress.appId}-${coverFailIndex[`st-${steamAchProgress.appId}`] || 0}`"
                :src="steamRecentCover(steamProgressGame)"
                :alt="steamAchProgress.gameName"
                class="oprof__ach-progress-cover"
                loading="lazy"
                @error="onSteamRecentCoverError(steamProgressGame)"
              />
              <span
                v-else
                class="oprof__ach-progress-cover oprof__cover-ph"
                aria-hidden="true"
              >
                <v-icon icon="mdi-trophy-outline" size="28" />
              </span>
              <div class="oprof__ach-progress-body">
                <span class="oprof__ach-progress-label">
                  <v-icon icon="mdi-steam" size="14" />
                  Steam · başarım durumu
                </span>
                <strong>{{ steamAchProgress.gameName }}</strong>
                <p>
                  Başarımların
                  <b>%{{ steamAchProgress.completionPct }}</b>’ini kaptı
                  <span class="oprof__ach-progress-count">
                    ({{ steamAchProgress.unlocked }}/{{
                      steamAchProgress.total
                    }})
                  </span>
                </p>
                <div
                  class="oprof__ach-progress-bar"
                  role="progressbar"
                  :aria-valuenow="steamAchProgress.completionPct"
                  aria-valuemin="0"
                  aria-valuemax="100"
                >
                  <i
                    :style="{
                      width: `${Math.min(100, steamAchProgress.completionPct)}%`,
                    }"
                  />
                </div>
              </div>
            </article>

            <p
              v-else-if="steamAchProgressLoading"
              class="oprof__act-loading"
            >
              <v-progress-circular
                indeterminate
                color="#66c0f4"
                size="22"
                width="3"
              />
              <span>Başarım ilerlemesi yükleniyor…</span>
            </p>
          </div>
        </section>

        <section v-if="platformTab === 'youtube'" class="oprof__section oprof__yt" :aria-busy="ytLoading">
          <div v-if="ytHub?.channel" class="oprof__yt-head">
            <img v-if="ytHub.channel.thumb" :src="ytHub.channel.thumb" alt="" class="oprof__yt-av" referrerpolicy="no-referrer" />
            <div class="oprof__yt-meta">
              <strong>{{ ytHub.channel.title }}</strong>
              <small v-if="ytSubs">{{ ytSubs }}</small>
            </div>
            <a :href="ytHub.channel.url" target="_blank" rel="noopener" class="oprof__yt-go">
              <v-icon icon="mdi-youtube" size="18" />
              Kanala git
            </a>
          </div>

          <div v-if="ytLoading" class="oprof__yt-sk">
            <span class="oprof__yt-sk-big" />
            <span v-for="i in 4" :key="i" class="oprof__yt-sk-card" />
          </div>
          <p v-else-if="ytError" class="oprof__yt-err">{{ ytError }}</p>

          <template v-else-if="ytHub">
            <a v-if="ytTop" :href="ytTop.url" target="_blank" rel="noopener" class="oprof__yt-top">
              <img :src="ytTop.thumb" alt="" loading="lazy" referrerpolicy="no-referrer" />
              <span class="oprof__yt-top-veil" aria-hidden="true" />
              <span class="oprof__yt-play" aria-hidden="true"><v-icon icon="mdi-play" size="30" /></span>
              <span class="oprof__yt-top-body">
                <em><v-icon icon="mdi-fire" size="14" /> En popüler video</em>
                <strong>{{ ytTop.title }}</strong>
                <small>{{ ytViews(ytTop.viewCount) }} · {{ ytAgo(ytTop.publishedAt) }}</small>
              </span>
            </a>

            <h3 v-if="ytRecent.length" class="oprof__yt-h">Son videolar</h3>
            <div v-if="ytRecent.length" class="oprof__yt-grid">
              <a v-for="v in ytRecent" :key="v.id" :href="v.url" target="_blank" rel="noopener" class="oprof__yt-card">
                <span class="oprof__yt-thumb">
                  <img :src="v.thumb" alt="" loading="lazy" referrerpolicy="no-referrer" />
                </span>
                <strong>{{ v.title }}</strong>
                <small>{{ ytViews(v.viewCount) }} · {{ ytAgo(v.publishedAt) }}</small>
              </a>
            </div>

            <h3 v-if="ytShorts.length" class="oprof__yt-h"><v-icon icon="mdi-lightning-bolt" size="16" /> Shorts</h3>
            <div v-if="ytShorts.length" class="oprof__yt-shorts">
              <a v-for="v in ytShorts" :key="v.id" :href="v.url" target="_blank" rel="noopener" class="oprof__yt-short">
                <img :src="v.thumb" alt="" loading="lazy" referrerpolicy="no-referrer" />
                <span class="oprof__yt-short-veil" aria-hidden="true" />
                <span class="oprof__yt-short-body">
                  <strong>{{ v.title }}</strong>
                  <small>{{ ytViews(v.viewCount) }}</small>
                </span>
              </a>
            </div>

            <p v-if="!ytTop && !ytRecent.length && !ytShorts.length" class="oprof__yt-err">Bu kanalda henüz video yok.</p>
          </template>
        </section>

        <section
          v-if="visibleAchievements.length || steamAchPending"
          class="oprof__section"
          :aria-busy="steamAchPending"
        >
          <h2>
            {{
              platformTab === "steam"
                ? "Son başarımlar"
                : "Başarımlar"
            }}
          </h2>
          <p
            v-if="platformTab === 'steam'"
            class="oprof__section-lead"
          >
            Son oynadığı oyunlarda kazandığı başarımlar.
          </p>
          <div class="oprof__achs">
            <article
              v-for="a in visibleAchievements"
              :key="a.id"
              class="oprof__ach"
              :class="{ 'oprof__ach--wide': a.wide }"
              :data-kind="a.kind"
            >
              <div
                v-if="a.wide && a.cover"
                class="oprof__ach-banner"
                :style="{ backgroundImage: `url(${a.cover})` }"
                aria-hidden="true"
              />
              <img
                v-if="a.cover"
                :src="a.cover"
                alt=""
                class="oprof__ach-cover"
                loading="lazy"
                referrerpolicy="no-referrer"
              />
              <span
                v-else
                class="oprof__ach-cover oprof__cover-ph"
                aria-hidden="true"
              >
                <v-icon icon="mdi-trophy" size="22" />
              </span>
              <div class="oprof__ach-body">
                <span class="oprof__ach-tag">{{
                  a.kind === "psn"
                    ? "PSN"
                    : a.kind === "xbox"
                      ? "Xbox"
                      : "Steam"
                }}</span>
                <strong>{{ a.title }}</strong>
                <p>{{ a.subtitle }}</p>
              </div>
            </article>
            <!-- Steam son başarımları gelene kadar yer tutucular -->
            <template v-if="steamAchPending">
              <div
                v-for="n in steamAchSkelCount"
                :key="`ach-skel-${n}`"
                class="oprof__ach oprof__ach--skel"
                aria-hidden="true"
              >
                <span class="oprof__skel oprof__skel--cover" />
                <div class="oprof__ach-body">
                  <span class="oprof__skel oprof__skel--line" />
                  <span class="oprof__skel oprof__skel--line oprof__skel--short" />
                </div>
              </div>
            </template>
          </div>
        </section>

        <section
          v-if="profileGameShelf.items.length"
          class="oprof__section"
        >
          <h2>{{ profileGameShelf.title }}</h2>
          <div class="oprof__games">
            <article
              v-for="g in profileGameShelf.items"
              :key="`c-${g.id}`"
              class="oprof__game"
            >
              <img
                v-if="coverSrc(g)"
                :key="`c-img-${g.id}-${coverFailIndex[g.id] || 0}`"
                :src="coverSrc(g)"
                :alt="g.name"
                loading="lazy"
                @error="onCoverError(g)"
              />
              <span v-else class="oprof__cover-ph oprof__cover-ph--lg" aria-hidden="true">
                <v-icon icon="mdi-gamepad-variant-outline" size="36" />
              </span>
              <span>{{ g.name }}</span>
            </article>
          </div>
        </section>

        <section
          v-if="
            profileGameShelf.source === 'steam' &&
            profile.currentGames.length
          "
          class="oprof__section"
        >
          <h2>Oynama listesi</h2>
          <div class="oprof__games">
            <article
              v-for="g in profile.currentGames"
              :key="`list-${g.id}`"
              class="oprof__game"
            >
              <img
                :src="coverSrc(g)"
                :alt="g.name"
                loading="lazy"
                @error="onCoverError(g)"
              />
              <span>{{ g.name }}</span>
            </article>
          </div>
        </section>

        <section
          v-if="profile.completedGames.length"
          class="oprof__section"
        >
          <h2>Bitirdiği oyunlar</h2>
          <div class="oprof__games">
            <article
              v-for="g in profile.completedGames"
              :key="`d-${g.id}`"
              class="oprof__game"
            >
              <img
                :src="coverSrc(g)"
                :alt="g.name"
                loading="lazy"
                @error="onCoverError(g)"
              />
              <span>{{ g.name }}</span>
            </article>
          </div>
        </section>
      </template>
    </main>

    <p v-if="toast" class="oprof__toast" role="status">{{ toast }}</p>
  </div>
</template>

<style scoped>
.oprof {
  --ink: #e8eef7;
  --muted: #8b97a8;
  --line: rgba(148, 163, 184, 0.16);
  --accent: #34d399;
  position: relative;
  min-height: 100vh;
  color: var(--ink);
  background: #04070d;
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
}

.oprof__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}

.oprof__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.28;
  filter: saturate(0.85);
}

.oprof__veil {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(60% 50% at 20% 0%, rgba(52, 211, 153, 0.12), transparent 60%),
    linear-gradient(180deg, rgba(4, 7, 13, 0.55), #04070d 70%);
}

.oprof__nav,
.oprof__main {
  position: relative;
  z-index: 1;
}

.oprof__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: 52rem;
  margin: 0 auto;
  padding: 1rem 1.1rem 0.5rem;
}

.oprof__back,
.oprof__panel {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--muted);
  text-decoration: none;
  font-size: 0.86rem;
  font-weight: 750;
}

.oprof__back:hover,
.oprof__panel:hover {
  color: var(--accent);
}

.oprof__main {
  max-width: 52rem;
  margin: 0 auto;
  padding: 1rem 1.1rem 3rem;
}

.oprof__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  min-height: 50vh;
  text-align: center;
  color: var(--muted);
}

.oprof__card {
  position: relative;
  overflow: hidden;
  padding: 1.15rem;
  border-radius: 1.2rem;
  border: 1px solid var(--line);
  background: rgba(8, 12, 20, 0.82);
  backdrop-filter: blur(10px);
}

.oprof__banner {
  position: absolute;
  inset: 0 0 auto 0;
  height: 5.5rem;
  background-size: cover;
  background-position: center;
  opacity: 0.35;
  mask-image: linear-gradient(180deg, #000 20%, transparent);
  pointer-events: none;
}

.oprof__head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.oprof__av {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.16);
  flex-shrink: 0;
}

.oprof__av--fb {
  display: grid;
  place-items: center;
  background: rgba(52, 211, 153, 0.12);
  color: var(--accent);
  font-size: 1.35rem;
  font-weight: 850;
}

.oprof__who {
  flex: 1;
  min-width: 0;
}

.oprof__who h1 {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 900;
}

.oprof__who p {
  margin: 0.2rem 0 0;
  color: var(--muted);
  font-size: 0.85rem;
}

.oprof__plats {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.45rem;
  color: var(--muted);
}

.oprof__plat {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.28rem 0.55rem;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(8, 12, 20, 0.55);
  color: var(--muted);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 750;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background 0.15s ease;
}

.oprof__plat:hover {
  color: var(--ink);
  border-color: rgba(148, 163, 184, 0.5);
}

.oprof__plat--on {
  color: #031018;
  border-color: transparent;
  background: linear-gradient(160deg, #69f0ae, #34d399);
}

.oprof__plat--on:has(.mdi-steam) {
  background: linear-gradient(160deg, #66c0f4, #1b2838);
  color: #fff;
}

.oprof__plat--on:has(.mdi-sony-playstation) {
  background: linear-gradient(160deg, #0070d1, #003087);
  color: #fff;
}

.oprof__plat--on:has(.mdi-microsoft-xbox) {
  background: linear-gradient(160deg, #52b043, #107c10);
  color: #fff;
}

.oprof__plat--on:has(.mdi-youtube) {
  background: linear-gradient(160deg, #ff4444, #cc0000);
  color: #fff;
}

.oprof__activity .oprof__act {
  display: grid;
  gap: 0.75rem;
}

.oprof__act-loading,
.oprof__act-empty {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin: 0;
  color: var(--muted);
  font-size: 0.86rem;
}

.oprof__act-h3 {
  margin: 0.35rem 0 0;
  font-size: 0.82rem;
  font-weight: 800;
  color: var(--muted);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.oprof__act-note {
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.4;
  color: var(--muted);
}

.oprof__act-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.oprof__act-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.28rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: rgba(255, 255, 255, 0.03);
  font-size: 0.78rem;
  font-weight: 750;
  color: var(--ink);
}

.oprof__act-chip--psn {
  border-color: rgba(0, 112, 209, 0.4);
  color: #93c5fd;
}

.oprof__act-chip--xbox {
  border-color: rgba(16, 124, 16, 0.45);
  color: #9ae69a;
}

.oprof__xb-bar {
  margin-top: 0.35rem;
  height: 0.28rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.oprof__xb-bar > i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #52b043, #9ae69a);
}

.oprof__act-chip--yt {
  border-color: rgba(255, 0, 0, 0.35);
  color: #fca5a5;
}

.oprof__now {
  display: flex;
  gap: 0.75rem;
  align-items: stretch;
  padding: 0.65rem;
  border-radius: 0.9rem;
  border: 1px solid rgba(52, 211, 153, 0.35);
  background: rgba(52, 211, 153, 0.08);
  overflow: hidden;
}

.oprof__now-cover {
  width: 9.5rem;
  max-width: 42%;
  aspect-ratio: 460 / 215;
  object-fit: cover;
  border-radius: 0.55rem;
  flex-shrink: 0;
}

.oprof__now > div {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.2rem;
  min-width: 0;
}

.oprof__now-live {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #69f0ae;
}

.oprof__now strong {
  font-size: 1.02rem;
  font-weight: 850;
  line-height: 1.25;
}

.oprof__now p {
  margin: 0;
  font-size: 0.8rem;
  color: var(--muted);
}

.oprof__act-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
  gap: 0.65rem;
}

.oprof__act-game {
  display: flex;
  gap: 0.55rem;
  align-items: center;
  padding: 0.45rem;
  border-radius: 0.75rem;
  border: 1px solid var(--line);
  background: rgba(255, 255, 255, 0.03);
  min-width: 0;
}

.oprof__act-game img,
.oprof__act-game .oprof__cover-ph {
  width: 4.6rem;
  aspect-ratio: 460 / 215;
  object-fit: cover;
  border-radius: 0.4rem;
  flex-shrink: 0;
}

.oprof__cover-ph {
  display: grid;
  place-items: center;
  color: rgba(102, 192, 244, 0.55);
  background:
    radial-gradient(circle at 30% 20%, rgba(102, 192, 244, 0.22), transparent 60%),
    linear-gradient(135deg, #0f1a2b, #0a0f18);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.oprof__cover-ph--lg {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 0.55rem;
}

.oprof__act-game div {
  min-width: 0;
  display: grid;
  gap: 0.15rem;
}

.oprof__act-game strong {
  font-size: 0.82rem;
  font-weight: 800;
  line-height: 1.25;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.oprof__act-game div span {
  font-size: 0.72rem;
  color: var(--muted);
  font-weight: 650;
}

.oprof__score {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3rem;
  padding: 0.35rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(105, 240, 174, 0.35);
  background: rgba(4, 7, 13, 0.65);
}

.oprof__score strong {
  color: #69f0ae;
  font-size: 1.05rem;
  font-weight: 900;
}

.oprof__score span {
  white-space: nowrap;
  color: #a7f3d0;
  font-size: 0.75rem;
  font-weight: 800;
}

.oprof__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--line);
}

.oprof__self {
  margin: 1rem 0 0;
  padding-top: 1rem;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 0.86rem;
  font-weight: 650;
}

.oprof__ach-progress {
  display: flex;
  gap: 0.75rem;
  align-items: stretch;
  padding: 0.65rem;
  border-radius: 0.9rem;
  border: 1px solid color-mix(in srgb, #66c0f4 35%, var(--line));
  background: color-mix(in srgb, #66c0f4 8%, transparent);
  overflow: hidden;
}

.oprof__ach-progress-cover {
  width: 9.5rem;
  max-width: 42%;
  aspect-ratio: 460 / 215;
  object-fit: cover;
  border-radius: 0.55rem;
  flex-shrink: 0;
}

.oprof__ach-progress-cover--sq {
  width: 4.5rem;
  max-width: none;
  aspect-ratio: 1;
  border-radius: 0.75rem;
}

.oprof__ach-progress[data-plat="psn"] {
  border-color: color-mix(in srgb, #5eb3ff 38%, var(--line));
  background: color-mix(in srgb, #0070d1 10%, transparent);
}

.oprof__ach-progress[data-plat="psn"] .oprof__ach-progress-label {
  color: #93c5fd;
}

.oprof__ach-progress[data-plat="psn"] .oprof__ach-progress-bar > i {
  background: linear-gradient(90deg, #003087, #5eb3ff);
}

.oprof__ach-progress[data-plat="xbox"] {
  border-color: color-mix(in srgb, #34d399 38%, var(--line));
  background: color-mix(in srgb, #107c10 10%, transparent);
}

.oprof__ach-progress[data-plat="xbox"] .oprof__ach-progress-label {
  color: #9ae69a;
}

.oprof__ach-progress[data-plat="xbox"] .oprof__ach-progress-bar > i {
  background: linear-gradient(90deg, #107c10, #52b043);
}

.oprof__ach-progress-body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.2rem;
  min-width: 0;
  flex: 1;
}

.oprof__ach-progress-label {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.68rem;
  font-weight: 850;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #66c0f4;
}

.oprof__ach-progress-body strong {
  font-size: 1rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: var(--ink);
}

.oprof__ach-progress-body p {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 650;
  color: var(--muted);
  line-height: 1.35;
}

.oprof__ach-progress-body p b {
  color: var(--ink);
  font-weight: 850;
}

.oprof__ach-progress-count {
  opacity: 0.85;
}

.oprof__ach-progress-bar {
  margin-top: 0.35rem;
  height: 0.38rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ink) 10%, transparent);
  overflow: hidden;
}

.oprof__ach-progress-bar > i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #1b2838, #66c0f4);
}

.oprof__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid var(--line);
  background: rgba(8, 12, 20, 0.75);
  color: var(--ink);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 750;
  text-decoration: none;
  cursor: pointer;
}

.oprof__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.oprof__btn--ok {
  border-color: rgba(52, 211, 153, 0.4);
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
}

.oprof__btn--danger {
  border-color: rgba(252, 165, 165, 0.4);
  background: rgba(252, 165, 165, 0.08);
  color: #fca5a5;
}

.oprof__friends-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
  color: #93c5fd;
  font-size: 0.84rem;
  font-weight: 750;
}

.oprof__section-lead {
  margin: -0.35rem 0 0.85rem;
  color: #94a3b8;
  font-size: 0.82rem;
  line-height: 1.45;
}

.oprof__section {
  margin-top: 1.25rem;
}

.oprof__section h2 {
  margin: 0 0 0.65rem;
  font-size: 0.95rem;
  font-weight: 850;
}

.oprof__ach--skel {
  pointer-events: none;
}
.oprof__skel {
  display: block;
  border-radius: 0.5rem;
  background: linear-gradient(
    90deg,
    rgba(148, 163, 184, 0.08) 0%,
    rgba(148, 163, 184, 0.18) 50%,
    rgba(148, 163, 184, 0.08) 100%
  );
  background-size: 200% 100%;
  animation: oprof-skel 1.3s ease-in-out infinite;
}
.oprof__skel--cover {
  flex-shrink: 0;
  width: 3.4rem;
  height: 3.4rem;
  border-radius: 0.7rem;
}
.oprof__skel--line {
  height: 0.8rem;
  width: 80%;
}
.oprof__skel--short {
  width: 50%;
  margin-top: 0.45rem;
}
@keyframes oprof-skel {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .oprof__skel {
    animation: none;
  }
}
.oprof__achs {
  display: grid;
  gap: 0.65rem;
}

@media (min-width: 720px) {
  .oprof__achs {
    grid-template-columns: 1fr 1fr;
  }
}

.oprof__ach {
  position: relative;
  display: flex;
  gap: 0.75rem;
  align-items: center;
  min-width: 0;
  padding: 0.75rem;
  border-radius: 0.95rem;
  border: 1px solid var(--line);
  background: rgba(8, 12, 20, 0.72);
  overflow: hidden;
}

.oprof__ach--wide {
  grid-column: 1 / -1;
  min-height: 5.5rem;
  padding: 1rem 1.05rem;
  gap: 0.95rem;
}

.oprof__ach-banner {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  opacity: 0.22;
  filter: saturate(1.05) blur(0.5px);
  pointer-events: none;
}

.oprof__ach-banner::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgba(8, 12, 20, 0.92) 0%,
    rgba(8, 12, 20, 0.72) 45%,
    rgba(8, 12, 20, 0.45) 100%
  );
}

.oprof__ach[data-kind="psn"] {
  border-color: rgba(96, 165, 250, 0.35);
  background:
    radial-gradient(120% 80% at 0% 0%, rgba(96, 165, 250, 0.12), transparent 55%),
    rgba(8, 12, 20, 0.72);
}

.oprof__ach[data-kind="steam"] {
  border-color: rgba(102, 192, 244, 0.35);
  background:
    radial-gradient(120% 80% at 0% 0%, rgba(102, 192, 244, 0.12), transparent 55%),
    rgba(8, 12, 20, 0.72);
}

.oprof__ach-cover {
  position: relative;
  z-index: 1;
  width: 3.5rem;
  height: 3.5rem;
  object-fit: cover;
  border-radius: 0.55rem;
  border: 1px solid rgba(255, 255, 255, 0.1);
  flex-shrink: 0;
}

.oprof__ach--wide .oprof__ach-cover {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 0.75rem;
}

.oprof__ach--wide .oprof__ach-body {
  position: relative;
  z-index: 1;
}

.oprof__ach--wide .oprof__ach-body strong {
  font-size: 1.05rem;
}

.oprof__ach-body {
  min-width: 0;
}

.oprof__ach-tag {
  display: inline-flex;
  margin-bottom: 0.2rem;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  font-size: 0.62rem;
  font-weight: 850;
  letter-spacing: 0.03em;
  color: #a7f3d0;
  border: 1px solid rgba(52, 211, 153, 0.3);
  background: rgba(52, 211, 153, 0.1);
}

.oprof__ach[data-kind="psn"] .oprof__ach-tag {
  color: #93c5fd;
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
}

.oprof__ach[data-kind="steam"] .oprof__ach-tag {
  color: #9fd4ff;
  border-color: rgba(102, 192, 244, 0.4);
  background: rgba(102, 192, 244, 0.12);
}

.oprof__ach-body strong {
  display: block;
  font-size: 0.88rem;
  font-weight: 850;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oprof__ach-body p {
  margin: 0.15rem 0 0;
  color: var(--muted);
  font-size: 0.76rem;
  font-weight: 650;
}

.oprof__games {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(7.25rem, 1fr));
  gap: 0.75rem;
}

@media (min-width: 720px) {
  .oprof__games {
    grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
  }
}

.oprof__game {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
}

.oprof__game img,
.oprof__game .oprof__cover-ph--lg {
  width: 100%;
  aspect-ratio: 2 / 3;
  object-fit: cover;
  object-position: center top;
  border-radius: 0.7rem;
  border: 1px solid color-mix(in srgb, var(--ink) 12%, transparent);
  background: color-mix(in srgb, var(--panel-card, #0a1018) 90%, #000);
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.28);
}

.oprof__game span {
  font-size: 0.74rem;
  font-weight: 750;
  color: var(--muted);
  line-height: 1.25;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.oprof__toast {
  position: fixed;
  left: 50%;
  bottom: 1.25rem;
  z-index: 20;
  transform: translateX(-50%);
  margin: 0;
  padding: 0.65rem 1rem;
  border-radius: 999px;
  border: 1px solid rgba(52, 211, 153, 0.35);
  background: rgba(8, 12, 20, 0.92);
  color: #a7f3d0;
  font-size: 0.84rem;
  font-weight: 750;
  white-space: nowrap;
}

.oprof__badges h2 {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}
.oprof__lv {
  padding: 0.15rem 0.6rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 900;
  letter-spacing: 0.04em;
  background: linear-gradient(135deg, rgb(52 211 153 / 0.2), rgb(167 139 250 / 0.2));
  border: 1px solid rgb(110 231 183 / 0.35);
  color: #a7f3d0;
}
.oprof__lv-n {
  margin-left: auto;
  font-size: 0.75rem;
  font-weight: 700;
  color: #94a3b8;
}
.oprof__shelf {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  padding: 0.9rem 1rem;
  border-radius: 1.1rem;
  border: 1px solid rgb(255 255 255 / 0.08);
  background:
    radial-gradient(80% 120% at 0% 0%, rgb(52 211 153 / 0.08), transparent 60%),
    rgb(255 255 255 / 0.02);
}
.oprof__shelf-item {
  display: grid;
  place-items: center;
  padding: 0.25rem;
  border: 0;
  background: transparent;
  cursor: pointer;
  transition: transform 0.2s ease;
}
.oprof__shelf-item:hover {
  transform: translateY(-3px) scale(1.06);
}

.oprof__yt-head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}
.oprof__yt-av {
  width: 44px;
  height: 44px;
  border-radius: 999px;
  object-fit: cover;
  border: 2px solid rgb(239 68 68 / 0.6);
}
.oprof__yt-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.oprof__yt-meta strong {
  font-size: 1rem;
  font-weight: 850;
}
.oprof__yt-meta small {
  font-size: 0.78rem;
  color: #94a3b8;
}
.oprof__yt-go {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
  background: #dc2626;
  color: #fff;
  font-size: 0.82rem;
  font-weight: 800;
  text-decoration: none;
  box-shadow: 0 6px 18px rgb(220 38 38 / 0.35);
}
.oprof__yt-top {
  position: relative;
  display: block;
  aspect-ratio: 16 / 7;
  border-radius: 1.1rem;
  overflow: hidden;
  border: 1px solid rgb(239 68 68 / 0.3);
  color: #fff;
  text-decoration: none;
}
.oprof__yt-top img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.5s ease;
}
.oprof__yt-top:hover img {
  transform: scale(1.04);
}
.oprof__yt-top-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(0deg, rgb(6 9 16 / 0.92) 0%, rgb(6 9 16 / 0.25) 55%, transparent 100%);
}
.oprof__yt-play {
  position: absolute;
  top: 50%;
  left: 50%;
  display: grid;
  place-items: center;
  width: 62px;
  height: 62px;
  margin: -31px 0 0 -31px;
  border-radius: 999px;
  background: rgb(220 38 38 / 0.92);
  box-shadow: 0 8px 26px rgb(220 38 38 / 0.5);
  transition: transform 0.25s ease;
}
.oprof__yt-top:hover .oprof__yt-play {
  transform: scale(1.1);
}
.oprof__yt-top-body {
  position: absolute;
  left: 1.1rem;
  right: 1.1rem;
  bottom: 0.95rem;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.oprof__yt-top-body em {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-style: normal;
  font-size: 0.72rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #fca5a5;
}
.oprof__yt-top-body strong {
  font-size: clamp(1rem, 2.4vw, 1.3rem);
  font-weight: 900;
  line-height: 1.25;
  text-shadow: 0 2px 10px rgb(0 0 0 / 0.6);
}
.oprof__yt-top-body small,
.oprof__yt-card small,
.oprof__yt-short small {
  font-size: 0.74rem;
  color: rgb(203 213 225 / 0.85);
}
.oprof__yt-h {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin: 1.2rem 0 0.6rem;
  font-size: 0.95rem;
  font-weight: 850;
}
.oprof__yt-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 0.8rem;
}
.oprof__yt-card {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  color: inherit;
  text-decoration: none;
}
.oprof__yt-thumb {
  display: block;
  aspect-ratio: 16 / 9;
  border-radius: 0.8rem;
  overflow: hidden;
  background: rgb(255 255 255 / 0.05);
}
.oprof__yt-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.4s ease;
}
.oprof__yt-card:hover .oprof__yt-thumb img {
  transform: scale(1.05);
}
.oprof__yt-card strong {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 0.86rem;
  font-weight: 750;
  line-height: 1.3;
}
.oprof__yt-shorts {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(130px, 150px);
  gap: 0.7rem;
  overflow-x: auto;
  padding-bottom: 0.4rem;
  scroll-snap-type: x mandatory;
}
.oprof__yt-short {
  position: relative;
  aspect-ratio: 9 / 16;
  border-radius: 0.9rem;
  overflow: hidden;
  color: #fff;
  text-decoration: none;
  scroll-snap-align: start;
  background: rgb(255 255 255 / 0.05);
}
.oprof__yt-short img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.oprof__yt-short-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(0deg, rgb(0 0 0 / 0.85), transparent 55%);
}
.oprof__yt-short-body {
  position: absolute;
  left: 0.55rem;
  right: 0.55rem;
  bottom: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.oprof__yt-short-body strong {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 0.78rem;
  font-weight: 800;
  line-height: 1.25;
}
.oprof__yt-err {
  color: #94a3b8;
}
.oprof__yt-sk {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.8rem;
}
.oprof__yt-sk-big {
  grid-column: 1 / -1;
  aspect-ratio: 16 / 7;
}
.oprof__yt-sk-card {
  aspect-ratio: 16 / 9;
}
.oprof__yt-sk-big,
.oprof__yt-sk-card {
  display: block;
  border-radius: 0.9rem;
  background: linear-gradient(100deg, rgb(255 255 255 / 0.04) 30%, rgb(255 255 255 / 0.09) 50%, rgb(255 255 255 / 0.04) 70%);
  background-size: 200% 100%;
  animation: oprof-yt-sk 1.3s linear infinite;
}
@keyframes oprof-yt-sk {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}
</style>
