<template>
  <v-row :dense="display.smAndDown.value" class="game-card-row">
    <!-- Skeleton: gerçek kartla aynı grid + 2:3 oran -->
    <template v-if="loading">
      <v-col
        v-for="i in skeletonCount"
        :key="`game-skel-${i}`"
        :cols="gridCols"
        :sm="gridSm"
        :md="gridMd"
        :lg="gridLg"
        :xl="gridXl"
      >
        <div class="game-card-skeleton" aria-hidden="true">
          <span class="game-card-skeleton__shine" />
          <span class="game-card-skeleton__meta">
            <i />
            <i />
          </span>
        </div>
      </v-col>
    </template>

    <template v-else>
    <v-col
      v-for="(item, index) of arr"
      :key="item.firestoreId ?? index"
      :cols="gridCols"
      :sm="gridSm"
      :md="gridMd"
      :lg="gridLg"
      :xl="gridXl"
    >
      <v-card
        class="game-card game-card--steam bg-transparent rounded-lg transition"
        :class="{
          'cursor-pointer': true,
          'admin-bulk-card-selected': bulkDeleteMode && isItemSelected(item),
        }"
        :style="{ animationDelay: `${index * 0.06}s` }"
        :ripple="false"
        @click="handleCardClick(item)"
      >
        <div class="game-card-image-wrapper">
          <img
            v-if="!showImageFallback(item) && cardImageSrc(item)"
            :key="`${cardKey(item)}-${imgFailIndex[cardKey(item)] || 0}`"
            :src="cardImageSrc(item)"
            class="game-card-img"
            alt=""
            loading="lazy"
            decoding="async"
            @load="onCoverLoad(item, $event)"
            @error="onCardImageError(item, $event)"
          />
          <div class="game-card-overlay" aria-hidden="true" />
          <div
            v-if="showImageFallback(item)"
            class="game-card-img-fallback"
            aria-hidden="true"
          >
            <span>{{ (item.name || "?").charAt(0).toUpperCase() }}</span>
            <small>{{ item.name }}</small>
          </div>

          <div
            v-if="bulkDeleteMode"
            class="game-card-bulk-check"
            aria-hidden="true"
          >
            <v-icon
              :icon="
                isItemSelected(item)
                  ? 'mdi-checkbox-marked'
                  : 'mdi-checkbox-blank-outline'
              "
              :color="isItemSelected(item) ? 'success' : 'grey-lighten-1'"
              size="22"
            />
          </div>

          <div
            v-if="notesCount(item) > 0 && !bulkDeleteMode"
            class="game-card-notes-badge k-dark"
            :title="tt(`Platin Defter · {0} not`, [notesCount(item)])"
          >
            <v-icon icon="mdi-notebook-outline" size="12" />
            {{ notesCount(item) }}
          </div>

          <div
            v-if="showPlayingActions && !bulkDeleteMode"
            class="game-card-actions"
            @click.stop
          >
            <button
              type="button"
              class="game-card-actions__btn game-card-actions__btn--notes"
              @click.stop="emitNotes(item)"
            >
              <v-icon icon="mdi-book-open-page-variant-outline" size="16" />
              <span class="game-card-actions__label">
                <span class="game-card-actions__label-full">{{ tt("Platin Defter") }}</span>
                <span class="game-card-actions__label-short">{{ tt("Defter") }}</span>
              </span>
              <span v-if="notesCount(item)" class="game-card-actions__count">
                {{ notesCount(item) }}
              </span>
            </button>
            <button
              type="button"
              class="game-card-actions__btn game-card-actions__btn--done"
              @click.stop="emitComplete(item)"
            >
              <v-icon icon="mdi-check-circle" size="18" />
              {{ tt("Tamamladım") }}
            </button>
            <button
              type="button"
              class="game-card-actions__btn game-card-actions__btn--remove"
              @click.stop="emitRemove(item)"
            >
              <v-icon icon="mdi-trash-can-outline" size="18" />
              {{ tt("Kaldır") }}
            </button>
          </div>

          <template v-if="!display.xs.value">

            <div v-if="metacriticBadge(item)" class="metacritic-point">
              <v-tooltip :text="tt('Metacritic puanı')" location="top">
                <template #activator="{ props: tipProps }">
                  <span
                    v-bind="tipProps"
                    class="mc-badge"
                    :class="{ 'mc-badge--hot': metacriticBadge(item)!.value >= 90 }"
                    :style="{ '--mc': metacriticBadge(item)!.bg }"
                    :aria-label="`Metacritic ${metacriticBadge(item)!.value}`"
                  >
                    <span class="mc-badge__score">
                      <img
                        v-if="metacriticBadge(item)!.value >= 90"
                        :src="fireAnimation"
                        alt=""
                        class="mc-badge__fire"
                      />{{ metacriticBadge(item)!.value }}
                    </span>
                  </span>
                </template>
              </v-tooltip>
              <v-tooltip
                v-if="item.recommender_name"
                :text="tt(`{0} önerdi`, [item.recommender_name])"
                location="top"
              >
                <template #activator="{ props: tipProps }">
                  <v-icon
                    v-bind="tipProps"
                    class="recommende-icon"
                    size="x-small"
                    color="deep-purple"
                    icon="mdi-thumb-up"
                  />
                </template>
              </v-tooltip>
            </div>
          </template>

          <div class="game-card-info k-dark">
            <div class="game-card-info__top">
              <p
                class="game-card-title default-title-letter font-weight-medium"
                :class="display.xs.value ? 'extra-small-text' : 'text-caption'"
              >
                {{ truncateText(item.name, display.xs.value ? 22 : 28) }}
              </p>
              <span
                v-if="display.xs.value && metacriticBadge(item)"
                class="mc-badge mc-badge--inline"
                :style="{ '--mc': metacriticBadge(item)!.bg }"
              >
                <span class="mc-badge__score">{{ metacriticBadge(item)!.value }}</span>
              </span>
            </div>
            <div class="d-flex align-center ga-2 flex-wrap">
              <p
                class="text-caption text-grey-lighten-1 game-card-meta mb-0"
                :class="{ 'game-card-meta--genres': props.metaFormat === 'year-genres' }"
              >
                {{
                  props.metaFormat === "year-genres"
                    ? formatGameYearAndGenres(item)
                    : formatGameReleaseYear(item)
                }}
              </p>
            </div>

            <div class="game-card-hover-details d-flex flex-wrap align-center ga-1 mt-1">
              <template v-for="icon in getUniquePlatformIcons(item.platforms)" :key="icon">
                <v-icon v-if="icon" size="x-small" color="grey-lighten-1" :icon="icon" />
              </template>
              <template v-if="props.metaFormat !== 'year-genres'">
                <v-chip
                  v-for="(genre, index) in item.genres?.slice(0, 2)"
                  :key="index"
                  size="x-small"
                  variant="tonal"
                  :ripple="false"
                  :text="truncateText(genre.name, 10)"
                />
              </template>
            </div>
            <!-- Kartın altına ek bilgi (ör. oynama oranı) -->
            <slot name="extra" :item="item" />
          </div>
        </div>
      </v-card>
    </v-col>
    </template>
  </v-row>
