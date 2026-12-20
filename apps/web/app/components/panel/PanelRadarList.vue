<template>
  <div class="panel-radar">
    <div v-if="loading" class="panel-radar__skeletons">
      <div v-for="i in skeletonCount" :key="i" class="panel-radar__skel" />
    </div>

    <article
      v-for="(item, index) in arr"
      v-else
      :key="item.firestoreId ?? item.id ?? index"
      class="panel-radar__card"
      :class="{
        'panel-radar__card--selected':
          bulkDeleteMode && isItemSelected(item),
        'panel-radar__card--selectable': bulkDeleteMode,
      }"
      :style="{ animationDelay: `${index * 0.05}s` }"
      @click="onCardClick(item)"
    >
      <div class="panel-radar__media">
        <img
          :key="`${itemKey(item)}-${coverFailIndex[itemKey(item)] || 0}`"
          :src="coverSrc(item)"
          :alt="item.name"
          class="panel-radar__img"
          loading="lazy"
          @error="onCoverError(item)"
        />
        <div class="panel-radar__media-fade" aria-hidden="true" />
        <div
          v-if="bulkDeleteMode"
          class="panel-radar__check"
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
        <button
          v-if="onDeleteClick && !bulkDeleteMode"
          type="button"
          class="panel-radar__remove"
          :title="tt('Kaldır')"
          :aria-label="tt('Kaldır')"
          @click.stop="onDeleteClick(item)"
        >
          <v-icon icon="mdi-trash-can-outline" size="18" />
        </button>
      </div>

      <div class="panel-radar__body">
        <div class="panel-radar__top">
          <div v-if="dateParts(item)" class="panel-radar__pill">
            <span class="panel-radar__pill-day">{{ dateParts(item)!.day }}</span>
            <span class="panel-radar__pill-month">{{ dateParts(item)!.month }}</span>
            <span class="panel-radar__pill-year">{{ dateParts(item)!.year }}</span>
          </div>
          <div v-else class="panel-radar__pill panel-radar__pill--tba">
            <span>TBA</span>
          </div>
        </div>

        <h3 class="panel-radar__title">{{ item.name }}</h3>

        <p class="panel-radar__date-line">
          <v-icon icon="mdi-calendar" size="14" />
          {{ fullDateLabel(item) }}
        </p>

        <div v-if="genreLabels(item).length" class="panel-radar__meta">
          <span
            v-for="g in genreLabels(item)"
            :key="g"
            class="panel-radar__tag"
          >
            {{ g }}
          </span>
        </div>

        <div
          v-if="platformIcons(item).length"
          class="panel-radar__platforms"
        >
          <v-icon
            v-for="icon in platformIcons(item)"
            :key="icon"
            :icon="icon"
            size="18"
          />
        </div>

        <div v-if="priceRows(item).length" class="panel-radar__prices">
          <component
            :is="p.url ? 'a' : 'span'"
            v-for="p in priceRows(item)"
            :key="p.store"
            class="panel-radar__price"
            :class="{
              'panel-radar__price--sale': p.discountPct > 0,
              'panel-radar__price--best': p.best,
              'panel-radar__price--approx': p.approx,
            }"
            :title="p.tip || undefined"
            v-bind="
              p.url
                ? {
                    href: p.url,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                  }
                : {}
            "
            @click.stop
          >
            <span v-if="p.best" class="panel-radar__best" :aria-label="tt('En uygun fiyat')">
              <v-icon icon="mdi-fire" size="13" />
            </span>
            <svg
              v-if="p.store === 'epic'"
              class="panel-radar__epic"
              viewBox="0 0 24 24"
              width="16"
              height="16"
              aria-hidden="true"
            >
              <path
                fill="currentColor"
                d="M3.5 1.5h17a1 1 0 0 1 1 1v14.2a1.6 1.6 0 0 1-.7 1.3l-8.2 4.6a1.4 1.4 0 0 1-1.2 0L3.2 18a1.6 1.6 0 0 1-.7-1.3V2.5a1 1 0 0 1 1-1Z"
              />
              <text
                x="12"
                y="9.6"
                text-anchor="middle"
                font-family="Arial, Helvetica, sans-serif"
                font-size="5.4"
                font-weight="900"
                letter-spacing="0.2"
                fill="#0b0f14"
              >EPIC</text>
              <text
                x="12"
                y="15.2"
                text-anchor="middle"
                font-family="Arial, Helvetica, sans-serif"
                font-size="4"
                font-weight="900"
                letter-spacing="0.1"
                fill="#0b0f14"
              >GAMES</text>
            </svg>
            <v-icon v-else :icon="p.icon" size="16" />
            <span class="panel-radar__price-store">{{ p.label }}</span>
            <span
              v-if="p.discountPct > 0"
              class="panel-radar__price-badge"
            >-{{ pctText(p.discountPct) }}</span>
            <s v-if="p.initialText" class="panel-radar__price-old">
              {{ p.initialText }}
            </s>
            <strong class="panel-radar__price-now">{{ p.finalText }}</strong>
          </component>
        </div>
      </div>

      <div
        v-if="livePartsFor(item)"
        class="panel-radar__eta panel-radar__eta--live"
      >
        <strong class="panel-radar__eta-live">
          {{
            pad2(
              livePartsFor(item)!.days * 24 + livePartsFor(item)!.hours
            )
          }}:{{ pad2(livePartsFor(item)!.minutes) }}:{{
            pad2(livePartsFor(item)!.seconds)
          }}
        </strong>
      </div>
      <div
        v-else-if="countdownHeadline(item)"
        class="panel-radar__eta"
        :class="`panel-radar__eta--${countdownTone(item)}`"
      >
        <strong class="panel-radar__eta-value">
          {{ countdownHeadline(item)!.value }}
        </strong>
        <span class="panel-radar__eta-unit">
          {{ countdownHeadline(item)!.unit }}
        </span>
      </div>
    </article>
  </div>
