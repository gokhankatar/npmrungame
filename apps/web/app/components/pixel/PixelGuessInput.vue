<script setup lang="ts">
/**
 * Piksel Avı tahmin kutusu: yazdıkça katalogdan önerir, ok tuşlarıyla seçilir.
 * Mobilde öneriler sayfanın akışında (kutunun hemen altında) açılır ve kutu ekranın üstüne kayar:
 * klavye açılınca öneriler ekranın altında kalıp gizlenmesin.
 */
import type { PixelHit, PixelKind } from "~/utils/pixel/pixelHunt";

const props = defineProps<{
  kind: PixelKind;
  api: <T>(url: string, body?: Record<string, unknown>) => Promise<T>;
  busy?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** Pas düğmesinin yazısı */
  skipText?: string;
}>();
const emit = defineEmits<{ guess: [g: { ref?: string; text: string }]; skip: [] }>();

const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const q = ref("");
const picked = ref<PixelHit | null>(null);
const hits = ref<PixelHit[]>([]);
const open = ref(false);
const active = ref(0);
const root = ref<HTMLElement | null>(null);
const input = ref<HTMLInputElement | null>(null);

const mobile = () => import.meta.client && window.matchMedia("(max-width: 720px)").matches;
function lift() {
  // Klavye açıldıktan sonra kutuyu yukarı al; öneriler altında görünür kalsın
  if (mobile()) setTimeout(() => root.value?.scrollIntoView({ behavior: "smooth", block: "start" }), 280);
}
const onBlur = () => setTimeout(() => (open.value = false), 150);

let timer: ReturnType<typeof setTimeout> | undefined;
watch(q, (v) => {
  if (picked.value && v !== picked.value.name) picked.value = null;
  clearTimeout(timer);
  if (v.trim().length < 2 || picked.value) {
    hits.value = [];
    return;
  }
  timer = setTimeout(async () => {
    try {
      hits.value = await props.api<PixelHit[]>(`/api/pixel/search?kind=${props.kind}&q=${encodeURIComponent(v.trim())}`);
      active.value = 0;
      open.value = true;
      if (hits.value.length) lift();
    } catch {
      hits.value = [];
    }
  }, 180);
});
function pick(h: PixelHit) {
  picked.value = h;
  q.value = h.name;
  open.value = false;
  input.value?.focus();
}
function onKey(e: KeyboardEvent) {
  if (!open.value || !hits.value.length) {
    if (e.key === "Enter") send();
    return;
  }
  if (e.key === "ArrowDown") (active.value = (active.value + 1) % hits.value.length), e.preventDefault();
  else if (e.key === "ArrowUp") (active.value = (active.value - 1 + hits.value.length) % hits.value.length), e.preventDefault();
  else if (e.key === "Enter") pick(hits.value[active.value]!), e.preventDefault();
  else if (e.key === "Escape") open.value = false;
}
function send() {
  if (props.busy || props.disabled || !q.value.trim()) return;
  emit("guess", picked.value ? { ref: picked.value.ref, text: picked.value.name } : { text: q.value });
}
function skip() {
  if (props.busy || props.disabled) return;
  emit("skip");
}
/** Hamle gidince kutu temizlenir (sayfa çağırır) */
function clear() {
  q.value = "";
  picked.value = null;
  hits.value = [];
  open.value = false;
}
defineExpose({ clear, focus: () => input.value?.focus() });
</script>

