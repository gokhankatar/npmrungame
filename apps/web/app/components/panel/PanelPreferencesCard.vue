<script setup lang="ts">
import type { Locale } from "~/utils/site/i18nMessages";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useAppTheme, type ThemePreference } from "~/composables/ui/useAppTheme";
import { useDisplayCurrency, type DisplayCurrency } from "~/composables/ui/useDisplayCurrency";

const { locale, setLocale, tx } = useAppLocale();
const { preference, setTheme } = useAppTheme();
const { currency, isAuto, rates, setCurrency, setAuto } = useDisplayCurrency();

const LOCALES: { id: Locale; label: string }[] = [
  { id: "tr", label: "Türkçe" },
  { id: "en", label: "English" },
];
const THEMES: { id: ThemePreference; icon: string }[] = [
  { id: "light", icon: "mdi-white-balance-sunny" },
  { id: "dark", icon: "mdi-weather-night" },
  { id: "system", icon: "mdi-monitor" },
];
const CURRENCIES: { id: DisplayCurrency; label: string }[] = [
  { id: "TRY", label: "₺ TRY" },
  { id: "USD", label: "$ USD" },
  { id: "EUR", label: "€ EUR" },
];

const noRate = (c: DisplayCurrency) =>
  rates.value.loaded && ((c === "USD" && !rates.value.usdTry) || (c === "EUR" && !rates.value.eurTry));

const currencyHint = computed(() =>
  isAuto.value
    ? tx("panel.prefs.currencyAutoHint").replace("{c}", currency.value)
    : tx("panel.prefs.currencyManualHint")
);
</script>

<template>
  <section>
    <h2 class="prf__title">{{ tx("panel.prefs.title") }}</h2>

    <div class="prf__row">
      <span id="prf-lang" class="prf__label">{{ tx("prefs.language") }}</span>
      <div class="prf__seg" role="group" aria-labelledby="prf-lang">
        <button
          v-for="x in LOCALES"
          :key="x.id"
          type="button"
          :aria-pressed="locale === x.id"
          @click="setLocale(x.id)"
        >
          {{ x.label }}
        </button>
      </div>
    </div>

    <div class="prf__row">
      <span id="prf-theme" class="prf__label">{{ tx("prefs.theme") }}</span>
      <div class="prf__seg" role="group" aria-labelledby="prf-theme">
        <button
          v-for="x in THEMES"
          :key="x.id"
          type="button"
          :aria-pressed="preference === x.id"
          @click="setTheme(x.id)"
        >
          <v-icon :icon="x.icon" size="16" aria-hidden="true" />
          {{ tx(`prefs.theme.${x.id}`) }}
        </button>
      </div>
    </div>

    <div class="prf__row">
      <span class="prf__label">
        <span id="prf-cur">{{ tx("panel.prefs.currency") }}</span>
        <small>{{ currencyHint }}</small>
      </span>
      <div class="prf__seg" role="group" aria-labelledby="prf-cur">
        <button type="button" :aria-pressed="isAuto" @click="setAuto()">
          <v-icon icon="mdi-map-marker-outline" size="16" aria-hidden="true" />
          {{ tx("panel.prefs.currencyAuto") }}
        </button>
        <button
          v-for="x in CURRENCIES"
          :key="x.id"
          type="button"
          :aria-pressed="!isAuto && currency === x.id"
          :disabled="noRate(x.id)"
          @click="setCurrency(x.id)"
        >
          {{ x.label }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.prf__title {
  margin: 0 0 0.35rem;
  font-size: 0.95rem;
  font-weight: 800;
}

.prf__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem 1.5rem;
  padding: 0.85rem 0;
}

.prf__row + .prf__row {
  border-top: 1px solid var(--panel-border);
}

.prf__row:last-child {
  padding-bottom: 0;
}

.prf__label {
  font-size: 0.88rem;
  font-weight: 700;
}

.prf__label small {
  display: block;
  margin-top: 0.15rem;
  color: var(--panel-muted);
  font-size: 0.78rem;
  font-weight: 500;
}

.prf__seg {
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem;
  padding: 0.22rem;
  border: 1px solid var(--panel-border);
  border-radius: 0.75rem;
  background: var(--panel-soft);
}

.prf__seg button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.1rem;
  padding: 0 0.8rem;
  border: 0;
  border-radius: 0.55rem;
  background: transparent;
  color: var(--panel-muted);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}

.prf__seg button:hover:not(:disabled) {
  color: var(--panel-text);
}

.prf__seg button[aria-pressed="true"] {
  background: var(--panel-accent);
  color: var(--panel-accent-ink);
}

.prf__seg button:focus-visible {
  outline: 2px solid var(--panel-accent);
  outline-offset: 2px;
}

.prf__seg button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

@media (max-width: 520px) {
  .prf__seg {
    width: 100%;
  }

  .prf__seg button {
    flex: 1 1 auto;
    justify-content: center;
    padding: 0 0.55rem;
  }
}
</style>