</template>

<script lang="ts" setup>
import {
  formatGameGenreLabels,
  getUniquePlatformIcons,
  resolveGameCardImageCandidates,
} from "~/composables/data/handleData";
import { useSharedCountdownClock } from "~/composables/games/useLiveReleaseCountdown";
import {
  radarGameKey,
  type RadarStorePrice,
} from "~/composables/games/useRadarPrices";
import {
  formatReleaseDate,
  getCountdownHeadline,
  getDateParts,
  getLiveCountdownParts,
  pad2,
  resolveGameReleaseIso,
  shouldShowLiveReleaseCountdown,
} from "~/utils/games/upcomingGames";

const props = withDefaults(
  defineProps<{
    arr: any[];
    loading?: boolean;
    onDeleteClick?: (item: any) => void;
    /** radarGameKey → mağaza fiyatları */
    prices?: Record<string, RadarStorePrice[]>;
    skeletonCount?: number;
    bulkDeleteMode?: boolean;
    isSelected?: (item: any) => boolean;
    onToggleSelect?: (item: any) => void;
  }>(),
  {
    loading: false,
    skeletonCount: 4,
    bulkDeleteMode: false,
  }
);

const coverFailIndex = ref<Record<string, number>>({});

function itemKey(item: any) {
  return String(item?.firestoreId || item?.id || item?.steamAppId || item?.name || "");
}

function coverSrc(item: any) {
  const list = resolveGameCardImageCandidates(item);
  if (!list.length) return "";
  const idx = coverFailIndex.value[itemKey(item)] || 0;
  return list[Math.min(idx, list.length - 1)] || "";
}

function onCoverError(item: any) {
  const key = itemKey(item);
  const list = resolveGameCardImageCandidates(item);
  const cur = coverFailIndex.value[key] || 0;
  if (cur < list.length - 1) {
    coverFailIndex.value = { ...coverFailIndex.value, [key]: cur + 1 };
  }
}

const isItemSelected = (item: any) => props.isSelected?.(item) ?? false;

const onCardClick = (item: any) => {
  if (props.bulkDeleteMode) {
    props.onToggleSelect?.(item);
  }
};

const anyLiveSoon = computed(() =>
  props.arr.some((item) => {
    const iso = resolveGameReleaseIso(item);
    return iso ? shouldShowLiveReleaseCountdown(iso) : false;
  })
);

const { now } = useSharedCountdownClock(anyLiveSoon);

const releaseIso = (item: any) => resolveGameReleaseIso(item);

const dateParts = (item: any) => {
  const iso = releaseIso(item);
  return iso ? getDateParts(iso) : null;
};

const livePartsFor = (item: any) => {
  const iso = releaseIso(item);
  if (!iso) return null;
  const at = new Date(now.value);
  if (!shouldShowLiveReleaseCountdown(iso, at)) return null;
  return getLiveCountdownParts(iso, at);
};

const countdownHeadline = (item: any) => {
  const iso = releaseIso(item);
  return iso ? getCountdownHeadline(iso) : null;
};

