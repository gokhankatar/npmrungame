<script setup lang="ts">
import type {
  DiscoverFeedItem,
  DiscoverFeedPlatform,
} from "~/composables/social/useDiscoverSocial";
import { formatDiscoverFeedRelative } from "~/utils/social/discoverFeed";
import {
  trophyTypeColor,
  type PsnTrophyType,
} from "~/utils/games/lastAchievement";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

const props = defineProps<{
  item: DiscoverFeedItem;
  index?: number;
  /** true: link değil düz kart (örn. profil sayfasındaki son başarım) */
  plain?: boolean;
}>();

const NuxtLinkComp = resolveComponent("NuxtLink");
const rowTag = computed(() => (props.plain ? "div" : NuxtLinkComp));
const rowLink = computed(() =>
  props.plain ? {} : { to: `/oyuncu/${props.item.uid}` }
);

const coverFailIndex = ref(0);

const candidates = computed(() => {
  if (props.item.coverCandidates?.length) return props.item.coverCandidates;
  const c = String(props.item.cover || "").trim();
  return c ? [c] : [];
});

const thumbSrc = computed(() => {
  if (!candidates.value.length) return "";
  if (coverFailIndex.value >= candidates.value.length) return "";
  return candidates.value[coverFailIndex.value] || "";
});

function onThumbError() {
  coverFailIndex.value += 1;
}

const relative = computed(() => formatDiscoverFeedRelative(props.item.atMs));

const thumbIcon = computed(() => {
  if (props.item.type === "completed") return "mdi-flag-checkered";
  if (props.item.type === "radar") return "mdi-radar";
  if (props.item.type === "steam_live") return "mdi-circle";
  if (props.item.type === "achievement") return "mdi-trophy";
  return "mdi-gamepad-variant";
});

const isAchievement = computed(() => props.item.type === "achievement");

const platform = computed<DiscoverFeedPlatform | null>(() => {
  if (props.item.platform) return props.item.platform;
  if (props.item.livePlatform === "psn") return "psn";
  if (props.item.livePlatform === "xbox") return "xbox";
  if (props.item.type === "steam_live") return "steam";
  return null;
});

function platformLabel(p: DiscoverFeedPlatform | null) {
  if (p === "steam") return "Steam";
  if (p === "psn") return "PlayStation";
  if (p === "xbox") return "Xbox";
  if (p === "nintendo") return "Nintendo";
  if (p === "epic") return "Epic";
  return "";
}

function platformIcon(p: DiscoverFeedPlatform | null) {
  if (p === "steam") return "mdi-steam";
  if (p === "psn") return "mdi-sony-playstation";
  if (p === "xbox") return "mdi-microsoft-xbox";
  if (p === "nintendo") return "mdi-nintendo-switch";
  if (p === "epic") return "mdi-alpha-e-circle";
  return "mdi-gamepad-variant";
}

function platformWhere(p: DiscoverFeedPlatform | null) {
  if (p === "steam") return "Steam’de";
  if (p === "psn") return "PlayStation’da";
  if (p === "xbox") return "Xbox’ta";
  if (p === "nintendo") return "Nintendo’da";
  if (p === "epic") return "Epic’te";
  return "";
}

function medalLabel(t: PsnTrophyType | null | undefined) {
  if (t === "platinum") return tt("Platin");
  if (t === "gold") return tt("Altın");
  if (t === "silver") return tt("Gümüş");
  if (t === "bronze") return tt("Bronz");
  return "";
}

const medal = computed(() =>
  props.item.trophyType ? medalLabel(props.item.trophyType) : ""
);

const rarityLabel = computed(() => {
  const n = props.item.rarityPercent;
  if (n == null || !Number.isFinite(n) || n <= 0) return "";
  if (n >= 10) return `${Math.round(n)}%`;
  return `${(Math.round(n * 10) / 10).toFixed(1)}%`;
});

const achTitle = computed(
  () => props.item.achievementName || props.item.gameName
);
</script>