</template>

<script lang="ts" setup>
import fireAnimationSrc from "~/assets/img/fire_anim.gif";
import { truncateText } from "~/composables/core/basicFunc";
import {
  formatGameReleaseYear,
  formatGameYearAndGenres,
  getMetacriticBadge,
  getUniquePlatformIcons,
  resolveGameCardImageCandidates,
} from "~/composables/data/handleData";
import { playNotesCount } from "~/composables/core/playNotes";
import {
  clearPortraitCoverFit,
  syncPortraitCoverFit,
} from "~/utils/games/portraitCoverFit";
import { usePortraitCovers } from "~/composables/games/usePortraitCovers";

/** Yatay kapak → dikey kartta blur zemin + ortada poster */
const gameCardCoverFit = {
  mediaSelector: ".game-card-image-wrapper",
  imgBaseClass: "game-card-img",
  bleedClass: "game-card-img--bleed",
  fgClass: "game-card-img--fg",
  mediaWideClass: "game-card-image-wrapper--wide",
} as const;

const props = withDefaults(
  defineProps<{
    arr: any[];
    loading: boolean;
    onRowClick: (item: any) => void;
    bulkDeleteMode?: boolean;
    isSelected?: (item: any) => boolean;
    onToggleSelect?: (item: any) => void;
    /** default | comfortable | admin-grid: geniş panelde daha çok sütun */
    density?: "default" | "comfortable" | "admin-grid";
    /** year: sadece yıl | year-genres: "2026 · aksiyon - nişancı - indie" */
    metaFormat?: "year" | "year-genres";
    /** Hover’da Tamamladım / Kaldır overlay (şu an oynadıklarım) */
    showPlayingActions?: boolean;
    onCompleteClick?: (item: any) => void;
    onRemoveClick?: (item: any) => void;
    onNotesClick?: (item: any) => void;
  }>(),
  { density: "default", metaFormat: "year", showPlayingActions: false }
);

