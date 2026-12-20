<script setup lang="ts">
/**
 * Panel Özet: "Şu an canlıda" — /api/live/now (Redis kadro + dakikalık Steam durumu).
 * Firestore'a okuma yapmaz; arkadaşlar öne alınır. Dakikada bir tazelenir.
 * Yüklenirken hiçbir şey çizilmez: canlıda kimse yoksa başlık da görünmez.
 */
import { sharedFetch } from "~/utils/common/sharedFetch";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import { useFriendInbox } from "~/composables/social/useFriendInbox";

type LivePlayer = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  playingNow: string | null;
  playingAppId: string | null;
  playingPlatform: "steam" | "psn" | "xbox" | null;
  playingIcon: string | null;
  sinceMs?: number;
};

const { tx } = useAppLocale();
const { user } = useUserProfile();
const { friends } = useFriendInbox();

const loading = ref(true);
const nowMs = ref(Date.now());
const live = ref<LivePlayer[]>([]);
let timer: ReturnType<typeof setInterval> | null = null;

async function load(force = false) {
  try {
    const res = await sharedFetch<{ live?: LivePlayer[] }>(
      "/api/live/now",
      {},
      { ttlMs: 30_000, force }
    );
    live.value = (res?.live || []).filter((p) => !!p.playingNow);
    nowMs.value = Date.now();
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
function sinceText(p: LivePlayer) {
  if (!p.sinceMs) return "";
  const min = Math.max(1, Math.round((nowMs.value - p.sinceMs) / 60_000));
  if (min < 60) return tx("panel.home.live.sinceMin").replace("{n}", String(min));
  return tx("panel.home.live.sinceHour").replace("{n}", String(Math.floor(min / 60)));
}
function platOf(p: LivePlayer) {
  return PLAT[(p.playingPlatform || "steam") as keyof typeof PLAT] || PLAT.steam;
}

onMounted(() => {
  void load();
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void load(true);
  }, 60_000);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>

<template>
  <section
    v-if="!loading && rows.length"
    class="plive"
    :aria-label="tx('panel.home.live.title')"
  >
    <div class="plive__rail">
      <NuxtLink
        v-for="(p, i) in rows"
        :key="p.uid"
        :to="`/oyuncu/${p.uid}`"
        class="plive__card k-dark"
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
          <span v-if="sinceText(p)" class="plive__since">{{ sinceText(p) }}</span>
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
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  background: linear-gradient(135deg, color-mix(in srgb, #1b2333 var(--dk), #fff), color-mix(in srgb, #111722 var(--dk), #fff));
  border: 1px solid rgb(var(--ink) / 0.07);
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
  animation: plive-in 0.35s ease both;
  animation-delay: calc(var(--i, 0) * 50ms);
}
.plive__card:hover {
  transform: translateY(-2px);
  border-color: rgba(239, 68, 68, 0.45);
  box-shadow: 0 10px 24px rgb(0 0 0 / calc(0.35 * var(--sh)));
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
.plive__badge {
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
  border: 2px solid rgb(var(--ink) / 0.85);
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
  color: rgb(var(--ink) / calc(0.78 + var(--ia)));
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
  background: rgb(var(--ink) / 0.12);
  backdrop-filter: blur(6px);
}

.plive__since {
  font-size: 0.7rem;
  font-weight: 600;
  padding: 0.18rem 0.5rem;
  border-radius: 999px;
  background: rgb(var(--shade) / calc(0.45 * var(--sh)));
  backdrop-filter: blur(6px);
  color: rgb(var(--ink) / calc(0.85 + var(--ia)));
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
@media (prefers-reduced-motion: reduce) {
  .plive__card, .plive__ring, .plive__badge-dot { animation: none; }
}
</style>
