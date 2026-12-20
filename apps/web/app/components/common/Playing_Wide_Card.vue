<script setup lang="ts">
/**
 * "Şu an oynadıklarım" için tam genişlik kart: kapak + bitirme süresi oranları + aksiyonlar.
 */
import Friend_Hours from "~/components/common/Friend_Hours.vue";
import Game_Progress from "~/components/common/Game_Progress.vue";
import type { FriendHoursRow } from "~/utils/social/friendStatus";
import { lacksPoster, type GameProgress } from "~/composables/games/useGameProgress";
import {
  formatGameYearAndGenres,
  resolveGameCardImageCandidates,
} from "~/composables/data/handleData";
import { playNotesCount } from "~/composables/core/playNotes";
import { progressPhase } from "~/utils/games/completion";

const props = defineProps<{
  item: any;
  progress?: GameProgress | null;
  loading?: boolean;
  index?: number;
  /** 30+ gündür oynanmıyor: kart soluklaşır, geri bildirim çıkar */
  idle?: { days: number; finished: boolean } | null;
  /** Oyun Bitirdiklerimde de var */
  completed?: boolean;
  /** Yönetimde başka bir oyuncunun oyunu: işlem düğmesi ve "sen" dili yok */
  other?: boolean;
  /** Bu oyunu oynayan arkadaşlar */
  friends?: FriendHoursRow[];
}>();
const emit = defineEmits<{
  open: [item: any];
  notes: [item: any];
  complete: [item: any];
  remove: [item: any];
  keep: [item: any];
}>();

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");

/** Kayıtta dikey kapak yoksa IGDB kapağı öne geçer */
const candidates = computed(() => {
  const own = resolveGameCardImageCandidates(props.item);
  const poster = props.progress?.card?.cover;
  return poster && lacksPoster(props.item) ? [poster, ...own] : own;
});
const failIndex = ref(0);
const cover = computed(() => candidates.value[failIndex.value] || "");
function onImgError() {
  if (failIndex.value < candidates.value.length - 1) failIndex.value++;
}
watch(
  () => [props.item?.firestoreId, candidates.value[0]],
  () => (failIndex.value = 0)
);

const meta = computed(() => {
  try {
    const m = formatGameYearAndGenres({
      released: props.item?.released || props.item?.releaseDate || props.progress?.card?.released,
      genres: props.item?.genres?.length ? props.item.genres : props.progress?.card?.genres,
    } as any);
    return m.replace(/^TBA( · )?/, "");
  } catch {
    return "";
  }
});
const notes = computed(() => playNotesCount(props.item));

/** Ana hikâye ortalaması geçilince kart rengi değişir: yan içerik mavi, eksiksiz yolu mor, eksiksiz altın */
const phase = computed(() => (props.progress ? progressPhase(props.progress.result) : null));
const cheer = computed(() => {
  const ph = phase.value;
  if (!ph || ph === "main") return null;
  const done = props.completed;
  if (ph === "extra") {
    return {
      icon: "mdi-party-popper",
      text: en.value
        ? done
          ? "Added to your completed games, congrats! You can keep going with the side content."
          : "Looks like you've finished the main story, congrats! You can keep going with the side content."
        : done
          ? "Bitirdiklerine eklendi, tebrikler! Yan içerikleri tüketmeye devam edebilirsin."
          : "Ana hikâyeyi bitirmiş görünüyorsun, tebrikler! Yan içerikleri tüketmeye devam edebilirsin.",
    };
  }
  if (ph === "full") {
    return {
      icon: "mdi-star-four-points-outline",
      text: en.value
        ? "Main story and side content done, congrats! Next up: the full clear."
        : "Ana hikâye ve yan içerikler tamam, tebrikler! Sırada eksiksiz bitirmek var.",
    };
  }
  return {
    icon: "mdi-crown-outline",
    text: en.value ? "Looks like you've fully cleared this game. Legendary!" : "Oyunu eksiksiz bitirmiş görünüyorsun. Efsane!",
  };
});
</script>