<template>
  <!-- PSN — profildeki kupa kartı (madalya paneli + cümle) -->
  <component
    :is="rowTag"
    v-if="isAchievement && platform === 'psn'"
    v-bind="rowLink"
    class="dff-psn"
    :data-medal="item.trophyType || 'bronze'"
    :style="{
      '--i': index ?? 0,
      '--medal': trophyTypeColor(item.trophyType || 'bronze'),
    }"
  >
    <span class="dff-psn__wm" aria-hidden="true">
      <v-icon icon="mdi-sony-playstation" size="118" />
    </span>
    <div class="dff-psn__main">
      <div class="dff-psn__icon-wrap">
        <img
          v-if="thumbSrc"
          class="dff-psn__icon"
          :src="thumbSrc"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
          @error="onThumbError"
        />
        <span v-else class="dff-psn__icon dff-psn__icon--fb" aria-hidden="true">
          <v-icon icon="mdi-trophy" size="26" />
        </span>
        <span v-if="rarityLabel" class="dff-psn__rate">{{ rarityLabel }}</span>
      </div>
      <div class="dff-psn__body">
        <p class="dff-psn__line">
          <img
            v-if="!plain && item.photoURL"
            :src="item.photoURL"
            alt=""
            class="dff-psn__av"
          />
          <span v-else-if="!plain" class="dff-psn__av dff-psn__av--fb">{{
            item.displayName.slice(0, 1)
          }}</span>
          <span>
            <template v-if="!plain"><strong>{{ item.displayName }}</strong>{{ " " }}</template>
            <em>{{ item.gameName }}</em>
            {{ isEnglish() ? "· earned this" : "oyununda bu" }}
            <template v-if="medal">
              <span class="dff-psn__medal-inline">{{
                medal.toLowerCase()
              }}</span>
            </template>
            {{ isEnglish() ? "achievement" : "başarımı kazandı" }}
          </span>
        </p>
        <div class="dff-psn__title-row">
          <strong class="dff-psn__name">{{ achTitle }}</strong>
          <v-icon icon="mdi-check-circle" size="18" color="#69f0ae" />
        </div>
        <div class="dff-psn__meta">
          <span class="dff-psn__medal">
            <v-icon icon="mdi-trophy" size="14" />
            {{ medal || (isEnglish() ? "Trophy" : "Kupa") }}
          </span>
          <span class="dff-psn__plat">
            <v-icon icon="mdi-sony-playstation" size="13" />
            PlayStation
          </span>
          <time
            v-if="relative"
            :datetime="new Date(item.atMs).toISOString()"
            >{{ relative }}</time
          >
        </div>
      </div>
    </div>
    <aside class="dff-psn__side" aria-hidden="true">
      <div class="dff-psn__side-medal">
        <v-icon icon="mdi-trophy" size="22" />
        <em>{{ medal || tt("Kazanıldı") }}</em>
      </div>
      <p v-if="item.achievementDescription" class="dff-psn__side-desc">
        {{ item.achievementDescription }}
      </p>
      <p v-else class="dff-psn__side-desc">{{ item.gameName }}</p>
    </aside>
  </component>

  <component
    :is="rowTag"
    v-else-if="isAchievement && platform === 'xbox'"
    v-bind="rowLink"
    class="dff-toast dff-toast--xbox"
    :style="{ '--i': index ?? 0 }"
  >
    <span class="dff-toast__wm" aria-hidden="true">
      <v-icon icon="mdi-microsoft-xbox" size="118" />
    </span>
    <div class="dff-toast__icon-wrap">
      <img
        v-if="thumbSrc"
        class="dff-toast__icon"
        :src="thumbSrc"
        alt=""
        loading="lazy"
        referrerpolicy="no-referrer"
        @error="onThumbError"
      />
      <div v-else class="dff-toast__glyph" aria-hidden="true">
        <v-icon icon="mdi-trophy-variant" size="28" />
      </div>
      <span v-if="rarityLabel" class="dff-toast__rate">{{ rarityLabel }}</span>
    </div>
    <div class="dff-toast__body">
      <div class="dff-toast__who">
        <img
          v-if="!plain && item.photoURL"
          :src="item.photoURL"
          alt=""
          class="dff-toast__av"
        />
        <span v-else-if="!plain" class="dff-toast__av dff-toast__av--fb">{{
          item.displayName.slice(0, 1)
        }}</span>
        <div class="dff-toast__copy">
          <p class="dff-toast__line">
            <template v-if="!plain"><strong>{{ item.displayName }}</strong>{{ " " }}</template>
            <template v-if="isEnglish()">
              earned <b>{{ achTitle }}</b> in <em>{{ item.gameName }}</em>
            </template>
            <template v-else>
              <em>{{ item.gameName }}</em>
              oyununda
              <b>{{ achTitle }}</b>
              isimli başarımı kazandı
            </template>
          </p>
          <p v-if="item.achievementDescription" class="dff-toast__desc">
            {{ item.achievementDescription }}
          </p>
          <time
            v-if="relative"
            class="dff-toast__time"
            :datetime="new Date(item.atMs).toISOString()"
            >{{ relative }}</time
          >
        </div>
      </div>
    </div>
    <span
      v-if="item.gamerscore"
      class="dff-toast__gs"
      :title="`${item.gamerscore} Gamerscore`"
    >
      <v-icon
        class="dff-toast__gs-ico"
        icon="mdi-alpha-g-circle"
        size="18"
      />
      <em>{{ item.gamerscore }}</em>
    </span>
  </component>

  <component
    :is="rowTag"
    v-else-if="isAchievement && platform === 'steam'"
    v-bind="rowLink"
    class="dff-steam"
    :style="{ '--i': index ?? 0 }"
  >
    <span class="dff-steam__wm" aria-hidden="true">
      <v-icon icon="mdi-steam" size="118" />
    </span>
    <div class="dff-steam__icon-wrap">
      <img
        v-if="thumbSrc"
        class="dff-steam__icon"
        :src="thumbSrc"
        alt=""
        loading="lazy"
        referrerpolicy="no-referrer"
        @error="onThumbError"
      />
      <span
        v-else
        class="dff-steam__icon dff-steam__icon--fb"
        aria-hidden="true"
      >
        <v-icon icon="mdi-trophy" size="26" />
      </span>
      <span v-if="rarityLabel" class="dff-steam__rate">{{ rarityLabel }}</span>
    </div>
    <div class="dff-steam__body">
      <div class="dff-steam__who">
        <img
          v-if="!plain && item.photoURL"
          :src="item.photoURL"
          alt=""
          class="dff-steam__av"
        />
        <span v-else-if="!plain" class="dff-steam__av dff-steam__av--fb">{{
          item.displayName.slice(0, 1)
        }}</span>
        <div class="dff-steam__copy">
          <p class="dff-steam__line">
            <template v-if="!plain"><strong>{{ item.displayName }}</strong>{{ " " }}</template>
            <template v-if="isEnglish()">
              earned <b>{{ achTitle }}</b> in <em>{{ item.gameName }}</em>
            </template>
            <template v-else>
              <em>{{ item.gameName }}</em>
              oyununda
              <b>{{ achTitle }}</b>
              isimli başarımı kazandı
            </template>
          </p>
          <p v-if="item.achievementDescription" class="dff-steam__desc">
            {{ item.achievementDescription }}
          </p>
          <time
            v-if="relative"
            class="dff-steam__time"
            :datetime="new Date(item.atMs).toISOString()"
            >{{ relative }}</time
          >
        </div>
      </div>
    </div>
  </component>

  <component
    :is="rowTag"
    v-else-if="isAchievement && platform === 'epic'"
    v-bind="rowLink"
    class="dff-epic"
    :style="{ '--i': index ?? 0 }"
  >
    <span class="dff-epic__wm" aria-hidden="true">
      <v-icon :icon="EPIC_GAMES_ICON" size="118" />
    </span>
    <div class="dff-epic__icon-wrap">
      <img
        v-if="thumbSrc"
        class="dff-epic__icon"
        :src="thumbSrc"
        alt=""
        loading="lazy"
        referrerpolicy="no-referrer"
        @error="onThumbError"
      />
      <div v-else class="dff-epic__glyph" aria-hidden="true">
        <v-icon icon="mdi-trophy" size="26" />
      </div>
      <span v-if="rarityLabel" class="dff-epic__rate">{{ rarityLabel }}</span>
    </div>
    <div class="dff-epic__body">
      <div class="dff-epic__who">
        <img
          v-if="!plain && item.photoURL"
          :src="item.photoURL"
          alt=""
          class="dff-epic__av"
        />
        <span v-else-if="!plain" class="dff-epic__av dff-epic__av--fb">{{
          item.displayName.slice(0, 1)
        }}</span>
        <div class="dff-epic__copy">
          <p class="dff-epic__line">
            <template v-if="!plain"><strong>{{ item.displayName }}</strong>{{ " " }}</template>
            <template v-if="isEnglish()">
              earned <b>{{ achTitle }}</b> in <em>{{ item.gameName }}</em>
            </template>
            <template v-else>
              <em>{{ item.gameName }}</em>
              oyununda
              <b>{{ achTitle }}</b>
              isimli başarımı kazandı
            </template>
          </p>
          <p v-if="item.achievementDescription" class="dff-epic__desc">
            {{ item.achievementDescription }}
          </p>
          <time
            v-if="relative"
            class="dff-epic__time"
            :datetime="new Date(item.atMs).toISOString()"
            >{{ relative }}</time
          >
        </div>
      </div>
    </div>
    <span v-if="item.xp" class="dff-epic__xp">
      <v-icon icon="mdi-trophy" size="14" />
      {{ item.xp }} XP
    </span>
  </component>

  <component
    :is="rowTag"
    v-else-if="isAchievement"
    v-bind="rowLink"
    class="dff-psn"
    data-medal="bronze"
    :style="{ '--i': index ?? 0, '--medal': '#fbbf24' }"
  >
    <div class="dff-psn__main">
      <div class="dff-psn__icon-wrap">
        <img
          v-if="thumbSrc"
          class="dff-psn__icon"
          :src="thumbSrc"
          alt=""
          loading="lazy"
          @error="onThumbError"
        />
        <span v-else class="dff-psn__icon dff-psn__icon--fb">
          <v-icon icon="mdi-trophy" size="26" />
        </span>
      </div>
      <div class="dff-psn__body">
        <p class="dff-psn__line">
          <img
            v-if="!plain && item.photoURL"
            :src="item.photoURL"
            alt=""
            class="dff-psn__av"
          />
          <span v-else-if="!plain" class="dff-psn__av dff-psn__av--fb">{{
            item.displayName.slice(0, 1)
          }}</span>
          <span>
            <template v-if="!plain"><strong>{{ item.displayName }}</strong>{{ " " }}</template>
            <template v-if="isEnglish()">
              earned <b>{{ achTitle }}</b> in <em>{{ item.gameName }}</em>
            </template>
            <template v-else>
              <em>{{ item.gameName }}</em>
              oyununda
              <b>{{ achTitle }}</b>
              isimli başarımı kazandı
            </template>
          </span>
        </p>
      </div>
    </div>
  </component>

  <!-- Diğer akış satırları -->
  <component
    :is="rowTag"
    v-else
    v-bind="rowLink"
    class="dff-row"
    :data-type="item.type"
    :data-plat="platform || undefined"
    :style="{ '--i': index ?? 0 }"
  >
    <img
      v-if="item.photoURL"
      :src="item.photoURL"
      alt=""
      class="dff-row__av"
    />
    <span v-else class="dff-row__av dff-row__av--fb">{{
      item.displayName.slice(0, 1)
    }}</span>
    <div class="dff-row__text">
      <p class="dff-row__line">
        <strong>{{ item.displayName }}</strong>{{ " " }}
        <template v-if="item.type === 'steam_live'">
          <template v-if="isEnglish()">is playing <em>{{ item.gameName }}</em></template>
          <template v-else>
            {{ platformWhere(platform) || "Steam’de" }}
            <em>{{ item.gameName }}</em>
            {{ tt("oynuyor") }}
          </template>
        </template>
        <template v-else-if="item.type === 'radar'">
          <template v-if="isEnglish()">added <em>{{ item.gameName }}</em> to their radar</template>
          <template v-else>
            <template v-if="platformWhere(platform)">
              {{ platformWhere(platform) }}
            </template>
            {{ tt("radar’a") }}
            <em>{{ item.gameName }}</em>
            {{ tt("ekledi") }}
          </template>
        </template>
        <template v-else-if="item.type === 'playing'">
          <template v-if="isEnglish()">added <em>{{ item.gameName }}</em> to their playing list</template>
          <template v-else>
            {{ tt("oynuyor listesine") }}
            <em>{{ item.gameName }}</em>
            {{ tt("ekledi") }}
          </template>
        </template>
        <template v-else>
          <template v-if="isEnglish()">finished <em>{{ item.gameName }}</em></template>
          <template v-else>
            <template v-if="platformWhere(platform)">
              {{ platformWhere(platform) }}
            </template>
            <em>{{ item.gameName }}</em>
            {{ tt("bitirdi") }}
          </template>
        </template>
      </p>
      <p
        v-if="platform && item.type !== 'steam_live'"
        class="dff-row__sub"
      >
        <span class="dff-row__plat" :data-plat="platform">
          <v-icon :icon="platformIcon(platform)" size="12" />
          {{ platformLabel(platform) }}
        </span>
      </p>
      <time
        v-if="relative"
        class="dff-row__time"
        :datetime="new Date(item.atMs).toISOString()"
      >
        {{ relative }}
      </time>
    </div>
    <img
      v-if="thumbSrc"
      class="dff-row__thumb"
      :src="thumbSrc"
      alt=""
      loading="lazy"
      referrerpolicy="no-referrer"
      @error="onThumbError"
    />
    <span
      v-else
      class="dff-row__thumb dff-row__thumb--fb"
      aria-hidden="true"
    >
      <v-icon :icon="thumbIcon" size="22" />
    </span>
  </component>
