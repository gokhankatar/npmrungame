<script setup lang="ts">
/**
 * "Platformlara yeni gelenler": geniş görselli kaydırmalı vitrin (Swiper).
 * Veri geldikten sonra bağlanır (useSwiper onMounted'da başlatıyor).
 */
import { GENRE_NAME, posterUrl, TMDB_IMG, type WatchCard, type WatchProvider } from "~/utils/watch/watchFit";

const props = defineProps<{
  items: WatchCard[];
  providers: Map<number, WatchProvider>;
  en: boolean;
  mine: boolean;
  title: (c: WatchCard) => string;
  meta: (c: WatchCard) => string;
}>();
const emit = defineEmits<{ open: [c: WatchCard] }>();
const L = (t: string, e: string) => (props.en ? e : t);

const rail = ref<HTMLElement | null>(null);
/** Swiper kendi başına başlamasın: ayarlar useSwiper ile verilip öyle başlatılır */
const NO_AUTO_INIT = { init: "false" } as Record<string, unknown>;
const { next, prev, isBeginning, isEnd } = useSwiper(rail as any, {
  slidesPerView: "auto",
  spaceBetween: 14,
  freeMode: { enabled: true, sticky: false, momentumRatio: 0.6 },
  grabCursor: true,
  mousewheel: { forceToAxis: true },
  a11y: { enabled: true },
});

const prov = (c: WatchCard) => {
  const id = c.providers.find((p) => props.providers.has(p));
  return id == null ? null : props.providers.get(id)!;
};
const genres = (c: WatchCard) => c.genres.slice(0, 2).map((g) => GENRE_NAME[g][props.en ? 1 : 0]);
</script>

<template>
  <section class="fr" :aria-label="L('Platformlara yeni gelenler', 'New on streaming')">
    <header class="fr__head">
      <div class="fr__text">
        <h2>{{ L("Platformlara yeni gelenler", "New on streaming") }}</h2>
        <p>{{ mine ? L("Senin platformlarına son bir yılda gelen, beğenilen yapımlar", "Well-rated arrivals on your services this year") : L("Son bir yılda dijital platformlara gelen, beğenilen yapımlar", "Well-rated arrivals on streaming this year") }}</p>
      </div>
      <div class="fr__nav">
        <button type="button" :disabled="isBeginning" :aria-label="L('Önceki', 'Previous')" @click="prev()"><v-icon icon="mdi-chevron-left" size="22" /></button>
        <button type="button" :disabled="isEnd" :aria-label="L('Sonraki', 'Next')" @click="next()"><v-icon icon="mdi-chevron-right" size="22" /></button>
      </div>
    </header>

    <swiper-container ref="rail" v-bind="NO_AUTO_INIT" class="fr__rail">
      <swiper-slide v-for="c in items" :key="c.key" class="fr__slide">
        <button type="button" class="fr__card" :title="title(c)" @click="emit('open', c)">
          <span class="fr__art" :style="c.backdrop ? { backgroundImage: `url(${TMDB_IMG}w780${c.backdrop})` } : {}" />
          <span class="fr__shade" />
          <span class="fr__top">
            <span v-if="prov(c)" class="fr__prov">
              <img :src="`${TMDB_IMG}w45${prov(c)!.logo}`" alt="" />
              {{ prov(c)!.name }}
            </span>
            <span class="fr__new">{{ L("YENİ", "NEW") }}</span>
          </span>
          <span class="fr__body">
            <img v-if="c.poster" class="fr__poster" :src="posterUrl(c.poster, 'w185')!" alt="" loading="lazy" />
            <span class="fr__info">
              <b>{{ title(c) }}</b>
              <small>
                {{ meta(c) }}
                <template v-if="c.rating"> · <v-icon icon="mdi-star" size="13" class="fr__star" /> {{ c.rating.toFixed(1) }}</template>
              </small>
              <span class="fr__genres">
                <i v-for="g in genres(c)" :key="g">{{ g }}</i>
              </span>
            </span>
          </span>
        </button>
      </swiper-slide>
    </swiper-container>
  </section>
