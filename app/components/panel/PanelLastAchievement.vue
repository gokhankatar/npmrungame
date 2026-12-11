<script setup lang="ts">
import { doc, updateDoc } from "firebase/firestore";
import { useAppLocale } from "~/composables/useAppLocale";
import { usePsnAuth } from "~/composables/usePsnAuth";
import { useSteamHub } from "~/composables/useSteamHub";
import { useUserProfile } from "~/composables/useUserProfile";
import { useXboxAuth } from "~/composables/useXboxAuth";
import {
  lastAchievementHref,
  parseLastAchievement,
  type LastAchievement,
} from "~/utils/lastAchievement";
import { steamHeaderCdnUrl } from "~/utils/steamCover";

const { $firestore } = useNuxtApp();
const { tx, locale } = useAppLocale();
const { user } = useUserProfile();
const steamHub = useSteamHub();
const psn = usePsnAuth();
const xbox = useXboxAuth();

const loading = ref(false);
const item = ref<LastAchievement | null>(null);
const errorMsg = ref("");

const visible = computed(
  () =>
    steamHub.steamLinked.value ||
    psn.linked.value ||
    xbox.linked.value
);

function platformLabel(p: LastAchievement["platform"]) {
  if (p === "steam") return "Steam";
  if (p === "psn") return "PlayStation";
  return "Xbox";
}

function platformIcon(p: LastAchievement["platform"]) {
  if (p === "steam") return "mdi-steam";
  if (p === "psn") return "mdi-sony-playstation";
  return "mdi-microsoft-xbox";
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

async function persist(row: LastAchievement) {
  const uid = String(user.value?.uid || "").trim();
  if (!uid || !$firestore) return;
  try {
    await updateDoc(doc($firestore, "registered_users", uid), {
      lastAchievement: row,
    });
  } catch {
    /* profil yazımı opsiyonel */
  }
}

type Candidate = LastAchievement & { ms: number };

async function scanSteam(): Promise<Candidate | null> {
  if (!steamHub.steamLinked.value) return null;
  await steamHub.loadOwnedGames();
  const games = [...steamHub.library.value]
    .filter((g) => (g.playtimeForeverMin || 0) >= 30)
    .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0))
    .slice(0, 10);
  if (!games.length) return null;

  type Hit = {
    appId: number;
    gameName: string;
    apiName: string;
    unlockTime: number;
  };
  let best: Hit | null = null;

  const queue = [...games];
  const concurrency = 4;
  async function worker() {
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
        if (!lu?.unlockTime || !lu.apiName) continue;
        if (!best || lu.unlockTime > best.unlockTime) {
          best = {
            appId: g.appId,
            gameName: res.data?.gameName || g.name,
            apiName: lu.apiName,
            unlockTime: lu.unlockTime,
          };
        }
      } catch {
        /* tek oyun */
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, games.length) }, () =>
      worker()
    )
  );
  if (!best) return null;

  try {
    const detail = await $fetch<{
      success?: boolean;
      data?: {
        gameName?: string | null;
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
        appId: best.appId,
      },
    });
    const ach = (detail?.data?.achievements || []).find(
      (a) => a.apiName === best!.apiName && a.achieved
    );
    const unlockSec = ach?.unlockTime || best.unlockTime;
    return {
      platform: "steam",
      name: ach?.displayName || best.apiName,
      description: ach?.description || null,
      icon: ach?.icon || steamHeaderCdnUrl(best.appId),
      gameName: detail?.data?.gameName || best.gameName,
      gameId: String(best.appId),
      unlockedAt: new Date(unlockSec * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
      ms: unlockSec * 1000,
    };
  } catch {
    return {
      platform: "steam",
      name: best.apiName,
      description: null,
      icon: steamHeaderCdnUrl(best.appId),
      gameName: best.gameName,
      gameId: String(best.appId),
      unlockedAt: new Date(best.unlockTime * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
      ms: best.unlockTime * 1000,
    };
  }
}

