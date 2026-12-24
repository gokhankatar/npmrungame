<script setup lang="ts">
/**
 * Günün görseli tahtası: sunucudan gelen küçük görseli büyütüp pikselli çizer, tahmin kutusu katalogdan önerir.
 * Görsel her adımda sunucudan yeniden istenir (asıl kapak oyun bitmeden tarayıcıya gelmez).
 */
import PixelGuessInput from "~/components/pixel/PixelGuessInput.vue";
import { PIXEL_MAX_TRIES, type PixelState } from "~/utils/pixel/pixelHunt";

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
/** Çerçeve görselin kendi oranında: afiş ya da kapak kırpılmadan tam görünür */
const ar = ref("3 / 4");
function onImg(e: Event) {
  const i = e.target as HTMLImageElement;
  if (i.naturalWidth && i.naturalHeight) ar.value = `${i.naturalWidth} / ${i.naturalHeight}`;
}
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
const box = ref<InstanceType<typeof PixelGuessInput> | null>(null);
const busy = ref(false);
const err = ref("");
const shake = ref(0);

async function send(g: { ref?: string; text?: string } | null) {
  if (busy.value || props.state.done) return;
  busy.value = true;
  err.value = "";
  try {
    const s = await props.api<PixelState>("/api/pixel/guess", { sid: props.state.sid, ...(g ? g : { skip: true }) });
    const last = s.tries[s.tries.length - 1];
    if (last && !last.ok && !last.skip) shake.value++;
    box.value?.clear();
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
      <div :key="shake" class="pb__frame" :style="{ aspectRatio: ar }" :class="{ 'pb__frame--shake': shake > 0, 'pb__frame--done': state.done, 'pb__frame--win': state.solved }">
        <img v-if="img" :src="img" alt="" class="pb__img" :class="{ 'pb__img--px': !state.done }" draggable="false" @load="onImg" />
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
        <PixelGuessInput ref="box" :kind="state.kind" :api="api" :busy="busy" :placeholder="L(`${KIND.label} adını yaz…`, `Type the ${KIND.label.toLowerCase()} name…`)" @guess="send" @skip="send(null)" />
        <p v-if="err" class="pb__err">{{ err }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pb { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 1.4rem; align-items: start; --line: rgb(var(--v-theme-on-surface) / 0.1); --soft: rgb(var(--v-theme-on-surface) / 0.6); }
.pb__frame { position: relative; aspect-ratio: 3 / 4; max-height: 70vh; margin-inline: auto; border-radius: 18px; overflow: hidden; border: 1px solid var(--line); background: rgb(var(--v-theme-on-surface) / 0.05); box-shadow: 0 24px 50px -28px color-mix(in srgb, var(--tone) 70%, transparent); transition: box-shadow 0.4s, border-color 0.4s; }
.pb__frame--win { border-color: color-mix(in srgb, #34d399 70%, transparent); box-shadow: 0 0 0 3px rgb(52 211 153 / 0.25), 0 24px 50px -24px rgb(52 211 153 / 0.7); }
.pb__frame--shake { animation: pb-shake 0.4s; }
.pb__img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; animation: pb-in 0.35s ease; }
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
