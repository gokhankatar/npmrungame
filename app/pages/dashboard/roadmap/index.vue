<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { canAccessAdminArea } from "~/utils/userRoles";
import { useAppLocale } from "~/composables/useAppLocale";
import {
  PRODUCT_ROADMAP,
  type RoadmapStatus,
} from "~/utils/productRoadmap";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx } = useAppLocale();
const _store = store();
const router = useRouter();

useSeoMeta({
  title: () => `${tx("panel.roadmap.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

function statusLabel(status: RoadmapStatus) {
  return tx(`panel.roadmap.status.${status}`);
}

watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    if (!canAccessAdminArea(uid, _store.user?.role)) {
      await router.replace("/dashboard");
    }
  },
  { immediate: true }
);
</script>

<template>
  <div class="rm">
    <header class="rm__head">
      <div>
        <PanelPageTitle :text="tx('panel.roadmap.title')" />
        <p class="rm__sub">{{ tx("panel.roadmap.lead") }}</p>
      </div>
    </header>

    <ul class="rm__list">
      <li
        v-for="(item, i) in PRODUCT_ROADMAP"
        :key="item.id"
        class="rm__card"
        :style="{ '--i': i }"
        :data-status="item.status"
      >
        <div class="rm__icon" aria-hidden="true">
          <v-icon :icon="item.icon" size="22" />
        </div>
        <div class="rm__body">
          <div class="rm__row">
            <h2 class="rm__title">{{ tx(item.titleKey) }}</h2>
            <span class="rm__badge" :data-status="item.status">{{
              statusLabel(item.status)
            }}</span>
          </div>
          <p class="rm__blurb">{{ tx(item.blurbKey) }}</p>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.rm {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
  width: 100%;
  max-width: 72rem;
  margin: 0 auto;
  padding: 0.5rem 0.25rem 2rem;
  box-sizing: border-box;
}

.rm__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.rm__sub {
  margin: 0.35rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.9rem;
  line-height: 1.45;
  max-width: 34rem;
}

.rm__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
}

@media (min-width: 820px) {
  .rm__list {
    grid-template-columns: 1fr 1fr;
  }
}

.rm__card {
  display: flex;
  gap: 0.9rem;
  align-items: flex-start;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background:
    radial-gradient(
      120% 90% at 0% 0%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
  animation: rm-rise 0.4s ease both;
  animation-delay: calc(var(--i, 0) * 0.05s);
}

@keyframes rm-rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.rm__icon {
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  flex-shrink: 0;
  border-radius: 0.85rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.2));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-accent, #69f0ae);
}

.rm__body {
  flex: 1;
  min-width: 0;
}

.rm__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.rm__title {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 850;
  color: var(--panel-text, #e8eef7);
}

.rm__badge {
  display: inline-flex;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  border: 1px solid transparent;
}

.rm__badge[data-status="planned"] {
  color: #93c5fd;
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
}

.rm__badge[data-status="research"] {
  color: #fde68a;
  border-color: rgba(251, 191, 36, 0.35);
  background: rgba(251, 191, 36, 0.1);
}

.rm__badge[data-status="in_progress"] {
  color: var(--panel-accent, #69f0ae);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
}

.rm__badge[data-status="done"] {
  color: #94a3b8;
  border-color: rgba(148, 163, 184, 0.3);
  background: rgba(148, 163, 184, 0.08);
}

.rm__blurb {
  margin: 0.4rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.86rem;
  line-height: 1.5;
}
</style>