</template>

<style scoped>
/* —— Xbox toast (tek yüzey + wm logo) —— */
.dff-toast--xbox {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.9rem;
  align-items: center;
  padding: 0.85rem 1rem;
  border-radius: 0.55rem;
  border: 1px solid rgba(82, 176, 67, 0.55);
  background: linear-gradient(
    105deg,
    rgba(18, 22, 18, 0.96) 0%,
    rgba(12, 28, 14, 0.92) 55%,
    rgba(10, 32, 14, 0.95) 100%
  );
  box-shadow:
    0 0 0 1px rgba(16, 124, 16, 0.18),
    0 10px 28px rgb(0 0 0 / calc(0.35 * var(--sh)));
  position: relative;
  overflow: hidden;
  isolation: isolate;
  text-decoration: none;
  color: inherit;
  animation: dff-rise 0.4s ease both;
  animation-delay: calc(var(--i, 0) * 0.025s);
}

.dff-toast__wm {
  position: absolute;
  right: -0.65rem;
  bottom: -1.15rem;
  z-index: 0;
  color: color-mix(in oklab, #52b043 var(--ck), #197502);
  opacity: 0.22;
  transform: rotate(-12deg);
  pointer-events: none;
  filter: drop-shadow(0 0 22px rgba(82, 176, 67, 0.4));
  -webkit-mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
  mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
}

.dff-toast--xbox > :not(.dff-toast__wm) {
  position: relative;
  z-index: 1;
}

.dff-toast__glyph {
  width: 4.4rem;
  height: 4.4rem;
  border-radius: 0.7rem;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  background: radial-gradient(
    circle at 50% 40%,
    rgba(82, 176, 67, 0.28),
    rgba(16, 124, 16, 0.08)
  );
  border: 1px solid rgba(82, 176, 67, 0.4);
  flex-shrink: 0;
}

.dff-toast__body {
  min-width: 0;
  align-self: center;
}

.dff-toast__who {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.8rem;
  font-weight: 650;
  line-height: 1.4;
  color: color-mix(in oklab, rgba(226, 232, 240, 0.9) var(--tn), rgb(11 18 32 / 1));
}

.dff-toast__av {
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
  align-self: center;
  display: block;
  border: 1px solid rgba(82, 176, 67, 0.4);
}

.dff-toast__av--fb {
  display: grid;
  place-items: center;
  background: rgba(82, 176, 67, 0.22);
  color: color-mix(in oklab, #bbf7d0 var(--ck), #247148);
  font-size: 0.72rem;
  font-weight: 850;
}

.dff-toast__copy {
  min-width: 0;
  flex: 1;
}

.dff-toast__line {
  margin: 0;
}

.dff-toast__line strong {
  font-weight: 850;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.dff-toast__line em {
  font-style: normal;
  font-weight: 800;
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.dff-toast__line b {
  font-weight: 850;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.dff-toast__desc {
  margin: 0.2rem 0 0;
  font-size: 0.74rem;
  font-weight: 600;
  color: color-mix(in oklab, rgba(203, 213, 225, 0.88) var(--tn), rgb(11 18 32 / 1));
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.dff-toast__time {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.66rem;
  font-weight: 700;
  color: color-mix(in oklab, rgba(148, 163, 184, 0.9) var(--tk), rgb(11 18 32 / 1));
}

.dff-toast__gs {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  align-self: center;
  line-height: 1;
  font-size: 0.95rem;
  font-weight: 850;
  color: color-mix(in oklab, #bbf7d0 var(--ck), #247148);
  white-space: nowrap;
  z-index: 1;
}

.dff-toast__gs-ico {
  flex-shrink: 0;
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  width: 1.125rem !important;
  height: 1.125rem !important;
  font-size: 1.125rem !important;
  line-height: 1 !important;
}

.dff-toast__gs-ico :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}

.dff-toast__gs em {
  font-style: normal;
  font-weight: inherit;
  font-size: inherit;
  line-height: 1;
  display: flex;
  align-items: center;
  height: 1.125rem;
}

.dff-toast__icon-wrap {
  position: relative;
  flex-shrink: 0;
}

.dff-toast__icon {
  width: 4.4rem;
  height: 4.4rem;
  border-radius: 0.7rem;
  object-fit: cover;
  border: 1px solid rgba(82, 176, 67, 0.35);
  background: color-mix(in srgb, #0a120c var(--dk), #fff);
  display: block;
  box-shadow: 0 6px 16px rgb(0 0 0 / calc(0.28 * var(--sh)));
}

.dff-toast__rate {
  position: absolute;
  left: 50%;
  bottom: -0.35rem;
  transform: translateX(-50%);
  padding: 0.08rem 0.35rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(8, 20, 12, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  border: 1px solid rgba(82, 176, 67, 0.45);
  color: color-mix(in oklab, #bbf7d0 var(--ck), #247148);
  font-size: 0.6rem;
  font-weight: 850;
  white-space: nowrap;
}

/* —— Steam banner (tek yüzey + wm) —— */
.dff-steam {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.85rem;
  align-items: center;
  padding: 0.8rem 0.9rem;
  border-radius: 0.35rem;
  background: linear-gradient(90deg, color-mix(in srgb, #1b2838 var(--dk), #fff) 0%, color-mix(in srgb, #171a21 var(--dk), #fff) 55%, color-mix(in srgb, #1b2838 var(--dk), #fff) 100%);
  border: 1px solid rgba(102, 192, 244, 0.22);
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / calc(0.25 * var(--sh)));
  position: relative;
  overflow: hidden;
  isolation: isolate;
  text-decoration: none;
  color: inherit;
  animation: dff-rise 0.4s ease both;
  animation-delay: calc(var(--i, 0) * 0.025s);
}

.dff-steam__wm {
  position: absolute;
  right: -0.65rem;
  bottom: -1.15rem;
  z-index: 0;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  opacity: 0.2;
  transform: rotate(-12deg);
  pointer-events: none;
  filter: drop-shadow(0 0 22px rgba(102, 192, 244, 0.35));
  -webkit-mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
  mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
}

.dff-steam > :not(.dff-steam__wm) {
  position: relative;
  z-index: 1;
}

.dff-steam__icon-wrap {
  position: relative;
  flex-shrink: 0;
}

.dff-steam__icon {
  width: 4.4rem;
  height: 4.4rem;
  border-radius: 0.35rem;
  object-fit: cover;
  border: 2px solid #5c7e10;
  background: #000;
  display: block;
}

.dff-steam__rate {
  position: absolute;
  left: 50%;
  bottom: -0.35rem;
  transform: translateX(-50%);
  padding: 0.08rem 0.35rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(8, 14, 20, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  border: 1px solid rgba(102, 192, 244, 0.45);
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
  font-size: 0.6rem;
  font-weight: 850;
  white-space: nowrap;
}

.dff-steam__icon--fb {
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #c4b550 var(--ck), #6d6102);
  background: color-mix(in srgb, #0e141c var(--dk), #fff);
}

.dff-steam__body {
  min-width: 0;
  align-self: center;
}

.dff-steam__who {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.78rem;
  font-weight: 650;
  line-height: 1.4;
  color: color-mix(in oklab, #c7d0db var(--tn), #0f172a);
}

.dff-steam__av {
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
  align-self: center;
  display: block;
  border: 1px solid rgba(102, 192, 244, 0.35);
}

.dff-steam__av--fb {
  display: grid;
  place-items: center;
  background: rgba(102, 192, 244, 0.18);
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  font-size: 0.72rem;
  font-weight: 850;
}

.dff-steam__copy {
  min-width: 0;
  flex: 1;
}

.dff-steam__line {
  margin: 0;
}

.dff-steam__line strong {
  display: inline;
  font-size: inherit;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.dff-steam__line em {
  font-style: normal;
  font-weight: 800;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.dff-steam__line b {
  font-weight: 850;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.dff-steam__desc {
  margin: 0.28rem 0 0;
  font-size: 0.74rem;
  font-weight: 600;
  color: color-mix(in oklab, #acb2b8 var(--tk), #0b1220);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.dff-steam__time {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.66rem;
  font-weight: 700;
  color: color-mix(in oklab, #7a8490 var(--tk), #0b1220);
}

/* —— Epic toast (tek yüzey + wm) —— */
.dff-epic {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.85rem;
  align-items: center;
  padding: 0.85rem 1rem;
  border-radius: 0.55rem;
  background: linear-gradient(
    105deg,
    color-mix(in srgb, #121212 var(--dk), #fff) 0%,
    color-mix(in srgb, #16141c var(--dk), #fff) 55%,
    color-mix(in srgb, #1a1524 var(--dk), #fff) 100%
  );
  border: 1px solid rgba(167, 139, 250, 0.22);
  box-shadow: 0 10px 28px rgb(0 0 0 / calc(0.35 * var(--sh)));
  position: relative;
  overflow: hidden;
  isolation: isolate;
  text-decoration: none;
  color: inherit;
  animation: dff-rise 0.4s ease both;
  animation-delay: calc(var(--i, 0) * 0.025s);
}

.dff-epic__wm {
  position: absolute;
  right: -0.65rem;
  bottom: -1.15rem;
  z-index: 0;
  color: color-mix(in oklab, #a78bfa var(--ck), #6845b5);
  opacity: 0.2;
  transform: rotate(-12deg);
  pointer-events: none;
  filter: drop-shadow(0 0 22px rgba(167, 139, 250, 0.35));
  -webkit-mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
  mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
}

.dff-epic > :not(.dff-epic__wm) {
  position: relative;
  z-index: 1;
}

.dff-epic__icon-wrap {
  position: relative;
  flex-shrink: 0;
}

.dff-epic__icon {
  width: 4.4rem;
  height: 4.4rem;
  border-radius: 0.7rem;
  object-fit: cover;
  border: 1px solid rgba(167, 139, 250, 0.35);
  background: color-mix(in srgb, #0a0a0a var(--dk), #fff);
  display: block;
}

.dff-epic__rate {
  position: absolute;
  left: 50%;
  bottom: -0.35rem;
  transform: translateX(-50%);
  padding: 0.08rem 0.35rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(12, 8, 20, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  border: 1px solid rgba(167, 139, 250, 0.45);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  font-size: 0.6rem;
  font-weight: 850;
  white-space: nowrap;
}

.dff-epic__glyph {
  width: 4.4rem;
  height: 4.4rem;
  border-radius: 0.7rem;
  display: grid;
  place-items: center;
  color: #fff;
  background:
    radial-gradient(circle at 50% 30%, rgba(96, 165, 250, 0.55), transparent 55%),
    radial-gradient(circle at 50% 70%, rgba(109, 40, 217, 0.35), color-mix(in srgb, #1a1a1a var(--dk), #fff) 70%);
  border: 1px solid rgba(167, 139, 250, 0.35);
  flex-shrink: 0;
}

.dff-epic__body {
  min-width: 0;
  align-self: center;
}

.dff-epic__who {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.78rem;
  font-weight: 650;
  line-height: 1.4;
  color: color-mix(in oklab, rgba(226, 232, 240, 0.88) var(--tn), rgb(11 18 32 / 1));
}

.dff-epic__av {
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
  align-self: center;
  display: block;
  border: 1px solid rgba(167, 139, 250, 0.4);
}

.dff-epic__av--fb {
  display: grid;
  place-items: center;
  background: rgba(167, 139, 250, 0.2);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  font-size: 0.72rem;
  font-weight: 850;
}

.dff-epic__copy {
  min-width: 0;
  flex: 1;
}

.dff-epic__line {
  margin: 0;
}

.dff-epic__line strong {
  display: inline;
  font-size: inherit;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.dff-epic__line b {
  font-weight: 850;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.dff-epic__line em {
  font-style: normal;
  font-weight: 800;
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}

.dff-epic__desc {
  margin: 0.15rem 0 0;
  font-size: 0.74rem;
  font-weight: 600;
  color: color-mix(in oklab, rgba(203, 213, 225, 0.85) var(--tn), rgb(11 18 32 / 1));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dff-epic__time {
  display: block;
  margin-top: 0.18rem;
  font-size: 0.66rem;
  font-weight: 700;
  color: color-mix(in oklab, rgba(148, 163, 184, 0.85) var(--tk), rgb(11 18 32 / 1));
}

.dff-epic__xp {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.92rem;
  font-weight: 850;
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  white-space: nowrap;
}

/* —— PSN kupa kartı (profil last-ach ile aynı dil) —— */
.dff-psn {
  --medal: #cd7f32;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  overflow: hidden;
  isolation: isolate;
  position: relative;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, var(--medal) 35%, rgba(148, 163, 184, 0.2));
  background: linear-gradient(
    105deg,
    color-mix(in srgb, rgba(16, 24, 36, 0.98) var(--dk), rgb(255 255 255 / 0.98)) 0%,
    color-mix(in srgb, var(--medal) 8%, transparent) 100%
  );
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--medal) 12%, transparent);
  text-decoration: none;
  color: inherit;
  animation: dff-rise 0.4s ease both;
  animation-delay: calc(var(--i, 0) * 0.025s);
}

@media (min-width: 560px) {
  .dff-psn {
    grid-template-columns: minmax(0, 1.25fr) minmax(7rem, 0.75fr);
  }
}

.dff-psn__wm {
  position: absolute;
  right: 28%;
  bottom: -1.35rem;
  z-index: 0;
  color: color-mix(in oklab, var(--medal) var(--tk), #0b1220);
  opacity: 0.12;
  transform: rotate(-12deg);
  pointer-events: none;
  filter: drop-shadow(0 0 18px color-mix(in srgb, var(--medal) 40%, transparent));
  -webkit-mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
  mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
}

.dff-psn > :not(.dff-psn__wm) {
  position: relative;
  z-index: 1;
}

.dff-psn[data-medal="bronze"] {
  --medal: #cd7f32;
}
.dff-psn[data-medal="silver"] {
  --medal: #c0c0c0;
}
.dff-psn[data-medal="gold"] {
  --medal: #ffd700;
}
.dff-psn[data-medal="platinum"] {
  --medal: color-mix(in oklab, #e8e8e8 var(--tn), #0f172a);
}

.dff-psn__main {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.85rem;
  align-items: start;
  padding: 0.95rem 1rem;
  min-width: 0;
}

.dff-psn__icon-wrap {
  position: relative;
  flex-shrink: 0;
}

.dff-psn__icon {
  width: 4rem;
  height: 4rem;
  border-radius: 0.8rem;
  object-fit: cover;
  display: block;
  background: color-mix(in srgb, #0a0f18 var(--dk), #fff);
  border: 1px solid rgb(var(--ink) / 0.1);
  box-shadow: 0 6px 16px rgb(0 0 0 / calc(0.28 * var(--sh)));
}

.dff-psn__icon--fb {
  display: grid;
  place-items: center;
  color: color-mix(in oklab, var(--medal) var(--tk), #0b1220);
  background: color-mix(in srgb, var(--medal) 14%, transparent);
}

.dff-psn__rate {
  position: absolute;
  left: 50%;
  bottom: -0.35rem;
  transform: translateX(-50%);
  padding: 0.08rem 0.35rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(8, 12, 20, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  border: 1px solid color-mix(in srgb, var(--medal) 40%, transparent);
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
  font-size: 0.6rem;
  font-weight: 850;
  white-space: nowrap;
}

.dff-psn__body {
  min-width: 0;
}

.dff-psn__line {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.76rem;
  font-weight: 650;
  line-height: 1.4;
  color: color-mix(in oklab, rgba(226, 232, 240, 0.88) var(--tn), rgb(11 18 32 / 1));
}

.dff-psn__av {
  width: 1.9rem;
  height: 1.9rem;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
  border: 1px solid rgb(var(--ink) / 0.12);
}

.dff-psn__av--fb {
  display: grid;
  place-items: center;
  background: rgba(94, 179, 255, 0.18);
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  font-size: 0.72rem;
  font-weight: 850;
}

.dff-psn__line strong {
  font-weight: 850;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.dff-psn__line em {
  font-style: normal;
  font-weight: 800;
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.dff-psn__medal-inline {
  font-weight: 850;
  color: color-mix(in oklab, var(--medal) var(--tk), #0b1220);
}

.dff-psn__title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.45rem;
  margin-top: 0.4rem;
}

.dff-psn__name {
  display: block;
  font-size: 1rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.dff-psn__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.65rem;
  margin-top: 0.45rem;
  font-size: 0.72rem;
  font-weight: 750;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.dff-psn__medal {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  font-weight: 850;
  color: color-mix(in oklab, var(--medal) var(--tk), #0b1220);
}

.dff-psn__plat {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
}

.dff-psn__meta time {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.dff-psn__side {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.9rem 1rem;
  border-top: 1px solid rgb(var(--ink) / 0.08);
  background:
    repeating-linear-gradient(
      -32deg,
      transparent,
      transparent 7px,
      color-mix(in srgb, var(--medal) 9%, transparent) 7px,
      color-mix(in srgb, var(--medal) 9%, transparent) 14px
    ),
    linear-gradient(
      180deg,
      color-mix(in srgb, var(--medal) 14%, transparent) 0%,
      color-mix(in srgb, rgba(12, 18, 26, 0.55) var(--dk), rgb(255 255 255 / 0.55)) 100%
    );
  min-width: 0;
}

@media (min-width: 560px) {
  .dff-psn__side {
    border-top: 0;
    border-left: 1px solid rgb(var(--ink) / 0.1);
  }

  .dff-psn__wm {
    right: -0.4rem;
  }
}

.dff-psn__side-medal {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: color-mix(in oklab, var(--medal) var(--tk), #0b1220);
  font-weight: 900;
  letter-spacing: -0.02em;
}

.dff-psn__side-medal em {
  font-style: normal;
  font-size: 0.92rem;
}

.dff-psn__side-desc {
  margin: 0;
  color: color-mix(in oklab, rgba(226, 232, 240, 0.9) var(--tn), rgb(11 18 32 / 1));
  font-size: 0.8rem;
  font-weight: 650;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* —— Genel satır —— */
.dff-row {
  display: grid;
  grid-template-columns: 2.6rem minmax(0, 1fr) 6.1rem;
  gap: 0.85rem;
  align-items: center;
  padding: 0.8rem 0.9rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
  text-decoration: none;
  color: inherit;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
  animation: dff-rise 0.4s ease both;
  animation-delay: calc(var(--i, 0) * 0.025s);
}

.dff-row:hover {
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(12, 18, 28, 0.92) var(--dk), rgb(255 255 255 / 0.92));
}

.dff-row[data-type="steam_live"] {
  border-color: rgba(52, 211, 153, 0.28);
}

.dff-row[data-type="completed"] {
  border-color: rgba(251, 191, 36, 0.22);
}

.dff-row[data-type="radar"] {
  border-color: rgba(96, 165, 250, 0.25);
}

.dff-row__av {
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.12);
}

.dff-row__av--fb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  font-size: 0.9rem;
  font-weight: 800;
}

.dff-row__text {
  min-width: 0;
  display: grid;
  gap: 0.12rem;
}

.dff-row__line {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 650;
  line-height: 1.35;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.88) var(--tn), rgb(11 18 32 / 1));
}

.dff-row__line strong {
  font-weight: 850;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.dff-row__line em {
  font-style: normal;
  font-weight: 800;
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}

.dff-row[data-type="completed"] .dff-row__line em {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.dff-row[data-type="radar"] .dff-row__line em {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.dff-row__sub {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.74rem;
  font-weight: 700;
  color: color-mix(in oklab, rgba(148, 163, 184, 0.95) var(--tk), rgb(11 18 32 / 1));
}

.dff-row__plat {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.08rem 0.38rem;
  border-radius: 999px;
  font-size: 0.65rem;
  font-weight: 850;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgb(var(--ink) / 0.04);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.dff-row__plat[data-plat="steam"] {
  border-color: rgba(102, 192, 244, 0.4);
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
}

.dff-row__plat[data-plat="psn"] {
  border-color: rgba(94, 179, 255, 0.45);
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.dff-row__plat[data-plat="xbox"] {
  border-color: rgba(52, 211, 153, 0.4);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.dff-row__time {
  font-size: 0.72rem;
  font-weight: 700;
  color: color-mix(in oklab, rgba(148, 163, 184, 0.9) var(--tk), rgb(11 18 32 / 1));
}

.dff-row__thumb {
  width: 6.1rem;
  height: 3.45rem;
  border-radius: 0.55rem;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, #0a1018 var(--dk), #fff);
  box-shadow: 0 6px 16px rgb(0 0 0 / calc(0.28 * var(--sh)));
}

.dff-row__thumb--fb {
  display: grid;
  place-items: center;
  color: color-mix(in oklab, rgba(148, 163, 184, 0.85) var(--tk), rgb(11 18 32 / 1));
}

@keyframes dff-rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 520px) {
  .dff-toast__wm :deep(svg),
  .dff-steam__wm :deep(svg),
  .dff-epic__wm :deep(svg),
  .dff-psn__wm :deep(svg) {
    width: 5.5rem !important;
    height: 5.5rem !important;
  }

  .dff-row {
    grid-template-columns: 2.4rem minmax(0, 1fr) 4.8rem;
    gap: 0.65rem;
    padding: 0.7rem 0.75rem;
  }

  .dff-row__thumb {
    width: 4.8rem;
    height: 2.85rem;
  }
}
</style>
