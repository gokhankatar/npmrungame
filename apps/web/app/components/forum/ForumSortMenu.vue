<script setup lang="ts">
/** Sıralama menüsü: ikonlu liste. Klavye: oklar, Home/End, Esc */
import { FORUM_SORTS, type ForumSort } from "~/utils/forum/forum";

const props = defineProps<{ modelValue: ForumSort }>();
const emit = defineEmits<{ "update:modelValue": [ForumSort] }>();
const META: Record<ForumSort, { icon: string; label: string; hint: string }> = {
  son: { icon: "mdi-clock-outline", label: "Son yazılan", hint: "En yeni cevap üstte" },
  yeni: { icon: "mdi-creation", label: "Yeni açılan", hint: "En yeni konu üstte" },
  populer: { icon: "mdi-fire", label: "En beğenilen", hint: "En çok beğeni alan üstte" },
  cevapsiz: { icon: "mdi-message-reply-text-outline", label: "Cevap bekleyen", hint: "Henüz kimse yazmamış" },
};
const open = ref(false);
const root = ref<HTMLElement | null>(null);
const items = () => [...(root.value?.querySelectorAll<HTMLElement>("[role=menuitemradio]") ?? [])];

async function toggle() {
  open.value = !open.value;
  if (!open.value) return;
  await nextTick();
  items()[FORUM_SORTS.indexOf(props.modelValue)]?.focus();
}
function close(focus = false) {
  open.value = false;
  if (focus) root.value?.querySelector("button")?.focus();
}
function pick(s: ForumSort) {
  close(true);
  if (s !== props.modelValue) emit("update:modelValue", s);
}
function onKey(e: KeyboardEvent) {
  if (!open.value) return;
  if (e.key === "Escape") return close(true);
  const all = items();
  const at = all.indexOf(document.activeElement as HTMLElement);
  const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  all[(next + all.length) % all.length]?.focus();
}
const onOut = (e: Event) => open.value && !root.value?.contains(e.target as Node) && close();
onMounted(() => document.addEventListener("pointerdown", onOut));
onUnmounted(() => document.removeEventListener("pointerdown", onOut));
</script>

<template>
  <div ref="root" class="fs" @keydown="onKey" @focusout="(e) => e.relatedTarget && !root?.contains(e.relatedTarget as Node) && close()">
    <button type="button" class="fs__btn" aria-haspopup="menu" :aria-expanded="open" :aria-label="tt('Sıralama: {0}', [tt(META[modelValue].label)])" @click="toggle">
      <v-icon :icon="META[modelValue].icon" size="19" /><span>{{ tt(META[modelValue].label) }}</span><v-icon icon="mdi-chevron-down" size="20" class="fs__chev" />
    </button>
    <Transition name="fs">
      <div v-if="open" class="fs__menu" role="menu" :aria-label="tt('Sıralama')">
        <button v-for="s in FORUM_SORTS" :key="s" type="button" role="menuitemradio" :aria-checked="s === modelValue" @click="pick(s)">
          <span class="fs__ic"><v-icon :icon="META[s].icon" size="19" /></span>
          <span class="fs__txt"><b>{{ tt(META[s].label) }}</b><small>{{ tt(META[s].hint) }}</small></span>
          <v-icon v-if="s === modelValue" icon="mdi-check" size="19" />
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.fs { --acc: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)); position: relative; flex: none; }
.fs__btn { display: flex; align-items: center; gap: 0.5rem; height: 100%; min-height: 2.9rem; padding: 0 0.8rem 0 1rem; border: 1px solid rgb(var(--ink) / 0.13); border-radius: 0.95rem; background: color-mix(in srgb, rgb(13 18 30 / 0.72) var(--dk), rgb(255 255 255 / 0.85)); font-size: 0.92rem; font-weight: 750; white-space: nowrap; }
.fs__btn:hover, .fs__btn[aria-expanded="true"] { border-color: var(--acc); }
.fs__btn > .v-icon:first-child { color: var(--acc); }
.fs__chev { opacity: 0.7; transition: transform 0.2s; }
.fs__btn[aria-expanded="true"] .fs__chev { transform: rotate(180deg); }
.fs__menu { position: absolute; z-index: 20; top: calc(100% + 0.5rem); right: 0; display: grid; gap: 0.2rem; width: 17.5rem; max-width: calc(100vw - 2.5rem); padding: 0.45rem; border: 1px solid rgb(var(--ink) / 0.14); border-radius: 1.15rem; background: color-mix(in srgb, #0f1524 var(--dk), #fff); box-shadow: 0 30px 60px -22px rgb(0 0 0 / 0.75); }
.fs__menu button { display: flex; align-items: center; gap: 0.75rem; min-height: 3.4rem; padding: 0.4rem 0.7rem 0.4rem 0.45rem; border-radius: 0.85rem; outline: 0; text-align: left; }
.fs__menu button:hover, .fs__menu button:focus-visible { background: rgb(var(--ink) / 0.08); }
.fs__menu button[aria-checked="true"] { background: color-mix(in srgb, var(--acc) 14%, transparent); }
.fs__menu button[aria-checked="true"] .v-icon { color: var(--acc); }
.fs__ic { display: grid; flex: none; place-items: center; width: 2.35rem; height: 2.35rem; border-radius: 0.7rem; background: rgb(var(--ink) / 0.07); }
.fs__txt { flex: 1; min-width: 0; }
.fs__txt b { display: block; font-size: 0.92rem; font-weight: 800; }
.fs__txt small { color: color-mix(in oklab, #a8b5c8 var(--tk), #334155); font-size: 0.78rem; }
.fs-enter-active, .fs-leave-active { transition: opacity 0.15s, transform 0.15s; transform-origin: top right; }
.fs-enter-from, .fs-leave-to { opacity: 0; transform: translateY(-6px) scale(0.97); }
@media (prefers-reduced-motion: reduce) { .fs-enter-active, .fs-leave-active, .fs__chev { transition: none; } }
@media (max-width: 640px) { .fs__btn > span { display: none; } }
</style>
