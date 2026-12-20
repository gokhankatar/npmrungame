<script setup lang="ts">
export type PanelSortMode = "finished" | "added" | "release-new" | "release-old" | "meta";

const props = withDefaults(
  defineProps<{
    modelValue?: PanelSortMode;
    showMeta?: boolean;
    /** Bitirilen oyun listelerinde "En son bitirilen" */
    showFinished?: boolean;
  }>(),
  {
    modelValue: "added",
    showMeta: true,
    showFinished: false,
  }
);

const emit = defineEmits<{
  "update:modelValue": [PanelSortMode];
}>();

const options: {
  value: PanelSortMode;
  title: string;
  hint: string;
  icon: string;
}[] = [
  {
    value: "finished",
    title: tt("En son bitirilen"),
    hint: tt("Son bitirdiğin oyun önce"),
    icon: "mdi-trophy-outline",
  },
  {
    value: "added",
    title: tt("En son eklenen"),
    hint: tt("Listeye yeni girenler önce"),
    icon: "mdi-clock-outline",
  },
  {
    value: "release-new",
    title: tt("Yeni çıkanlar"),
    hint: tt("Çıkış tarihi, yeniden eskiye"),
    icon: "mdi-calendar-arrow-right",
  },
  {
    value: "release-old",
    title: tt("Eski çıkanlar"),
    hint: tt("Çıkış tarihi, eskiden yeniye"),
    icon: "mdi-calendar-arrow-left",
  },
  {
    value: "meta",
    title: tt("Metacritic puanı"),
    hint: tt("En yüksek puanlılar önce"),
    icon: "mdi-star-outline",
  },
];

const visibleOptions = computed(() =>
  options.filter((o) => (props.showMeta || o.value !== "meta") && (props.showFinished || o.value !== "finished"))
);

const current = computed(
  () =>
    visibleOptions.value.find((o) => o.value === props.modelValue) ??
    visibleOptions.value[0]!
);

const open = ref(false);

function pick(mode: PanelSortMode) {
  emit("update:modelValue", mode);
  open.value = false;
}
</script>

<template>
  <v-menu v-model="open" location="bottom end" offset="6" :close-on-content-click="false">
    <template #activator="{ props: menuProps }">
      <button
        v-bind="menuProps"
        type="button"
        class="panel-sort"
        :class="{ 'panel-sort--open': open }"
        :aria-label="tt(`Sıralama: {0}`, [current.title])"
      >
        <span class="panel-sort__icon">
          <v-icon icon="mdi-sort" size="16" />
        </span>
        <span class="panel-sort__text">
          <span class="panel-sort__label">{{ tt("Sırala") }}</span>
          <span class="panel-sort__value">{{ current.title }}</span>
        </span>
        <v-icon icon="mdi-chevron-down" size="18" class="panel-sort__chev" />
      </button>
    </template>

    <div class="panel-sort__menu" role="listbox" :aria-label="tt('Sıralama')">
      <p class="panel-sort__head">{{ tt("Sıralama") }}</p>
      <button
        v-for="opt in visibleOptions"
        :key="opt.value"
        type="button"
        role="option"
        class="panel-sort__item"
        :class="{ 'panel-sort__item--active': opt.value === modelValue }"
        :aria-selected="opt.value === modelValue"
        @click="pick(opt.value)"
      >
        <span class="panel-sort__item-icon">
          <v-icon :icon="opt.icon" size="17" />
        </span>
        <span class="panel-sort__item-text">
          <span class="panel-sort__item-title">{{ opt.title }}</span>
          <span class="panel-sort__item-hint">{{ opt.hint }}</span>
        </span>
        <v-icon
          v-if="opt.value === modelValue"
          icon="mdi-check"
          size="18"
          class="panel-sort__check"
        />
      </button>
    </div>
  </v-menu>
</template>