const emitComplete = (item: any) => props.onCompleteClick?.(item);
const emitRemove = (item: any) => props.onRemoveClick?.(item);
const emitNotes = (item: any) => props.onNotesClick?.(item);
const notesCount = (item: any) => playNotesCount(item);

/** Steam library tarzı: büyük ekranda daha çok sütun → kartlar şişmez */
const gridCols = computed(() => 6);
const gridSm = computed(() => {
  if (props.density === "admin-grid") return 6;
  return 4;
});
const gridMd = computed(() => {
  if (props.density === "admin-grid") return 4;
  return 3;
});
const gridLg = computed(() => {
  if (props.density === "admin-grid") return 2;
  if (props.density === "comfortable") return 2;
  return 3;
});
const gridXl = computed(() => 2);

const display = useDisplay();
const fireAnimation = fireAnimationSrc;

/** Gerçek grid ile aynı satır doluluğu (xl’de 6 sütun → 12 placeholder) */
const skeletonCount = computed(() => {
  if (display.xlAndUp.value) return 12;
  if (display.lgAndUp.value) return props.density === "default" ? 8 : 12;
  if (display.mdAndUp.value) return 8;
  if (display.smAndUp.value) return 6;
  return 4;
});

const metacriticBadge = (item: any) => getMetacriticBadge(item?.metacritic);

const isItemSelected = (item: any) => props.isSelected?.(item) ?? false;

const imgFailIndex = ref<Record<string, number>>({});

function cardKey(item: any) {
  return String(item?.firestoreId || item?.id || item?.steamAppId || item?.name || "");
}

/* Yatay görselli oyunda IGDB'nin dikey kapağı öne geçer; yüklenemezse eski sıraya dönülür */
const portrait = usePortraitCovers();
const portraitBroken = ref(new Set<string>());
const portraitOf = (item: any) => {
  const url = portrait.coverFor(item?.name);
  return url && !portraitBroken.value.has(cardKey(item)) ? url : null;
};

function cardImageSrc(item: any) {
  const p = portraitOf(item);
  if (p) return p;
  const candidates = resolveGameCardImageCandidates(item);
  const idx = imgFailIndex.value[cardKey(item)] || 0;
  return candidates[Math.min(idx, candidates.length - 1)] || candidates[0] || "";
}

function onCoverLoad(item: any, e: Event) {
  const el = e.target as HTMLImageElement;
  syncPortraitCoverFit(el, gameCardCoverFit);
  if (el.naturalWidth / (el.naturalHeight || 1) > 1.15 && !portraitOf(item)) portrait.want(item?.name);
}

