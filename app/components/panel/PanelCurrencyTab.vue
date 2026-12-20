<script setup lang="ts">
import { useAppLocale } from "~/composables/ui/useAppLocale";
import {
  DISPLAY_CURRENCIES,
  useDisplayCurrency,
  type DisplayCurrency,
} from "~/composables/ui/useDisplayCurrency";

const { tx } = useAppLocale();
const { currency, rates, setCurrency } = useDisplayCurrency();

const GLYPH: Record<DisplayCurrency, string> = {
  TRY: "₺",
  USD: "$",
  EUR: "€",
};

function disabled(c: DisplayCurrency) {
  if (c === "USD") return rates.value.loaded && !rates.value.usdTry;
  if (c === "EUR") return rates.value.loaded && !rates.value.eurTry;
  return false;
}

const rateHint = computed(() => {
  const r = rates.value;
  if (!r.loaded) return "";
  const parts: string[] = [];
  if (r.usdTry) parts.push(`1 USD ≈ ${r.usdTry.toFixed(2)} ₺`);
  if (r.eurTry) parts.push(`1 EUR ≈ ${r.eurTry.toFixed(2)} ₺`);
  return parts.join(" · ");
});
</script>

<template>
  <div
    class="pct"
    role="group"
    :aria-label="tx('panel.steam.valueFx')"
    :title="rateHint || tx('panel.steam.valueFx')"
  >
    <button
      v-for="c in DISPLAY_CURRENCIES"
      :key="c"
      type="button"
      class="pct__btn"
      :class="{ 'pct__btn--on': currency === c }"
      :disabled="disabled(c)"
      :aria-pressed="currency === c"
      @click="setCurrency(c)"
    >
      <span aria-hidden="true">{{ GLYPH[c] }}</span>
      {{ c }}
    </button>
  </div>
</template>

<style scoped>
/* Navbar'ın alt kenarına yapışık, sağda küçük sekme */
.pct {
  position: fixed;
  top: var(--panel-appbar-h, 3.65rem);
  right: 1rem;
  z-index: 54;
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
  padding: 0.18rem 0.28rem 0.22rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.08));
  border-top: 0;
  border-radius: 0 0 0.7rem 0.7rem;
  background: rgb(12 18 32 / 0.92);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}

.pct__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.14rem 0.5rem;
  border: 0;
  border-radius: 0.5rem;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  font: inherit;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.03em;
  cursor: pointer;
}

.pct__btn span {
  font-size: 0.78rem;
  opacity: 0.85;
}

.pct__btn:hover:not(:disabled) {
  color: var(--panel-text, #e8eef7);
}

.pct__btn--on {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 20%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.pct__btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

</style>

<!-- Açık tema (scoped :global bu seçiciyi uygulamıyordu) -->
<style>
.panel-shell[data-theme="light"] .pct {
  background: #c8d0dc;
  border-color: rgb(15 23 42 / 0.14);
  box-shadow: 0 2px 6px rgb(15 23 42 / 0.1);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

.panel-shell[data-theme="light"] .pct .pct__btn {
  color: #334155;
}

.panel-shell[data-theme="light"] .pct .pct__btn:hover:not(:disabled) {
  color: #0f172a;
}

.panel-shell[data-theme="light"] .pct .pct__btn--on {
  background: #047857;
  color: #ffffff;
}
</style>
