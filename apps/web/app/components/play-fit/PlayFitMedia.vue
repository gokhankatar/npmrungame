<script setup lang="ts">
/**
 * Önerilen oyunun fragmanı ve ekran görüntüleri; yanında (slot) oyunun tanıtımı.
 * Fragman ekrana girince sessiz başlar, ekrandan çıkınca durur. Hareket azaltma ya da veri tasarrufu açıksa kendiliğinden başlamaz.
 */
import { igdbSize } from "~/utils/social/finishProgress";

export type FitMedia = { art: string | null; trailer: { id: string; name: string } | null; shots: string[]; released: string | null; genres: { name: string }[] };
const props = defineProps<{ media: FitMedia | null; loading: boolean; name: string }>();
const { locale } = useAppLocale();
const L = (tr: string, e: string) => (locale.value === "en" ? e : tr);

/** Sahnedeki: fragman ("video") ya da ekran görüntüsünün sırası */
const at = ref<"video" | number>(props.media?.trailer ? "video" : 0);
const playing = ref(false);
const muted = ref(true);
const stageEl = ref<HTMLElement | null>(null);
const frame = ref<HTMLIFrameElement | null>(null);
const inView = ref(false);

/** YouTube oynatıcısına komut (enablejsapi) */
const tell = (func: string) => frame.value?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args: [] }), "https://www.youtube-nocookie.com");
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || !!(navigator as any).connection?.saveData;

let io: IntersectionObserver | null = null;
watch(stageEl, (el) => {
  io?.disconnect();
  inView.value = false;
  if (!el) return;
  io = new IntersectionObserver(([e]) => (inView.value = !!e?.isIntersecting), { threshold: 0.35 });
  io.observe(el);
});
onBeforeUnmount(() => io?.disconnect());
watch([inView, () => props.media], ([v]) => {
  if (playing.value) tell(v ? "playVideo" : "pauseVideo");
  else if (v && at.value === "video" && props.media?.trailer && !calm()) start(true);
});
function start(quiet: boolean) {
  muted.value = quiet;
  quietStart.value = quiet;
  playing.value = true;
}
const fullOk = ref(false);
onMounted(() => (fullOk.value = document.fullscreenEnabled));
function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen();
  else stageEl.value?.requestFullscreen().catch(() => {});
}
/** Oynatıcının açılış ayarı; ses düğmesi adresi değiştirip videoyu baştan başlatmasın */
const quietStart = ref(true);
function toggleSound() {
  muted.value = !muted.value;
  tell(muted.value ? "mute" : "unMute");
}

watch(
  () => props.media,
  (m) => {
    playing.value = false;
    at.value = m?.trailer ? "video" : 0;
  }
);

function show(x: "video" | number) {
  at.value = x;
  playing.value = false;
  if (x === "video") start(false);
}
const shots = computed(() => props.media?.shots || []);
const trailer = computed(() => props.media?.trailer || null);
const player = computed(
  () =>
    `https://www.youtube-nocookie.com/embed/${trailer.value?.id}?autoplay=1&mute=${quietStart.value ? 1 : 0}&loop=1&playlist=${trailer.value?.id}&playsinline=1&rel=0&controls=0&enablejsapi=1`
);
const poster = computed(() => shots.value[0] || (trailer.value ? `https://i.ytimg.com/vi/${trailer.value.id}/hqdefault.jpg` : ""));
const stage = computed(() => (at.value === "video" ? poster.value : shots.value[at.value] || ""));
const title = computed(() => (trailer.value ? L("Fragman ve görseller", "Trailer and screenshots") : L("Oyundan görseller", "Screenshots")));
</script>

