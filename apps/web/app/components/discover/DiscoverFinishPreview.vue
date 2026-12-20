<script setup lang="ts">
/**
 * Bitirilen oyunun önizlemesi: karttan büyüyerek açılır, oynanış videosunu (sessiz) ve ekran görüntülerini gösterir.
 * Fareyle açıldıysa dışına çıkınca kapanır; düğmeyle açıldıysa (telefon, klavye) ortada durur, odak içinde kalır.
 */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import { traitLabel } from "~/utils/play-fit/playFitText";
import { finishPct, igdbSize, type FinishCard } from "~/utils/social/finishProgress";
import { FRIEND_PLATFORMS } from "~/utils/social/friendStatus";

const props = defineProps<{ card: FinishCard; from: HTMLElement; pinned: boolean }>();
const emit = defineEmits<{ close: [] }>();

const box = ref<HTMLElement | null>(null);
const shut = ref<HTMLButtonElement | null>(null);
const shown = ref(false);
const place = ref<Record<string, string>>({});
const EASE_MS = 260;

/** null: video oynar; değilse seçili ekran görüntüsü */
const shot = ref<string | null>(props.card.video ? null : props.card.shots[0] || null);
const player = computed(() => `https://www.youtube-nocookie.com/embed/${props.card.video}?autoplay=1&mute=1&playsinline=1&rel=0`);
const poster = computed(() => props.card.art || props.card.shots[0] || "");
const pct = computed(() => (props.card.progress ? finishPct(props.card.progress) : null));
const genres = computed(() => props.card.genres.map((g) => traitLabel(`g:${g.id}`, isEnglish()) || g.name));
const meta = computed(() => [props.card.year, ...genres.value].filter(Boolean).join(" · "));

/** Kartın üstüne ortalanır, ekranın dışına taşmaz */
function locate() {
  const el = box.value;
  if (!el) return;
  const r = props.from.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, pad = 12;
  const clamp = (v: number, max: number) => Math.max(pad, Math.min(v, max - pad));
  const left = props.pinned ? (innerWidth - w) / 2 : clamp(r.left + r.width / 2 - w / 2, innerWidth - w);
  const top = props.pinned ? Math.max(pad, (innerHeight - h) / 2) : clamp(r.top + r.height / 2 - h / 2, innerHeight - h);
  place.value = {
    left: `${left}px`,
    top: `${top}px`,
    "--fx": `${(r.left + r.width / 2 - left - w / 2).toFixed(0)}px`,
    "--fy": `${(r.top + r.height / 2 - top - h / 2).toFixed(0)}px`,
    "--fs": Math.min(1, Math.max(0.5, r.width / w)).toFixed(2),
  };
}

let closing = false;
function close() {
  if (closing) return;
  closing = true;
  shown.value = false;
  if (props.pinned) props.from.querySelector<HTMLElement>(".dfin__play")?.focus({ preventScroll: true });
  setTimeout(() => emit("close"), EASE_MS);
}
let outTimer: ReturnType<typeof setTimeout> | undefined;
/** Fare önizlemenin ve kartın dışına çıkınca kapanır (videonun üstündeyken olay gelmez, açık kalır) */
function onMove(e: PointerEvent) {
  if (props.pinned || e.pointerType !== "mouse") return;
  const inside = [box.value, props.from].some((el) => {
    const r = el?.getBoundingClientRect();
    return r && e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 8 && e.clientY <= r.bottom + 8;
  });
  if (inside) {
    clearTimeout(outTimer);
    outTimer = undefined;
  } else outTimer ??= setTimeout(close, 160);
}
function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") return close();
  if (e.key !== "Tab" || !props.pinned || !box.value) return;
  const stops = [...box.value.querySelectorAll<HTMLElement>("button, a[href], iframe")];
  const at = stops.indexOf(document.activeElement as HTMLElement);
  if (e.shiftKey ? at <= 0 : at === stops.length - 1) {
    e.preventDefault();
    stops[e.shiftKey ? stops.length - 1 : 0]?.focus();
  }
}
const onScroll = () => !props.pinned && close();

