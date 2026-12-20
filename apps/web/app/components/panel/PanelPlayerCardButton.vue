<script setup lang="ts">
/**
 * "Oyuncu kartım" (Hesap ve ayarlar): tıklayınca görseli indirir. Kartı PanelPeriodSummary üretir; o bileşen
 * çok veri çektiği için yalnızca ilk tıklamada, ekran dışında yüklenir.
 */
import { useAppLocale } from "~/composables/ui/useAppLocale";

const PanelPeriodSummary = defineAsyncComponent(
  () => import("~/components/panel/PanelPeriodSummary.vue")
);

const { tx } = useAppLocale();
const mounted = ref(false);
const busy = ref(false);
const error = ref("");
const summary = ref<{
  whenCardReady: () => Promise<boolean>;
  buildYearCard: (mode: "download") => Promise<void>;
} | null>(null);

async function run() {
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
    await summary.value.buildYearCard("download");
  } catch {
    error.value = tx("panel.home.yearCardNotReady");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <span class="pcb">
    <button type="button" class="pcb__btn" :disabled="busy" @click="run">
      <v-progress-circular v-if="busy" indeterminate size="14" width="2" />
      <v-icon v-else icon="mdi-download" size="16" />
      {{ busy ? tx("panel.home.yearCardPreparing") : tx("panel.account.playerCard") }}
    </button>
    <small v-if="error" class="pcb__err" role="alert">{{ error }}</small>
    <div v-if="mounted" class="pcb__off" aria-hidden="true" inert>
      <PanelPeriodSummary ref="summary" />
    </div>
  </span>
</template>

<style scoped>
.pcb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.pcb__btn {
  display: inline-flex;
  flex: 1;
  white-space: nowrap;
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
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
  font-size: 0.78rem;
}
.pcb__off {
  position: fixed;
  left: -12000px;
  top: 0;
  width: 900px;
  pointer-events: none;
}
.panel-shell[data-theme="light"] .pcb__btn {
  color: #2563eb;
  border-color: rgb(37 99 235 / 0.45);
}
</style>