<template>
  <div class="pfm" :class="{ 'pfm--split': loading || trailer || shots.length }">
    <div v-if="loading" class="pfm__stage pfm__stage--skel" aria-busy="true" />
    <div v-else-if="trailer || shots.length" class="pfm__show">
      <div ref="stageEl" class="pfm__stage k-dark" role="group" :aria-label="title">
        <template v-if="at === 'video' && playing && trailer">
          <iframe
            ref="frame"
            :src="player"
            :title="`${name} ${L('fragmanı', 'trailer')}`"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowfullscreen
            referrerpolicy="strict-origin-when-cross-origin"
          />
          <div class="pfm__ctl">
            <button type="button" @click="toggleSound">
              <v-icon :icon="muted ? 'mdi-volume-off' : 'mdi-volume-high'" size="19" />{{ muted ? L("Sesi aç", "Unmute") : L("Sesi kapat", "Mute") }}
            </button>
            <button v-if="fullOk" type="button" :aria-label="L('Tam ekran', 'Full screen')" :title="L('Tam ekran', 'Full screen')" @click="toggleFull">
              <v-icon icon="mdi-fullscreen" size="22" />
            </button>
          </div>
        </template>
        <template v-else>
          <img :key="stage" :src="stage" :alt="at === 'video' ? '' : `${name}, ${L('ekran görüntüsü', 'screenshot')} ${Number(at) + 1}`" referrerpolicy="no-referrer" />
          <button v-if="at === 'video'" type="button" class="pfm__play" @click="start(false)">
            <span><v-icon icon="mdi-play" size="34" /></span>
            <b>{{ L("Fragmanı izle", "Watch trailer") }}</b>
          </button>
        </template>
      </div>
      <div v-if="shots.length + (trailer ? 1 : 0) > 1" class="pfm__strip">
        <button v-if="trailer" type="button" :aria-pressed="at === 'video'" :aria-label="L('Fragman', 'Trailer')" @click="at !== 'video' && show('video')">
          <img :src="`https://i.ytimg.com/vi/${trailer.id}/mqdefault.jpg`" alt="" referrerpolicy="no-referrer" />
          <v-icon icon="mdi-play-circle" size="26" />
        </button>
        <button v-for="(s, i) in shots" :key="s" type="button" :aria-pressed="at === i" :aria-label="`${L('Ekran görüntüsü', 'Screenshot')} ${i + 1}`" @click="show(i)">
          <img :src="igdbSize(s, 'screenshot_med')" alt="" loading="lazy" referrerpolicy="no-referrer" />
        </button>
      </div>
    </div>
    <div class="pfm__aside"><slot /></div>
  </div>
</template>

<style scoped>
.pfm__stage {
  position: relative;
  aspect-ratio: 16 / 9;
  width: 100%;
  overflow: hidden;
  border-radius: 1rem;
  background: #05080f;
}
.pfm__stage :is(img, iframe) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  object-fit: cover;
}
.pfm__stage--skel {
  background: rgb(var(--ink) / 0.06);
}
.pfm__play {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0.7rem;
  background: rgb(5 8 15 / 0.45);
  color: #fff;
  transition: background 0.2s ease;
}
.pfm__play:hover {
  background: rgb(5 8 15 / 0.28);
}
.pfm__play span {
  display: grid;
  place-items: center;
  width: 4.2rem;
  height: 4.2rem;
  border-radius: 50%;
  background: rgb(var(--tone));
  color: #06110c;
}
.pfm__play b {
  text-shadow: 0 1px 8px #000;
}
.pfm__strip {
  display: flex;
  gap: 0.55rem;
  margin-top: 0.7rem;
  padding: 3px;
  overflow-x: auto;
  scrollbar-width: none;
}
.pfm__strip button {
  position: relative;
  flex: 1 0 5.2rem;
  max-width: 7.6rem;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: 0.6rem;
  opacity: 0.65;
  transition: opacity 0.2s ease;
}
.pfm__strip button:hover,
.pfm__strip button[aria-pressed="true"] {
  opacity: 1;
}
.pfm__strip button[aria-pressed="true"] {
  outline: 2px solid rgb(var(--tone));
}
.pfm button:focus-visible {
  outline: 2px solid #fff;
  outline-offset: -2px;
}
.pfm__strip img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.pfm__strip .v-icon {
  position: absolute;
  inset: 0;
  margin: auto;
  color: #fff;
  filter: drop-shadow(0 1px 5px #000);
}
.pfm__show {
  min-width: 0;
  max-width: 54rem;
}
.pfm__ctl {
  position: absolute;
  top: 0.8rem;
  right: 0.8rem;
  display: flex;
  gap: 0.4rem;
}
.pfm__ctl button {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 40px;
  padding: 0 0.95rem;
  border-radius: 99px;
  background: rgb(5 8 15 / 0.78);
  color: #fff;
  font-size: 0.84rem;
  font-weight: 700;
}
.pfm__ctl button:hover {
  background: rgb(5 8 15 / 0.95);
}
.pfm__aside {
  min-width: 0;
}
@media (min-width: 1000px) {
  .pfm--split {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    gap: 2.2rem;
    align-items: start;
  }
}
@media (min-width: 1700px) {
  .pfm--split {
    grid-template-columns: 54rem minmax(0, 1fr);
    gap: 3rem;
  }
}
@media (max-width: 999px) {
  .pfm__aside {
    margin-top: 1.4rem;
  }
}
@media (max-width: 640px) {
  .pfm__strip button {
    flex: 0 0 6.8rem;
  }
}
</style>