<template>
  <article
    class="pwc"
    :class="{ 'pwc--idle': idle, 'pwc--other': other }"
    :data-phase="!idle && phase && phase !== 'main' ? phase : undefined"
    :style="{ animationDelay: `${(index || 0) * 0.06}s` }"
    :tabindex="other ? undefined : 0"
    @click="emit('open', item)"
    @keydown.enter.self="emit('open', item)"
  >
    <div class="pwc__bg" aria-hidden="true">
      <img v-if="cover" :src="cover" alt="" loading="lazy" decoding="async" />
    </div>

    <div class="pwc__poster">
      <img
        v-if="cover"
        :key="cover"
        :src="cover"
        :alt="item.name"
        loading="lazy"
        decoding="async"
        @error="onImgError"
      />
      <span v-else class="pwc__ph">{{ (item.name || "?").charAt(0).toUpperCase() }}</span>
    </div>

    <div class="pwc__body">
      <div v-if="idle" class="pwc__idle" role="status" @click.stop>
        <v-icon :icon="idle.finished ? 'mdi-flag-checkered' : 'mdi-sleep'" size="18" class="pwc__idle-icon" />
        <p class="pwc__idle-text">
          <template v-if="idle.finished">
            {{
              en
                ? `You haven't played this in ${idle.days} days and it looks finished. Move it to your completed games?`
                : `${idle.days} gündür açmadın, bitirmiş gibisin. Bitirdiklerine taşıyalım mı?`
            }}
          </template>
          <template v-else>
            {{
              en
                ? `You haven't played this in ${idle.days} days. Did you drop it?`
                : `${idle.days} gündür bu oyunu açmadın. Bıraktın mı, sarmadı mı?`
            }}
          </template>
        </p>
        <div class="pwc__idle-actions">
          <button v-if="idle.finished" type="button" class="pwc__btn pwc__btn--done" @click="emit('complete', item)">
            <v-icon icon="mdi-check-circle" size="16" />
            <span>{{ en ? "I finished it" : "Bitirdim" }}</span>
          </button>
          <button v-else type="button" class="pwc__btn pwc__btn--remove-text" @click="emit('remove', item)">
            <v-icon icon="mdi-close-circle-outline" size="16" />
            <span>{{ en ? "Dropped it" : "Bıraktım" }}</span>
          </button>
          <button type="button" class="pwc__btn" @click="emit('keep', item)">
            <v-icon icon="mdi-play-circle-outline" size="16" />
            <span>{{ en ? "Still playing" : "Hâlâ oynuyorum" }}</span>
          </button>
        </div>
      </div>
      <p v-if="cheer && !idle && !other" class="pwc__cheer" role="status">
        <v-icon :icon="cheer.icon" size="16" />
        <span>{{ cheer.text }}</span>
      </p>

      <header class="pwc__head">
        <div class="pwc__titles">
          <h3 class="pwc__name">{{ item.name }}</h3>
          <p v-if="meta" class="pwc__meta">{{ meta }}</p>
          <Friend_Hours v-if="friends?.length" :rows="friends" />
        </div>
        <div v-if="!other" class="pwc__actions" @click.stop>
          <button type="button" class="pwc__btn" @click="emit('notes', item)">
            <v-icon icon="mdi-book-open-page-variant-outline" size="16" />
            <span>{{ en ? "Notebook" : "Platin Defter" }}</span>
            <span v-if="notes" class="pwc__count">{{ notes }}</span>
          </button>
        </div>
      </header>

      <Game_Progress :progress="progress" :loading="loading" :completed="completed" :other="other" wide />
      <p v-if="!loading && !progress" class="pwc__empty">
        {{
          other
            ? en
              ? "No playtime data for this game."
              : "Bu oyun için süre verisi yok."
            : en
            ? "No playtime data yet. Link a platform to see your progress against average completion times."
            : "Henüz süre verisi yok. Bir platform bağlarsan ortalama bitirme sürelerine göre ilerlemeni görürsün."
        }}
      </p>
    </div>
  </article>
</template>

