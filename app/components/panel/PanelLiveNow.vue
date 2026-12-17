<script setup lang="ts">
/**
 * Panel Özet: "Şu an canlıda" — Keşfet'in önbellekli sunucu verisinden (liveNow).
 * Firestore'a ek okuma yapmaz; arkadaşlar öne alınır. 2 dk'da bir tazelenir.
 */
import { sharedFetch } from "~/utils/sharedFetch";
import { useAppLocale } from "~/composables/useAppLocale";
import { useUserProfile } from "~/composables/useUserProfile";
import { useFriendInbox } from "~/composables/useFriendInbox";

type LivePlayer = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  playingNow: string | null;
  playingAppId: string | null;
  playingPlatform: "steam" | "psn" | "xbox" | null;
  playingIcon: string | null;
};

const { tx } = useAppLocale();
const { user } = useUserProfile();
const { friends } = useFriendInbox();

const loading = ref(true);
const live = ref<LivePlayer[]>([]);
let timer: ReturnType<typeof setInterval> | null = null;

async function load(force = false) {
  try {
    const res = await sharedFetch<{ liveNow?: LivePlayer[] }>(
      "/api/discover/home",
      {},
      { ttlMs: 60_000, force }
    );
    live.value = (res?.liveNow || []).filter((p) => !!p.playingNow);
    void fillImages();
  } catch {
    /* sessiz: bölüm boş kalır */
  } finally {
    loading.value = false;
  }
}

const friendSet = computed(
  () => new Set(friends.value.map((f) => f.otherUid))
);
const meUid = computed(() => String(user.value?.uid || ""));

const rows = computed(() =>
  live.value
    .filter((p) => p.uid !== meUid.value)
    .map((p) => ({ ...p, isFriend: friendSet.value.has(p.uid) }))
    .sort((a, b) => Number(b.isFriend) - Number(a.isFriend))
    .slice(0, 8)
);
const friendLiveCount = computed(
  () => rows.value.filter((r) => r.isFriend).length
);

/* ---- oyun görseli: Steam header → yeni CDN → konsol ikonu / isimden Steam ---- */
const imgOverride = ref<Record<string, string | null>>({});
const imgStage: Record<string, number> = {};
const nameImg = ref<Record<string, string | null>>({});

function steamHeader(appId: string) {
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`;
}
function imgOf(p: LivePlayer): string | null {
  if (p.uid in imgOverride.value) return imgOverride.value[p.uid] ?? null;
  if (p.playingPlatform === "steam" && p.playingAppId) return steamHeader(p.playingAppId);
  const byName = p.playingNow ? nameImg.value[p.playingNow] : null;
  return byName || p.playingIcon || null;
}
function onImgError(p: LivePlayer) {
  const st = imgStage[p.uid] ?? 0;
  imgStage[p.uid] = st + 1;
  if (st === 0 && p.playingPlatform === "steam" && p.playingAppId) {
    imgOverride.value = {
      ...imgOverride.value,
      [p.uid]: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${p.playingAppId}/header.jpg`,
    };
    return;
  }
  imgOverride.value = { ...imgOverride.value, [p.uid]: p.playingIcon || null };
  if (st >= 1) imgOverride.value = { ...imgOverride.value, [p.uid]: null };
}
async function fillImages() {
  const names = [
    ...new Set(
      live.value
        .filter((p) => p.playingPlatform !== "steam" && p.playingNow)
        .map((p) => p.playingNow!.trim())
        .filter((n) => !(n in nameImg.value))
    ),
  ].slice(0, 10);
  if (!names.length) return;
  try {
    const res = await $fetch<{ byName?: Record<string, { appId?: number | null }> }>(
      "/api/steam/current-players",
      { query: { names: names.join("|") } }
    );
    const next = { ...nameImg.value };
    for (const n of names) {
      const id = Number(res?.byName?.[n]?.appId || 0);
      next[n] = id > 0 ? steamHeader(String(id)) : null;
    }
    nameImg.value = next;
  } catch {
    /* ikon / degrade kalır */
  }
}

const PLAT = {
  steam: { icon: "mdi-steam", label: "Steam" },
  psn: { icon: "mdi-sony-playstation", label: "PlayStation" },
  xbox: { icon: "mdi-microsoft-xbox", label: "Xbox" },
} as const;
function platOf(p: LivePlayer) {
  return PLAT[(p.playingPlatform || "steam") as keyof typeof PLAT] || PLAT.steam;
}

onMounted(() => {
  void load();
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void load(true);
  }, 120_000);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>

