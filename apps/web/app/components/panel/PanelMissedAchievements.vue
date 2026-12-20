<script setup lang="ts">
import { sharedFetch } from "~/utils/common/sharedFetch";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { usePsnAuth } from "~/composables/platforms/usePsnAuth";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import { steamHeaderCdnUrl } from "~/utils/platforms/steamCover";

const { tx } = useAppLocale();
const { user } = useUserProfile();
const {
  linked: psnLinked,
  authBody,
  persistRefreshed,
} = usePsnAuth();

const steamId = computed(() => String(user.value?.steamId || "").trim());
const steamLinked = computed(() => /^\d{17}$/.test(steamId.value));

type PlatformKind = "steam" | "psn";
type ModeKind = "live" | "recent" | "library";

type LockedAch = {
  apiName: string;
  displayName: string;
  description: string;
  icon: string | null;
};

type SteamTarget = {
  platform: "steam";
  appId: number;
  name: string;
  mode: ModeKind;
  header: string;
};

type PsnTarget = {
  platform: "psn";
  npCommunicationId: string;
  npServiceName: string | null;
  name: string;
  mode: ModeKind;
  header: string;
};

type TargetGame = SteamTarget | PsnTarget;

const loading = ref(false);
const platform = ref<PlatformKind | null>(null);
const mode = ref<ModeKind | null>(null);
const gameName = ref("");
const steamAppId = ref<number | null>(null);
const psnCommId = ref<string | null>(null);
const psnService = ref<string | null>(null);
const headerUrl = ref("");
const locked = ref<LockedAch[]>([]);
const unlocked = ref(0);
const total = ref(0);

const visible = computed(
  () =>
    (steamLinked.value || psnLinked.value) &&
    (loading.value || locked.value.length > 0)
);

const leadText = computed(() => {
  const g = gameName.value || tt("bu oyun");
  if (platform.value === "psn") {
    if (mode.value === "live") {
      return tx("panel.home.missedAch.leadPsnLive").replace("{game}", g);
    }
    return tx("panel.home.missedAch.leadPsnRecent").replace("{game}", g);
  }
  if (mode.value === "live") {
    return tx("panel.home.missedAch.leadLive").replace("{game}", g);
  }
  if (mode.value === "library") {
    return tx("panel.home.missedAch.leadLibrary").replace("{game}", g);
  }
  return tx("panel.home.missedAch.leadRecent").replace("{game}", g);
});

const progressLabel = computed(() => {
  if (!total.value) return "";
  return tx("panel.home.missedAch.progress")
    .replace("{u}", String(unlocked.value))
    .replace("{t}", String(total.value));
});

const gameLink = computed(() => {
  if (platform.value === "psn" && psnCommId.value) {
    const q = new URLSearchParams();
    if (gameName.value) q.set("name", gameName.value);
    if (psnService.value) q.set("service", psnService.value);
    const qs = q.toString();
    return `/dashboard/platforms/playstation/games/${encodeURIComponent(psnCommId.value)}${qs ? `?${qs}` : ""}`;
  }
  if (steamAppId.value) {
    return `/dashboard/platforms/steam/games/${steamAppId.value}`;
  }
  return platform.value === "psn"
    ? "/dashboard/platforms/playstation"
    : "/dashboard/platforms/steam";
});

const eyebrowLabel = computed(() => {
  if (platform.value === "psn") {
    return mode.value === "live"
      ? tx("panel.home.missedAch.eyebrowPsnLive")
      : tx("panel.home.missedAch.eyebrowPsnRecent");
  }
  if (mode.value === "live") return tx("panel.home.missedAch.eyebrowLive");
  if (mode.value === "library") return tx("panel.home.missedAch.eyebrowLibrary");
  return tx("panel.home.missedAch.eyebrowRecent");
});