onMounted(async () => {
  locate();
  await nextTick();
  requestAnimationFrame(() => requestAnimationFrame(() => (shown.value = true)));
  if (props.pinned) shut.value?.focus({ preventScroll: true });
  document.addEventListener("pointermove", onMove);
  document.addEventListener("keydown", onKey);
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", locate);
});
onBeforeUnmount(() => {
  clearTimeout(outTimer);
  document.removeEventListener("pointermove", onMove);
  document.removeEventListener("keydown", onKey);
  removeEventListener("scroll", onScroll);
  removeEventListener("resize", locate);
});
</script>

<template>
  <Teleport to="body">
    <div v-if="pinned" class="dfp-back" :class="{ on: shown }" @click="close" />
    <div ref="box" class="dfp" :class="{ on: shown }" :style="place" role="dialog" :aria-modal="pinned || undefined" :aria-label="tt(`{0} önizlemesi`, [card.game])">
      <div class="dfp__stage">
        <img v-if="shot || poster" :src="igdbSize(shot || poster, '720p')" alt="" referrerpolicy="no-referrer" />
        <iframe v-if="card.video && !shot && shown" :src="player" :title="tt(`{0} önizlemesi`, [card.game])" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" />
        <span v-if="card.ownVideo && !shot" class="dfp__own"><v-icon icon="mdi-youtube" size="15" aria-hidden="true" /> {{ tt(`{0} kanalından`, [card.player]) }}</span>
      </div>
      <div v-if="card.shots.length" class="dfp__strip">
        <button v-if="card.video" type="button" :aria-pressed="!shot" :aria-label="tt('Video')" @click="shot = null">
          <img v-if="poster" :src="igdbSize(poster, 'screenshot_med')" alt="" referrerpolicy="no-referrer" /><v-icon icon="mdi-play" size="22" />
        </button>
        <button v-for="(s, i) in card.shots.slice(0, card.video ? 4 : 5)" :key="s" type="button" :aria-pressed="shot === s" :aria-label="tt(`Ekran görüntüsü {0}`, [i + 1])" @click="shot = s">
          <img :src="igdbSize(s, 'screenshot_med')" alt="" referrerpolicy="no-referrer" />
        </button>
      </div>
      <div class="dfp__info">
        <h3>{{ card.game }}</h3>
        <p v-if="meta" class="dfp__meta">{{ meta }}</p>
        <div class="dfp__by">
          <DiscoverAvatar :src="card.photo" :name="card.player" class="dfp__av" />
          <p>
            <strong>{{ card.player }}</strong>
            <span v-if="card.progress"><v-icon :icon="FRIEND_PLATFORMS[card.progress.platform].icon" size="15" aria-hidden="true" /> {{ card.progress.got }}/{{ card.progress.total }} {{ card.progress.platform === "psn" ? tt("kupa") : tt("başarım") }}</span>
            <span v-else>{{ tt("Bu oyunu bitirdi") }}</span>
          </p>
          <b v-if="pct !== null">{{ isEnglish() ? `${pct}%` : `%${pct}` }}</b>
        </div>
        <div class="dfp__go">
          <NuxtLink v-if="card.gameId" :to="`/game-detail/${card.gameId}`" class="dfp__btn dfp__btn--main">{{ tt("Oyunu incele") }}</NuxtLink>
          <NuxtLink :to="`/oyuncu/${card.uid}`" class="dfp__btn">{{ tt("Oyuncunun profili") }}</NuxtLink>
        </div>
      </div>
      <button ref="shut" type="button" class="dfp__x" :aria-label="tt('Kapat')" @click="close"><v-icon icon="mdi-close" size="20" /></button>
    </div>
  </Teleport>
</template>