</template>

<style scoped>
.fr { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.9rem; min-width: 0; }
.fr__head { display: flex; align-items: center; gap: 0.8rem; }
.fr__text { min-width: 0; flex: 1; }
.fr__text h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 900;
  line-height: 1.2;
  width: fit-content;
  background: linear-gradient(90deg, #fde68a 0%, #fbbf24 35%, #f97316 70%, #ef4444 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
:global(.panel-shell[data-theme="light"] .fr__text h2) {
  background-image: linear-gradient(90deg, #d97706 0%, #ea580c 55%, #dc2626 100%);
}
.fr__text p { margin: 0.15rem 0 0; font-size: 0.8rem; opacity: 0.6; }
.fr__nav { display: flex; gap: 0.4rem; flex: none; }
.fr__nav button { display: grid; place-items: center; width: 2.3rem; height: 2.3rem; border-radius: 999px; color: inherit; background: rgb(148 163 184 / 0.12); border: 1px solid rgb(148 163 184 / 0.18); transition: background 0.15s, opacity 0.15s; }
.fr__nav button:hover:not(:disabled) { background: rgb(251 191 36 / 0.25); }
.fr__nav button:disabled { opacity: 0.3; cursor: default; }

.fr__rail { display: block; width: 100%; min-width: 0; overflow: hidden; border-radius: 1.2rem; }
.fr__slide { width: 360px; height: auto; }
.fr__card { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; width: 100%; aspect-ratio: 16 / 10; padding: 0.8rem; border-radius: 1.2rem; text-align: left; color: #fff; background: #120c16; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08); }
.fr__art { position: absolute; inset: 0; z-index: -2; background: linear-gradient(135deg, #3a1d24, #1a1020) center / cover no-repeat; transition: transform 0.5s ease; }
.fr__shade { position: absolute; inset: 0; z-index: -1; background: linear-gradient(0deg, rgb(8 5 10 / 0.95) 5%, rgb(8 5 10 / 0.55) 45%, rgb(8 5 10 / 0.1) 75%, rgb(8 5 10 / 0.35)); }
.fr__card:hover .fr__art { transform: scale(1.06); }
.fr__card:hover { box-shadow: inset 0 0 0 2px #fbbf24; }

.fr__top { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.fr__prov { display: inline-flex; align-items: center; gap: 0.4rem; max-width: 70%; padding: 0.2rem 0.6rem 0.2rem 0.2rem; border-radius: 999px; font-size: 0.72rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; background: rgb(0 0 0 / 0.55); backdrop-filter: blur(6px); }
.fr__prov img { width: 22px; height: 22px; border-radius: 6px; flex: none; }
.fr__new { padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.65rem; font-weight: 900; letter-spacing: 0.08em; color: #1c1300; background: #fbbf24; }

.fr__body { display: flex; align-items: flex-end; gap: 0.75rem; min-width: 0; }
.fr__poster { flex: none; width: 64px; aspect-ratio: 2 / 3; object-fit: cover; border-radius: 0.6rem; box-shadow: 0 10px 22px -8px #000, 0 0 0 1px rgb(255 255 255 / 0.15); }
.fr__info { display: grid; gap: 0.25rem; min-width: 0; }
.fr__info b { font-size: 1.02rem; font-weight: 800; line-height: 1.2; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; text-shadow: 0 1px 8px rgb(0 0 0 / 0.6); }
.fr__info small { font-size: 0.74rem; opacity: 0.8; }
.fr__star { color: #fbbf24; vertical-align: -2px; }
.fr__genres { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.fr__genres i { font-style: normal; font-size: 0.66rem; font-weight: 700; padding: 0.1rem 0.5rem; border-radius: 999px; background: rgb(255 255 255 / 0.12); }

@media (max-width: 760px) {
  .fr__slide { width: 78vw; max-width: 320px; }
  .fr__nav { display: none; }
  .fr__poster { width: 52px; }
}
</style>
