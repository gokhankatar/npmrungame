<script setup lang="ts">
import { sharedFetch } from "~/utils/sharedFetch";
import { doc, updateDoc } from "firebase/firestore";
import { useAppLocale } from "~/composables/useAppLocale";
import { usePlatformImport } from "~/composables/usePlatformImport";
import { usePsnAuth } from "~/composables/usePsnAuth";
import { useSteamHub } from "~/composables/useSteamHub";
import { useUserProfile } from "~/composables/useUserProfile";
import { useXboxAuth } from "~/composables/useXboxAuth";
import {
  isAchievementFresh,
  lastAchievementHref,
  parseLastAchievement,
  parseRecentAchievements,
  RECENT_ACH_SCAN_WINDOW_MS,
  RECENT_ACH_STORE_MAX,
  trophyTypeColor,
  type LastAchievement,
  type PsnTrophyType,
} from "~/utils/lastAchievement";
import { steamHeaderCdnUrl } from "~/utils/steamCover";

const emit = defineEmits<{
  synced: [count: number];
}>();

const { $firestore } = useNuxtApp();
const { tx, locale } = useAppLocale();
const { user } = useUserProfile();
const steamHub = useSteamHub();
const psn = usePsnAuth();
const xbox = useXboxAuth();
const epicImp = usePlatformImport("epic");

const loading = ref(false);
const item = ref<LastAchievement | null>(null);
const errorMsg = ref("");
const props = withDefaults(
  defineProps<{
    /** true: UI gösterme, sadece tarama + persist (Keşfet akış doldurma) */
    syncOnly?: boolean;
  }>(),
  { syncOnly: false }
);

const epicLinked = computed(
  () =>
    !!epicImp.connection.value ||
    epicImp.games.value.length > 0
);

const visible = computed(
  () =>
    steamHub.steamLinked.value ||
    psn.linked.value ||
    xbox.linked.value ||
    epicLinked.value
);

function platformLabel(p: LastAchievement["platform"]) {
  if (p === "steam") return "Steam";
  if (p === "psn") return "PlayStation";
  if (p === "epic") return "Epic";
  return "Xbox";
}

function platformIcon(p: LastAchievement["platform"]) {
  if (p === "steam") return "mdi-steam";
  if (p === "psn") return "mdi-sony-playstation";
  if (p === "epic") return "mdi-alpha-e-circle";
  return "mdi-microsoft-xbox";
}

function medalLabel(t: PsnTrophyType | null | undefined) {
  if (t === "platinum") return tx("panel.psn.trophyPlatinum");
  if (t === "gold") return tx("panel.psn.trophyGold");
  if (t === "silver") return tx("panel.psn.trophySilver");
  if (t === "bronze") return tx("panel.psn.trophyBronze");
  return "";
}

function formatWhen(iso: string) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleString(
    locale.value === "en" ? "en-GB" : "tr-TR",
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }
  );
}

async function persist(rows: LastAchievement[]) {
  const uid = String(user.value?.uid || "").trim();
  if (!uid || !$firestore || !rows.length) return;
  const recent = rows.slice(0, RECENT_ACH_STORE_MAX);
  try {
    await updateDoc(doc($firestore, "registered_users", uid), {
      lastAchievement: recent[0],
      recentAchievements: recent,
    });
  } catch {
    /* profil yazımı opsiyonel */
  }
}

type Candidate = LastAchievement & { ms: number };

function withinScanWindow(ms: number, now = Date.now()) {
  return isAchievementFresh(ms, now, RECENT_ACH_SCAN_WINDOW_MS);
}

