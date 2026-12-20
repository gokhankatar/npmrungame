<script setup lang="ts">
const model = defineModel<string>({ default: "" });

withDefaults(
  defineProps<{
    placeholder?: string;
    ariaLabel?: string;
  }>(),
  {
    placeholder: "Oyun ara…",
    ariaLabel: "Listede ara",
  }
);
</script>

<template>
  <label class="panel-list-search">
    <v-icon icon="mdi-magnify" size="18" class="panel-list-search__ico" />
    <input
      v-model="model"
      type="search"
      :placeholder="tt(placeholder)"
      :aria-label="tt(ariaLabel)"
      autocomplete="off"
      spellcheck="false"
    />
    <button
      v-if="model"
      type="button"
      class="panel-list-search__clear"
      :aria-label="'Temizle'"
      @click="model = ''"
    >
      <v-icon icon="mdi-close" size="16" />
    </button>
  </label>
</template>

<style scoped>
@media (max-width: 599px) {
  .panel-list-search {
    flex: 1 1 100%;
  }
}

.panel-list-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.35rem;
  min-width: min(16rem, 100%);
  max-width: 100%;
  padding: 0.35rem 0.65rem 0.35rem 0.7rem;
  border-radius: 0.75rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.12));
  background: var(--panel-card, #0c1220);
  color: var(--panel-text, #e8eef7);
}

.panel-list-search:focus-within {
  border-color: color-mix(in srgb, rgb(105 240 174 / 0.45) var(--gk), rgb(37 99 235 / 0.45));
  box-shadow: 0 0 0 3px color-mix(in srgb, rgb(105 240 174 / 0.12) var(--gk), rgb(37 99 235 / 0.12));
}

.panel-list-search__ico {
  color: var(--panel-muted, #94a3b8);
  flex-shrink: 0;
}

.panel-list-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.82rem;
  font-weight: 650;
}

.panel-list-search input::placeholder {
  color: var(--panel-muted, #94a3b8);
  font-weight: 550;
}

.panel-list-search__clear {
  display: inline-flex;
  width: 1.5rem;
  height: 1.5rem;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 0.4rem;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  cursor: pointer;
}

.panel-list-search__clear:hover {
  background: rgb(var(--ink) / 0.06);
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
</style>
