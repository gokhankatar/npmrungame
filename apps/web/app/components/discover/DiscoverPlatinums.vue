<script setup lang="ts">
/**
 * Keşfet "Bu hafta platinleyenler": son 7 günde platin (ya da %100) alanlar.
 * Tek kart geniş vitrin olur; çoksa yan yana. Platin parıltısı bölüm görününce bir kez geçer.
 */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import { igdbSize } from "~/utils/social/finishProgress";
import { FRIEND_PLATFORMS } from "~/utils/social/friendStatus";
import type { PlatinumCard } from "~/utils/social/weekPlatinum";

const props = defineProps<{ items: PlatinumCard[] }>();

const broken = ref(new Set<string>());
const onBroken = (id: string) => (broken.value = new Set([...broken.value, id]));

const badge = (c: PlatinumCard) => (c.platform === "psn" ? tt("Platin") : "100%");
const word = (c: PlatinumCard) => (c.platform === "psn" ? tt("kupa") : tt("başarım"));
function ago(at: number) {
  const days = Math.floor((Date.now() - at) / 86_400_000);
  if (days <= 0) return tt("bugün");
  if (days === 1) return tt("dün");
  return tt("{0} gün önce", [days]);
}
const hours = (m: number) => (m >= 60 ? tt("{0} saat", [Math.round(m / 60)]) : "");

const root = ref<HTMLElement | null>(null);
const seen = ref(false);
let watcher: IntersectionObserver | undefined;
onMounted(() => {
  watcher = new IntersectionObserver(([e]) => {
    if (e?.isIntersecting) {
      seen.value = true;
      watcher?.disconnect();
    }
  }, { threshold: 0.2 });
  if (root.value) watcher.observe(root.value);
});
onBeforeUnmount(() => watcher?.disconnect());
</script>

<template>
  <div ref="root" class="dplat" :class="{ 'dplat--on': seen, 'dplat--solo': props.items.length === 1 }">
    <article v-for="(c, i) in props.items" :key="c.id" class="dplat__card" :style="{ '--i': i }">
      <div class="dplat__in">
        <div class="dplat__media" aria-hidden="true">
          <img v-if="c.art && !broken.has(c.id)" :src="igdbSize(c.art, props.items.length === 1 ? '1080p' : '720p')" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="onBroken(c.id)" />
          <span v-else class="dplat__ph"><v-icon icon="mdi-trophy-variant" /></span>
        </div>
        <span class="dplat__veil" aria-hidden="true" />
        <span class="dplat__shine" aria-hidden="true" />

        <div class="dplat__medal" aria-hidden="true">
          <v-icon icon="mdi-trophy-variant" size="22" />
          <b>{{ badge(c) }}</b>
        </div>

        <div class="dplat__body">
          <NuxtLink :to="`/oyuncu/${c.uid}`" class="dplat__who">
            <DiscoverAvatar :src="c.photo" :name="c.player" class="dplat__av" />
            <strong>{{ c.player }}</strong>
          </NuxtLink>
          <h3>{{ c.game }}</h3>
          <p>
            <v-icon :icon="FRIEND_PLATFORMS[c.platform].icon" size="15" aria-hidden="true" />
            <span class="sr-only">{{ FRIEND_PLATFORMS[c.platform].label }}.</span>
            <template v-if="c.total">{{ c.total }}/{{ c.total }} {{ word(c) }}</template>
            <template v-else>{{ tt("Bütün başarımlar") }}</template>
            <template v-if="hours(c.minutes)"> · {{ hours(c.minutes) }}</template>
            · {{ ago(c.at) }}
          </p>
        </div>
      </div>
    </article>
  </div>
</template>

