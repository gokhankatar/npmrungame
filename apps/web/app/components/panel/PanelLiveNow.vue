<script setup lang="ts">
/**
 * Panel Özet: "Şu an canlıda" — /api/live/now. Aynı oyundakiler tek kartta toplanır, arkadaşlar öne alınır.
 * Liste değişince WebSocket haber verir ("live.now"); bağlantı yokken dakikada bir sorulur.
 * Yüklenirken hiçbir şey çizilmez: canlıda kimse yoksa başlık da görünmez.
 */
import { sharedFetch } from "~/utils/common/sharedFetch";
import { liveReady, onLive, useLiveConnection } from "~/utils/live/liveSocket";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import { useFriendInbox } from "~/composables/social/useFriendInbox";

type Platform = "steam" | "psn" | "xbox";
type LivePlayer = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  playingNow: string | null;
  playingAppId: string | null;
  playingPlatform: Platform | null;
  playingIcon: string | null;
  sinceMs?: number;
};

const MAX_CARDS = 8;
const MAX_FACES = 4;

const { tx } = useAppLocale();
const { user } = useUserProfile();
const { friends } = useFriendInbox();

const nowMs = ref(Date.now());
const live = ref<LivePlayer[]>([]);

async function load() {
  try {
    const res = await sharedFetch<{ live?: LivePlayer[] }>("/api/live/now", {}, { force: true });
    live.value = (res?.live || []).filter((p) => !!p.playingNow);
    nowMs.value = Date.now();
    void fillImages();
  } catch {
    /* sessiz: eldeki liste kalır */
  }
}

const friendSet = computed(() => new Set(friends.value.map((f) => f.otherUid)));
const meUid = computed(() => String(user.value?.uid || ""));
/** "ARC Raiders™" (PC) ile "ARC Raiders" (konsol) aynı oyundur */
const gameKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim() || name;

const games = computed(() => {
  const byGame = new Map<string, LivePlayer[]>();
  for (const p of live.value) {
    if (p.uid === meUid.value) continue;
    const k = gameKey(p.playingNow!);
    byGame.set(k, [...(byGame.get(k) ?? []), p]);
  }
  const isFriend = (p: LivePlayer) => Number(friendSet.value.has(p.uid));
  return [...byGame]
    .map(([key, list]) => {
      const players = list.sort((a, b) => isFriend(b) - isFriend(a));
      const since = Math.min(...players.map((p) => p.sinceMs || Infinity));
      return {
        key,
        players,
        name: players[0]!.playingNow!,
        friend: !!isFriend(players[0]!),
        platforms: [...new Set(players.map((p) => p.playingPlatform || "steam"))],
        since: Number.isFinite(since) ? sinceText(since) : "",
      };
    })
    .sort((a, b) => Number(b.friend) - Number(a.friend) || b.players.length - a.players.length)
    .slice(0, MAX_CARDS);
});
type Game = (typeof games.value)[number];

/* ---- oyun görseli: sunucunun verdiği kapak → aynı adlı Steam oyunu → simge ---- */
const broken = ref<Set<string>>(new Set());
const nameImg = ref<Record<string, string | null>>({});

function imgOf(g: Game): string | null {
  const steam = g.players.filter((p) => p.playingPlatform === "steam").map((p) => p.playingIcon);
  const other = g.players.filter((p) => p.playingPlatform !== "steam").map((p) => p.playingIcon);
  return [...steam, nameImg.value[g.key], ...other].find((u) => u && !broken.value.has(u)) ?? null;
}
function onImgError(url: string) {
  broken.value = new Set(broken.value).add(url);
}
/** Konsol simgeleri küçük ve kare: aynı adlı Steam oyununun geniş kapağı aranır */
async function fillImages() {
  const want = new Map<string, string>();
  for (const p of live.value) if (p.playingPlatform !== "steam") want.set(gameKey(p.playingNow!), p.playingNow!.trim());
  for (const k of [...want.keys()]) if (k in nameImg.value) want.delete(k);
  const jobs = [...want].slice(0, 10);
  if (!jobs.length) return;
  try {
    const { byName } = await $fetch<{ byName?: Record<string, { appId?: number | null }> }>("/api/steam/current-players", {
      query: { names: jobs.map(([, n]) => n).join("|") },
    });
    const ids = jobs.map(([, n]) => Number(byName?.[n]?.appId || 0));
    const known = ids.filter((id) => id > 0);
    const art = known.length ? (await $fetch<{ data?: Record<string, string> }>("/api/steam/store-images", { query: { appIds: known.join(",") } })).data : {};
    nameImg.value = { ...nameImg.value, ...Object.fromEntries(jobs.map(([k], i) => [k, art?.[String(ids[i])] ?? null])) };
  } catch {
    /* konsol simgesi kalır */
  }
}