async function scanXbox(): Promise<Candidate | null> {
  if (!xbox.linked.value) return null;
  const body = xbox.authBody();
  if (!body.accessToken) return null;
  try {
    const titlesRes = await $fetch<{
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
      body: { ...body, maxItems: 40 },
    });
    await xbox.persistRefreshed(titlesRes.refreshed || null);
    const titles = [...(titlesRes.titles || [])]
      .filter((t) => t.titleId && t.lastPlayed)
      .sort(
        (a, b) =>
          Date.parse(String(b.lastPlayed)) - Date.parse(String(a.lastPlayed))
      )
      .slice(0, 8);
    if (!titles.length) return null;

    let best: Candidate | null = null;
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
          for (const a of res.achievements || []) {
            if (!a.unlocked || !a.unlockedAt) continue;
            const ms = Date.parse(a.unlockedAt);
            if (!Number.isFinite(ms)) continue;
            if (best && ms <= best.ms) continue;
            best = {
              platform: "xbox",
              name: String(a.name || "Achievement").trim(),
              description: String(a.description || "").trim() || null,
              icon: a.iconUrl || t.displayImage || null,
              gameName: String(t.name || "Xbox").trim(),
              gameId: String(t.titleId),
              unlockedAt: new Date(ms).toISOString(),
              updatedAt: new Date().toISOString(),
              ms,
            };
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
    return best;
  } catch {
    return null;
  }
}

async function scanPsn(): Promise<Candidate | null> {
  if (!psn.linked.value) return null;
  const body = psn.authBody();
  if (!body.accessToken) return null;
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
    const titles = [...(titlesRes.data?.titles || [])]
      .filter((t) => t.npCommunicationId)
      .sort(
        (a, b) =>
          Date.parse(String(b.lastUpdatedDateTime || 0)) -
          Date.parse(String(a.lastUpdatedDateTime || 0))
      )
      .slice(0, 6);
    if (!titles.length) return null;

    let best: Candidate | null = null;
    for (const t of titles) {
      try {
        const res = await $fetch<{
          success?: boolean;
          data?: {
            trophies?: Array<{
              trophyName?: string | null;
              trophyDetail?: string | null;
              trophyIconUrl?: string | null;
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
        for (const tr of res.data?.trophies || []) {
          if (!tr.earned || !tr.earnedDateTime) continue;
          const ms = Date.parse(tr.earnedDateTime);
          if (!Number.isFinite(ms)) continue;
          if (best && ms <= best.ms) continue;
          best = {
            platform: "psn",
            name: String(tr.trophyName || "Trophy").trim(),
            description: String(tr.trophyDetail || "").trim() || null,
            icon: tr.trophyIconUrl || t.iconUrl || null,
            gameName: String(t.name || "PlayStation").trim(),
            gameId: String(t.npCommunicationId),
            unlockedAt: new Date(ms).toISOString(),
            updatedAt: new Date().toISOString(),
            ms,
          };
        }
      } catch {
        /* tek title */
      }
    }
    return best;
  } catch {
    return null;
  }
}

async function load() {
  if (!visible.value) {
    item.value = parseLastAchievement(user.value?.lastAchievement);
    return;
  }
  loading.value = true;
  errorMsg.value = "";
  try {
    const cached = parseLastAchievement(user.value?.lastAchievement);
    if (cached) item.value = cached;

    const [steam, xbx, psnHit] = await Promise.all([
      scanSteam(),
      scanXbox(),
      scanPsn(),
    ]);
    const best = [steam, xbx, psnHit]
      .filter(Boolean)
      .sort((a, b) => (b!.ms - a!.ms))[0];
    if (best) {
      const { ms: _ms, ...row } = best;
      item.value = row;
      void persist(row);
    } else if (!cached) {
      item.value = null;
    }
  } catch (e: any) {
    errorMsg.value = e?.message || "";
    if (!item.value) {
      item.value = parseLastAchievement(user.value?.lastAchievement);
    }
  } finally {
    loading.value = false;
  }
}

watch(
  () =>
    [
      user.value?.uid,
      steamHub.steamLinked.value,
      psn.linked.value,
      xbox.linked.value,
    ] as const,
  () => {
    void load();
  },
  { immediate: true }
);

const href = computed(() =>
  item.value ? lastAchievementHref(item.value) : "#"
);
</script>

<template>
  <section
    v-if="visible"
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