function normalizeTitle(raw: string) {
  return String(raw || "")
    .toLocaleLowerCase("tr")
    .replace(/[™®©]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9çğıöşü]+/gi, " ")
    .replace(/\b(the|a|an|edition|remastered|hd|ps4|ps5|playstation)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleScore(query: string, candidate: string) {
  const q = normalizeTitle(query);
  const c = normalizeTitle(candidate);
  if (!q || !c) return 0;
  if (q === c) return 100;
  if (c.includes(q) || q.includes(c)) return 85;
  const qw = q.split(" ").filter(Boolean);
  const cw = new Set(c.split(" ").filter(Boolean));
  if (!qw.length) return 0;
  const hit = qw.filter((w) => cw.has(w) || [...cw].some((x) => x.includes(w) || w.includes(x))).length;
  return Math.round((hit / qw.length) * 70);
}

function pushSteam(
  list: TargetGame[],
  seen: Set<string>,
  row: SteamTarget | null
) {
  if (!row?.appId) return;
  const key = `steam:${row.appId}`;
  if (seen.has(key)) return;
  seen.add(key);
  list.push(row);
}

function pushPsn(
  list: TargetGame[],
  seen: Set<string>,
  row: PsnTarget | null
) {
  if (!row?.npCommunicationId) return;
  const key = `psn:${row.npCommunicationId}`;
  if (seen.has(key)) return;
  seen.add(key);
  list.push(row);
}

async function collectPsnTargets(): Promise<TargetGame[]> {
  if (!psnLinked.value || !authBody().accessToken) return [];

  const out: TargetGame[] = [];
  const seen = new Set<string>();
  const body = authBody();

  type TitleRow = {
    npCommunicationId: string;
    npServiceName?: string | null;
    name: string;
    iconUrl?: string | null;
    lastUpdatedDateTime?: string | null;
    progress?: number;
  };

  let titles: TitleRow[] = [];
  try {
    const res = await $fetch<{
      success?: boolean;
      data?: { titles?: TitleRow[] };
      refreshedToken?: any;
    }>("/api/psn/titles", {
      method: "POST",
      body: { ...body, limit: 120 },
    });
    await persistRefreshed(res.refreshedToken);
    titles = res.data?.titles || [];
  } catch {
    titles = [];
  }

  try {
    const presence = await $fetch<{
      success?: boolean;
      data?: {
        game?: {
          name?: string;
          iconUrl?: string | null;
          npTitleId?: string;
        } | null;
      };
      refreshedToken?: any;
    }>("/api/psn/presence", {
      method: "POST",
      body: { ...body, fresh: 1 },
    });
    await persistRefreshed(presence.refreshedToken);

    const liveName = String(presence?.data?.game?.name || "").trim();
    if (liveName && titles.length) {
      let best: TitleRow | null = null;
      let bestScore = 0;
      for (const t of titles) {
        const s = titleScore(liveName, t.name);
        if (s > bestScore) {
          bestScore = s;
          best = t;
        }
      }
      if (best && bestScore >= 55) {
        pushPsn(out, seen, {
          platform: "psn",
          npCommunicationId: best.npCommunicationId,
          npServiceName: best.npServiceName || null,
          name: best.name || liveName,
          mode: "live",
          header:
            String(presence.data?.game?.iconUrl || "") ||
            String(best.iconUrl || "") ||
            "",
        });
      }
    }
  } catch {
    /* presence optional */
  }

  const sorted = [...titles].sort((a, b) => {
    const ta = Date.parse(String(a.lastUpdatedDateTime || "")) || 0;
    const tb = Date.parse(String(b.lastUpdatedDateTime || "")) || 0;
    if (tb !== ta) return tb - ta;
    return Number(a.progress || 0) - Number(b.progress || 0);
  });

  for (const t of sorted.slice(0, 10)) {
    if (Number(t.progress || 0) >= 100) continue;
    pushPsn(out, seen, {
      platform: "psn",
      npCommunicationId: t.npCommunicationId,
      npServiceName: t.npServiceName || null,
      name: t.name,
      mode: "recent",
      header: String(t.iconUrl || "") || "",
    });
  }

  return out;
}

async function collectSteamTargets(): Promise<TargetGame[]> {
  if (!steamLinked.value) return [];

  const out: TargetGame[] = [];
  const seen = new Set<string>();
  const sid = steamId.value;

  try {
    const summary = await sharedFetch<{
      data?: {
        gameextrainfo?: string;
        gameid?: string;
      } | null;
    }>("/api/steam/player-summary", { query: { steamId: sid } });

    const liveName = String(summary?.data?.gameextrainfo || "").trim();
    const liveId = Number(summary?.data?.gameid || 0);
    if (liveName && liveId > 0) {
      pushSteam(out, seen, {
        platform: "steam",
        appId: liveId,
        name: liveName,
        mode: "live",
        header: steamHeaderCdnUrl(liveId),
      });
    }
  } catch {
    /* continue */
  }

  try {
    const recent = await $fetch<{
      data?: {
        games?: Array<{
          appId: number;
          name: string;
          headerUrl?: string;
        }>;
      } | null;
    }>("/api/steam/recently-played", { query: { steamId: sid } });

    for (const g of recent?.data?.games || []) {
      const id = Number(g.appId || 0);
      if (id <= 0) continue;
      pushSteam(out, seen, {
        platform: "steam",
        appId: id,
        name: String(g.name || `App ${id}`),
        mode: "recent",
        header: String(g.headerUrl || "") || steamHeaderCdnUrl(id),
      });
      if (out.filter((x) => x.platform === "steam").length >= 10) break;
    }
  } catch {
    /* continue */
  }

  if (out.filter((x) => x.platform === "steam").length < 4) {
    try {
      const owned = await sharedFetch<{
        data?: {
          games?: Array<{
            appId: number;
            name: string;
            headerUrl?: string;
            lastPlayed?: number;
            playtimeForeverMin?: number;
          }>;
        } | null;
      }>("/api/steam/owned-games", { query: { steamId: sid } });

      const sorted = [...(owned?.data?.games || [])].sort((a, b) => {
        const lp = (b.lastPlayed || 0) - (a.lastPlayed || 0);
        if (lp !== 0) return lp;
        return (b.playtimeForeverMin || 0) - (a.playtimeForeverMin || 0);
      });

      for (const g of sorted.slice(0, 12)) {
        const id = Number(g.appId || 0);
        if (id <= 0) continue;
        pushSteam(out, seen, {
          platform: "steam",
          appId: id,
          name: String(g.name || `App ${id}`),
          mode: "library",
          header: String(g.headerUrl || "") || steamHeaderCdnUrl(id),
        });
      }
    } catch {
      /* no owned */
    }
  }

  return out;
}

async function fetchSteamLocked(target: SteamTarget): Promise<{
  locked: LockedAch[];
  unlocked: number;
  total: number;
  gameName: string;
} | null> {
  try {
    const ach = await $fetch<{
      success?: boolean;
      data?: {
        gameName?: string | null;
        unlocked?: number;
        total?: number;
        achievements?: Array<{
          apiName: string;
          achieved: boolean;
          displayName: string;
          description: string;
          iconGray?: string | null;
          icon?: string | null;
          hidden?: boolean;
        }>;
      } | null;
    }>("/api/steam/player-achievements", {
      query: { steamId: steamId.value, appId: target.appId },
    });

    if (!ach?.success || !ach.data) return null;

    const rows = ach.data.achievements || [];
    const mapRow = (a: (typeof rows)[number]): LockedAch => ({
      apiName: a.apiName,
      displayName: a.displayName || a.apiName,
      description: a.description || "",
      icon: a.iconGray || a.icon || null,
    });

    const open = rows.filter((a) => !a.achieved);
    const visibleOpen = open.filter((a) => !a.hidden).map(mapRow);
    const pick = (visibleOpen.length ? visibleOpen : open.map(mapRow)).slice(
      0,
      6
    );
    if (!pick.length) return null;

    return {
      locked: pick,
      unlocked: Number(ach.data.unlocked || 0),
      total: Number(ach.data.total || 0),
      gameName: String(ach.data.gameName || target.name),
    };
  } catch {
    return null;
  }
}

async function fetchPsnLocked(target: PsnTarget): Promise<{
  locked: LockedAch[];
  unlocked: number;
  total: number;
  gameName: string;
} | null> {
  try {
    const res = await $fetch<{
      success?: boolean;
      data?: {
        trophies?: Array<{
          trophyId: number;
          trophyName: string | null;
          trophyDetail: string | null;
          trophyIconUrl: string | null;
          trophyHidden: boolean;
          earned: boolean;
        }>;
        progressPct?: number;
      };
      refreshedToken?: any;
    }>("/api/psn/title-trophies", {
      method: "POST",
      body: {
        ...authBody(),
        npCommunicationId: target.npCommunicationId,
        npServiceName: target.npServiceName,
      },
    });
    await persistRefreshed(res.refreshedToken);

    const rows = res.data?.trophies || [];
    if (!rows.length) return null;

    const mapRow = (t: (typeof rows)[number]): LockedAch => ({
      apiName: `psn-${t.trophyId}`,
      displayName: t.trophyName || `Trophy ${t.trophyId}`,
      description: t.trophyDetail || "",
      icon: t.trophyIconUrl || null,
    });

    const open = rows.filter((t) => !t.earned);
    const visibleOpen = open.filter((t) => !t.trophyHidden).map(mapRow);
    const pick = (visibleOpen.length ? visibleOpen : open.map(mapRow)).slice(
      0,
      6
    );
    if (!pick.length) return null;

    const unlockedCount = rows.filter((t) => t.earned).length;
    return {
      locked: pick,
      unlocked: unlockedCount,
      total: rows.length,
      gameName: target.name,
    };
  } catch {
    return null;
  }
}

async function applyHit(target: TargetGame, hit: {
  locked: LockedAch[];
  unlocked: number;
  total: number;
  gameName: string;
}) {
  platform.value = target.platform;
  mode.value = target.mode;
  gameName.value = hit.gameName;
  headerUrl.value = target.header;
  unlocked.value = hit.unlocked;
  total.value = hit.total;
  locked.value = hit.locked;

  if (target.platform === "steam") {
    steamAppId.value = target.appId;
    psnCommId.value = null;
    psnService.value = null;
  } else {
    steamAppId.value = null;
    psnCommId.value = target.npCommunicationId;
    psnService.value = target.npServiceName;
  }
}

async function load() {
  if (!steamLinked.value && !psnLinked.value) {
    platform.value = null;
    mode.value = null;
    locked.value = [];
    return;
  }

  loading.value = true;
  try {
    // Canlı platform önce: PSN presence → Steam live → geri kalan
    const [psnTargets, steamTargets] = await Promise.all([
      collectPsnTargets(),
      collectSteamTargets(),
    ]);

    const ordered: TargetGame[] = [];
    const psnLive = psnTargets.filter((t) => t.mode === "live");
    const steamLive = steamTargets.filter((t) => t.mode === "live");
    ordered.push(...psnLive, ...steamLive);

    for (const t of [...psnTargets, ...steamTargets]) {
      if (t.mode === "live") continue;
      ordered.push(t);
    }

    for (const target of ordered) {
      const hit =
        target.platform === "psn"
          ? await fetchPsnLocked(target)
          : await fetchSteamLocked(target);
      if (!hit) continue;
      await applyHit(target, hit);
      return;
    }

    platform.value = null;
    mode.value = null;
    locked.value = [];
  } finally {
    loading.value = false;
  }
}

function youtubeGuideUrl(achName: string) {
  // Rehber videoları İngilizce aramada daha net çıkıyor
  const game = gameName.value || "";
  const kind = platform.value === "psn" ? "trophy guide" : "achievement guide";
  const q = [game, achName, "how to unlock", kind].filter(Boolean).join(" ");
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

/** Panel home’daki platform kartlarından sonra gelsin — paralel fırtına olmasın */
let missedTimer: ReturnType<typeof setTimeout> | null = null;
watch(
  [steamId, psnLinked],
  () => {
    if (missedTimer) clearTimeout(missedTimer);
    missedTimer = setTimeout(() => {
      missedTimer = null;
      void load();
    }, 900);
  },
  { immediate: true }
);
onBeforeUnmount(() => {
  if (missedTimer) clearTimeout(missedTimer);
});
</script>

<template>
  <section
    v-if="visible"
    class="missed"
    :class="{ 'missed--psn': platform === 'psn' }"
    aria-labelledby="missed-ach-title"
  >
    <div
      v-if="headerUrl"
      class="missed__banner"
      :style="{ backgroundImage: `url(${headerUrl})` }"
      aria-hidden="true"
    />

    <div class="missed__head">
      <div class="missed__titles">
        <p class="missed__eyebrow">
          <v-icon
            :icon="
              mode === 'live'
                ? 'mdi-circle'
                : platform === 'psn'
                  ? 'mdi-sony-playstation'
                  : 'mdi-trophy-outline'
            "
            size="12"
            :class="{ 'missed__live-ico': mode === 'live' }"
          />
          {{ eyebrowLabel }}
        </p>
        <h2 id="missed-ach-title" class="missed__title">
          {{
            loading && !locked.length
              ? tx("panel.home.missedAch.loading")
              : leadText
          }}
        </h2>
        <p v-if="progressLabel && !loading" class="missed__progress">
          {{ progressLabel }}
        </p>
      </div>
      <NuxtLink
        v-if="steamAppId || psnCommId"
        :to="gameLink"
        class="missed__cta"
      >
        {{ tx("panel.home.missedAch.cta") }}
        <v-icon icon="mdi-chevron-right" size="18" />
      </NuxtLink>
    </div>

    <div v-if="loading && !locked.length" class="missed__loading">
      <v-progress-circular
        indeterminate
        size="22"
        width="2"
        :color="platform === 'psn' ? 'primary' : 'success'"
      />
      <span>{{ tx("panel.home.missedAch.loading") }}</span>
    </div>

    <ul v-else-if="locked.length" class="missed__list">
      <li v-for="a in locked" :key="a.apiName" class="missed__item">
        <img
          v-if="a.icon"
          :src="a.icon"
          alt=""
          class="missed__icon"
          loading="lazy"
          referrerpolicy="no-referrer"
        />
        <span v-else class="missed__icon missed__icon--fb" aria-hidden="true">
          <v-icon icon="mdi-trophy-outline" size="18" />
        </span>
        <div class="missed__meta">
          <strong>{{ a.displayName }}</strong>
          <p v-if="a.description">{{ a.description }}</p>
          <a
            class="missed__yt"
            :href="youtubeGuideUrl(a.displayName)"
            target="_blank"
            rel="noopener noreferrer"
            :title="tx('panel.home.missedAch.ytTitle')"
          >
            <v-icon icon="mdi-youtube" size="15" />
            {{ tx("panel.home.missedAch.ytCta") }}
          </a>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.missed {
  position: relative;
  overflow: hidden;
  margin: 1.15rem 0;
  padding: 1.1rem 1.15rem 1.05rem;
  border-radius: 1.15rem;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 28%, transparent);
  background:
    radial-gradient(
      110% 80% at 0% 0%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.missed--psn {
  border-color: color-mix(in srgb, #0070d1 40%, transparent);
  background:
    radial-gradient(
      110% 80% at 0% 0%,
      color-mix(in srgb, #0070d1 14%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.missed--psn .missed__progress {
  color: color-mix(in oklab, #5eb3ff var(--ck), #0664a5);
}

.missed--psn .missed__cta:hover {
  color: color-mix(in oklab, #5eb3ff var(--ck), #0664a5);
  border-color: color-mix(in srgb, #0070d1 45%, transparent);
}

.missed__banner {
  position: absolute;
  inset: 0 0 auto 0;
  height: 5.5rem;
  background-size: cover;
  background-position: center;
  opacity: 0.22;
  mask-image: linear-gradient(180deg, #000 15%, transparent);
  pointer-events: none;
}

.missed__head {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.85rem;
}

.missed__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0.3rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}

.missed__live-ico {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}

.missed--psn .missed__live-ico {
  color: color-mix(in oklab, #5eb3ff var(--ck), #0664a5);
}

.missed__title {
  margin: 0;
  max-width: 36rem;
  font-size: 0.98rem;
  font-weight: 850;
  line-height: 1.4;
  color: var(--panel-text, #e8eef7);
}

.missed__progress {
  margin: 0.35rem 0 0;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--panel-accent, #69f0ae);
}

.missed__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  min-height: 2.1rem;
  padding: 0.35rem 0.7rem;
  border-radius: 0.7rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  background: var(--panel-soft, rgb(0 0 0 / 0.22));
  color: var(--panel-muted, #94a3b8);
  font-size: 0.78rem;
  font-weight: 750;
  text-decoration: none;
}

.missed__cta:hover {
  color: var(--panel-accent, #69f0ae);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
}

.missed__loading {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-height: 3rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.84rem;
  font-weight: 650;
}

.missed__list {
  position: relative;
  z-index: 1;
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.5rem;
}

@media (min-width: 720px) {
  .missed__list {
    grid-template-columns: 1fr 1fr;
  }
}

.missed__item {
  display: flex;
  gap: 0.7rem;
  align-items: flex-start;
  min-width: 0;
  padding: 0.65rem 0.7rem;
  border-radius: 0.85rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.08));
  background: rgb(var(--shade) / calc(0.22 * var(--sh)));
}

.missed__icon {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.45rem;
  object-fit: contain;
  background: #000;
  flex-shrink: 0;
  opacity: 0.9;
  filter: grayscale(0.25);
}

.missed__icon--fb {
  display: grid;
  place-items: center;
  background: rgb(var(--ink) / 0.06);
  color: var(--panel-muted, #94a3b8);
}

.missed__meta {
  min-width: 0;
}

.missed__meta strong {
  display: block;
  font-size: 0.84rem;
  font-weight: 800;
  color: var(--panel-text, #e8eef7);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.missed__meta p {
  margin: 0.2rem 0 0;
  font-size: 0.74rem;
  line-height: 1.4;
  color: var(--panel-muted, #94a3b8);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.missed__yt {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  margin-top: 0.45rem;
  padding: 0.22rem 0.5rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #ff0033 35%, transparent);
  background: color-mix(in srgb, #ff0033 10%, transparent);
  color: color-mix(in oklab, #ff8a9b var(--ck), #a82848);
  font-size: 0.7rem;
  font-weight: 750;
  text-decoration: none;
  line-height: 1.2;
}

.missed__yt:hover {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  border-color: color-mix(in srgb, #ff0033 55%, transparent);
  background: color-mix(in srgb, #ff0033 18%, transparent);
}
</style>
