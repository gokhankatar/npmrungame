<script setup lang="ts">
import type { DiscoverFeedItem } from "~/composables/useDiscoverSocial";
import { formatDiscoverFeedRelative } from "~/utils/discoverFeed";

const props = defineProps<{
  item: DiscoverFeedItem;
  index?: number;
}>();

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
</script>

<template>
  <NuxtLink
    :to="`/oyuncu/${item.uid}`"
    class="dff-row"
    :data-type="item.type"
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
          {{
            item.livePlatform === "psn"
              ? "PlayStation’da"
              : item.livePlatform === "xbox"
                ? "Xbox’ta"
                : "Steam’de"
          }}
          <em>{{ item.gameName }}</em>
          oynuyor
        </template>
        <template v-else-if="item.type === 'radar'">
          radar’a
          <em>{{ item.gameName }}</em>
          ekledi
        </template>
        <template v-else-if="item.type === 'playing'">
          oynuyor listesine
          <em>{{ item.gameName }}</em>
          ekledi
        </template>
        <template v-else-if="item.type === 'achievement'">
          «<em>{{ item.achievementName || item.gameName }}</em>»
          başarımını kazandı
        </template>
        <template v-else>
          <em>{{ item.gameName }}</em>
          bitirdi
        </template>
      </p>
      <p v-if="isAchievement && item.achievementName" class="dff-row__sub">
        {{ item.gameName }}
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
      :class="{ 'dff-row__thumb--ach': isAchievement }"
      :src="thumbSrc"
      alt=""
      loading="lazy"
      @error="onThumbError"
    />
    <span
      v-else
      class="dff-row__thumb"
      :class="{ 'dff-row__thumb--fb': true, 'dff-row__thumb--ach': isAchievement }"
      aria-hidden="true"
    >
      <v-icon :icon="thumbIcon" size="22" />
    </span>
  </NuxtLink>
</template>

<style scoped>
.dff-row {
  display: grid;
  grid-template-columns: 2.6rem minmax(0, 1fr) 6.1rem;
  gap: 0.85rem;
  align-items: center;
  padding: 0.8rem 0.9rem;
  border-radius: 1rem;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(8, 12, 20, 0.72);
  text-decoration: none;
  color: inherit;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
  animation: dff-rise 0.4s ease both;
  animation-delay: calc(var(--i, 0) * 0.025s);
}

.dff-row:hover {
  border-color: rgba(52, 211, 153, 0.35);
  background: rgba(12, 18, 28, 0.92);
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

.dff-row[data-type="achievement"] {
  border-color: rgba(251, 191, 36, 0.32);
}

.dff-row__av {
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.dff-row__av--fb {
  display: grid;
  place-items: center;
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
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
  color: rgba(232, 238, 247, 0.88);
}

.dff-row__line strong {
  font-weight: 850;
  color: #fff;
}

.dff-row__line em {
  font-style: normal;
  font-weight: 800;
  color: #6ee7b7;
}

.dff-row[data-type="completed"] .dff-row__line em,
.dff-row[data-type="achievement"] .dff-row__line em {
  color: #fbbf24;
}

.dff-row[data-type="radar"] .dff-row__line em {
  color: #93c5fd;
}

.dff-row__sub {
  margin: 0;
  font-size: 0.74rem;
  font-weight: 700;
  color: rgba(148, 163, 184, 0.95);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dff-row__time {
  font-size: 0.72rem;
  font-weight: 700;
  color: rgba(148, 163, 184, 0.9);
}

.dff-row__thumb {
  width: 6.1rem;
  height: 3.45rem;
  border-radius: 0.55rem;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: #0a1018;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.28);
}

.dff-row__thumb--ach {
  width: 3.45rem;
  height: 3.45rem;
  justify-self: end;
  border-radius: 0.65rem;
}

.dff-row__thumb--fb {
  display: grid;
  place-items: center;
  color: rgba(148, 163, 184, 0.85);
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
  .dff-row {
    grid-template-columns: 2.4rem minmax(0, 1fr) 4.8rem;
    gap: 0.65rem;
    padding: 0.7rem 0.75rem;
  }

  .dff-row__thumb {
    width: 4.8rem;
    height: 2.85rem;
  }

  .dff-row__thumb--ach {
    width: 2.85rem;
    height: 2.85rem;
  }
}
</style>
