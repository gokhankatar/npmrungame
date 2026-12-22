<script setup lang="ts">
/**
 * Piksel Avı oyun tahtası: sunucudan gelen küçük görseli büyütüp pikselli çizer, tahmin kutusu katalogdan önerir.
 * Görsel her adımda sunucudan yeniden istenir (asıl kapak oyun bitmeden tarayıcıya gelmez).
 */
import { PIXEL_MAX_TRIES, type PixelHit, type PixelState } from "~/utils/pixel/pixelHunt";

const props = defineProps<{ state: PixelState; api: <T>(url: string, body?: Record<string, unknown>) => Promise<T>; token: () => Promise<string> }>();
const emit = defineEmits<{ update: [s: PixelState] }>();

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);

const KIND = computed(() => ({
  game: { label: L("Oyun", "Game"), icon: "mdi-gamepad-variant-outline", tone: "#34d399" },
  film: { label: L("Film", "Movie"), icon: "mdi-movie-open-outline", tone: "#f87171" },
  series: { label: L("Dizi", "Series"), icon: "mdi-television-classic", tone: "#60a5fa" },
}[props.state.kind]));

/* ---- görsel ---- */
const img = ref("");
const imgLoading = ref(true);
let lastUrl = "";
async function loadImage() {
  imgLoading.value = true;
  try {
    const res = await fetch(`/api/pixel/image?sid=${encodeURIComponent(props.state.sid)}&s=${props.state.step}`, {
      headers: { Authorization: `Bearer ${await props.token()}` },
    });
    if (!res.ok) throw new Error(String(res.status));
    const url = URL.createObjectURL(await res.blob());
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = url;
    img.value = url;
  } catch {
    /* görsel gelmezse kutu boş kalır; bir sonraki adımda yeniden denenir */
  } finally {
    imgLoading.value = false;
  }
}
watch(() => [props.state.sid, props.state.step, props.state.done], loadImage, { immediate: true });
onBeforeUnmount(() => lastUrl && URL.revokeObjectURL(lastUrl));

/* ---- tahmin ---- */
const q = ref("");
const picked = ref<PixelHit | null>(null);
const hits = ref<PixelHit[]>([]);
const open = ref(false);
const active = ref(0);
const busy = ref(false);
const err = ref("");
const shake = ref(0);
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
      hits.value = await props.api<PixelHit[]>(`/api/pixel/search?kind=${props.state.kind}&q=${encodeURIComponent(v.trim())}`);
      active.value = 0;
      open.value = true;
    } catch {
      hits.value = [];
    }
  }, 180);
});
function pick(h: PixelHit) {
  picked.value = h;
  q.value = h.name;
  open.value = false;
}
function onKey(e: KeyboardEvent) {
  if (!open.value || !hits.value.length) {
    if (e.key === "Enter") void send();
    return;
  }
  if (e.key === "ArrowDown") (active.value = (active.value + 1) % hits.value.length), e.preventDefault();
  else if (e.key === "ArrowUp") (active.value = (active.value - 1 + hits.value.length) % hits.value.length), e.preventDefault();
  else if (e.key === "Enter") pick(hits.value[active.value]!), e.preventDefault();
  else if (e.key === "Escape") open.value = false;
}

async function send(skip = false) {
  if (busy.value || props.state.done) return;
  if (!skip && !q.value.trim()) return;
  busy.value = true;
  err.value = "";
  try {
    const s = await props.api<PixelState>("/api/pixel/guess", {
      sid: props.state.sid,
      ...(skip ? { skip: true } : picked.value ? { ref: picked.value.ref, text: picked.value.name } : { text: q.value }),
    });
    const last = s.tries[s.tries.length - 1];
    if (last && !last.ok && !last.skip) shake.value++;
    q.value = "";
    picked.value = null;
    hits.value = [];
    emit("update", s);
  } catch (e: any) {
    err.value = e?.statusMessage === "Too Many Requests" || e?.statusCode === 429 ? L("Biraz yavaş, birkaç saniye bekle.", "Slow down a little.") : L("Tahmin gönderilemedi, tekrar dene.", "Couldn't send the guess, try again.");
  } finally {
    busy.value = false;
  }
}
const slots = computed(() => Array.from({ length: PIXEL_MAX_TRIES }, (_, i) => props.state.tries[i] ?? null));
</script>