<template>
  <section
    v-if="loading || rows.length"
    class="plive"
    :aria-label="tx('panel.home.live.title')"
  >
    <header class="plive__head">
      <h2 class="plive__title">
        <span class="plive__dot" aria-hidden="true" />
        {{ tx("panel.home.live.title") }}
        <span v-if="!loading" class="plive__count">{{ rows.length }}</span>
      </h2>
      <span v-if="friendLiveCount" class="plive__sub">
        <v-icon icon="mdi-account-heart-outline" size="15" />
        {{ tx("panel.home.live.friends").replace("{n}", String(friendLiveCount)) }}
      </span>
      <NuxtLink to="/kesfet" class="plive__more">
        {{ tx("panel.home.live.all") }}
        <v-icon icon="mdi-arrow-right" size="15" />
      </NuxtLink>
    </header>

    <div class="plive__rail">
      <template v-if="loading">
        <div v-for="i in 3" :key="`sk-${i}`" class="plive__card plive__card--sk">
          <span class="plive__sk plive__sk--av" />
          <span class="plive__sk plive__sk--l1" />
          <span class="plive__sk plive__sk--l2" />
        </div>
      </template>

      <NuxtLink
        v-for="(p, i) in rows"
        v-else
        :key="p.uid"
        :to="`/oyuncu/${p.uid}`"
        class="plive__card"
        :class="{ 'plive__card--friend': p.isFriend }"
        :style="{ '--i': i }"
      >
        <img
          v-if="imgOf(p)"
          class="plive__bg"
          :src="imgOf(p)!"
          :alt="p.playingNow || ''"
          loading="lazy"
          referrerpolicy="no-referrer"
          @error="onImgError(p)"
        />
        <span class="plive__shade" aria-hidden="true" />

        <div class="plive__top">
          <span class="plive__badge">
            <span class="plive__badge-dot" aria-hidden="true" />
            {{ tx("panel.home.live.badge") }}
          </span>
          <span v-if="p.isFriend" class="plive__friend">
            <v-icon icon="mdi-account-heart" size="13" />
            {{ tx("panel.home.live.friendChip") }}
          </span>
        </div>

        <div class="plive__body">
          <div class="plive__av">
            <DiscoverAvatar :src="p.photoURL" :name="p.displayName" class="plive__av-img" />
            <span class="plive__ring" aria-hidden="true" />
          </div>
          <div class="plive__copy">
            <strong class="plive__name">{{ p.displayName }}</strong>
            <span class="plive__game">{{ p.playingNow }}</span>
          </div>
          <span class="plive__plat" :title="platOf(p).label">
            <v-icon :icon="platOf(p).icon" size="16" />
          </span>
        </div>
      </NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.plive {
  margin: 0.75rem 0 1.25rem;
}
.plive__head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 0.7rem;
  flex-wrap: wrap;
}
.plive__title {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.05rem;
  font-weight: 700;
  margin: 0;
}
.plive__dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #ef4444;
  box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.6);
  animation: plive-pulse 1.8s infinite;
}
.plive__count {
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  background: rgba(239, 68, 68, 0.15);
  color: #fca5a5;
}
.plive__sub {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.8rem;
  color: #86efac;
}
.plive__more {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.82rem;
  color: rgba(255, 255, 255, 0.65);
  text-decoration: none;
}
.plive__more:hover {
  color: #fff;
}

.plive__rail {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 0.75rem;
}

.plive__card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  min-height: 128px;
  border-radius: 14px;
  padding: 0.7rem 0.8rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  text-decoration: none;
  color: #fff;
  background: linear-gradient(135deg, #1b2333, #111722);
  border: 1px solid rgba(255, 255, 255, 0.07);
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
  animation: plive-in 0.35s ease both;
  animation-delay: calc(var(--i, 0) * 50ms);
}
.plive__card:hover {
  transform: translateY(-2px);
  border-color: rgba(239, 68, 68, 0.45);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
}
.plive__card--friend {
  border-color: rgba(74, 222, 128, 0.35);
}
.plive__bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -2;
  transition: transform 0.4s ease;
}
.plive__card:hover .plive__bg {
  transform: scale(1.05);
}
.plive__shade {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(
    180deg,
    rgba(8, 11, 18, 0.25) 0%,
    rgba(8, 11, 18, 0.55) 45%,
    rgba(8, 11, 18, 0.92) 100%
  );
}

.plive__top {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.plive__badge,
.plive__friend {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 0.18rem 0.5rem;
  border-radius: 999px;
  backdrop-filter: blur(6px);
}
.plive__badge {
  background: rgba(239, 68, 68, 0.85);
}
.plive__badge-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #fff;
  animation: plive-blink 1.2s infinite;
}
.plive__friend {
  background: rgba(22, 101, 52, 0.75);
  color: #bbf7d0;
  text-transform: none;
  letter-spacing: 0;
}

.plive__body {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}
.plive__av {
  position: relative;
  flex: 0 0 auto;
}
.plive__av-img {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.85);
}
.plive__ring {
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 2px solid rgba(239, 68, 68, 0.7);
  animation: plive-ring 2s infinite;
}
.plive__copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.plive__name {
  font-size: 0.92rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plive__game {
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.78);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plive__plat {
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(6px);
}

/* iskelet */
.plive__card--sk {
  justify-content: flex-end;
  gap: 0.45rem;
  animation: none;
}
.plive__sk {
  display: block;
  border-radius: 8px;
  background: linear-gradient(90deg, rgba(255,255,255,0.05), rgba(255,255,255,0.12), rgba(255,255,255,0.05));
  background-size: 200% 100%;
  animation: plive-shimmer 1.3s infinite linear;
}
.plive__sk--av {
  width: 40px;
  height: 40px;
  border-radius: 50%;
}
.plive__sk--l1 {
  width: 60%;
  height: 12px;
}
.plive__sk--l2 {
  width: 40%;
  height: 10px;
}

@keyframes plive-pulse {
  0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.6); }
  70% { box-shadow: 0 0 0 8px rgba(239, 68, 68, 0); }
  100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
}
@keyframes plive-blink {
  50% { opacity: 0.35; }
}
@keyframes plive-ring {
  0% { transform: scale(1); opacity: 0.9; }
  100% { transform: scale(1.25); opacity: 0; }
}
@keyframes plive-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}
@keyframes plive-shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}
@media (prefers-reduced-motion: reduce) {
  .plive__card, .plive__dot, .plive__ring, .plive__badge-dot, .plive__sk { animation: none; }
}
</style>
