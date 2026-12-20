<script setup lang="ts">
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import {
  fetchPanelActivity,
  type PanelActivity,
} from "~/utils/panel/panelActivity";

const { $firestore } = useNuxtApp();
const _store = store();
const { tx } = useAppLocale();
const { activityPublic } = useUserProfile();

const loading = ref(true);
const items = ref<PanelActivity[]>([]);

const iconFor = (type: PanelActivity["type"]) => {
  switch (type) {
    case "completed":
      return "mdi-trophy-outline";
    case "radar_add":
      return "mdi-radar";
    case "playing_add":
      return "mdi-play-circle-outline";
    case "top9_update":
      return "mdi-view-grid-outline";
    case "year_add":
      return "mdi-calendar-check";
    default:
      return "mdi-flash";
  }
};

function formatWhen(ms: number) {
  const diff = Date.now() - ms;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return tx("panel.activity.justNow");
  if (mins < 60) return tx("panel.activity.mins").replace("{n}", String(mins));
  const hours = Math.floor(mins / 60);
  if (hours < 24)
    return tx("panel.activity.hours").replace("{n}", String(hours));
  const days = Math.floor(hours / 24);
  return tx("panel.activity.days").replace("{n}", String(days));
}

async function load() {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) {
    loading.value = false;
    items.value = [];
    return;
  }
  loading.value = true;
  items.value = await fetchPanelActivity($firestore, uid, 10);
  loading.value = false;
}

watch(
  () => _store.user?.uid,
  (uid) => {
    if (uid) load();
  },
  { immediate: true }
);

defineExpose({ reload: load });
</script>

<template>
  <section class="paf" :aria-label="tt('Aktivite')">
    <header class="paf__head">
      <div>
        <h3>{{ tx("panel.activity.title") }}</h3>
        <p>
          {{ tx("panel.activity.lead") }}
          <NuxtLink
            v-if="!activityPublic"
            to="/dashboard/account?tab=settings"
            class="paf__privacy"
          >
            · {{ tx("panel.account.activityPublic") }}
          </NuxtLink>
        </p>
      </div>
      <button type="button" class="paf__refresh" :disabled="loading" @click="load">
        <v-icon icon="mdi-refresh" size="18" />
      </button>
    </header>

    <div v-if="loading" class="paf__empty">{{ tx("panel.activity.loading") }}</div>
    <div v-else-if="!items.length" class="paf__empty">
      {{ tx("panel.activity.empty") }}
    </div>
    <ul v-else class="paf__list">
      <li v-for="item in items" :key="item.id" class="paf__item">
        <span class="paf__icon">
          <v-icon :icon="iconFor(item.type)" size="18" />
        </span>
        <div class="paf__body">
          <strong>{{ tt(item.title) }}</strong>
          <span v-if="item.gameName">{{ item.gameName }}</span>
        </div>
        <time>{{ formatWhen(item.createdAtMs) }}</time>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.paf {
  margin: 0 0 1.25rem;
  padding: 0.95rem 1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #0c1220);
}

.paf__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.paf__head h3 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 800;
}

.paf__head p {
  margin: 0.2rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.8rem;
}

.paf__privacy {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  text-decoration: none;
  font-weight: 650;
}

.paf__refresh {
  display: inline-flex;
  width: 2rem;
  height: 2rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.6rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: transparent;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  cursor: pointer;
}

.paf__empty {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.85rem;
}

.paf__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.paf__item {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.5rem 0.55rem;
  border-radius: 0.7rem;
  background: rgb(var(--ink) / 0.03);
}

.paf__icon {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: 0.55rem;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.1) var(--gk), rgb(37 99 235 / 0.1));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  flex-shrink: 0;
}

.paf__body {
  flex: 1;
  min-width: 0;
}

.paf__body strong {
  display: block;
  font-size: 0.84rem;
  font-weight: 750;
}

.paf__body span {
  display: block;
  margin-top: 0.1rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.75rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.paf__item time {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.72rem;
  flex-shrink: 0;
}
</style>