const countdownTone = (item: any): "soon" | "mid" | "far" | "past" => {
  const iso = releaseIso(item);
  if (!iso) return "far";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const release = new Date(iso);
  release.setHours(0, 0, 0, 0);
  const diff = Math.round((release.getTime() - today.getTime()) / 86400000);
  if (diff < 0) return "past";
  if (diff <= 7) return "soon";
  if (diff <= 30) return "mid";
  return "far";
};

const fullDateLabel = (item: any) => {
  const iso = releaseIso(item);
  if (!iso) return tt("Çıkış tarihi belli değil");
  return formatReleaseDate(iso);
};

const genreLabels = (item: any) => {
  const line = formatGameGenreLabels(item.genres, 3);
  return line ? line.split(" - ").filter(Boolean) : [];
};

const STORE_ICON: Record<string, string> = {
  steam: "mdi-steam",
  epic: "mdi-alpha-e-box-outline",
  gog: "mdi-alpha-g-box-outline",
  microsoft: "mdi-microsoft-xbox",
  psn: "mdi-sony-playstation",
  ubisoft: "mdi-alpha-u-box-outline",
  ea: "mdi-alpha-e-box-outline",
  battlenet: "mdi-sword-cross",
};
const STORE_ORDER = ["steam", "epic", "microsoft", "psn", "gog"];

const fmtRate = (n: number) =>
  n.toLocaleString(dateLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * En ucuz fiyat başta. TL karşılığı bilinmeyenler (null) sona gider;
 * eşit fiyatta mağaza sırası korunur. En az 2 karşılaştırılabilir fiyat
 * varsa ve hepsi aynı değilse en ucuz olan "En uygun" rozeti alır.
 */
const priceRows = (item: any) => {
  const rows = [...(props.prices?.[radarGameKey(item)] ?? [])].sort((a, b) => {
    const pa = a.amountTry ?? Number.POSITIVE_INFINITY;
    const pb = b.amountTry ?? Number.POSITIVE_INFINITY;
    if (pa !== pb) return pa - pb;
    const ia = STORE_ORDER.indexOf(a.store);
    const ib = STORE_ORDER.indexOf(b.store);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const known = rows.filter((r) => r.amountTry != null);
  const min = known.length ? (known[0]!.amountTry as number) : null;
  const showBest =
    known.length >= 2 && known.some((r) => (r.amountTry as number) > (min as number));

  return rows.map((p) => {
    const best = showBest && p.amountTry != null && p.amountTry === min;
    const tips: string[] = [];
    if (p.approx && p.fxRate) {
      tips.push(
        tt(`Yaklaşık TL fiyatı: {0} fiyatı dolar olarak geliyor, güncel döviz kuruyla (1 USD ≈ {1} TL) TL’ye çevrildi. Gerçek ödeme tutarı farklı olabilir.`, [p.label, fmtRate(p.fxRate)])
      );
    }
    if (best) tips.push(tt("Bu oyun için bulunan en uygun fiyat."));
    if (p.url) tips.push(tt(`{0} mağaza sayfasını aç`, [p.label]));
    return {
      ...p,
      best,
      tip: tips.join(" · "),
      icon: STORE_ICON[p.store] || "mdi-storefront-outline",
    };
  });
};

const platformIcons = (item: any) =>
  (getUniquePlatformIcons(item.platforms) ?? []).filter(Boolean).slice(0, 5);
</script>

<style scoped>
.panel-radar {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  width: 100%;
}

.panel-radar__skeletons {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.panel-radar__skel {
  height: 9.5rem;
  border-radius: 1.1rem;
  background: linear-gradient(
    110deg,
    var(--panel-card, #0c1220) 25%,
    rgb(var(--ink) / 0.06) 45%,
    var(--panel-card, #0c1220) 65%
  );
  background-size: 200% 100%;
  animation: panelRadarShine 1.3s ease-in-out infinite;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.08));
}

@keyframes panelRadarShine {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -80% 0;
  }
}

.panel-radar__card {
  display: grid;
  grid-template-columns: minmax(9rem, 12.5rem) minmax(0, 1fr);
  align-items: stretch;
  overflow: hidden;
  border-radius: 1.15rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
  background: var(--panel-card, #0c1220);
  box-shadow: var(--panel-card-shadow, 0 8px 24px rgb(0 0 0 / 0.22));
  animation: panelRadarIn 0.4s ease forwards;
  opacity: 0;
}

.panel-radar__card:has(.panel-radar__eta) {
  grid-template-columns: minmax(9rem, 12.5rem) minmax(0, 1fr) minmax(6.5rem, 8.5rem);
}

@keyframes panelRadarIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (min-width: 720px) {
  .panel-radar__card {
    grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr);
  }

  .panel-radar__card:has(.panel-radar__eta) {
    grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr) minmax(7.5rem, 10rem);
  }
}

.panel-radar__card:hover {
  border-color: color-mix(in srgb, rgb(105 240 174 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
  box-shadow:
    0 14px 36px rgb(0 0 0 / calc(0.28 * var(--sh))),
    0 0 0 1px color-mix(in srgb, rgb(105 240 174 / 0.12) var(--gk), rgb(37 99 235 / 0.12));
}

.panel-radar__card--selectable {
  cursor: pointer;
}

.panel-radar__card--selected {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.85) var(--gk), rgb(37 99 235 / 0.85));
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35)),
    0 14px 36px rgb(0 0 0 / calc(0.28 * var(--sh)));
}