<style scoped>
.pwc {
  position: relative;
  display: grid;
  grid-template-columns: 12rem minmax(0, 1fr);
  gap: 1.25rem;
  padding: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  border-radius: 1rem;
  background: color-mix(in srgb, rgb(15 23 42 / 0.6) var(--dk), rgb(255 255 255 / 0.6));
  overflow: hidden;
  cursor: pointer;
  isolation: isolate;
  animation: pwc-in 0.4s ease both;
  transition: border-color 0.2s ease, transform 0.2s ease;
}
.pwc:hover,
.pwc:focus-visible {
  border-color: color-mix(in srgb, rgb(110 231 183 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
  outline: none;
}
.pwc--other {
  cursor: default;
}
.pwc__bg {
  position: absolute;
  inset: 0;
  z-index: -1;
  opacity: 0.22;
}
.pwc__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(28px) saturate(1.3);
  transform: scale(1.2);
}
.pwc__bg::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgb(11 15 25 / 0.55), rgb(11 15 25 / 0.92));
}
.pwc__poster {
  /* Kart boyunca uzar: gövde (çubuklar, başarım) uzadıkça kapağın altında boşluk kalmaz */
  align-self: stretch;
  min-height: 12.5rem;
  border-radius: 0.75rem;
  overflow: hidden;
  background: rgb(var(--ink) / 0.05);
  box-shadow: 0 10px 30px rgb(0 0 0 / calc(0.35 * var(--sh)));
}
.pwc__poster img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;
}
.pwc__ph {
  display: grid;
  place-items: center;
  height: 100%;
  font-size: 2.5rem;
  font-weight: 800;
  color: color-mix(in oklab, rgb(148 163 184) var(--tk), #0b1220);
}
.pwc__body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.pwc__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.pwc__titles {
  min-width: 0;
}
.pwc__name {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.2;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
}
.pwc__meta {
  margin: 0.2rem 0 0;
  font-size: 0.82rem;
  color: color-mix(in oklab, rgb(148 163 184) var(--tk), #0b1220);
}
.pwc__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.pwc__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.25rem;
  padding: 0 0.8rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  border-radius: 0.6rem;
  background: rgb(var(--ink) / 0.05);
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font-size: 0.82rem;
  font-weight: 700;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.pwc__btn:hover {
  background: rgb(var(--ink) / 0.1);
}
.pwc__btn--done {
  border-color: rgb(52 211 153 / 0.4);
  background: rgb(52 211 153 / 0.14);
  color: color-mix(in oklab, #6ee7b7 var(--ck), #0d7252);
}
.pwc__btn--done:hover {
  background: rgb(52 211 153 / 0.24);
}
.pwc__btn--remove {
  padding: 0 0.6rem;
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}
.pwc__btn--remove:hover {
  border-color: rgb(248 113 113 / 0.4);
  background: rgb(248 113 113 / 0.12);
}
.pwc--idle .pwc__poster,
.pwc--idle .pwc__head,
.pwc--idle :deep(.gprog),
.pwc--idle .pwc__empty {
  opacity: 0.45;
  filter: grayscale(0.85);
  transition: opacity 0.2s ease, filter 0.2s ease;
}
.pwc--idle:hover .pwc__poster,
.pwc--idle:hover .pwc__head,
.pwc--idle:hover :deep(.gprog),
.pwc--idle:focus-within .pwc__head {
  opacity: 0.8;
  filter: grayscale(0.3);
}
.pwc--idle .pwc__bg {
  opacity: 0.08;
}
.pwc__idle {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  margin-bottom: 0.85rem;
  padding: 0.6rem 0.75rem;
  border: 1px dashed rgb(251 191 36 / 0.4);
  border-radius: 0.75rem;
  background: rgb(251 191 36 / 0.08);
  cursor: default;
}
.pwc__idle-icon {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}
.pwc__idle-text {
  flex: 1 1 14rem;
  margin: 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
}
.pwc__idle-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.pwc__btn--remove-text {
  border-color: rgb(248 113 113 / 0.35);
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}
.pwc__btn--remove-text:hover {
  background: rgb(248 113 113 / 0.12);
}
/* ---- Aşama renkleri (yalnız tebrik kutusunda; kart kenarlığı değişmez): yan içerik mavi, eksiksiz yolu mor, eksiksiz altın ---- */
.pwc[data-phase] {
  --ph: 96 165 250;
}
.pwc[data-phase="full"] { --ph: 192 132 252; }
.pwc[data-phase="done"] { --ph: 251 191 36; }
.pwc__cheer {
  --ph: 96 165 250;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid rgb(var(--ph) / 0.35);
  border-radius: 0.7rem;
  background: rgb(var(--ph) / 0.1);
  color: rgb(var(--ph));
  font-size: 0.85rem;
  font-weight: 700;
}
.pwc[data-phase="full"] .pwc__cheer { --ph: 192 132 252; }
.pwc[data-phase="done"] .pwc__cheer { --ph: 251 191 36; }
:global(.panel-shell[data-theme="light"] .pwc .pwc__cheer) { color: rgb(30 64 175); }
:global(.panel-shell[data-theme="light"] .pwc[data-phase="full"] .pwc__cheer) { color: rgb(107 33 168); }
:global(.panel-shell[data-theme="light"] .pwc[data-phase="done"] .pwc__cheer) { color: rgb(146 64 14); }
.pwc__count {
  padding: 0 0.35rem;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.12);
  font-size: 0.7rem;
}
.pwc__empty {
  margin: 0.9rem 0 0;
  font-size: 0.85rem;
  color: color-mix(in oklab, rgb(148 163 184) var(--tk), #0b1220);
}
@keyframes pwc-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}
@media (max-width: 599px) {
  /*
   * Mobil: üstte küçük kapak + ad + Defter, altta ilerleme tam genişlikte.
   * Gövde "display: contents" ile ızgaraya açılır; kapak dar sütunda sıkışmış uzun bir şerit olmaz.
   */
  .pwc {
    grid-template-columns: 5.6rem minmax(0, 1fr);
    gap: 0.75rem 0.85rem;
    padding: 0.85rem;
  }
  .pwc__body {
    display: contents;
  }
  .pwc__poster {
    grid-column: 1;
    grid-row: 1;
    align-self: start;
    aspect-ratio: 3 / 4;
    min-height: 0;
    border-radius: 0.6rem;
  }
  .pwc__head {
    grid-column: 2;
    grid-row: 1;
    flex-direction: column;
    align-self: center;
    gap: 0.5rem;
  }
  .pwc__name {
    font-size: 1.05rem;
  }
  .pwc__meta {
    font-size: 0.75rem;
  }
  .pwc__btn {
    min-height: 2rem;
    padding: 0 0.65rem;
    font-size: 0.78rem;
  }
  .pwc__idle,
  .pwc__cheer,
  .pwc__empty,
  .pwc__body :deep(.gprog) {
    grid-column: 1 / -1;
  }
  .pwc__idle,
  .pwc__cheer {
    margin-bottom: 0;
  }
  .pwc__body :deep(.gprog) {
    margin-top: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pwc {
    animation: none;
  }
}
:global(.panel-shell[data-theme="light"] .pwc) {
  border-color: rgb(15 23 42 / 0.1);
  background: rgb(255 255 255 / 0.85);
}
:global(.panel-shell[data-theme="light"] .pwc .pwc__bg::after) {
  background: linear-gradient(90deg, rgb(255 255 255 / 0.6), rgb(255 255 255 / 0.95));
}
:global(.panel-shell[data-theme="light"] .pwc .pwc__name) { color: #0f172a; }
:global(.panel-shell[data-theme="light"] .pwc .pwc__meta),
:global(.panel-shell[data-theme="light"] .pwc .pwc__empty) { color: #475569; }
:global(.panel-shell[data-theme="light"] .pwc .pwc__btn) {
  border-color: rgb(15 23 42 / 0.12);
  background: rgb(15 23 42 / 0.04);
  color: #1e293b;
}
:global(.panel-shell[data-theme="light"] .pwc .pwc__btn--done) { color: #047857; background: rgb(52 211 153 / 0.15); }
:global(.panel-shell[data-theme="light"] .pwc .pwc__btn--remove),
:global(.panel-shell[data-theme="light"] .pwc .pwc__btn--remove-text) { color: #b91c1c; }
:global(.panel-shell[data-theme="light"] .pwc .pwc__idle) { background: rgb(251 191 36 / 0.14); border-color: rgb(180 83 9 / 0.4); }
:global(.panel-shell[data-theme="light"] .pwc .pwc__idle-text) { color: #92400e; }
:global(.panel-shell[data-theme="light"] .pwc .pwc__idle-icon) { color: #b45309; }
</style>