<style scoped>
.dplat { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr)); gap: 0.9rem; }
.dplat__card {
  --plat: #dbe7f5;
  position: relative;
  min-width: 0;
  height: 14rem;
  padding: 1.5px;
  border-radius: 20px;
  /* Platin çerçeve: buz mavisi → gümüş → lavanta, yavaşça döner */
  background: conic-gradient(from var(--a, 0deg), #e2e8f0, #93c5fd, #f8fafc, #c4b5fd, #e2e8f0);
  box-shadow: 0 18px 40px -18px rgb(147 197 253 / 0.45), 0 0 0 1px rgb(255 255 255 / 0.04);
  opacity: 0;
  transform: translateY(26px) scale(0.96);
  transition: opacity 0.7s ease, transform 0.9s cubic-bezier(0.16, 1, 0.3, 1);
  transition-delay: calc(var(--i) * 90ms);
  animation: dplat-spin 9s linear infinite;
}
.dplat--solo .dplat__card { height: clamp(15rem, 28vw, 19rem); }
.dplat--on .dplat__card { opacity: 1; transform: none; }
@property --a { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
@keyframes dplat-spin { to { --a: 360deg; } }

.dplat__in { position: relative; height: 100%; overflow: hidden; border-radius: 18.5px; background: #0b1220; isolation: isolate; }
.dplat__media, .dplat__media img, .dplat__ph { position: absolute; inset: 0; width: 100%; height: 100%; }
.dplat__media img { object-fit: cover; transform: scale(1.04); transition: transform 1.2s cubic-bezier(0.16, 1, 0.3, 1); }
.dplat__card:hover .dplat__media img { transform: scale(1.09); }
.dplat__ph { display: grid; place-items: center; font-size: 3rem; color: rgb(226 232 240 / 0.25); background: radial-gradient(circle at 30% 20%, #1e293b, #0b1220); }
.dplat__veil { position: absolute; inset: 0; background: linear-gradient(180deg, rgb(2 6 23 / 0.1) 20%, rgb(2 6 23 / 0.88)), radial-gradient(120% 80% at 100% 0%, rgb(147 197 253 / 0.22), transparent 60%); }

/* Bölüm görününce kartın üstünden bir kez ışık geçer, fareyle yeniden */
.dplat__shine { position: absolute; inset: -20%; background: linear-gradient(105deg, transparent 40%, rgb(255 255 255 / 0.28) 50%, transparent 60%); transform: translateX(-120%); pointer-events: none; }
.dplat--on .dplat__shine { animation: dplat-sweep 1.6s ease calc(0.4s + var(--i) * 0.15s) both; }
.dplat__card:hover .dplat__shine { animation: dplat-sweep 1.2s ease both; }
@keyframes dplat-sweep { from { transform: translateX(-120%); } to { transform: translateX(120%); } }

.dplat__medal {
  position: absolute;
  top: 0.85rem;
  right: 0.85rem;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.75rem 0.35rem 0.55rem;
  border-radius: 999px;
  color: #0f172a;
  background: linear-gradient(135deg, #f8fafc, #cbd5e1 45%, #e0e7ff);
  box-shadow: 0 6px 18px rgb(148 163 184 / 0.45), inset 0 1px 0 #fff;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.dplat__body { position: absolute; left: 0; right: 0; bottom: 0; padding: 1rem 1.1rem 1rem; color: #f8fafc; }
.dplat__who { display: inline-flex; align-items: center; gap: 0.5rem; color: inherit; text-decoration: none; }
.dplat__who strong { font-size: 0.86rem; font-weight: 700; }
.dplat__who:hover strong { text-decoration: underline; }
.dplat__av { width: 28px; height: 28px; box-shadow: 0 0 0 2px var(--plat); }
.dplat__body h3 { margin: 0.4rem 0 0.25rem; font-size: 1.15rem; font-weight: 800; line-height: 1.2; text-shadow: 0 2px 12px rgb(0 0 0 / 0.5); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dplat--solo .dplat__body h3 { font-size: clamp(1.3rem, 2.6vw, 1.9rem); white-space: normal; }
.dplat__body p { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem; margin: 0; font-size: 0.8rem; color: rgb(226 232 240 / 0.85); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

@media (prefers-reduced-motion: reduce) {
  .dplat__card { animation: none; transition: none; opacity: 1; transform: none; }
  .dplat__shine { display: none; }
}
@media (max-width: 600px) {
  .dplat__card, .dplat--solo .dplat__card { height: 12.5rem; }
}
</style>