.panel-radar__check {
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

.panel-radar__media {
  position: relative;
  align-self: stretch;
  min-height: 10.5rem;
  overflow: hidden;
  background: color-mix(in srgb, #0a0e14 var(--dk), #fff);
}

.panel-radar__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center center;
}

.panel-radar__media-fade {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    transparent 35%,
    var(--panel-card, #0c1220) 100%
  );
  pointer-events: none;
}

.panel-radar__body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.4rem;
  min-width: 0;
  padding: 0.95rem 1.05rem 1.05rem;
}

.panel-radar__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.panel-radar__eta {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  min-height: 100%;
  padding: 1rem 0.85rem;
  text-align: center;
  line-height: 1;
  background: rgb(var(--ink) / 0.04);
  border-left: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
}

.panel-radar__eta-value {
  font-size: clamp(2.15rem, 4.8vw, 3.1rem);
  font-weight: 900;
  letter-spacing: -0.04em;
  color: var(--panel-text, #e8eef7);
}

.panel-radar__eta-unit {
  margin-top: 0.55rem;
  max-width: 6.5rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}

.panel-radar__eta--soon {
  background: rgb(255 171 64 / 0.14);
  border-color: rgb(255 171 64 / 0.4);
}

.panel-radar__eta--soon .panel-radar__eta-value {
  color: color-mix(in oklab, #ffb74d var(--ck), #835605);
}

.panel-radar__eta--soon .panel-radar__eta-unit {
  color: color-mix(in oklab, #ffcc80 var(--ck), #815703);
}

.panel-radar__eta--mid {
  background: color-mix(in srgb, rgb(105 240 174 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
  border-color: color-mix(in srgb, rgb(105 240 174 / 0.32) var(--gk), rgb(37 99 235 / 0.32));
}

.panel-radar__eta--mid .panel-radar__eta-value {
  color: var(--panel-accent, #69f0ae);
}

.panel-radar__eta--mid .panel-radar__eta-unit {
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}

.panel-radar__eta--far .panel-radar__eta-value {
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.panel-radar__eta--past {
  opacity: 0.75;
}

.panel-radar__eta--live {
  background: rgb(255 171 64 / 0.14);
  border-color: rgb(255 171 64 / 0.42);
}

.panel-radar__eta-live {
  font-size: clamp(1.05rem, 2.4vw, 1.45rem);
  font-weight: 900;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: color-mix(in oklab, #ffb74d var(--ck), #835605);
  white-space: nowrap;
}

.panel-radar__eta--live .panel-radar__eta-unit {
  color: color-mix(in oklab, #ffcc80 var(--ck), #815703);
}

.panel-radar__pill {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 3.1rem;
  padding: 0.3rem 0.45rem;
  border-radius: 0.65rem;
  background: color-mix(in srgb, rgb(105 240 174 / 0.12) var(--gk), rgb(37 99 235 / 0.12));
  border: 1px solid color-mix(in srgb, rgb(105 240 174 / 0.28) var(--gk), rgb(37 99 235 / 0.28));
  color: var(--panel-accent, #69f0ae);
  line-height: 1.05;
}

.panel-radar__pill--tba {
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--panel-muted, #94a3b8);
  background: var(--panel-soft, rgb(0 0 0 / 0.25));
  border-color: var(--panel-border, rgb(255 255 255 / 0.1));
}

.panel-radar__pill-day {
  font-size: 1rem;
  font-weight: 800;
}

.panel-radar__pill-month {
  font-size: 0.58rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  opacity: 0.85;
}

.panel-radar__pill-year {
  font-size: 0.58rem;
  font-weight: 700;
  opacity: 0.7;
}

.panel-radar__remove {
  position: absolute;
  top: 0.55rem;
  left: 0.55rem;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.2rem;
  height: 2.2rem;
  border-radius: 0.65rem;
  border: 1px solid rgb(var(--ink) / 0.18);
  background: rgb(0 0 0 / 0.55);
  color: #fff;
  cursor: pointer;
  opacity: 0;
  transform: translateY(-4px);
  pointer-events: none;
  transition:
    opacity 0.15s ease,
    transform 0.15s ease,
    background-color 0.15s ease,
    border-color 0.15s ease;
}

.panel-radar__card:hover .panel-radar__remove,
.panel-radar__card:focus-within .panel-radar__remove,
.panel-radar__media:hover .panel-radar__remove {
  opacity: 1;
  transform: none;
  pointer-events: auto;
}

.panel-radar__remove:hover {
  color: #fecaca;
  border-color: rgb(248 113 113 / 0.55);
  background: rgb(239 68 68 / 0.55);
}

.panel-radar__title {
  margin: 0;
  font-size: clamp(1rem, 2.2vw, 1.25rem);
  font-weight: 800;
  line-height: 1.25;
  color: var(--panel-text, #e8eef7);
}

.panel-radar__date-line {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--panel-muted, #94a3b8);
}

.panel-radar__meta,
.panel-radar__platforms {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.panel-radar__platforms {
  color: var(--panel-muted, #94a3b8);
}

.panel-radar__prices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem 0.4rem;
  padding-top: 0.3rem;
  margin-top: 0.15rem;
}

.panel-radar__price--approx .panel-radar__price-now {
  cursor: help;
}

.panel-radar__best {
  position: absolute;
  top: -0.5rem;
  right: -0.35rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.2rem;
  height: 1.2rem;
  border-radius: 50%;
  color: #fff;
  background: linear-gradient(145deg, #fb923c, #ef4444);
  box-shadow: 0 2px 6px rgb(0 0 0 / calc(0.35 * var(--sh)));
  pointer-events: none;
}

.panel-radar__price {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.28rem 0.65rem;
  border-radius: 0.7rem;
  font-size: 0.8rem;
  color: var(--panel-text, #e8eef7);
  text-decoration: none;
  background: var(--panel-soft, rgb(0 0 0 / 0.28));
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.panel-radar__price:hover {
  border-color: rgb(105 240 174 / 0.45);
}

.panel-radar__epic {
  flex-shrink: 0;
  color: var(--panel-text, #e8eef7);
}

.panel-radar__price-store {
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}

.panel-radar__price-now {
  font-weight: 900;
}

.panel-radar__price-old {
  font-size: 0.72rem;
  color: var(--panel-muted, #94a3b8);
}

.panel-radar__price-badge {
  padding: 0.05rem 0.4rem;
  border-radius: 0.4rem;
  font-size: 0.7rem;
  font-weight: 900;
  color: #052e16;
  background: #4ade80;
}

.panel-radar__price--sale {
  border-color: rgb(74 222 128 / 0.45);
  background: rgb(74 222 128 / 0.1);
}

.panel-radar__price--best {
  border-color: rgb(251 146 60 / 0.7);
  background: rgb(251 146 60 / 0.1);
}

.panel-radar__tag {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: lowercase;
  color: var(--panel-text, #e8eef7);
  background: var(--panel-soft, rgb(0 0 0 / 0.28));
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.08));
}

@media (max-width: 599px) {
  /* :has(eta) kuralı daha özgül — mobilde 3 sütuna zorlayıp gövdeyi eziyordu */
  .panel-radar__card,
  .panel-radar__card:has(.panel-radar__eta) {
    grid-template-columns: 1fr;
  }

  .panel-radar__eta {
    min-height: 5.5rem;
    border-left: 0;
    border-top: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  }

  .panel-radar__media {
    min-height: 11rem;
    aspect-ratio: 16 / 9;
  }

  .panel-radar__media-fade {
    background: linear-gradient(
      to top,
      var(--panel-card, #0c1220) 0%,
      transparent 55%
    );
  }

  .panel-radar__remove {
    opacity: 1;
    transform: none;
    pointer-events: auto;
  }
}
</style>