function dedupeCandidates(rows: Candidate[]) {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const r of rows.sort((a, b) => b.ms - a.ms)) {
    const key = `${r.platform}|${r.gameId}|${r.name}|${r.unlockedAt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out.slice(0, RECENT_ACH_STORE_MAX);
}

/** Sadece taze unlock’lar — eski cache (Deadpool Kasım vb.) yazılmaz */
function freshOnly(rows: Candidate[], now = Date.now()) {
  return dedupeCandidates(rows.filter((r) => withinScanWindow(r.ms, now)));
}

async function scanSteam(): Promise<Candidate[]> {
  if (!steamHub.steamLinked.value) return [];
  await steamHub.loadOwnedGames();
  const games = [...steamHub.library.value]
    .filter((g) => (g.playtimeForeverMin || 0) >= 30)
    .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0))
    .slice(0, 10);
  if (!games.length) return [];

  type Hit = {
    appId: number;
    gameName: string;
    unlockTime: number;
  };
  const recentGames: Hit[] = [];
  const queue = [...games];
  const concurrency = 4;
  async function summaryWorker() {
    while (queue.length) {
      const g = queue.shift();
      if (!g) return;
      try {
        const res = await $fetch<{
          success?: boolean;
          data?: {
            gameName?: string | null;
            latestUnlock?: { apiName: string; unlockTime: number } | null;
          } | null;
        }>("/api/steam/player-achievements", {
          query: {
            steamId: steamHub.steamId.value,
            appId: g.appId,
            summary: "1",
          },
        });
        const lu = res?.data?.latestUnlock;
        if (!lu?.unlockTime) continue;
        const ms = lu.unlockTime * 1000;
        if (!withinScanWindow(ms)) continue;
        recentGames.push({
          appId: g.appId,
          gameName: res.data?.gameName || g.name,
          unlockTime: lu.unlockTime,
        });
      } catch {
        /* tek oyun */
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, games.length) }, () =>
      summaryWorker()
    )
  );

  // En az bir aday yoksa en yeni oyunu yine de dene (tek last için)
  const detailTargets = (
    recentGames.length
      ? recentGames
      : games.slice(0, 1).map((g) => ({
          appId: g.appId,
          gameName: g.name,
          unlockTime: 0,
        }))
  )
    .sort((a, b) => b.unlockTime - a.unlockTime)
    .slice(0, 8);

  const out: Candidate[] = [];
  for (const hit of detailTargets) {
    try {
      const detail = await $fetch<{
        success?: boolean;
        data?: {
          gameName?: string | null;
          unlocked?: number;
          total?: number;
          completionPct?: number;
          achievements?: Array<{
            apiName: string;
            achieved: boolean;
            unlockTime: number;
            displayName: string;
            description: string;
            icon: string | null;
          }>;
        } | null;
      }>("/api/steam/player-achievements", {
        query: {
          steamId: steamHub.steamId.value,
          appId: hit.appId,
        },
      });
      const list = detail?.data?.achievements || [];
      const unlocked =
        Number(detail?.data?.unlocked) ||
        list.filter((a) => a.achieved).length ||
        0;
      const total = Number(detail?.data?.total) || list.length || 0;
      const completionPct =
        Number(detail?.data?.completionPct) ||
        (total ? Math.round((unlocked / total) * 100) : 0);
      let rarityMap = new Map<string, number>();
      try {
        const glob = await $fetch<{
          success?: boolean;
          data?: { achievements?: Array<{ name: string; percent: number }> };
        }>("/api/steam/global-achievements", {
          query: { appId: hit.appId },
        });
        for (const r of glob?.data?.achievements || []) {
          if (Number.isFinite(r.percent)) rarityMap.set(r.name, Number(r.percent));
        }
      } catch {
        /* nadirlik opsiyonel */
      }
      const gameName = detail?.data?.gameName || hit.gameName;
      const now = Date.now();
      let anyInWindow = false;
      for (const a of list) {
        if (!a.achieved || !a.unlockTime) continue;
        const ms = a.unlockTime * 1000;
        if (!withinScanWindow(ms, now)) continue;
        anyInWindow = true;
        out.push({
          platform: "steam",
          name: a.displayName || a.apiName,
          description: a.description || null,
          icon: a.icon || steamHeaderCdnUrl(hit.appId),
          gameName,
          gameId: String(hit.appId),
          unlockedAt: new Date(ms).toISOString(),
          updatedAt: new Date().toISOString(),
          unlocked: total ? unlocked : null,
          total: total || null,
          completionPct: total ? completionPct : null,
          gameIcon: steamHeaderCdnUrl(hit.appId),
          rarityPercent: rarityMap.get(a.apiName) ?? null,
          ms,
        });
      }
      // Pencere dışıysa yine en son tek başarıyı ekle (profil empty kalmasın)
      if (!anyInWindow && list.length) {
        const latest = [...list]
          .filter((a) => a.achieved && a.unlockTime)
          .sort((a, b) => b.unlockTime - a.unlockTime)[0];
        if (latest) {
          const ms = latest.unlockTime * 1000;
          out.push({
            platform: "steam",
            name: latest.displayName || latest.apiName,
            description: latest.description || null,
            icon: latest.icon || steamHeaderCdnUrl(hit.appId),
            gameName,
            gameId: String(hit.appId),
            unlockedAt: new Date(ms).toISOString(),
            updatedAt: new Date().toISOString(),
            unlocked: total ? unlocked : null,
            total: total || null,
            completionPct: total ? completionPct : null,
            gameIcon: steamHeaderCdnUrl(hit.appId),
            rarityPercent: rarityMap.get(latest.apiName) ?? null,
            ms,
          });
        }
      }
    } catch {
      /* tek oyun */
    }
  }
  return out;
}

async function scanXbox(): Promise<Candidate[]> {
  if (!xbox.linked.value) return [];
  const body = xbox.authBody();
  if (!body.accessToken) return [];
  try {
    const titlesRes = await sharedFetch<{
      titles?: Array<{
        titleId?: string;
        name?: string;
        lastPlayed?: string | null;
        displayImage?: string | null;
      }>;
      refreshed?: {
        accessToken: string;
        refreshToken: string | null;
        expiresAt: number;
      } | null;
    }>("/api/xbox/titles", {
      method: "POST",
      // 100: panel kartlarıyla aynı istek paylaşılır (aşağıda zaten ilk 14 alınıyor)
      body: { ...body, maxItems: 100 },
    });
    await xbox.persistRefreshed(titlesRes.refreshed || null);
    const titles = [...(titlesRes.titles || [])]
      .filter((t) => t.titleId && t.lastPlayed)
      .sort(
        (a, b) =>
          Date.parse(String(b.lastPlayed)) - Date.parse(String(a.lastPlayed))
      )
      .slice(0, 14);
    if (!titles.length) return [];

    const hits: Candidate[] = [];
    let fallback: Candidate | null = null;
    const queue = [...titles];
    const concurrency = 3;
    async function worker() {
      while (queue.length) {
        const t = queue.shift();
        if (!t?.titleId) continue;
        try {
          const res = await $fetch<{
            achievements?: Array<{
              name?: string;
              description?: string;
              unlocked?: boolean;
              unlockedAt?: string | null;
              iconUrl?: string | null;
              gamerscore?: number;
              rarityPercent?: number | null;
            }>;
            refreshed?: {
              accessToken: string;
              refreshToken: string | null;
              expiresAt: number;
            } | null;
          }>("/api/xbox/achievements", {
            method: "POST",
            body: { ...xbox.authBody(), titleId: t.titleId },
          });
          await xbox.persistRefreshed(res.refreshed || null);
          const list = res.achievements || [];
          const total = list.length;
          const unlocked = list.filter((x) => x.unlocked).length;
          const completionPct = total
            ? Math.round((unlocked / total) * 100)
            : 0;
          const now = Date.now();
          for (const a of list) {
            if (!a.unlocked || !a.unlockedAt) continue;
            const ms = Date.parse(a.unlockedAt);
            if (!Number.isFinite(ms)) continue;
            const gs = Number(a.gamerscore || 0);
            const rarity =
              a.rarityPercent != null && Number.isFinite(Number(a.rarityPercent))
                ? Number(a.rarityPercent)
                : null;
            const row: Candidate = {
              platform: "xbox",
              name: String(a.name || "Achievement").trim(),
              description: String(a.description || "").trim() || null,
              unlocked: total ? unlocked : null,
              total: total || null,
              completionPct: total ? completionPct : null,
              gameIcon: t.displayImage || null,
              icon: a.iconUrl || t.displayImage || null,
              gameName: String(t.name || "Xbox").trim(),
              gameId: String(t.titleId),
              unlockedAt: new Date(ms).toISOString(),
              updatedAt: new Date().toISOString(),
              gamerscore: gs > 0 ? gs : null,
              rarityPercent: rarity,
              ms,
            };
            if (!fallback || ms > fallback.ms) fallback = row;
            if (withinScanWindow(ms, now)) hits.push(row);
          }
        } catch {
          /* tek title */
        }
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(concurrency, titles.length) }, () =>
        worker()
      )
    );
    if (hits.length) return hits;
    if (fallback && withinScanWindow(fallback.ms)) return [fallback];
    return [];
  } catch {
    return [];
  }
}

async function scanPsn(): Promise<Candidate[]> {
  if (!psn.linked.value) return [];
  const body = psn.authBody();
  if (!body.accessToken) return [];
  try {
    const titlesRes = await $fetch<{
      success?: boolean;
      data?: {
        titles?: Array<{
          npCommunicationId?: string;
          npServiceName?: string | null;
          name?: string;
          iconUrl?: string | null;
          lastUpdatedDateTime?: string | null;
          progress?: number;
          definedTrophies?: {
            bronze?: number;
            silver?: number;
            gold?: number;
            platinum?: number;
          };
          earnedTrophies?: {
            bronze?: number;
            silver?: number;
            gold?: number;
            platinum?: number;
          };
        }>;
      } | null;
      refreshedToken?: {
        accessToken: string;
        refreshToken: string | null;
        expiresAt: number;
      } | null;
    }>("/api/psn/titles", {
      method: "POST",
      body: { ...body, limit: 40 },
    });
    if (titlesRes.refreshedToken) {
      await psn.persistRefreshed(titlesRes.refreshedToken);
    }
    const trophySum = (raw?: {
      bronze?: number;
      silver?: number;
      gold?: number;
      platinum?: number;
    } | null) =>
      Number(raw?.bronze || 0) +
      Number(raw?.silver || 0) +
      Number(raw?.gold || 0) +
      Number(raw?.platinum || 0);
    const titles = [...(titlesRes.data?.titles || [])]
      .filter((t) => t.npCommunicationId)
      .sort(
        (a, b) =>
          Date.parse(String(b.lastUpdatedDateTime || 0)) -
          Date.parse(String(a.lastUpdatedDateTime || 0))
      )
      // Daha fazla title: son 3–4 günlük kupalar kaçmasın
      .slice(0, 24);
    if (!titles.length) return [];

    const hits: Candidate[] = [];
    let fallback: Candidate | null = null;
    for (const t of titles) {
      try {
        const res = await $fetch<{
          success?: boolean;
          data?: {
            progressPct?: number;
            trophies?: Array<{
              trophyName?: string | null;
              trophyDetail?: string | null;
              trophyIconUrl?: string | null;
              trophyType?: string | null;
              trophyEarnedRate?: string | null;
              earned?: boolean;
              earnedDateTime?: string | null;
            }>;
          } | null;
          refreshedToken?: {
            accessToken: string;
            refreshToken: string | null;
            expiresAt: number;
          } | null;
        }>("/api/psn/title-trophies", {
          method: "POST",
          body: {
            ...psn.authBody(),
            npCommunicationId: t.npCommunicationId,
            npServiceName: t.npServiceName || undefined,
          },
        });
        if (res.refreshedToken) await psn.persistRefreshed(res.refreshedToken);
        const trophies = res.data?.trophies || [];
        const totalFromList = trophies.length;
        const unlockedFromList = trophies.filter((x) => x.earned).length;
        const defined = trophySum(t.definedTrophies);
        const earned = trophySum(t.earnedTrophies);
        const total = totalFromList || defined || 0;
        const unlocked = totalFromList ? unlockedFromList : earned;
        const completionPct = total
          ? Math.round(
              Number(res.data?.progressPct ?? t.progress ?? (unlocked / total) * 100)
            )
          : 0;
        const now = Date.now();
        for (const tr of trophies) {
          if (!tr.earned || !tr.earnedDateTime) continue;
          const ms = Date.parse(tr.earnedDateTime);
          if (!Number.isFinite(ms)) continue;
          const typ = String(tr.trophyType || "")
            .toLowerCase()
            .trim();
          const rateRaw = Number(String(tr.trophyEarnedRate || "").replace("%", ""));
          const row: Candidate = {
            platform: "psn",
            name: String(tr.trophyName || "Trophy").trim(),
            description: String(tr.trophyDetail || "").trim() || null,
            icon: tr.trophyIconUrl || t.iconUrl || null,
            gameName: String(t.name || "PlayStation").trim(),
            gameId: String(t.npCommunicationId),
            unlockedAt: new Date(ms).toISOString(),
            updatedAt: new Date().toISOString(),
            trophyType:
              typ === "bronze" ||
              typ === "silver" ||
              typ === "gold" ||
              typ === "platinum"
                ? typ
                : null,
            unlocked: total ? unlocked : null,
            total: total || null,
            completionPct: total ? Math.min(100, completionPct) : null,
            gameIcon: t.iconUrl || null,
            rarityPercent: Number.isFinite(rateRaw) ? rateRaw : null,
            ms,
          };
          if (!fallback || ms > fallback.ms) fallback = row;
          if (withinScanWindow(ms, now)) hits.push(row);
        }
      } catch {
        /* tek title */
      }
    }
    // Sadece taze kupalar; fallback aylar öncesiyse boş dön (Deadpool’u recent’e yazma)
    if (hits.length) return hits;
    if (fallback && withinScanWindow(fallback.ms)) return [fallback];
    return [];
  } catch {
    return [];
  }
}

async function scanEpic(): Promise<Candidate[]> {
  try {
    if (!epicImp.games.value.length) {
      await epicImp.load().catch(() => null);
    }
    const hits: Candidate[] = [];
    let fallback: Candidate | null = null;
    const now = Date.now();
    for (const g of epicImp.games.value) {
      const ach = g.achievements;
      if (!ach || ach.state !== "known" || !ach.items?.length) continue;
      const total = Number(ach.total) || ach.items.length;
      const unlocked =
        Number(ach.unlocked) ||
        ach.items.filter((i) => i.unlocked === true).length;
      const completionPct = total
        ? Math.round((unlocked / total) * 100)
        : 0;
      for (const a of ach.items) {
        if (a.unlocked !== true || !a.unlockedAt) continue;
        const ms = Date.parse(a.unlockedAt);
        if (!Number.isFinite(ms)) continue;
        const xp = Number(a.xp);
        const row: Candidate = {
          platform: "epic",
          name: String(a.name || "Achievement").trim(),
          description: String(a.description || "").trim() || null,
          icon: a.iconUrl || g.imageUrl || null,
          gameName: String(g.title || "Epic").trim(),
          // Kalıcı kimlik: sunucu (Connector ingest) ile aynı anahtar → akışta çift kayıt olmaz
          gameId: String(g.externalGameId || g.id || ""),
          unlockedAt: new Date(ms).toISOString(),
          updatedAt: new Date().toISOString(),
          unlocked: total ? unlocked : null,
          total: total || null,
          completionPct: total ? completionPct : null,
          gameIcon: g.imageUrl || null,
          rarityPercent:
            a.rarityPercent != null && Number.isFinite(Number(a.rarityPercent))
              ? Number(a.rarityPercent)
              : null,
          xp: Number.isFinite(xp) && xp > 0 ? Math.round(xp) : null,
          ms,
        };
        if (!fallback || ms > fallback.ms) fallback = row;
        if (withinScanWindow(ms, now)) hits.push(row);
      }
    }
    if (hits.length) return hits;
    if (fallback && withinScanWindow(fallback.ms)) return [fallback];
    return [];
  } catch {
    return [];
  }
}

/**
 * Cron/worker yazar. Panel home’da deep scan (PSN/Xbox titles × N) Chrome’da
 * ERR_NETWORK_CHANGED / Failed to fetch üretiyor — cache varsa ASLA tarama.
 */
const CLIENT_SCAN_COOLDOWN_MS = 6 * 60 * 60_000;
const SCAN_STORAGE_KEY = "pla:lastClientScanAt";

function readLastScanAt(): number {
  if (!import.meta.client) return 0;
  try {
    const n = Number(sessionStorage.getItem(SCAN_STORAGE_KEY) || 0);
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function writeLastScanAt(at = Date.now()) {
  if (!import.meta.client) return;
  try {
    sessionStorage.setItem(SCAN_STORAGE_KEY, String(at));
  } catch {
    /* ignore */
  }
}

let loadGen = 0;
let loadTimer: ReturnType<typeof setTimeout> | null = null;

async function load() {
  if (!visible.value) {
    item.value = parseLastAchievement(user.value?.lastAchievement);
    return;
  }
  const gen = ++loadGen;
  loading.value = true;
  errorMsg.value = "";
  try {
    const now = Date.now();
    const cached = parseLastAchievement(user.value?.lastAchievement);
    if (cached) item.value = cached;

    const cachedRecent = parseRecentAchievements(
      (user.value as Record<string, unknown> | null)?.recentAchievements
    );
    const freshCached = cachedRecent
      .map((c) => {
        const ms = Date.parse(c.unlockedAt);
        return Number.isFinite(ms) && withinScanWindow(ms, now)
          ? { ...c, ms }
          : null;
      })
      .filter(Boolean) as Array<LastAchievement & { ms: number }>;

    // Herhangi bir cache → sadece göster (cron günceller)
    if (!props.syncOnly && (freshCached.length || cached)) {
      const rows = freshOnly(freshCached, now).map(({ ms: _ms, ...row }) => row);
      item.value = rows[0] || cached;
      emit("synced", rows.length || (cached ? 1 : 0));
      return;
    }

    const lastScan = readLastScanAt();
    if (
      !props.syncOnly &&
      lastScan > 0 &&
      now - lastScan < CLIENT_SCAN_COOLDOWN_MS
    ) {
      item.value = cached;
      emit("synced", 0);
      return;
    }

    // Boş cache: sırayla tara (paralel 4 platform = network collapse)
    if (epicLinked.value) {
      await epicImp.load().catch(() => null);
      if (gen !== loadGen) return;
    }
    const steam = await scanSteam();
    if (gen !== loadGen) return;
    const xbx = await scanXbox();
    if (gen !== loadGen) return;
    const psnHit = await scanPsn();
    if (gen !== loadGen) return;
    const epicHit = await scanEpic();
    if (gen !== loadGen) return;

    writeLastScanAt(Date.now());
    const scanned = [...steam, ...xbx, ...psnHit, ...epicHit];
    for (const c of freshCached) scanned.push(c);
    const recent = freshOnly(scanned, now);
    if (recent.length) {
      const rows = recent.map(({ ms: _ms, ...row }) => row);
      item.value = rows[0] || null;
      await persist(rows);
      emit("synced", rows.length);
    } else {
      const uid = String(user.value?.uid || "").trim();
      if (uid && $firestore) {
        await updateDoc(doc($firestore, "registered_users", uid), {
          recentAchievements: [],
          ...(cached ? {} : { lastAchievement: null }),
        }).catch(() => null);
      }
      if (!cached) item.value = null;
      emit("synced", 0);
    }
  } catch (e: any) {
    errorMsg.value = e?.message || "";
    if (!item.value) {
      item.value = parseLastAchievement(user.value?.lastAchievement);
    }
    emit("synced", 0);
  } finally {
    if (gen === loadGen) loading.value = false;
  }
}

function scheduleLoad() {
  if (loadTimer) clearTimeout(loadTimer);
  loadTimer = setTimeout(() => {
    loadTimer = null;
    void load();
  }, 450);
}

watch(
  () =>
    [
      user.value?.uid,
      steamHub.steamLinked.value,
      psn.linked.value,
      xbox.linked.value,
      epicImp.connection.value?.publishedSyncId || "",
    ] as const,
  () => {
    scheduleLoad();
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  if (loadTimer) clearTimeout(loadTimer);
  loadGen += 1;
});

const href = computed(() =>
  item.value ? lastAchievementHref(item.value) : "#"
);
</script>

<template>
  <section
    v-if="visible && !props.syncOnly"
    class="pla"
    :aria-busy="loading"
    :aria-label="tx('panel.home.lastAch.title')"
  >
    <div v-if="loading && !item" class="pla__skel" aria-hidden="true" />
    <NuxtLink
      v-else-if="item"
      :to="href"
      class="pla__card"
      :data-plat="item.platform"
      :data-medal="item.trophyType || undefined"
      :style="
        item.trophyType
          ? { '--pla-medal': trophyTypeColor(item.trophyType) }
          : undefined
      "
    >
      <div class="pla__media">
        <img
          v-if="item.icon"
          :src="item.icon"
          alt=""
          class="pla__icon"
          referrerpolicy="no-referrer"
        />
        <span v-else class="pla__icon pla__icon--fb" aria-hidden="true">
          <v-icon icon="mdi-trophy" size="28" />
        </span>
      </div>
      <div class="pla__body">
        <span class="pla__eyebrow">
          <v-icon :icon="platformIcon(item.platform)" size="14" />
          {{ tx("panel.home.lastAch.title") }}
          · {{ platformLabel(item.platform) }}
          <template v-if="item.trophyType && medalLabel(item.trophyType)">
            ·
            <span
              class="pla__medal"
              :style="{ color: trophyTypeColor(item.trophyType) }"
            >
              {{ medalLabel(item.trophyType) }}
            </span>
          </template>
        </span>
        <h3 class="pla__name">{{ item.name }}</h3>
        <p class="pla__game">{{ item.gameName }}</p>
        <p v-if="item.description" class="pla__desc">{{ item.description }}</p>
        <time class="pla__when" :datetime="item.unlockedAt">
          {{ formatWhen(item.unlockedAt) }}
        </time>
      </div>
      <v-icon
        icon="mdi-chevron-right"
        size="22"
        class="pla__chev"
        aria-hidden="true"
      />
    </NuxtLink>
    <p v-else-if="!loading" class="pla__empty">
      {{ tx("panel.home.lastAch.empty") }}
    </p>
    <p v-if="errorMsg && !item" class="pla__err">{{ errorMsg }}</p>
  </section>
</template>

<style scoped>
.pla {
  margin-top: 1rem;
}

.pla__skel {
  height: 6.5rem;
  border-radius: 1.1rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.08));
  background: linear-gradient(
    110deg,
    var(--panel-card, #0c1220) 25%,
    rgb(255 255 255 / 0.05) 45%,
    var(--panel-card, #0c1220) 65%
  );
  background-size: 200% 100%;
  animation: plaShine 1.35s ease-in-out infinite;
}

@keyframes plaShine {
  to {
    background-position: -80% 0;
  }
}

.pla__card {
  display: grid;
  grid-template-columns: 4.25rem minmax(0, 1fr) auto;
  gap: 0.85rem;
  align-items: center;
  padding: 0.95rem 1rem;
  border-radius: 1.1rem;
  text-decoration: none;
  color: inherit;
  border: 1px solid color-mix(in srgb, #fbbf24 28%, transparent);
  background:
    radial-gradient(
      90% 80% at 0% 0%,
      rgba(251, 191, 36, 0.12),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
  transition:
    border-color 0.15s ease,
    transform 0.15s ease;
}

.pla__card:hover {
  border-color: color-mix(in srgb, #fbbf24 55%, transparent);
  transform: translateY(-1px);
}

.pla__card[data-plat="steam"] {
  border-color: color-mix(in srgb, #66c0f4 30%, transparent);
  background:
    radial-gradient(
      90% 80% at 0% 0%,
      rgba(102, 192, 244, 0.12),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.pla__card[data-plat="psn"] {
  border-color: color-mix(in srgb, #5eb3ff 30%, transparent);
  background:
    radial-gradient(
      90% 80% at 0% 0%,
      rgba(0, 112, 209, 0.14),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.pla__card[data-plat="psn"][data-medal] {
  border-color: color-mix(in srgb, var(--pla-medal, #5eb3ff) 42%, transparent);
  background:
    radial-gradient(
      90% 80% at 0% 0%,
      color-mix(in srgb, var(--pla-medal, #5eb3ff) 18%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.pla__medal {
  font-weight: 900;
}

.pla__card[data-plat="xbox"] {
  border-color: color-mix(in srgb, #34d399 30%, transparent);
  background:
    radial-gradient(
      90% 80% at 0% 0%,
      rgba(16, 185, 129, 0.12),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.pla__card[data-plat="epic"] {
  border-color: color-mix(in srgb, #a78bfa 35%, transparent);
  background:
    radial-gradient(
      90% 80% at 0% 0%,
      rgba(109, 40, 217, 0.16),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.pla__icon {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 0.85rem;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: #0a0f18;
}

.pla__icon--fb {
  display: grid;
  place-items: center;
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.1);
}

.pla__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}

.pla__name {
  margin: 0.25rem 0 0;
  font-size: 1.05rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  line-height: 1.25;
}

.pla__game {
  margin: 0.2rem 0 0;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}

.pla__desc {
  margin: 0.35rem 0 0;
  font-size: 0.78rem;
  line-height: 1.4;
  color: var(--panel-muted, #64748b);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pla__when {
  display: block;
  margin-top: 0.4rem;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--panel-muted, #64748b);
}

.pla__chev {
  color: var(--panel-muted, #64748b);
  opacity: 0.7;
}

.pla__empty {
  margin: 0;
  padding: 1rem;
  border-radius: 1rem;
  border: 1px dashed var(--panel-border, rgb(255 255 255 / 0.12));
  font-size: 0.85rem;
  font-weight: 650;
  color: var(--panel-muted, #94a3b8);
  text-align: center;
}

.pla__err {
  margin: 0.45rem 0 0;
  font-size: 0.75rem;
  color: #f87171;
}
</style>