function onCardImageError(item: any, e?: Event) {
  if (e?.target instanceof HTMLImageElement) {
    clearPortraitCoverFit(e.target, gameCardCoverFit);
  }
  const key = cardKey(item);
  if (portraitOf(item)) {
    portraitBroken.value = new Set([...portraitBroken.value, key]);
    return;
  }
  const candidates = resolveGameCardImageCandidates(item);
  const cur = imgFailIndex.value[key] || 0;
  if (cur < candidates.length - 1) {
    imgFailIndex.value = { ...imgFailIndex.value, [key]: cur + 1 };
  } else {
    imgFailIndex.value = { ...imgFailIndex.value, [key]: candidates.length };
  }
}

function showImageFallback(item: any) {
  const key = cardKey(item);
  const candidates = resolveGameCardImageCandidates(item);
  return (imgFailIndex.value[key] || 0) >= candidates.length;
}

const handleCardClick = (item: any) => {
  if (props.bulkDeleteMode) {
    props.onToggleSelect?.(item);
    return;
  }
  props.onRowClick(item);
};
</script>

<style scoped>
.game-card {
  position: relative;
  overflow: hidden;
  width: 100%;
  border-radius: 10px !important;
  background: color-mix(in srgb, #0e1218 var(--dk), #fff) !important;
  border: 1px solid rgb(var(--ink) / 0.06);
}

.game-card::before {
  display: none;
}

.game-card-image-wrapper {
  position: relative;
  isolation: isolate;
  aspect-ratio: 2 / 3;
  overflow: hidden;
  border-radius: 10px;
  background: color-mix(in srgb, #0a0e14 var(--dk), #fff);
  line-height: 0;
}

.game-card-image-wrapper--wide {
  background: color-mix(in srgb, #05080c var(--dk), #fff);
}

.game-card-img-fallback {
  position: absolute;
  inset: 0;
  z-index: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.85rem;
  text-align: center;
  background:
    radial-gradient(ellipse 70% 50% at 50% 30%, color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16)), transparent 60%),
    linear-gradient(160deg, color-mix(in srgb, #121a28 var(--dk), #fff), color-mix(in srgb, #0a0e14 var(--dk), #fff) 70%);
}

.game-card-img-fallback span {
  display: inline-flex;
  width: 2.75rem;
  height: 2.75rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.85rem;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.14) var(--gk), rgb(37 99 235 / 0.14));
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.28) var(--gk), rgb(37 99 235 / 0.28));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 1.25rem;
  font-weight: 900;
}

.game-card-img-fallback small {
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.78rem;
  font-weight: 700;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.game-card-image-wrapper::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(0, 0, 0, 0.15) 0%,
    transparent 28%,
    transparent 48%,
    rgba(0, 0, 0, 0.55) 72%,
    rgba(0, 0, 0, 0.92) 100%
  );
}

.game-card-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 18%;
  display: block;
  border: 0;
  z-index: 0;
}

/*
  Dinamik bleed/fg img scoped attr almaz → :deep zorunlu
  Yatay kapak: blur zemin + ortada poster; dikey: normal cover
*/
.game-card-image-wrapper :deep(.game-card-img--bleed) {
  position: absolute;
  inset: -12% !important;
  width: auto !important;
  height: auto !important;
  min-width: 124%;
  min-height: 124%;
  object-fit: cover;
  object-position: center;
  filter: blur(8px) brightness(0.55) saturate(1.15);
  transform: none !important;
  z-index: 0;
  pointer-events: none;
}

.game-card-image-wrapper :deep(.game-card-img--fg) {
  position: absolute;
  inset: auto !important;
  top: 50% !important;
  left: 50% !important;
  width: 92% !important;
  height: auto !important;
  max-height: 52%;
  object-fit: contain;
  object-position: center;
  transform: translate(-50%, -52%) !important;
  border-radius: 8px;
  box-shadow:
    0 10px 28px rgb(0 0 0 / calc(0.45 * var(--sh))),
    0 0 0 1px rgb(var(--ink) / 0.1);
  filter: brightness(1) contrast(1.02) saturate(1.05);
  z-index: 1;
}

