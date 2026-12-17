<script setup lang="ts">
/**
 * "Oyuncu kartımı indir" (Hesabım). Kartı PanelPeriodSummary üretir; o bileşen
 * çok veri çektiği için yalnızca ilk tıklamada, ekran dışında yüklenir.
 */
import { useAppLocale } from "~/composables/useAppLocale";

type Mode = "download" | "x" | "whatsapp" | "instagram";

const PanelPeriodSummary = defineAsyncComponent(
  () => import("~/components/panel/PanelPeriodSummary.vue")
);

const { tx } = useAppLocale();
const mounted = ref(false);
const busy = ref(false);
const error = ref("");
const summary = ref<{
  whenCardReady: () => Promise<boolean>;
  buildYearCard: (mode: Mode) => Promise<void>;
} | null>(null);

const ITEMS: { mode: Mode; icon: string; key: string }[] = [
  { mode: "download", icon: "mdi-download", key: "panel.home.yearCardDownload" },
  { mode: "x", icon: "mdi-twitter", key: "panel.home.yearCardShareX" },
  { mode: "whatsapp", icon: "mdi-whatsapp", key: "panel.home.yearCardShareWa" },
  { mode: "instagram", icon: "mdi-instagram", key: "panel.home.yearCardShareIg" },
];

async function run(mode: Mode) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    mounted.value = true;
    for (let i = 0; i < 100 && !summary.value; i++) await new Promise((r) => setTimeout(r, 100));
    if (!summary.value || !(await summary.value.whenCardReady())) {
      error.value = tx("panel.home.yearCardNotReady");
      return;
    }
    await summary.value.buildYearCard(mode);
  } catch {
    error.value = tx("panel.home.yearCardNotReady");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <span class="pcb">
    <v-menu location="bottom start" :offset="8">
      <template #activator="{ props: menu }">
        <button v-bind="menu" type="button" class="pcb__btn" :disabled="busy">
          <v-progress-circular v-if="busy" indeterminate size="14" width="2" />
          <v-icon v-else icon="mdi-card-account-details-outline" size="16" />
          {{ busy ? tx("panel.home.yearCardPreparing") : tx("panel.home.yearCardBtn") }}
          <v-icon v-if="!busy" icon="mdi-chevron-down" size="16" />
        </button>
      </template>
      <v-list density="comfortable" min-width="220">
        <v-list-item
          v-for="it in ITEMS"
          :key="it.mode"
          :prepend-icon="it.icon"
          :title="tx(it.key)"
          @click="run(it.mode)"
        />
      </v-list>
    </v-menu>
    <small v-if="error" class="pcb__err" role="alert">{{ error }}</small>
    <div v-if="mounted" class="pcb__off" aria-hidden="true" inert>
      <PanelPeriodSummary ref="summary" />
    </div>
  </span>
</template>

<style scoped>
.pcb {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.pcb__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 2.45rem;
  padding: 0.5rem 1.05rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 14%, transparent);
  color: var(--panel-accent, #69f0ae);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
}
.pcb__btn:disabled {
  opacity: 0.7;
  cursor: wait;
}
.pcb__err {
  color: #f87171;
  font-size: 0.78rem;
}
.pcb__off {
  position: fixed;
  left: -12000px;
  top: 0;
  width: 900px;
  pointer-events: none;
}
:global(.panel-shell[data-theme="light"]) .pcb__btn {
  color: #047857;
  border-color: rgb(4 120 87 / 0.45);
}
</style>
