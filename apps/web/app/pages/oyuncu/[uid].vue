<script setup lang="ts">
import { getListDocs } from "~/utils/games/listStore";
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, type Db } from "~/data/docs";
import { useAuthReady } from "~/composables/auth/useAuthReady";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { playerCardTitleKey } from "~/utils/ranking/playerCardTitle";
import store from "~/store/store";
import {
  resolveGameCardImage,
  resolveGameCardImageCandidates,
} from "~/composables/data/handleData";
import {
  friendProfileLabel,
  friendProfilePhoto,
  writeFriendAccept,
  writeFriendRemove,
  writeFriendRequest,
} from "~/utils/social/friendSocial";
import { parseXboxShowcase } from "~/utils/platforms/xboxPublicShowcase";
import type { DiscoverFeedItem } from "~/composables/social/useDiscoverSocial";
import DiscoverFeedRow from "~/components/discover/DiscoverFeedRow.vue";
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import AllBadgesDialog from "~/components/badges/AllBadgesDialog.vue";
import BadgeDetailDialog from "~/components/badges/BadgeDetailDialog.vue";
import { BADGES, badgesFor, badgeXpFor, levelFromXp, parseBadgeMap, type BadgeMap } from "~/utils/badges/badges";
import ProfileCommon from "~/components/profile/ProfileCommon.vue";
import ProfileHero from "~/components/profile/ProfileHero.vue";
import type { PlayerShowcaseGame } from "~/utils/platforms/playerPlatform";
import GameCover from "~/components/profile/GameCover.vue";
import PlatformPanel from "~/components/profile/PlatformPanel.vue";
import { listItemKey } from "~/utils/games/autoListId";
import { hoursLong } from "~/utils/games/completion";
import { resolveDiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import PlatformBanner from "~/components/profile/PlatformBanner.vue";
import { FRIEND_PLATFORMS, type FriendPlatform, type FriendStatus as LiveStatus } from "~/utils/social/friendStatus";
import { lastAchievementToFeedItem } from "~/utils/games/lastAchievement";
import { getFinishedMs } from "~/utils/games/gameYear";
import {
  parseLastAchievement,
  type LastAchievement,
} from "~/utils/games/lastAchievement";

definePageMeta({
  layout: false,
  ssr: false,
});

const route = useRoute();
const { $db } = useNuxtApp();
const { waitForAuth } = useAuthReady();
const _store = store();
const { refresh: refreshInbox } = useFriendInbox();
const { tx } = useAppLocale();
const { authGet: authFetch } = useQuiz();

/** Kart puanına göre unvan (Harbi Oyuncu, Kral Oyuncu…) — harf notu yerine */
function cardTitle(score: number | null | undefined) {
  return tx(playerCardTitleKey(Number(score) || 0));
}

const targetUid = computed(() => String(route.params.uid || "").trim());

type FriendStatus = "none" | "pending_out" | "pending_in" | "friends";

type ProfileGame = {
  id: string;
  /** Liste anahtarı (IGDB numarası ya da steam_<appId>) */
  key?: string;
  name: string;
  cover: string;
  coverCandidates: string[];
  /** Yatay görsel (profil kapağı) */
  wide?: string;
  igdbId?: number;
  appId?: number;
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
  /** Sahibinin dizdiği platform sırası */
  platformOrder: string[];
} | null>(null);

/**
 * Profil ziyareti bildirimi: ziyaret edilene "X profiline baktı".
 * Belge kimliği ziyaretçiye sabit (view_{ben}) → aynı kişi tek satır, zamanı güncellenir.
 * Aynı profile en fazla 6 saatte bir (cihaz başına).
 */
const VIEW_NOTIFY_GAP_MS = 6 * 60 * 60 * 1000;
async function notifyProfileView(fs: Db, uid: string) {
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
const allBadgesOpen = ref(false);
/** Kartta görünen en değerli rozetler · rafta görünen kilitliler */
const CARD_BADGES = 6;
const SHELF_LOCKED = 8;
const shelf = computed(() => {
  const b = profile.value?.badges || {};
  return BADGES.filter((d) => (b[d.id]?.t || 0) > 0)
    .map((d) => ({ id: d.id, t: b[d.id]!.t, w: badgeXpFor(d, b[d.id]!.t) }))
    .sort((a, z) => z.w - a.w);
});
/** Henüz kazanılmamış rozetler (kilitli görünür) */
const lockedShelf = computed(() => badgesFor(targetUid.value).filter((d) => !((profile.value?.badges[d.id]?.t || 0) > 0)));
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

/** Profil bannerı: en çok oynadığı oyunlar; alınamazsa listesindeki ilk oyunun görseli */
const heroGames = ref<PlayerShowcaseGame[]>([]);
const heroPending = ref(false);
const heroImage = computed(() => {
  const g = profile.value?.currentGames[0] || profile.value?.completedGames[0];
  return g?.wide || g?.cover || "";
});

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
  return new Date(ms).toLocaleString(dateLocale(), {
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

/** Oyunun yatay görseli, IGDB'de en büyük boyuyla */
function wideImage(data: Record<string, any>) {
  const shots = Array.isArray(data.short_screenshots) ? data.short_screenshots : [];
  const url = String(shots[0]?.image || data.background_image_additional || data.background_image || "");
  return url.replace(/\/t_[a-z0-9_]+\//, "/t_1080p/");
}

function mapGame(d: { id: string; data: () => Record<string, any> }): ProfileGame {
  const data: Record<string, any> = { id: d.id, ...d.data() };
  const candidates = resolveGameCardImageCandidates(data);
  return {
    id: d.id,
    key: listItemKey(data),
    name: String(data.name || tt("İsimsiz oyun")),
    cover: resolveGameCardImage(data),
    coverCandidates: candidates,
    wide: wideImage(data),
    igdbId: Number((data as Record<string, any>).igdbId) || 0,
    appId: Number((data as Record<string, any>).steamAppId) || Number(String((data as Record<string, any>).id).match(/^steam_(\d+)$/)?.[1]) || 0,
  };
}

/* Dikey kapaklar: önce IGDB, sonra Steam'in dikey görseli, en son kayıttaki görseller */
const portraits = ref<{ steam: Record<string, string>; igdb: Record<string, string> }>({ steam: {}, igdb: {} });
const coversPending = ref(false);
function coverSources(g: ProfileGame) {
  const app = g.appId;
  return [
    ...new Set(
      [
        (app && portraits.value.steam[app]) || (g.igdbId && portraits.value.igdb[g.igdbId]) || "",
        ...(app
          ? [
              `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${app}/library_600x900.jpg`,
              `https://cdn.cloudflare.steamstatic.com/steam/apps/${app}/library_600x900.jpg`,
            ]
          : []),
        g.cover,
        ...g.coverCandidates,
      ].filter(Boolean)
    ),
  ];
}
async function loadPortraits(games: { appId?: number; igdbId?: number }[]) {
  const pick = (xs: (number | undefined)[]) => [...new Set(xs.filter(Boolean))].join(",");
  const steam = pick(games.map((g) => g.appId));
  const igdb = pick(games.map((g) => (g.appId ? 0 : g.igdbId)));
  if (!meUid.value || (!steam && !igdb)) return;
  const r = await authFetch<{ steam: Record<string, string>; igdb: Record<string, string> }>(`/api/games/portraits?steam=${steam}&igdb=${igdb}`).catch(() => null);
  if (r) portraits.value = { steam: { ...portraits.value.steam, ...r.steam }, igdb: { ...portraits.value.igdb, ...r.igdb } };
}

async function loadGames(
  db: Db,
  uid: string,
  listKey: "current_games" | "completed_games",
  max = 6
) {
  try {
    // Bitirilenler: en son bitirilen başta. Veritabanında tarih alanı
    // eski/yeni kayıtlarda farklı (createdAt / added_at / completed_at),
    // bu yüzden hepsini alıp istemcide sıralıyoruz (liste küçük).
    if (listKey === "completed_games") {
      const snap = await getListDocs(uid, listKey);
      return snap.docs
        .map((d) => ({ d, ms: getFinishedMs(d.data()) }))
        .sort((a, b) => b.ms - a.ms)
        .slice(0, max)
        .map(({ d }) => mapGame(d));
    }
    const snap = await getListDocs(uid, listKey, max);
    return snap.docs.map((d) => mapGame(d));
  } catch {
    return [];
  }
}

async function resolveFriendStatus(
  db: Db,
  me: string,
  other: string
): Promise<FriendStatus> {
  try {
    const snap = await getDoc(
      doc(db, "registered_users", me, "social", other)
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
  const db = $db as Db | undefined;
  const uid = targetUid.value;
  if (!db || !uid) {
    errorMsg.value = tt("Oyuncu bulunamadı.");
    loading.value = false;
    return;
  }

  loading.value = true;
  errorMsg.value = "";
  try {
    meUid.value = await waitForAuth();

    let data: Record<string, any> | null = null;
    const byId = await getDoc(doc(db, "registered_users", uid));
    if (byId.exists()) {
      data = byId.data() as Record<string, any>;
    } else {
      const all = await getDocs(collection(db, "registered_users"));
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
      errorMsg.value = tt("Bu oyuncu bulunamadı veya profil gizli.");
      return;
    }

    const username =
      String(data.username || "").trim() ||
      tt("oyuncu");
    const displayName = friendProfileLabel(data, username);
    const scoreRaw = Number(data.playerCardScore);
    const playerCardScore =
      Number.isFinite(scoreRaw) && scoreRaw > 0
        ? Math.min(100, Math.round(scoreRaw))
        : null;
    const gradeRaw = String(data.playerCardGrade || "").trim();

    const [currentGames, completedGames] = await Promise.all([
      loadGames(db, uid, "current_games", 6),
      loadGames(db, uid, "completed_games", 8),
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
          ? tt(`{0} kez başarım aldı`, [psnTrophyTotal.toLocaleString(dateLocale())])
          : tt(`PSN seviye {0}`, [psnTrophyLevel]),
        subtitle: [
          psnTrophyLevel ? tt(`Seviye {0}`, [psnTrophyLevel]) : null,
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
            ? `${xboxGamerscore.toLocaleString(dateLocale())} Gamerscore`
            : tt("Xbox başarımları"),
        subtitle: perfect
          ? (isEnglish() ? `Xbox · ${perfect} games at 100%` : `Xbox · ${perfect} oyun %100`)
          : String(data.xboxGamertag || "Xbox"),
        cover: xboxShowcase[0]?.image || xboxGamerpic,
      });
      for (const t of xboxShowcase.filter((x) => x.progressPercentage >= 100).slice(0, 6)) {
        achievements.push({
          id: `xbox-done-${t.titleId}`,
          kind: "xbox",
          title: t.name,
          subtitle: `${pctText(100)} · ${t.currentGamerscore.toLocaleString(dateLocale())} GS`,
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
      platformOrder: Array.isArray(data.profilePlatformOrder) ? data.profilePlatformOrder.map(String) : [],
    };

    void notifyProfileView(db, uid);
    openPlats.value = [];
    showPlatforms.value = resolveDiscoverPrivacy(data).showPlatforms;
    privatePlats.value = [];
    listHours.value = {};
    doneHours.value = {};
    void loadExtras(uid);
    coversPending.value = true;
    void loadPortraits([...currentGames, ...completedGames]).finally(() => (coversPending.value = false));
    platformTab.value = defaultPlatform.value || "steam";
    if (profile.value.youtubeChannelId) void loadYoutube(profile.value.youtubeChannelId);
    steamNowPlaying.value = null;
    steamNowAppId.value = null;
    steamPersona.value = null;
    steamRecent.value = [];
    steamAchProgress.value = null;
    steamError.value = "";

    if (meUid.value && meUid.value !== uid) {
      friendStatus.value = await resolveFriendStatus(
        db,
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
    errorMsg.value = e?.message || tt("Profil yüklenemedi.");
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
    void loadPortraits(steamRecent.value.slice(0, 8));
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
      e?.data?.message || e?.message || tt("Steam aktivitesi alınamadı");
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
    ytError.value = tt("YouTube videoları şu an alınamadı.");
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
const ytNf = new Intl.NumberFormat(dateLocale(), { notation: "compact", maximumFractionDigits: 1 });
const ytViews = (n: number) => tt(`{0} görüntülenme`, [ytNf.format(n || 0)]);
function ytAgo(iso: string | null) {
  const ms = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return "";
  const d = Math.floor((Date.now() - ms) / 86_400_000);
  if (d < 1) return tt("bugün");
  if (d < 30) return tt(`{0} gün önce`, [d]);
  if (d < 365) return tt(`{0} ay önce`, [Math.floor(d / 30)]);
  return tt(`{0} yıl önce`, [Math.floor(d / 365)]);
}
const ytStats = computed(() => {
  const st = ytHub.value?.channel?.statistics;
  return [
    ...(st?.subscriberCount && !st.hiddenSubscriberCount ? [{ v: ytNf.format(Number(st.subscriberCount)), l: "abone" }] : []),
    ...(st?.videoCount ? [{ v: ytNf.format(Number(st.videoCount)), l: "video" }] : []),
  ];
});

/* Platform özetleri: her platforma bir banner, "Detaylı gör" ile yerinde açılır */
type PlatId = PlatformTab | FriendPlatform;
const openPlats = ref<PlatId[]>([]);
const isOpen = (id: PlatId) => openPlats.value.includes(id);
const privatePlats = ref<FriendPlatform[]>([]);
const showPlatforms = ref(true);
const gamePlats = computed<FriendPlatform[]>(() =>
  showPlatforms.value || isSelf.value ? [...linkedPlatforms.value.filter((x) => x !== "youtube"), ...privatePlats.value] : []
);
const platChips = computed(() => [
  ...gamePlats.value.map((id) => ({ id: id as PlatId, ...FRIEND_PLATFORMS[id] })),
  ...(profile.value?.youtubeChannelId ? [{ id: "youtube" as PlatId, icon: "mdi-youtube", label: "YouTube" }] : []),
]);
/** Sahibinin sırası; sırada olmayan (yeni bağlanan) platform sona gelir */
const chips = computed(() => {
  const order = profile.value?.platformOrder || [];
  const at = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...platChips.value].sort((a, b) => at(a.id) - at(b.id));
});
const platList = ref<HTMLElement | null>(null);
const canSort = computed(() => isSelf.value && chips.value.length > 1);
const { dragging, start: startDrag } = useDragSort(platList, movePlatform);
function grabPlatform(e: PointerEvent, i: number) {
  if (!openPlats.value.length) return startDrag(e, i);
  // Açık listeler çok uzun; sürüklemeden önce kapanır
  openPlats.value = [];
  e.preventDefault();
}
async function movePlatform(from: number, to: number) {
  const p = profile.value;
  if (!p || !isSelf.value || to < 0 || to >= chips.value.length) return;
  const before = p.platformOrder;
  const ids: string[] = chips.value.map((x) => x.id);
  ids.splice(to, 0, ...ids.splice(from, 1));
  p.platformOrder = ids;
  try {
    await updateDoc(doc($db as Db, "registered_users", p.uid), { profilePlatformOrder: ids });
  } catch {
    if (p.platformOrder === ids) p.platformOrder = before;
    showToast(tt("Sıralama kaydedilemedi"));
  }
}
function platNote(id: FriendPlatform) {
  const p = profile.value;
  if (!p) return null;
  if (id === "psn") return p.psnOnlineId;
  if (id === "xbox") return p.xboxGamertag;
  return id === "steam" ? steamPersona.value : null;
}

function togglePlatform(id: PlatId) {
  openPlats.value = isOpen(id) ? openPlats.value.filter((x) => x !== id) : [...openPlats.value, id];
  if (isOpen(id) && id !== "epic" && id !== "nintendo" && id !== "youtube") selectPlatform(id);
}

/* Epic / Nintendo herkese adıyla görünür (özeti kilitli); gerisi giriş yapmış ziyaretçiye */
const listHours = ref<Record<string, number>>({});
const doneHours = ref<Record<string, number>>({});
const hoursOf = (g: ProfileGame) => (g.key && listHours.value[g.key]) || 0;
/* Avatar çerçevesi: oyunda kırmızı, çevrimiçi yeşil, değilse gri */
const live = ref<LiveStatus | null>(null);
const liveImgBroken = ref(false);
watch(() => live.value?.image, () => (liveImgBroken.value = false));
// Kendi profiline bakan zaten sitededir
const avState = computed(() => (live.value?.state === "playing" ? "playing" : live.value?.state === "online" || isSelf.value ? "online" : "away"));
const avText = computed(() => (avState.value === "online" ? tt("Çevrimiçi") : avState.value === "playing" ? tt("Şu an oyunda") : tt("Çevrimdışı")));
async function loadLive() {
  const uid = targetUid.value;
  if (!uid || !meUid.value || document.hidden) return;
  const r = await authFetch<{ status: LiveStatus | null }>(`/api/players/status?uid=${encodeURIComponent(uid)}`).catch(() => undefined);
  if (r && uid === targetUid.value) live.value = r.status;
}
let liveTimer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  liveTimer = setInterval(loadLive, 60_000);
  document.addEventListener("visibilitychange", loadLive);
  try {
    steamHintDismissed.value =
      localStorage.getItem(STEAM_HINT_KEY) === "1";
  } catch {}
});
onBeforeUnmount(() => {
  clearInterval(liveTimer);
  document.removeEventListener("visibilitychange", loadLive);
});

async function loadExtras(uid: string) {
  live.value = null;
  void loadLive();
  heroGames.value = [];
  heroPending.value = !!meUid.value;
  const q = `?uid=${encodeURIComponent(uid)}`;
  void authFetch<{ platforms: FriendPlatform[] }>(`/api/players/platform${q}`)
    .then((r) => uid === targetUid.value && (privatePlats.value = r.platforms || []))
    .catch(() => {});
  if (!meUid.value) return;
  void authFetch<{ games: PlayerShowcaseGame[] }>(`/api/players/showcase${q}`)
    .then((r) => uid === targetUid.value && (heroGames.value = r.games || []))
    .catch(() => {})
    .finally(() => uid === targetUid.value && (heroPending.value = false));
  // Eski oyunlar için tüm platformlar okunur; yavaş gelebilir, diğerlerini bekletmez
  void authFetch<{ hours: Record<string, number> }>(`/api/players/finished${q}`)
    .then((r) => uid === targetUid.value && (doneHours.value = r.hours || {}))
    .catch(() => {});
  const hours = await authFetch<{ hours: Record<string, number> }>(`/api/players/hours${q}`).catch(() => null);
  if (uid !== targetUid.value) return;
  listHours.value = hours?.hours || {};
}

/** Kendi profilinde Steam bağlı ama hiç veri yoksa: gizlilik ayarı kapalı olabilir */
const STEAM_HINT_KEY = "npmrungame.steamPrivacyHint.v1";
const steamHintDismissed = ref(false);
function dismissSteamHint() {
  steamHintDismissed.value = true;
  try {
    localStorage.setItem(STEAM_HINT_KEY, "1");
  } catch {}
}
const steamPrivacyHint = computed(
  () =>
    isSelf.value &&
    platformTab.value === "steam" &&
    !!profile.value?.steamId &&
    !steamHintDismissed.value &&
    !steamLoading.value &&
    !steamError.value &&
    !steamNowPlaying.value &&
    !steamRecent.value.length &&
    !visibleAchievements.value.length
);

function selectPlatform(tab: PlatformTab) {
  if (!linkedPlatforms.value.includes(tab)) return;
  platformTab.value = tab;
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
      title: tt("Son 2 haftada oynadığı oyunlar"),
      items: recent.slice(0, 8).map((g) => ({
        id: String(g.appId),
        name: g.name,
        cover: steamPortraitCandidates(g)[0] || "",
        coverCandidates: steamPortraitCandidates(g),
        appId: g.appId,
        min: g.playtimeForeverMin || 0,
      })),
    };
  }
  const list = profile.value?.currentGames || [];
  if (list.length) {
    return {
      source: "list" as const,
      title: tt("Oynama listesi"),
      items: list.map((g) => ({ ...g, min: hoursOf(g) })),
    };
  }
  return {
    source: "none" as const,
    title: "",
    items: [] as (ProfileGame & { min: number })[],
  };
});

function formatPlayHours(min: number) {
  const m = Math.max(0, Number(min) || 0);
  if (m < 60) return `${m} dk`;
  const h = Math.round((m / 60) * 10) / 10;
  return `${h} sa`;
}

async function onFriendAction(action: "add" | "accept" | "remove") {
  const db = $db as Db | undefined;
  const other = targetUid.value;
  let uid = meUid.value;
  if (!uid) {
    await navigateTo("/basla");
    return;
  }
  if (!db || !other || uid === other || busy.value) return;

  busy.value = true;
  try {
    const me = _store.user as Record<string, any> | null;
    const meProfile = {
      name: friendProfileLabel(me, "Oyuncu"),
      photo: friendProfilePhoto(me),
    };
    if (action === "add") {
      await writeFriendRequest(db, uid, other, meProfile, {
        name: profile.value?.displayName || "Oyuncu",
        photo: profile.value?.photoURL || null,
      });
      friendStatus.value = "pending_out";
      await refreshInbox();
      showToast(tt("Arkadaşlık isteği gönderildi"));
    } else if (action === "accept") {
      await writeFriendAccept(db, uid, other, meProfile);
      friendStatus.value = "friends";
      await refreshInbox();
      showToast(tt("Artık arkadaşsınız"));
    } else {
      if (!window.confirm(tt("Bu kişiyi arkadaşlıktan çıkarmak istiyor musun?"))) {
        return;
      }
      await writeFriendRemove(db, uid, other);
      friendStatus.value = "none";
      await refreshInbox();
      showToast(tt("Arkadaşlıktan çıkarıldı"));
    }
  } catch {
    showToast(tt("İşlem başarısız"));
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
      <CommonDailyBackdrop class="oprof__bg-img" />
      <div class="oprof__veil" />
    </div>

    <header class="oprof__nav">
      <NuxtLink to="/kesfet" class="oprof__back">
        <v-icon icon="mdi-arrow-left" size="18" />
        {{ tt("Keşfet") }}
      </NuxtLink>
      <NuxtLink to="/dashboard" class="oprof__panel">{{ tt("Panele dön") }}</NuxtLink>
    </header>

    <main class="oprof__main">
      <div v-if="loading" class="oprof__load" role="status" :aria-label="tt('Profil yükleniyor')">
        <div class="oprof__card">
          <ProfileHero :games="[]" pending fallback="" />
          <div class="oprof__head">
            <span class="oprof__skel oprof__av" />
            <div class="oprof__who">
              <span class="oprof__skel oprof__skel--line oprof__skel--name" />
              <span class="oprof__skel oprof__skel--line oprof__skel--user" />
              <div class="oprof__plats"><span v-for="n in 3" :key="n" class="oprof__skel oprof__skel--chip" /></div>
            </div>
          </div>
        </div>
        <div class="oprof__section">
          <span class="oprof__skel oprof__skel--line oprof__skel--h" />
          <div class="oprof__platlist"><span v-for="n in 3" :key="n" class="oprof__skel oprof__skel--plat" /></div>
        </div>
        <div class="oprof__section">
          <span class="oprof__skel oprof__skel--line oprof__skel--h" />
          <div class="oprof__shelf"><span v-for="n in 8" :key="n" class="oprof__skel oprof__skel--medal" /></div>
        </div>
        <div class="oprof__section">
          <span class="oprof__skel oprof__skel--line oprof__skel--h" />
          <div class="oprof__achs">
            <div v-for="n in 4" :key="n" class="oprof__ach oprof__ach--skel">
              <span class="oprof__skel oprof__skel--cover" />
              <div class="oprof__ach-body">
                <span class="oprof__skel oprof__skel--line" />
                <span class="oprof__skel oprof__skel--line oprof__skel--short" />
              </div>
            </div>
          </div>
        </div>
        <div class="oprof__section">
          <span class="oprof__skel oprof__skel--line oprof__skel--h" />
          <div class="oprof__games">
            <div v-for="n in 6" :key="n" class="oprof__game"><span class="oprof__skel oprof__skel--game" /><span class="oprof__skel oprof__skel--line" /></div>
          </div>
        </div>
      </div>

      <div v-else-if="errorMsg || !profile" class="oprof__state">
        <v-icon icon="mdi-account-off-outline" size="40" />
        <strong>{{ errorMsg || tt("Oyuncu bulunamadı") }}</strong>
        <NuxtLink to="/kesfet" class="oprof__btn">{{ tt("Keşfet’e dön") }}</NuxtLink>
      </div>

      <template v-else>
        <section class="oprof__card">
          <ProfileHero :games="heroGames" :pending="heroPending" :fallback="heroImage" />
          <div class="oprof__head">
            <img
              v-if="profile.photoURL"
              :src="profile.photoURL"
              alt=""
              class="oprof__av"
              :data-live="avState"
            />
            <span v-else class="oprof__av oprof__av--fb" :data-live="avState">{{
              profile.displayName.slice(0, 1)
            }}</span>
            <div class="oprof__who">
              <h1>{{ profile.displayName }}</h1>
              <p>@{{ profile.username }}<template v-if="isSelf"> {{ tt("· Bu senin profilin") }}</template><span v-if="live?.state !== 'playing' && meUid" class="sr-only"> · {{ avText }}</span></p>
              <p v-if="live?.state === 'playing'" class="oprof__playing">
                <img v-if="live.image && !liveImgBroken" :src="live.image" alt="" referrerpolicy="no-referrer" @error="liveImgBroken = true" />
                <v-icon v-else :icon="FRIEND_PLATFORMS[live.platform || 'steam'].icon" size="16" aria-hidden="true" />
                <span class="oprof__playing-dot" aria-hidden="true" />
                <span class="oprof__playing-txt">{{ isEnglish() ? `Playing ${live.game}` : `${live.game} oynuyor` }}</span>
              </p>
              <ul v-if="chips.length" class="oprof__plats" :aria-label="tt('Bağlı platformlar')">
                <li v-for="c in chips" :key="c.id" :data-p="c.id" :title="c.label">
                  <v-icon :icon="c.icon" size="19" aria-hidden="true" />
                  <span class="sr-only">{{ c.label }}</span>
                </li>
              </ul>
            </div>
            <div
              v-if="profile.playerCardScore != null"
              class="oprof__score"
            >
              <strong>{{ profile.playerCardScore }}</strong>
              <span>{{ cardTitle(profile.playerCardScore) }}</span>
            </div>
          </div>

          <div class="oprof__rank">
            <div class="oprof__rank-lv">
              <strong>{{ tt("Seviye") }} {{ shelfLevel.level }}</strong>
              <i role="progressbar" :aria-label="tt('Sonraki seviyeye ilerleme')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(shelfLevel.pct)"><u :style="{ width: `${shelfLevel.pct}%` }" /></i>
            </div>
            <div v-if="shelf.length" class="oprof__rank-set">
              <button v-for="b in shelf.slice(0, CARD_BADGES)" :key="b.id" type="button" @click="badgeOpenId = b.id"><BadgeMedal :id="b.id" :t="b.t" :size="40" /></button>
              <span v-if="shelf.length > CARD_BADGES">+{{ shelf.length - CARD_BADGES }}</span>
            </div>
            <button type="button" class="oprof__btn" @click="allBadgesOpen = true">{{ tt("Tüm rozetleri gör") }}</button>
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
              {{ tt("Arkadaş ekle") }}
            </button>
            <button
              v-else-if="friendStatus === 'pending_out'"
              type="button"
              class="oprof__btn"
              disabled
            >
              {{ tt("İstek gönderildi") }}
            </button>
            <button
              v-else-if="friendStatus === 'pending_in'"
              type="button"
              class="oprof__btn oprof__btn--ok"
              :disabled="busy"
              @click="onFriendAction('accept')"
            >
              <v-icon icon="mdi-check" size="16" />
              {{ tt("İsteği kabul et") }}
            </button>
            <template v-else>
              <span class="oprof__friends-pill">
                <v-icon icon="mdi-account-check" size="16" />
                {{ tt("Arkadaşlar") }}
              </span>
              <NuxtLink
                :to="`/dashboard/messages?with=${targetUid}`"
                class="oprof__btn oprof__btn--ok"
              >
                <v-icon icon="mdi-message-text-outline" size="16" />
                {{ tt("Mesaj gönder") }}
              </NuxtLink>
              <button
                type="button"
                class="oprof__btn oprof__btn--danger"
                :disabled="busy"
                @click="onFriendAction('remove')"
              >
                <v-icon icon="mdi-account-remove-outline" size="16" />
                {{ tt("Arkadaşlıktan çıkar") }}
              </button>
            </template>
          </div>
        </section>

        <ProfileCommon v-if="meUid && !isSelf" :uid="profile.uid" />

        <section v-if="chips.length" class="oprof__section">
          <h2>{{ tt("Platformlar") }}</h2>
          <div ref="platList" class="oprof__platlist" :class="{ 'oprof__platlist--on': dragging >= 0 }">
            <div v-for="(chip, i) in chips" :key="`${profile.uid}-${chip.id}`" class="oprof__platrow" :class="{ 'oprof__platrow--sort': canSort, 'oprof__platrow--drag': dragging === i }">
            <button
              v-if="canSort"
              type="button"
              class="oprof__grip"
              :aria-label="tt(`{0}: sırasını değiştir. Sürükle ya da yukarı/aşağı ok tuşlarını kullan`, [chip.label])"
              :title="tt('Sıralamak için sürükle')"
              @pointerdown="grabPlatform($event, i)"
              @keydown.up.prevent="movePlatform(i, i - 1)"
              @keydown.down.prevent="movePlatform(i, i + 1)"
            >
              <v-icon icon="mdi-drag-vertical" size="24" />
            </button>
            <PlatformPanel
              v-if="chip.id !== 'youtube' && meUid"
              :uid="profile.uid"
              :platform="(chip.id as FriendPlatform)"
              :name="profile.displayName"
              :note="platNote(chip.id as FriendPlatform)"
              :open="isOpen(chip.id)"
              @toggle="togglePlatform(chip.id)"
            />
            <PlatformBanner
              v-else-if="chip.id !== 'youtube'"
              :platform="chip.id"
              :icon="chip.icon"
              :label="chip.label"
              :note="platNote(chip.id as FriendPlatform)"
              :stats="[]"
              :message="tt('Özeti görmek için giriş yap.')"
            />
            <PlatformBanner
              v-else
              platform="youtube"
              icon="mdi-youtube"
              label="YouTube"
              :note="ytHub?.channel?.title"
              :stats="ytStats"
              :image="ytTop?.thumb"
              :loading="ytLoading"
              :message="ytError"
              :expandable="!!ytHub"
              :open="isOpen('youtube')"
              @toggle="togglePlatform('youtube')"
            >
              <a v-if="ytHub" :href="ytHub.channel.url" target="_blank" rel="noopener" class="oprof__yt-go">
                <v-icon icon="mdi-youtube" size="18" />
                {{ tt("Kanala git") }}
              </a>
            <a v-if="ytTop" :href="ytTop.url" target="_blank" rel="noopener" class="oprof__yt-top">
              <img :src="ytTop.thumb" alt="" loading="lazy" referrerpolicy="no-referrer" />
              <span class="oprof__yt-top-veil" aria-hidden="true" />
              <span class="oprof__yt-play" aria-hidden="true"><v-icon icon="mdi-play" size="30" /></span>
              <span class="oprof__yt-top-body">
                <em><v-icon icon="mdi-fire" size="14" /> {{ tt("En popüler video") }}</em>
                <strong>{{ ytTop.title }}</strong>
                <small>{{ ytViews(ytTop.viewCount) }} · {{ ytAgo(ytTop.publishedAt) }}</small>
              </span>
            </a>

            <h3 v-if="ytRecent.length" class="oprof__yt-h">{{ tt("Son videolar") }}</h3>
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

            <p v-if="!ytTop && !ytRecent.length && !ytShorts.length" class="oprof__yt-err">{{ tt("Bu kanalda henüz video yok.") }}</p>
            </PlatformBanner>
            </div>
          </div>
        </section>

        <section class="oprof__section oprof__badges">
          <h2>
            {{ tt("Rozetler") }}
            <span class="oprof__lv">{{ tt("Seviye") }} {{ shelfLevel.level }}</span>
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
            <button
              v-for="d in lockedShelf.slice(0, SHELF_LOCKED)"
              :key="d.id"
              type="button"
              class="oprof__shelf-item oprof__shelf-item--lock"
              :aria-label="tt(`{0}, kilitli`, [isEnglish() ? d.nameEn : d.name])"
              @click="badgeOpenId = d.id"
            >
              <BadgeMedal :id="d.id" :t="0" :size="54" locked />
              <span class="oprof__shelf-lock" aria-hidden="true"><v-icon icon="mdi-lock" size="12" /></span>
            </button>
            <button type="button" class="oprof__shelf-item" :aria-label="tt('Tüm rozetleri gör')" :title="tt('Tüm rozetleri gör')" @click="allBadgesOpen = true">
              <span class="oprof__shelf-all"><b>{{ tt("Tümü") }}</b><small>{{ badgesFor(targetUid).length }}</small></span>
            </button>
          </div>
          <AllBadgesDialog
            v-model="allBadgesOpen"
            :uid="targetUid"
            :map="profile.badges"
            :name="profile.displayName"
            :level="shelfLevel.level"
            @pick="badgeOpenId = $event"
          />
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
          <h2>{{ tt("En son kazandığı başarım") }}</h2>
          <DiscoverFeedRow :item="lastAchFeedItem!" plain />
        </section>

        <section v-if="steamPrivacyHint" class="oprof__section oprof__privacy">
          <div class="oprof__privacy-box">
            <v-icon
              icon="mdi-shield-lock-outline"
              size="22"
              class="oprof__privacy-ic"
              aria-hidden="true"
            />
            <div class="oprof__privacy-body">
              <strong>{{ tt("Steam oyun detayların gizli olabilir") }}</strong>
              <p>
                {{
                  tt(
                    "Kütüphaneni, başarımlarını ve oyun sürelerini burada gösterebilmemiz için Steam'de 'Oyun detayları'nı Herkese Açık yap."
                  )
                }}
              </p>
              <div class="oprof__privacy-actions">
                <a
                  href="https://steamcommunity.com/my/edit/settings"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="oprof__privacy-btn"
                >
                  <v-icon icon="mdi-steam" size="16" />
                  {{ tt("Steam gizlilik ayarlarını aç") }}
                  <v-icon icon="mdi-open-in-new" size="13" />
                </a>
                <NuxtLink
                  to="/rehber/steam-gizlilik"
                  class="oprof__privacy-link"
                >
                  {{ tt("Nasıl yapılır?") }}
                </NuxtLink>
              </div>
            </div>
            <button
              type="button"
              class="oprof__privacy-x"
              :aria-label="tt('Kapat')"
              @click="dismissSteamHint"
            >
              <v-icon icon="mdi-close" size="16" />
            </button>
          </div>
        </section>

        <section
          v-if="activityVisible"
          class="oprof__section oprof__activity"
        >
          <h2>{{ tt("Aktivite") }}</h2>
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
                <span class="oprof__now-live">{{ tt("Şu an oynuyor") }}</span>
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
                  {{ tt("· başarım durumu") }}
                </span>
                <strong>{{ lastAchGameProgress.gameName }}</strong>
                <p>
                  <template v-if="isEnglish()">Earned <b>{{ lastAchGameProgress.completionPct }}%</b> of the trophies</template>
                  <template v-else>{{ tt("Kupaların") }} <b>%{{ lastAchGameProgress.completionPct }}</b>{{ tt("’ini kaptı") }}</template>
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
                  {{ tt("Steam · başarım durumu") }}
                </span>
                <strong>{{ steamAchProgress.gameName }}</strong>
                <p>
                  <template v-if="isEnglish()">Earned <b>{{ steamAchProgress.completionPct }}%</b> of the achievements</template>
                  <template v-else>{{ tt("Başarımların") }} <b>%{{ steamAchProgress.completionPct }}</b>{{ tt("’ini kaptı") }}</template>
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

            <div v-else-if="steamAchProgressLoading" class="oprof__ach-progress oprof__ach--skel" aria-hidden="true">
              <span class="oprof__skel oprof__skel--wide" />
              <div class="oprof__ach-body">
                <span class="oprof__skel oprof__skel--line oprof__skel--short" />
                <span class="oprof__skel oprof__skel--line" />
                <span class="oprof__skel oprof__skel--line" />
              </div>
            </div>
          </div>
        </section>

        <section
          v-if="visibleAchievements.length || steamAchPending"
          class="oprof__section"
          :aria-busy="steamAchPending"
        >
          <h2>
            {{
              platformTab === "steam"
                ? tt("Son başarımlar")
                : tt("Başarımlar")
            }}
          </h2>
          <p
            v-if="platformTab === 'steam'"
            class="oprof__section-lead"
          >
            {{ tt("Son oynadığı oyunlarda kazandığı başarımlar.") }}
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

        <section v-if="steamLoading && !steamRecent.length" class="oprof__section" aria-hidden="true">
          <span class="oprof__skel oprof__skel--line oprof__skel--h" />
          <div class="oprof__games">
            <div v-for="n in 6" :key="n" class="oprof__game"><span class="oprof__skel oprof__skel--game" /><span class="oprof__skel oprof__skel--line" /></div>
          </div>
        </section>

        <section
          v-else-if="profileGameShelf.items.length"
          class="oprof__section"
        >
          <h2>{{ profileGameShelf.title }}</h2>
          <div class="oprof__games">
            <article
              v-for="g in profileGameShelf.items"
              :key="`c-${g.id}`"
              class="oprof__game"
            >
              <GameCover :sources="coverSources(g)" :alt="g.name" :pending="coversPending" />
              <em v-if="g.min" class="oprof__hours"><v-icon icon="mdi-play" size="12" />{{ hoursLong(g.min / 60, isEnglish()) }}</em>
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
          <h2>{{ tt("Oynama listesi") }}</h2>
          <div class="oprof__games">
            <article
              v-for="g in profile.currentGames"
              :key="`list-${g.id}`"
              class="oprof__game"
            >
              <GameCover :sources="coverSources(g)" :alt="g.name" :pending="coversPending" />
              <em v-if="hoursOf(g)" class="oprof__hours"><v-icon icon="mdi-play" size="12" />{{ hoursLong(hoursOf(g) / 60, isEnglish()) }}</em>
              <span>{{ g.name }}</span>
            </article>
          </div>
        </section>

        <section
          v-if="profile.completedGames.length"
          class="oprof__section"
        >
          <h2>{{ tt("Bitirdiği oyunlar") }}</h2>
          <div class="oprof__games">
            <article
              v-for="g in profile.completedGames"
              :key="`d-${g.id}`"
              class="oprof__game"
            >
              <GameCover :sources="coverSources(g)" :alt="g.name" :pending="coversPending" />
              <em v-if="doneHours[g.id]" class="oprof__hours oprof__hours--done"><v-icon icon="mdi-clock-outline" size="12" />{{ hoursLong(doneHours[g.id]! / 60, isEnglish()) }}</em>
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
  --ink: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  --muted: color-mix(in oklab, #8b97a8 var(--tk), #0b1220);
  --line: rgba(148, 163, 184, 0.16);
  --accent: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  position: relative;
  min-height: 100vh;
  color: var(--ink);
  background: color-mix(in srgb, #04070d var(--dk), #fff);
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
    radial-gradient(60% 50% at 20% 0%, color-mix(in srgb, rgba(52, 211, 153, 0.12) var(--gk), rgb(37 99 235 / 0.12)), transparent 60%),
    linear-gradient(180deg, color-mix(in srgb, rgba(4, 7, 13, 0.55) var(--dk), rgb(245 247 250 / 0.65)), color-mix(in srgb, #04070d var(--dk), rgb(245 247 250 / 1)) 70%);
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
  max-width: max(52rem * var(--wide-k, 1), var(--wide-min, 0px));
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
  max-width: max(52rem * var(--wide-k, 1), var(--wide-min, 0px));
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
  border-radius: 1.4rem;
  border: 1px solid var(--line);
  background: color-mix(in srgb, #080c14 var(--dk), #fff);
}

.oprof__head {
  position: relative;
  display: flex;
  align-items: flex-end;
  gap: 1.25rem;
  margin-top: -4.1rem;
  padding: 0 1.5rem 1.5rem;
}

.oprof__av {
  width: 8.25rem;
  height: 8.25rem;
  border-radius: 999px;
  object-fit: cover;
  border: 4px solid #080c14;
  --ring: #64748b;
  box-shadow: 0 0 0 2px var(--ring), 0 12px 30px rgb(0 0 0 / calc(0.5 * var(--sh)));
  flex-shrink: 0;
}
.oprof__av[data-live="online"] {
  --ring: var(--accent);
}
.oprof__av[data-live="playing"] {
  --ring: #ef4444;
  animation: oprof-live 1.6s ease-in-out infinite;
}
@keyframes oprof-live {
  0%, 100% { box-shadow: 0 0 0 3px #ef4444, 0 0 1.4rem rgb(239 68 68 / 0.6); }
  50% { box-shadow: 0 0 0 3px rgb(239 68 68 / 0.2), 0 0 1.4rem transparent; }
}
@media (prefers-reduced-motion: reduce) {
  .oprof__av[data-live="playing"] { animation: none; }
}
.oprof__now {
  color: color-mix(in oklab, #ff8a8a var(--ck), #a92a35);
  font-weight: 700;
}

/* Profil başındaki "… oynuyor" çipi: içeriği kadar, oyun görseliyle */
.oprof__playing {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  max-width: 100%;
  margin: 0.35rem 0 0.15rem;
  padding: 0.25rem 0.75rem 0.25rem 0.25rem;
  border-radius: 99px;
  border: 1px solid color-mix(in srgb, #f43f5e 45%, transparent);
  background: linear-gradient(90deg, rgb(244 63 94 / 0.16), rgb(244 63 94 / 0.04));
  color: color-mix(in oklab, #ff8a8a var(--ck), #a92a35);
  font-size: 0.85rem;
  font-weight: 750;
}
.oprof__playing img {
  flex: none;
  width: 3.4rem;
  height: 1.6rem;
  border-radius: 99px 0.35rem 0.35rem 99px;
  object-fit: cover;
}
.oprof__playing > .v-icon {
  flex: none;
  margin-left: 0.4rem;
}
.oprof__playing-dot {
  flex: none;
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: #f43f5e;
  animation: oprof-live 1.8s ease-out infinite;
}
@keyframes oprof-live {
  0% { box-shadow: 0 0 0 0 rgb(244 63 94 / 0.55); }
  100% { box-shadow: 0 0 0 6px rgb(244 63 94 / 0); }
}
@media (prefers-reduced-motion: reduce) {
  .oprof__playing-dot { animation: none; }
}
.oprof__playing-txt {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oprof__av--fb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, #0f2a24 var(--dk), #fff);
  color: var(--accent);
  font-size: 2.6rem;
  font-weight: 850;
}

.oprof__who {
  flex: 1;
  min-width: 0;
}

/* Ad koyu kapağın üstünde durur: iki temada da beyaz */
.oprof__who h1 {
  margin: 0;
  color: #fff;
  font-size: 2rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.15;
  text-shadow: 0 2px 12px rgb(0 0 0 / 0.7);
}

.oprof__who p {
  margin: 1.05rem 0 0;
  color: color-mix(in oklab, #b6c0cf var(--tk), #0b1220);
  font-size: 0.9rem;
}

.oprof__plats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.7rem 0 0;
  padding: 0;
  list-style: none;
}

.oprof__plats li {
  display: grid;
  place-items: center;
  width: 2.1rem;
  height: 2.1rem;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 0.65rem;
  background: color-mix(in srgb, rgba(8, 12, 20, 0.7) var(--dk), rgb(255 255 255 / 0.7));
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
}
.oprof__plats li[data-p="steam"] { color: color-mix(in oklab, #8fd0f8 var(--ck), #116891); }
.oprof__plats li[data-p="psn"] { color: color-mix(in oklab, #74b6ff var(--ck), #0561af); }
.oprof__plats li[data-p="xbox"] { color: color-mix(in oklab, #7fdc70 var(--ck), #197502); }
.oprof__plats li[data-p="nintendo"] { color: color-mix(in oklab, #ff8585 var(--ck), #ac2533); }
.oprof__plats li[data-p="youtube"] { color: color-mix(in oklab, #ff6b6b var(--ck), #ac252f); }

.oprof__rank {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.9rem 1.5rem;
  padding: 0.9rem 1.5rem;
  border-top: 1px solid var(--line);
}
.oprof__rank-lv { display: grid; gap: 0.35rem; width: 8.25rem; }
.oprof__rank-lv strong { color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt)); font-size: 1rem; font-weight: 800; }
.oprof__rank-lv i { overflow: hidden; height: 6px; border-radius: 99px; background: rgba(148, 163, 184, 0.22); }
.oprof__rank-lv u { display: block; height: 100%; border-radius: inherit; background: var(--accent); }
.oprof__rank-set { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
.oprof__rank-set button { display: grid; border-radius: 0.6rem; transition: transform 0.15s ease; }
.oprof__rank-set button:hover { transform: translateY(-2px); }
.oprof__rank-set > span { margin-left: 0.2rem; color: color-mix(in oklab, #b6c0cf var(--tk), #0b1220); font-size: 0.9rem; font-weight: 700; }
.oprof__rank .oprof__btn { margin-left: auto; }
.oprof__shelf-all {
  display: grid;
  align-content: center;
  justify-items: center;
  width: 54px;
  height: 54px;
  clip-path: polygon(50% 0, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%);
  background: linear-gradient(160deg, #6ff7b6, #16a36c);
  color: #03150d;
  line-height: 1.1;
}
.oprof__shelf-all b { font-size: 0.7rem; font-weight: 800; }
.oprof__shelf-all small { font-size: 0.7rem; font-weight: 700; }
@media (max-width: 680px) {
  .oprof__rank { flex-direction: column; align-items: stretch; padding: 1rem; }
  .oprof__rank-lv { width: 100%; }
  .oprof__rank-set { justify-content: center; }
  .oprof__rank .oprof__btn { justify-content: center; margin: 0; }
}

.oprof__platlist {
  position: relative;
  display: grid;
  gap: 0.75rem;
}
.oprof__platlist--on {
  user-select: none;
}
.oprof__platrow {
  position: relative;
  min-width: 0;
}
.oprof__platrow--sort {
  --plb-pad: 2.3rem;
}
.oprof__platlist--on .oprof__platrow {
  transition: transform 0.2s ease;
}
.oprof__platlist--on .oprof__platrow--drag {
  z-index: 2;
  border-radius: 1.1rem;
  box-shadow: 0 16px 40px rgb(0 0 0 / calc(0.6 * var(--sh)));
  transition: none;
}
.oprof__grip {
  position: absolute;
  z-index: 1;
  top: 0;
  left: 0;
  display: grid;
  place-items: center;
  width: 2.3rem;
  height: 7.25rem;
  border-radius: 1.1rem 0 0 1.1rem;
  color: rgb(var(--ink) / calc(0.6 + var(--ia)));
  cursor: grab;
  touch-action: none;
}
.oprof__grip:hover,
.oprof__platrow--drag .oprof__grip {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.oprof__platrow--drag .oprof__grip {
  cursor: grabbing;
}
.oprof__grip:focus-visible {
  outline: 2px solid #fff;
  outline-offset: -3px;
}
@media (max-width: 680px) {
  .oprof__grip {
    height: 4.75rem;
  }
}

@media (max-width: 680px) {
  .oprof__head {
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
    margin-top: -4rem;
    padding: 0 1rem 1.25rem;
    text-align: center;
  }
  .oprof__av {
    width: 7rem;
    height: 7rem;
  }
  .oprof__who {
    width: 100%;
  }
  /* Mobilde ad kapağın altında */
  .oprof__who h1 {
    color: color-mix(in oklab, #fff var(--tn), #0f172a);
    font-size: 1.6rem;
    text-shadow: 0 2px 12px rgb(0 0 0 / calc(0.7 * var(--sh)));
  }
  .oprof__who p {
    margin-top: 0.2rem;
  }
  .oprof__plats {
    justify-content: center;
  }
  .oprof__skel--name,
  .oprof__skel--user {
    margin-inline: auto;
  }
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
  background: rgb(var(--ink) / 0.03);
  font-size: 0.78rem;
  font-weight: 750;
  color: var(--ink);
}

.oprof__act-chip--psn {
  border-color: rgba(0, 112, 209, 0.4);
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.oprof__act-chip--xbox {
  border-color: rgba(16, 124, 16, 0.45);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.oprof__xb-bar {
  margin-top: 0.35rem;
  height: 0.28rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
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
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}

.oprof__now {
  display: flex;
  gap: 0.75rem;
  align-items: stretch;
  padding: 0.65rem;
  border-radius: 0.9rem;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.08) var(--gk), rgb(37 99 235 / 0.08));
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
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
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
  background: rgb(var(--ink) / 0.03);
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
  color: color-mix(in oklab, rgba(102, 192, 244, 0.55) var(--tk), rgb(11 18 32 / 0.75));
  background:
    radial-gradient(circle at 30% 20%, rgba(102, 192, 244, 0.22), transparent 60%),
    linear-gradient(135deg, color-mix(in srgb, #0f1a2b var(--dk), #fff), color-mix(in srgb, #0a0f18 var(--dk), #fff));
  border: 1px solid rgb(var(--ink) / 0.08);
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
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(4, 7, 13, 0.65) var(--dk), rgb(255 255 255 / 0.65));
}

.oprof__score strong {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 1.05rem;
  font-weight: 900;
}

.oprof__score span {
  white-space: nowrap;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  font-size: 0.75rem;
  font-weight: 800;
}

.oprof__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 1rem 1.5rem;
  border-top: 1px solid var(--line);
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
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.oprof__ach-progress[data-plat="psn"] .oprof__ach-progress-bar > i {
  background: linear-gradient(90deg, #003087, #5eb3ff);
}

.oprof__ach-progress[data-plat="xbox"] {
  border-color: color-mix(in srgb, #34d399 38%, var(--line));
  background: color-mix(in srgb, #107c10 10%, transparent);
}

.oprof__ach-progress[data-plat="xbox"] .oprof__ach-progress-label {
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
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
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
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
  background: linear-gradient(90deg, color-mix(in srgb, #1b2838 var(--dk), #fff), #66c0f4);
}

.oprof__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid var(--line);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.75) var(--dk), rgb(255 255 255 / 0.75));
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
  color: color-mix(in oklab, #6ee7b7 var(--ck), #0d7252);
}

.oprof__btn--danger {
  border-color: rgba(252, 165, 165, 0.4);
  background: rgba(252, 165, 165, 0.08);
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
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
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  font-size: 0.84rem;
  font-weight: 750;
}

.oprof__section-lead {
  margin: -0.35rem 0 0.85rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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

/* Kendi profilinde Steam gizliyse: yumuşak gri bilgi kutusu */
.oprof__privacy-box {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.85rem 0.95rem;
  border-radius: 0.85rem;
  background: rgba(148, 163, 184, 0.08);
  border: 1px solid rgba(148, 163, 184, 0.18);
}
.oprof__privacy-ic {
  flex: 0 0 auto;
  margin-top: 0.1rem;
  color: #94a3b8;
}
.oprof__privacy-body {
  flex: 1 1 auto;
  min-width: 0;
}
.oprof__privacy-body strong {
  display: block;
  font-size: 0.92rem;
  font-weight: 800;
}
.oprof__privacy-body p {
  margin: 0.25rem 0 0.6rem;
  font-size: 0.82rem;
  line-height: 1.45;
  color: rgba(226, 232, 240, 0.72);
}
.oprof__privacy-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem 0.9rem;
}
.oprof__privacy-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.42rem 0.8rem;
  border-radius: 0.6rem;
  font-size: 0.82rem;
  font-weight: 750;
  color: #fff;
  background: linear-gradient(135deg, #1b2838, #2a475e);
  border: 1px solid rgba(102, 192, 244, 0.35);
  text-decoration: none;
  transition: filter 0.15s ease;
}
.oprof__privacy-btn:hover {
  filter: brightness(1.12);
}
.oprof__privacy-link {
  font-size: 0.8rem;
  font-weight: 700;
  color: #66c0f4;
  text-decoration: none;
}
.oprof__privacy-link:hover {
  text-decoration: underline;
}
.oprof__privacy-x {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 0.5rem;
  color: rgba(226, 232, 240, 0.55);
  background: transparent;
  border: 0;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.oprof__privacy-x:hover {
  color: #fff;
  background: rgba(148, 163, 184, 0.14);
}
@media (max-width: 560px) {
  .oprof__privacy-btn {
    flex: 1 1 auto;
    justify-content: center;
  }
}

.oprof__ach--skel {
  pointer-events: none;
}
.oprof__skel {
  display: block;
  border-radius: 0.5rem;
  background: linear-gradient(
    90deg,
    rgba(148, 163, 184, 0.12) 0%,
    rgba(148, 163, 184, 0.28) 50%,
    rgba(148, 163, 184, 0.12) 100%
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
.oprof__skel.oprof__av { border-radius: 999px; }
.oprof__ach--skel .oprof__ach-body { flex: 1; }
.oprof__skel--name { width: 11rem; max-width: 70%; height: 1.3rem; }
.oprof__skel--user { width: 6.5rem; height: 0.8rem; margin-top: 0.5rem; }
.oprof__skel--chip { width: 2.1rem; height: 2.1rem; border-radius: 0.65rem; }
.oprof__skel--plat { height: 7.25rem; border-radius: 1.1rem; }
.oprof__skel--h { width: 9rem; height: 1rem; margin-bottom: 0.9rem; }
.oprof__skel--medal { width: 54px; height: 54px; clip-path: polygon(50% 0, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%); }
.oprof__skel--game { width: 100%; aspect-ratio: 2 / 3; border-radius: 0.7rem; }
.oprof__skel--wide { flex: none; width: 9.5rem; max-width: 42%; aspect-ratio: 460 / 215; border-radius: 0.55rem; }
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
  background: color-mix(in srgb, rgba(8, 12, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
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
    color-mix(in srgb, rgba(8, 12, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
}

.oprof__ach[data-kind="steam"] {
  border-color: rgba(102, 192, 244, 0.35);
  background:
    radial-gradient(120% 80% at 0% 0%, rgba(102, 192, 244, 0.12), transparent 55%),
    color-mix(in srgb, rgba(8, 12, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
}

.oprof__ach-cover {
  position: relative;
  z-index: 1;
  width: 3.5rem;
  height: 3.5rem;
  object-fit: cover;
  border-radius: 0.55rem;
  border: 1px solid rgb(var(--ink) / 0.1);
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
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.3) var(--gk), rgb(37 99 235 / 0.3));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.1) var(--gk), rgb(37 99 235 / 0.1));
}

.oprof__ach[data-kind="psn"] .oprof__ach-tag {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
}

.oprof__ach[data-kind="steam"] .oprof__ach-tag {
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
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

.oprof__game .oprof__hours {
  position: absolute;
  top: 0.45rem;
  left: 0.45rem;
  display: inline-flex;
  align-items: center;
  gap: 0.12rem;
  padding: 0.16rem 0.45rem 0.16rem 0.28rem;
  border-radius: 999px;
  background: linear-gradient(135deg, #7dffc0, #22d38a);
  box-shadow: 0 0 14px color-mix(in srgb, rgba(52, 211, 153, 0.7) var(--gk), rgb(37 99 235 / 0.7)), 0 2px 8px rgb(0 0 0 / calc(0.5 * var(--sh)));
  color: #03150d;
  font-size: 0.7rem;
  font-style: normal;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.oprof__game .oprof__hours--done {
  background: #cbd5e1;
  box-shadow: 0 2px 8px rgb(0 0 0 / calc(0.5 * var(--sh)));
  color: #0f172a;
}

.oprof__game {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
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
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(8, 12, 20, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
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
  background: linear-gradient(135deg, color-mix(in srgb, rgb(52 211 153 / 0.2) var(--gk), rgb(37 99 235 / 0.2)), rgb(167 139 250 / 0.2));
  border: 1px solid color-mix(in srgb, rgb(110 231 183 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}
.oprof__lv-n {
  margin-left: auto;
  font-size: 0.75rem;
  font-weight: 700;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
.oprof__shelf {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  padding: 0.9rem 1rem;
  border-radius: 1.1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background:
    radial-gradient(80% 120% at 0% 0%, color-mix(in srgb, rgb(52 211 153 / 0.08) var(--gk), rgb(37 99 235 / 0.08)), transparent 60%),
    rgb(var(--ink) / 0.02);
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
.oprof__shelf-item--lock {
  position: relative;
}

.oprof__shelf-lock {
  position: absolute;
  right: 0.1rem;
  bottom: 0.1rem;
  display: grid;
  place-items: center;
  width: 1.2rem;
  height: 1.2rem;
  border: 1px solid rgba(148, 163, 184, 0.45);
  border-radius: 999px;
  background: color-mix(in srgb, #0b111b var(--dk), #fff);
  color: color-mix(in oklab, #b6c0cf var(--tk), #0b1220);
}

.oprof__shelf-item:hover {
  transform: translateY(-3px) scale(1.06);
}

.oprof__yt-go {
  margin-bottom: 0.9rem;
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
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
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
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}
.oprof__yt-top-body strong {
  font-size: clamp(1rem, 2.4vw, 1.3rem);
  font-weight: 900;
  line-height: 1.25;
  text-shadow: 0 2px 10px rgb(0 0 0 / calc(0.6 * var(--sh)));
}
.oprof__yt-top-body small,
.oprof__yt-card small,
.oprof__yt-short small {
  font-size: 0.74rem;
  color: color-mix(in oklab, rgb(203 213 225 / 0.85) var(--tn), rgb(11 18 32 / 1));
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
  background: rgb(var(--ink) / 0.05);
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
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  text-decoration: none;
  scroll-snap-align: start;
  background: rgb(var(--ink) / 0.05);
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
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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
  background: linear-gradient(100deg, rgb(var(--ink) / 0.04) 30%, rgb(var(--ink) / 0.09) 50%, rgb(var(--ink) / 0.04) 70%);
  background-size: 200% 100%;
  animation: oprof-yt-sk 1.3s linear infinite;
}
@keyframes oprof-yt-sk {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}
</style>