.game-card:hover :deep(.game-card-img--fg) {
  transform: translate(-50%, -52%) scale(1.03) !important;
}

.game-card-image-wrapper--wide::before,
.game-card-image-wrapper--wide .game-card-overlay {
  z-index: 2;
}

.game-card-skeleton {
  position: relative;
  width: 100%;
  aspect-ratio: 2 / 3;
  border-radius: 10px;
  overflow: hidden;
  background: linear-gradient(145deg, color-mix(in srgb, #1a222c var(--dk), #fff) 0%, color-mix(in srgb, #12171e var(--dk), #fff) 55%, color-mix(in srgb, #0e1319 var(--dk), #fff) 100%);
  border: 1px solid rgb(var(--ink) / 0.06);
  box-shadow: 0 6px 18px rgb(0 0 0 / calc(0.28 * var(--sh)));
}

.game-card-skeleton__shine {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    110deg,
    transparent 25%,
    rgb(var(--ink) / 0.07) 45%,
    transparent 65%
  );
  background-size: 200% 100%;
  animation: gameCardSkeletonShine 1.35s ease-in-out infinite;
}

.game-card-skeleton__meta {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 12px;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.game-card-skeleton__meta i {
  display: block;
  height: 0.7rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.14);
}

.game-card-skeleton__meta i:first-child {
  width: 72%;
}

.game-card-skeleton__meta i:last-child {
  width: 38%;
  height: 0.55rem;
  opacity: 0.75;
}

@keyframes gameCardSkeletonShine {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -80% 0;
  }
}