<style scoped>
.panel-sort {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  min-height: 2.5rem;
  padding: 0.3rem 0.65rem 0.3rem 0.35rem;
  border-radius: 0.85rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.12));
  background: var(--panel-card, #0c1220);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.panel-sort:hover,
.panel-sort--open {
  border-color: color-mix(in srgb, rgb(105 240 174 / 0.4) var(--gk), rgb(37 99 235 / 0.4));
  box-shadow: 0 0 0 3px color-mix(in srgb, rgb(105 240 174 / 0.08) var(--gk), rgb(37 99 235 / 0.08));
}
.panel-sort:focus-visible {
  outline: 2px solid var(--panel-accent, #69f0ae);
  outline-offset: 2px;
}
.panel-sort__icon {
  display: grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  border-radius: 0.6rem;
  background: color-mix(in srgb, rgb(105 240 174 / 0.12) var(--gk), rgb(37 99 235 / 0.12));
  color: var(--panel-accent, #69f0ae);
}
.panel-sort__text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.1;
}
.panel-sort__label {
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.55;
}
.panel-sort__value {
  font-size: 0.8rem;
  font-weight: 700;
}
.panel-sort__chev {
  opacity: 0.6;
  transition: transform 0.2s ease;
}
.panel-sort--open .panel-sort__chev {
  transform: rotate(180deg);
}

.panel-sort__menu {
  min-width: 15rem;
  padding: 0.4rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  border-radius: 0.95rem;
  background: color-mix(in srgb, rgb(14 19 28 / 0.97) var(--dk), rgb(255 255 255 / 0.97));
  backdrop-filter: blur(12px);
  box-shadow: 0 18px 40px rgb(0 0 0 / calc(0.5 * var(--sh)));
}
.panel-sort__head {
  margin: 0.2rem 0.55rem 0.35rem;
  color: color-mix(in oklab, rgb(203 213 225 / 0.55) var(--tn), rgb(11 18 32 / 0.75));
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.panel-sort__item {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  width: 100%;
  padding: 0.5rem 0.55rem;
  border: 0;
  border-radius: 0.7rem;
  background: transparent;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;
}
.panel-sort__item:hover {
  background: rgb(var(--ink) / 0.06);
}
.panel-sort__item:focus-visible {
  outline: 2px solid var(--panel-accent, #69f0ae);
  outline-offset: -2px;
}
.panel-sort__item-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 2rem;
  height: 2rem;
  border-radius: 0.6rem;
  background: rgb(var(--ink) / 0.06);
  color: color-mix(in oklab, rgb(203 213 225 / 0.85) var(--tn), rgb(11 18 32 / 1));
}
.panel-sort__item-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  line-height: 1.2;
}
.panel-sort__item-title {
  font-size: 0.84rem;
  font-weight: 650;
}
.panel-sort__item-hint {
  font-size: 0.7rem;
  opacity: 0.55;
}
.panel-sort__item--active {
  background: color-mix(in srgb, rgb(105 240 174 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
}
.panel-sort__item--active:hover {
  background: color-mix(in srgb, rgb(105 240 174 / 0.14) var(--gk), rgb(37 99 235 / 0.14));
}
.panel-sort__item--active .panel-sort__item-icon {
  background: color-mix(in srgb, rgb(105 240 174 / 0.18) var(--gk), rgb(37 99 235 / 0.18));
  color: var(--panel-accent, #69f0ae);
}
.panel-sort__item--active .panel-sort__item-title {
  color: var(--panel-accent, #69f0ae);
}
.panel-sort__check {
  color: var(--panel-accent, #69f0ae);
}

/* Açık tema */
.v-theme--light .panel-sort__menu {
  border-color: rgb(15 23 42 / 0.1);
  background: rgb(255 255 255 / 0.98);
  box-shadow: 0 18px 40px rgb(15 23 42 / 0.14);
}
.v-theme--light .panel-sort__item {
  color: #0f172a;
}
.v-theme--light .panel-sort__item:hover {
  background: rgb(15 23 42 / 0.05);
}
.v-theme--light .panel-sort__item-icon {
  background: rgb(15 23 42 / 0.06);
  color: #334155;
}
.v-theme--light .panel-sort__head {
  color: #64748b;
}
.v-theme--light .panel-sort__item--active .panel-sort__item-title,
.v-theme--light .panel-sort__item--active .panel-sort__item-icon,
.v-theme--light .panel-sort__check {
  color: #15803d;
}
</style>