<style scoped>
.dfp-back { position: fixed; inset: 0; z-index: 2400; background: rgb(3 6 12 / 0.78); opacity: 0; transition: opacity 0.25s ease; }
.dfp-back.on { opacity: 1; }
.dfp { position: fixed; z-index: 2401; width: min(30rem, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: hidden auto; border: 1px solid rgb(255 255 255 / 0.14); border-radius: 1.25rem; background: #0c121d; box-shadow: 0 30px 80px rgb(0 0 0 / 0.65); color: #eef3fa; opacity: 0; transform: translate(var(--fx, 0), var(--fy, 0)) scale(var(--fs, 0.8)); transition: opacity 0.2s ease, transform 0.26s cubic-bezier(0.16, 1, 0.3, 1); }
.dfp.on { opacity: 1; transform: none; transition-duration: 0.25s, 0.5s; }
.dfp__own {
  position: absolute;
  top: 0.6rem;
  left: 0.6rem;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  max-width: calc(100% - 4.5rem);
  padding: 0.2rem 0.6rem 0.2rem 0.45rem;
  border-radius: 999px;
  background: rgb(0 0 0 / 0.72);
  color: #fff;
  font-size: 0.75rem;
  font-weight: 750;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}
.dfp__own .v-icon { color: #ff4e45; }
.dfp__stage { position: relative; aspect-ratio: 16 / 9; background: #05080f; }
.dfp__stage img, .dfp__stage iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; object-fit: cover; }
.dfp__strip { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0.4rem; padding: 0.6rem 1.1rem 0; }
.dfp__strip button { position: relative; display: grid; place-items: center; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 0.5rem; opacity: 0.6; transition: opacity 0.15s ease; }
.dfp__strip button:hover, .dfp__strip button[aria-pressed="true"] { opacity: 1; }
.dfp__strip button[aria-pressed="true"] { box-shadow: 0 0 0 2px #6ee7b7; }
.dfp__strip img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.dfp__strip .v-icon { position: relative; color: #fff; filter: drop-shadow(0 1px 4px #000); }
.dfp__info { display: grid; gap: 0.2rem; padding: 0.9rem 1.1rem 1.1rem; }
.dfp h3 { margin: 0; color: #fff; font-size: 1.3rem; font-weight: 850; letter-spacing: -0.02em; line-height: 1.2; }
.dfp p { margin: 0; }
.dfp__meta { color: #aab6c7; font-size: 0.86rem; }
.dfp__by { display: flex; align-items: center; gap: 0.7rem; margin-top: 0.7rem; }
.dfp__by p { display: grid; flex: 1; min-width: 0; font-size: 0.86rem; }
.dfp__by strong { overflow: hidden; font-size: 0.95rem; text-overflow: ellipsis; white-space: nowrap; }
.dfp__by span { color: #cbd5e1; font-variant-numeric: tabular-nums; }
.dfp__by b { color: #fbbf24; font-size: 1.5rem; font-weight: 850; font-variant-numeric: tabular-nums; }
.dfp__av { flex: none; width: 2.5rem; height: 2.5rem; border-radius: 50%; }
.dfp__go { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.9rem; }
.dfp__btn { display: inline-flex; flex: 1; align-items: center; justify-content: center; min-height: 2.75rem; padding: 0 1rem; border-radius: 0.8rem; background: rgb(255 255 255 / 0.09); color: #eef3fa; font-size: 0.9rem; font-weight: 750; text-decoration: none; white-space: nowrap; transition: background 0.15s ease; }
.dfp__btn:hover { background: rgb(255 255 255 / 0.16); }
.dfp__btn--main { background: rgb(110 231 183 / 0.18); color: #6ee7b7; }
.dfp__btn--main:hover { background: rgb(110 231 183 / 0.28); }
.dfp__x { position: absolute; top: 0.6rem; right: 0.6rem; display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 50%; background: rgb(4 7 13 / 0.8); color: #fff; }
.dfp__x:hover { background: #1c2636; }
.dfp :is(a, button):focus-visible { outline: 3px solid #6ee7b7; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .dfp, .dfp.on { transform: none; transition: opacity 0.15s ease; } }
</style>