html.dark .game-card-skeleton,
.v-theme--dark .game-card-skeleton {
  background: linear-gradient(145deg, color-mix(in srgb, #1a222c var(--dk), #fff) 0%, color-mix(in srgb, #12171e var(--dk), #fff) 55%, color-mix(in srgb, #0e1319 var(--dk), #fff) 100%);
}

html:not(.dark) .game-card-skeleton {
  background: linear-gradient(145deg, #e8eef2 0%, #d8e0e6 55%, #cfd8df 100%);
  border-color: rgba(15, 23, 42, 0.08);
}

html:not(.dark) .game-card-skeleton__shine {
  background: linear-gradient(
    110deg,
    transparent 25%,
    rgba(255, 255, 255, 0.55) 45%,
    transparent 65%
  );
  background-size: 200% 100%;
}

html:not(.dark) .game-card-skeleton__meta i {
  background: rgba(15, 23, 42, 0.12);
}

.game-card-info {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 2;
  padding: 10px 10px 11px !important;
  background: transparent !important;
  border: none !important;
  border-radius: 0 !important;
  backdrop-filter: none !important;
}

.game-card-info__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.4rem;
}

.game-card-title {
  margin: 0;
  line-height: 1.25;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-width: 0;
  flex: 1;
}

.game-card-meta--genres {
  line-height: 1.35;
  text-transform: lowercase;
}

.game-card-hover-details {
  opacity: 0;
  max-height: 0;
  transition: opacity 0.25s ease, max-height 0.25s ease;
  overflow: hidden;
}

.game-card:hover .game-card-hover-details {
  opacity: 1;
  max-height: 56px;
}

/* Oynama aksiyonları varken alt genre şeridini gizle */
.game-card:has(.game-card-actions):hover .game-card-hover-details {
  opacity: 0;
  max-height: 0;
}

.game-card-actions {
  position: absolute;
  inset: 0;
  z-index: 12;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  padding: 0.85rem;
  border-radius: inherit;
  background: color-mix(in srgb, rgb(7 11 20 / 0.42) var(--dk), rgb(255 255 255 / 0.42));
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease;
}

.game-card:hover .game-card-actions,
.game-card:focus-within .game-card-actions {
  opacity: 1;
  pointer-events: auto;
}

.game-card-actions__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  box-sizing: border-box;
  width: 10.5rem;
  max-width: 100%;
  min-height: 2.35rem;
  padding: 0.45rem 0.75rem;
  border-radius: 0.75rem;
  border: 1px solid transparent;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.01em;
  cursor: pointer;
  transform: translateY(6px);
  transition:
    transform 0.2s ease,
    background 0.15s ease,
    border-color 0.15s ease,
    filter 0.15s ease,
    box-shadow 0.15s ease;
}

.game-card:hover .game-card-actions__btn,
.game-card:focus-within .game-card-actions__btn {
  transform: translateY(0);
}

.game-card-actions__btn--notes {
  gap: 0.3rem;
  padding-inline: 0.55rem;
  font-size: 0.7rem;
  white-space: nowrap;
  background: transparent;
  color: color-mix(in oklab, #40c4ff var(--ck), #01698f);
  border-color: #40c4ff;
  box-shadow: none;
}

.game-card-actions__label {
  flex: 0 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Dar (mobil) kartlarda uzun etiket sığmayıp tamamen kayboluyordu */
.game-card-actions__label-short {
  display: none;
}

@media (max-width: 599px) {
  .game-card-actions {
    padding: 0.6rem;
    gap: 0.45rem;
  }
  .game-card-actions__btn--notes {
    gap: 0.3rem;
    padding-inline: 0.5rem;
  }
  /* Kısa etiket asla kırpılmasın / kaybolmasın */
  .game-card-actions__label {
    flex: 0 0 auto;
    overflow: visible;
    text-overflow: clip;
  }
  .game-card-actions__label-full {
    display: none;
  }
  .game-card-actions__label-short {
    display: inline;
  }
}

.game-card-actions__btn--notes:hover {
  background: rgba(64, 196, 255, 0.14);
  color: color-mix(in oklab, #7adfff var(--ck), #006b84);
  border-color: #7adfff;
  box-shadow:
    0 10px 24px rgb(64 196 255 / 0.35),
    0 2px 0 rgb(64 196 255 / 0.25);
  transform: translateY(-2px);
  filter: none;
}

.game-card:hover .game-card-actions__btn--notes:hover,
.game-card:focus-within .game-card-actions__btn--notes:hover {
  transform: translateY(-2px);
}

.game-card-actions__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.15rem;
  height: 1.15rem;
  padding: 0 0.3rem;
  border-radius: 999px;
  background: rgba(64, 196, 255, 0.18);
  color: color-mix(in oklab, #40c4ff var(--ck), #01698f);
  font-size: 0.65rem;
  font-weight: 800;
}

.game-card-actions__btn--done {
  background: #69f0ae;
  color: #07140f;
  box-shadow: 0 8px 20px rgb(105 240 174 / 0.28);
}

.game-card-actions__btn--done:hover {
  filter: brightness(1.06);
}

.game-card-actions__btn--remove {
  background: color-mix(in srgb, rgb(15 23 42 / 0.72) var(--dk), rgb(255 255 255 / 0.72));
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  border-color: rgb(var(--ink) / 0.18);
}

.game-card-actions__btn--remove:hover {
  background: rgb(239 68 68 / 0.22);
  border-color: rgb(248 113 113 / 0.55);
  color: color-mix(in oklab, #fecaca var(--ck), #90474a);
}

.game-card-notes-badge {
  position: absolute;
  bottom: 10px;
  right: 8px;
  z-index: 10;
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  min-height: 1.35rem;
  padding: 0.15rem 0.4rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgb(4 16 24 / 0.88) var(--dk), rgb(255 255 255 / 0.88));
  border: 1px solid rgb(64 196 255 / 0.5);
  color: color-mix(in oklab, #40c4ff var(--ck), #01698f);
  font-size: 0.65rem;
  font-weight: 800;
  box-shadow: 0 4px 12px rgb(0 0 0 / calc(0.4 * var(--sh)));
  pointer-events: none;
}

.game-card:hover .game-card-notes-badge {
  opacity: 0;
}

/* Metacritic — resmi kutu, hover’da kare border yok */
.metacritic-point {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  border: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  background: transparent !important;
  transform: none !important;
}

/* Metacritic: koyu cam zemin, puan rengi (yeşil / sarı / kırmızı) kenarlık ve yazıda */
.mc-badge {
  --mc: #66cc33;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-width: 2.6rem;
  padding: 0.28rem 0.45rem 0.3rem;
  border: 1px solid color-mix(in srgb, var(--mc) 65%, transparent);
  border-radius: 0.7rem;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--mc) 22%, transparent), color-mix(in srgb, var(--mc) 6%, transparent)),
    color-mix(in srgb, rgb(8 12 18 / 0.78) var(--dk), rgb(255 255 255 / 0.78));
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  box-shadow: 0 6px 16px rgb(0 0 0 / calc(0.45 * var(--sh)));
  line-height: 1;
}
.mc-badge__label {
  color: color-mix(in oklab, rgb(203 213 225 / 0.75) var(--tn), rgb(11 18 32 / 0.95));
  font-size: 0.5rem;
  font-weight: 800;
  letter-spacing: 0.14em;
}
.mc-badge__score {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: color-mix(in srgb, var(--mc) 70%, color-mix(in oklab, white var(--tn), #0f172a));
  font-size: 0.95rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.mc-badge--inline {
  flex-direction: row;
  min-width: 1.9rem;
  padding: 0.2rem 0.4rem;
  border-radius: 0.5rem;
  flex-shrink: 0;
  box-shadow: none;
}
.mc-badge--inline .mc-badge__score {
  font-size: 0.72rem;
}
.mc-badge--hot {
  box-shadow:
    0 6px 16px rgb(0 0 0 / calc(0.45 * var(--sh))),
    0 0 14px color-mix(in srgb, var(--mc) 35%, transparent);
}
.mc-badge__fire {
  width: 12px;
  height: 12px;
  object-fit: contain;
}

.admin-bulk-card-selected {
  outline: 2px solid color-mix(in srgb, rgba(105, 240, 174, 0.85) var(--gk), rgb(37 99 235 / 0.85));
  outline-offset: 2px;
  box-shadow: 0 0 20px color-mix(in srgb, rgba(105, 240, 174, 0.15) var(--gk), rgb(37 99 235 / 0.15));
}

.game-card-bulk-check {
  position: absolute;
  top: 0.55rem;
  left: 0.55rem;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.85rem;
  height: 1.85rem;
  border-radius: 0.45rem;
  background: color-mix(in srgb, rgba(8, 12, 18, 0.72) var(--dk), rgb(255 255 255 / 0.72));
  border: 1px solid rgb(var(--ink) / 0.12);
  backdrop-filter: blur(6px);
}

@media (max-width: 599px) {
  .game-card:hover .game-card-hover-details {
    opacity: 0;
    max-height: 0;
  }

  .game-card:hover {
    transform: none !important;
    box-shadow: 0 4px 16px rgb(0 0 0 / calc(0.35 * var(--sh))) !important;
  }

  .game-card:hover .game-card-img:not(.game-card-img--bleed):not(.game-card-img--fg) {
    transform: none !important;
  }

  .game-card:hover .game-card-overlay {
    opacity: 0 !important;
  }

  .game-card:hover .metacritic-point {
    transform: none !important;
  }

  /* Mobilde hover yok — aksiyonlar hafif görünür kalsın */
  .game-card-actions {
    opacity: 1;
    pointer-events: auto;
    background: linear-gradient(
      to top,
      rgb(7 11 20 / 0.88) 0%,
      rgb(7 11 20 / 0.35) 55%,
      transparent 100%
    );
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    justify-content: flex-end;
    padding-bottom: 0.75rem;
  }

  .game-card-actions__btn {
    transform: none;
    min-height: 2.1rem;
    font-size: 0.72rem;
  }
}
</style>