<template>
  <div class="pb" :style="{ '--tone': KIND.tone }">
    <div class="pb__art">
      <div :key="shake" class="pb__frame" :class="{ 'pb__frame--shake': shake > 0, 'pb__frame--done': state.done, 'pb__frame--win': state.solved }">
        <img v-if="img" :src="img" alt="" class="pb__img" :class="{ 'pb__img--px': !state.done }" draggable="false" />
        <span v-if="imgLoading" class="pb__spin"><v-progress-circular indeterminate size="28" width="3" /></span>
        <span class="pb__kind"><v-icon :icon="KIND.icon" size="14" />{{ KIND.label }}</span>
        <span v-if="!state.done" class="pb__res">{{ L("Netlik", "Clarity") }} {{ state.step + 1 }}/6</span>
      </div>
    </div>

    <div class="pb__side">
      <ol class="pb__slots">
        <li v-for="(t, i) in slots" :key="i" :class="t ? (t.ok ? 'is-ok' : t.skip ? 'is-skip' : 'is-bad') : i === state.tries.length && !state.done ? 'is-now' : ''">
          <v-icon :icon="t ? (t.ok ? 'mdi-check-bold' : t.skip ? 'mdi-debug-step-over' : 'mdi-close-thick') : 'mdi-circle-small'" size="16" />
          <span>{{ t ? (t.skip ? L("Pas geçildi", "Skipped") : t.text) : i === state.tries.length && !state.done ? L(`${PIXEL_MAX_TRIES - i} puanlık deneme`, `Worth ${PIXEL_MAX_TRIES - i} points`) : "" }}</span>
        </li>
      </ol>

      <div v-if="state.done" class="pb__end" :class="state.solved ? 'pb__end--win' : 'pb__end--lose'">
        <p class="pb__end-k">{{ state.solved ? L("Bildin!", "Got it!") : L("Bu sefer olmadı", "Not this time") }}</p>
        <p class="pb__end-name">{{ state.answer?.name }}<small v-if="state.answer?.year"> ({{ state.answer.year }})</small></p>
        <p class="pb__end-score"><b>{{ state.score }}</b> / {{ PIXEL_MAX_TRIES }} {{ L("puan", "points") }}</p>
        <slot name="after" />
      </div>

      <div v-else class="pb__guess">
        <div class="pb__field">
          <v-icon icon="mdi-magnify" size="18" class="pb__field-ico" />
          <input
            v-model="q"
            type="text"
            :placeholder="L(`${KIND.label} adını yaz…`, `Type the ${KIND.label.toLowerCase()} name…`)"
            autocomplete="off"
            spellcheck="false"
            maxlength="120"
            :disabled="busy"
            @keydown="onKey"
            @focus="open = hits.length > 0"
            @blur="onBlur"
          />
          <ul v-if="open && hits.length" class="pb__hits" role="listbox">
            <li v-for="(h, i) in hits" :key="h.ref" :class="{ on: i === active }" role="option" @mousedown.prevent="pick(h)">
              {{ h.name }}<small v-if="h.year"> {{ h.year }}</small>
            </li>
          </ul>
        </div>
        <div class="pb__btns">
          <button type="button" class="pb__btn pb__btn--go" :disabled="busy || !q.trim()" @click="send()">
            <v-icon icon="mdi-target" size="18" />{{ L("Tahmin et", "Guess") }}
          </button>
          <button type="button" class="pb__btn" :disabled="busy" @click="send(true)">
            <v-icon icon="mdi-debug-step-over" size="18" />{{ L("Pas geç", "Skip") }}
          </button>
        </div>
        <p v-if="err" class="pb__err">{{ err }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pb { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 1.4rem; align-items: start; --line: rgb(var(--v-theme-on-surface) / 0.1); --soft: rgb(var(--v-theme-on-surface) / 0.6); }
.pb__frame { position: relative; aspect-ratio: 3 / 4; border-radius: 18px; overflow: hidden; border: 1px solid var(--line); background: rgb(var(--v-theme-on-surface) / 0.05); box-shadow: 0 24px 50px -28px color-mix(in srgb, var(--tone) 70%, transparent); transition: box-shadow 0.4s, border-color 0.4s; }
.pb__frame--win { border-color: color-mix(in srgb, #34d399 70%, transparent); box-shadow: 0 0 0 3px rgb(52 211 153 / 0.25), 0 24px 50px -24px rgb(52 211 153 / 0.7); }
.pb__frame--shake { animation: pb-shake 0.4s; }
.pb__img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; animation: pb-in 0.35s ease; }
.pb__img--px { image-rendering: pixelated; }
.pb__spin { position: absolute; inset: 0; display: grid; place-items: center; background: rgb(0 0 0 / 0.25); }
.pb__kind, .pb__res { position: absolute; top: 0.6rem; display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.25rem 0.6rem; border-radius: 999px; font-size: 0.72rem; font-weight: 800; color: #fff; background: rgb(0 0 0 / 0.55); backdrop-filter: blur(6px); }
.pb__kind { left: 0.6rem; }
.pb__kind .v-icon { color: var(--tone); }
.pb__res { right: 0.6rem; }

.pb__slots { display: grid; gap: 0.4rem; margin: 0 0 1rem; padding: 0; list-style: none; }
.pb__slots li { display: flex; align-items: center; gap: 0.55rem; min-height: 2.4rem; padding: 0.4rem 0.75rem; border-radius: 12px; border: 1px solid var(--line); font-size: 0.88rem; font-weight: 600; color: var(--soft); }
.pb__slots li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pb__slots li.is-bad { color: rgb(var(--v-theme-on-surface)); border-color: rgb(248 113 113 / 0.35); background: rgb(248 113 113 / 0.08); }
.pb__slots li.is-bad .v-icon { color: #f87171; }
.pb__slots li.is-skip { border-style: dashed; border-color: rgb(var(--v-theme-on-surface) / 0.18); }
.pb__slots li.is-ok { color: rgb(var(--v-theme-on-surface)); border-color: rgb(52 211 153 / 0.5); background: rgb(52 211 153 / 0.12); }
.pb__slots li.is-ok .v-icon { color: #34d399; }
.pb__slots li.is-now { border-color: color-mix(in srgb, var(--tone) 55%, transparent); border-style: dashed; color: rgb(var(--v-theme-on-surface)); }

.pb__field { position: relative; }
.pb__field-ico { position: absolute; left: 0.85rem; top: 50%; transform: translateY(-50%); opacity: 0.55; }
.pb__field input { width: 100%; height: 3rem; padding: 0 1rem 0 2.5rem; border-radius: 14px; border: 1px solid var(--line); background: rgb(var(--v-theme-on-surface) / 0.04); color: inherit; font-size: 0.95rem; outline: none; transition: border-color 0.2s; }
.pb__field input:focus { border-color: color-mix(in srgb, var(--tone) 70%, transparent); }
.pb__hits { position: absolute; z-index: 5; left: 0; right: 0; top: calc(100% + 0.35rem); margin: 0; padding: 0.3rem; list-style: none; border-radius: 14px; border: 1px solid var(--line); background: rgb(var(--v-theme-surface)); box-shadow: 0 18px 40px -16px rgb(0 0 0 / 0.6); max-height: 18rem; overflow: auto; }
.pb__hits li { padding: 0.55rem 0.75rem; border-radius: 10px; font-size: 0.9rem; font-weight: 600; cursor: pointer; }
.pb__hits li small { color: var(--soft); font-weight: 500; }
.pb__hits li.on, .pb__hits li:hover { background: color-mix(in srgb, var(--tone) 16%, transparent); }
.pb__btns { display: flex; gap: 0.5rem; margin-top: 0.6rem; }
.pb__btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem; height: 2.7rem; padding: 0 1rem; border-radius: 12px; border: 1px solid var(--line); font-weight: 800; font-size: 0.88rem; color: inherit; transition: background 0.2s, opacity 0.2s; }
.pb__btn:hover:not(:disabled) { background: rgb(var(--v-theme-on-surface) / 0.06); }
.pb__btn:disabled { opacity: 0.45; cursor: not-allowed; }
.pb__btn--go { flex: 1; border: 0; color: #04140c; background: linear-gradient(135deg, #34d399, #22d3ee); }
.pb__btn--go:hover:not(:disabled) { background: linear-gradient(135deg, #6ee7b7, #67e8f9); }
.pb__err { margin: 0.5rem 0 0; font-size: 0.82rem; color: #f87171; }

.pb__end { padding: 1rem 1.1rem; border-radius: 16px; border: 1px solid var(--line); }
.pb__end--win { background: linear-gradient(135deg, rgb(52 211 153 / 0.14), transparent 70%); border-color: rgb(52 211 153 / 0.35); }
.pb__end--lose { background: linear-gradient(135deg, rgb(248 113 113 / 0.1), transparent 70%); }
.pb__end-k { margin: 0; font-size: 0.75rem; font-weight: 900; letter-spacing: 0.08em; text-transform: uppercase; color: var(--soft); }
.pb__end-name { margin: 0.2rem 0 0; font-size: 1.25rem; font-weight: 900; }
.pb__end-name small { font-weight: 600; color: var(--soft); }
.pb__end-score { margin: 0.35rem 0 0; color: var(--soft); }
.pb__end-score b { font-size: 1.5rem; color: #34d399; }
.pb__end--lose .pb__end-score b { color: #f87171; }

@keyframes pb-shake { 20% { transform: translateX(-6px); } 40% { transform: translateX(6px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(3px); } }
@keyframes pb-in { from { opacity: 0.4; filter: blur(2px); } }
@media (max-width: 720px) {
  .pb { grid-template-columns: 1fr; gap: 1rem; }
  .pb__art { max-width: 240px; width: 100%; margin: 0 auto; }
}
@media (prefers-reduced-motion: reduce) { .pb__frame--shake, .pb__img { animation: none; } }
</style>