const PLAT: Record<Platform, { icon: string; label: string }> = {
  steam: { icon: "mdi-steam", label: "Steam" },
  psn: { icon: "mdi-sony-playstation", label: "PlayStation" },
  xbox: { icon: "mdi-microsoft-xbox", label: "Xbox" },
};
function sinceText(ms: number) {
  const min = Math.max(1, Math.round((nowMs.value - ms) / 60_000));
  if (min < 60) return tx("panel.home.live.sinceMin").replace("{n}", String(min));
  return tx("panel.home.live.sinceHour").replace("{n}", String(Math.floor(min / 60)));
}

let timer: ReturnType<typeof setInterval> | undefined;
let offs: (() => void)[] = [];
onMounted(() => {
  void load();
  offs = [onLive("live.now", () => void load()), onLive("ready", () => void load()), useLiveConnection()];
  timer = setInterval(() => {
    nowMs.value = Date.now();
    if (!liveReady.value && document.visibilityState === "visible") void load();
  }, 60_000);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  offs.forEach((off) => off());
});
</script>

<template>
  <section v-if="games.length" class="plive" :aria-label="tx('panel.home.live.title')">
    <div class="plive__rail">
      <article
        v-for="(g, i) in games"
        :key="g.key"
        class="plive__card k-dark"
        :class="{ 'plive__card--friend': g.friend }"
        :style="{ '--i': i }"
      >
        <img
          v-if="imgOf(g)"
          class="plive__bg"
          :src="imgOf(g)!"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
          @error="onImgError(imgOf(g)!)"
        />
        <v-icon v-else icon="mdi-gamepad-variant" size="96" class="plive__noart" aria-hidden="true" />
        <span class="plive__shade" aria-hidden="true" />

        <div class="plive__top">
          <span class="plive__badge">
            <span class="plive__badge-dot" aria-hidden="true" />
            {{ tx("panel.home.live.badge") }}
          </span>
          <span v-if="g.since" class="plive__since">{{ g.since }}</span>
          <span v-for="p in g.platforms" :key="p" class="plive__plat" :title="PLAT[p].label">
            <v-icon :icon="PLAT[p].icon" size="16" />
          </span>
        </div>

        <div class="plive__body">
          <div class="plive__avs">
            <NuxtLink
              v-for="p in g.players.slice(0, MAX_FACES)"
              :key="p.uid"
              :to="`/oyuncu/${p.uid}`"
              class="plive__av"
              :title="p.displayName"
              :aria-label="p.displayName"
            >
              <DiscoverAvatar :src="p.photoURL" :name="p.displayName" class="plive__av-img" />
              <span v-if="g.players.length === 1" class="plive__ring" aria-hidden="true" />
            </NuxtLink>
            <span v-if="g.players.length > MAX_FACES" class="plive__more">+{{ g.players.length - MAX_FACES }}</span>
          </div>
          <div class="plive__copy">
            <!-- Kalabalıkta oyunun adı öne çıkar, isimler altta -->
            <strong class="plive__name">{{ g.players.length > 1 ? g.name : g.players[0]!.displayName }}</strong>
            <span class="plive__game">{{ g.players.length > 1 ? g.players.map((p) => p.displayName).join(", ") : g.name }}</span>
          </div>
        </div>
        <!-- Tek oyuncuda kartın tamamı profile gider; kalabalıkta avatarlar -->
        <NuxtLink v-if="g.players.length === 1" :to="`/oyuncu/${g.players[0]!.uid}`" class="plive__hit" tabindex="-1" aria-hidden="true" />
      </article>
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
.plive__avs {
  display: flex;
  flex: 0 0 auto;
}
.plive__av {
  position: relative;
  display: block;
  border-radius: 50%;
}
.plive__av + .plive__av {
  margin-left: -0.7rem;
}
.plive__av:hover,
.plive__av:focus-visible {
  z-index: 1;
}
.plive__more {
  position: relative;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  margin-left: -0.7rem;
  border-radius: 50%;
  border: 2px solid rgb(var(--ink) / 0.85);
  background: #1e293b;
  color: #fff;
  font-size: 0.78rem;
  font-weight: 800;
}
.plive__hit {
  position: absolute;
  inset: 0;
}
/* Kapağı bulunamayan oyun: boş kart yerine simge */
.plive__noart {
  position: absolute;
  right: 0.5rem;
  top: 50%;
  z-index: -2;
  opacity: 0.18;
  transform: translateY(-50%) rotate(-12deg);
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
  margin-left: auto;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: rgb(var(--ink) / 0.12);
  backdrop-filter: blur(6px);
}

.plive__plat + .plive__plat {
  margin-left: 0;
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
