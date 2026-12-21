<script setup lang="ts">
import { adminServiceItems } from "~/utils/panel/panelNav";
import { useAppLocale } from "~/composables/ui/useAppLocale";

const props = defineProps<{
  text: string;
  /** Liste sayfaları: küçük, normal yazımlı */
  compact?: boolean;
}>();

const { tx } = useAppLocale();
const route = useRoute();
/** Servisler'den açılan sayfa: küçük, normal yazımlı başlık ve geri dönüş */
const service = computed(() => adminServiceItems.some((i) => i.to === route.path.replace(/\/$/, "")));
const label = computed(() => (service.value || props.compact ? props.text : props.text.toLocaleUpperCase(dateLocale())));
</script>

<template>
  <div v-if="service" class="ppt-svc">
    <NuxtLink to="/dashboard/servisler" class="ppt-back">
      <v-icon icon="mdi-arrow-left" size="16" />
      {{ tx("panel.services.back") }}
    </NuxtLink>
    <h1 class="ppt ppt--svc">{{ label }}</h1>
  </div>
  <h1 v-else class="ppt" :class="{ 'ppt--svc': compact }">{{ label }}</h1>
</template>

<style scoped>
.ppt {
  margin: 0;
  font-family: "Montserrat", "Segoe UI", ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(1.55rem, 3.6vw, 2.35rem);
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: 0.04em;
  /* No background-clip:text — Chromium paints � for TR glyphs (Ş/İ/ı) with transparent fill */
  color: var(--panel-accent, #69f0ae);
  text-shadow: 0 0 28px color-mix(in srgb, var(--panel-accent, #69f0ae) 28%, transparent);
}

.ppt--svc {
  font-size: clamp(1.3rem, 2.6vw, 1.7rem);
  letter-spacing: 0;
  text-shadow: none;
}
.ppt-svc {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.55rem;
}
.ppt-back {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.7rem 0.3rem 0.5rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--v-theme-on-surface) / 0.14);
  background: rgb(var(--v-theme-on-surface) / 0.04);
  color: rgb(var(--v-theme-on-surface) / 0.75);
  font-size: 0.8rem;
  font-weight: 600;
  text-decoration: none;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
.ppt-back:hover {
  color: var(--panel-accent, #69f0ae);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, transparent);
}

/* Light: açık neon yeşil beyazda kayboluyor → koyu emerald */
.panel-shell[data-theme="light"] .ppt {
  color: #2563eb;
  text-shadow: none;
}
</style>