<template>
  <div ref="root" class="pgi">
    <div class="pgi__field">
      <v-icon icon="mdi-magnify" size="18" class="pgi__ico" />
      <input
        ref="input"
        v-model="q"
        type="text"
        enterkeyhint="send"
        :placeholder="placeholder"
        autocomplete="off"
        spellcheck="false"
        maxlength="120"
        :disabled="busy || disabled"
        @keydown="onKey"
        @focus="(open = hits.length > 0), lift()"
        @blur="onBlur"
      />
      <ul v-if="open && hits.length" class="pgi__hits" role="listbox">
        <li v-for="(h, i) in hits" :key="h.ref" :class="{ on: i === active }" role="option" :aria-selected="i === active" @mousedown.prevent="pick(h)">
          <span>{{ h.name }}</span><small v-if="h.year">{{ h.year }}</small>
        </li>
      </ul>
    </div>
    <div class="pgi__btns">
      <button type="button" class="pgi__btn pgi__btn--go" :disabled="busy || disabled || !q.trim()" @click="send">
        <v-progress-circular v-if="busy" indeterminate size="16" width="2" />
        <v-icon v-else icon="mdi-target" size="18" />{{ L("Tahmin et", "Guess") }}
      </button>
      <button type="button" class="pgi__btn" :disabled="busy || disabled" @click="skip">
        <v-icon icon="mdi-debug-step-over" size="18" />{{ skipText || L("Pas geç", "Skip") }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.pgi { --line: rgb(148 163 184 / 0.25); --soft: rgb(var(--v-theme-on-surface) / 0.6); scroll-margin-top: 5.5rem; }
.pgi__field { position: relative; }
.pgi__ico { position: absolute; left: 0.85rem; top: 1.5rem; transform: translateY(-50%); opacity: 0.55; pointer-events: none; }
.pgi__field input { width: 100%; height: 3rem; padding: 0 1rem 0 2.5rem; border-radius: 14px; border: 1px solid var(--line); background: rgb(var(--v-theme-on-surface) / 0.04); color: inherit; font-size: 1rem; outline: none; transition: border-color 0.2s, opacity 0.2s; }
.pgi__field input:focus { border-color: color-mix(in srgb, var(--tone, #34d399) 70%, transparent); }
.pgi__field input:disabled { opacity: 0.55; cursor: not-allowed; }
.pgi__hits { position: absolute; z-index: 5; left: 0; right: 0; top: calc(100% + 0.35rem); margin: 0; padding: 0.3rem; list-style: none; border-radius: 14px; border: 1px solid var(--line); background: rgb(var(--v-theme-surface)); box-shadow: 0 18px 40px -16px rgb(0 0 0 / 0.6); max-height: 18rem; overflow: auto; }
.pgi__hits li { display: flex; align-items: baseline; justify-content: space-between; gap: 0.6rem; padding: 0.6rem 0.75rem; border-radius: 10px; font-size: 0.92rem; font-weight: 600; cursor: pointer; }
.pgi__hits li span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pgi__hits li small { flex: none; padding: 0.1rem 0.5rem; border-radius: 999px; font-size: 0.72rem; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--soft); background: rgb(148 163 184 / 0.16); }
.pgi__hits li.on small { color: rgb(var(--v-theme-on-surface)); background: color-mix(in srgb, var(--tone, #34d399) 22%, transparent); }
.pgi__hits li.on, .pgi__hits li:hover { background: color-mix(in srgb, var(--tone, #34d399) 16%, transparent); }
.pgi__btns { display: flex; gap: 0.5rem; margin-top: 0.6rem; }
.pgi__btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem; height: 2.8rem; padding: 0 1rem; border-radius: 12px; border: 1px solid var(--line); font-weight: 800; font-size: 0.9rem; color: inherit; transition: background 0.2s, opacity 0.2s; }
.pgi__btn:hover:not(:disabled) { background: rgb(var(--v-theme-on-surface) / 0.06); }
.pgi__btn:disabled { opacity: 0.45; cursor: not-allowed; }
.pgi__btn--go { flex: 1; border: 0; color: #04140c; background: linear-gradient(135deg, #34d399, #22d3ee); }
.pgi__btn--go:hover:not(:disabled) { background: linear-gradient(135deg, #6ee7b7, #67e8f9); }
@media (max-width: 720px) {
  /* Öneriler akışta: kutunun altında yer açar, sayfayla kayar, klavyenin altında kalmaz */
  .pgi__hits { position: static; margin-top: 0.35rem; max-height: 15rem; box-shadow: none; }
  .pgi__btn { height: 3rem; }
}
</style>
