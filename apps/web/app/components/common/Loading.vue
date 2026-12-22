<script lang="ts" setup>
/**
 * Site geneli yükleme ekranı (ilk açılış). Tam ekran dalgalanan nokta alanı, ortada yalnızca parlayan marka.
 */
const props = withDefaults(
  defineProps<{
    title?: string;
    subtitle?: string;
    fullscreen?: boolean;
  }>(),
  {
    title: "",
    subtitle: "",
    fullscreen: true,
  }
);

const { tx } = useAppLocale();

const heading = computed(() => props.title || tx("common.loading.title"));

/**
 * Tam ekran nokta alanı: ızgaradaki noktalar iki dalganın (merkezden yayılan halka + çapraz akış) toplamıyla parlayıp büyür.
 * Canvas'la çizilir (binlerce DOM öğesi yerine); hareket azaltma açıksa tek kare çizilir.
 */
const canvas = ref<HTMLCanvasElement | null>(null);
let raf = 0;
let stop = false;
let onResize: (() => void) | null = null;
function draw() {
  const el = canvas.value;
  const ctx = el?.getContext("2d");
  if (!el || !ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let w = 0;
  let h = 0;
  const fit = () => {
    w = el.clientWidth;
    h = el.clientHeight;
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();
  onResize = fit;
  window.addEventListener("resize", fit);
  // Açık temada zemin açık: noktalar koyu çizilir
  const bg = getComputedStyle(el.parentElement || el).backgroundColor.match(/\d+/g)?.map(Number) || [0, 0, 0];
  const light = bg[0]! + bg[1]! + bg[2]! > 420;
  const GAP = w < 600 ? 18 : 22;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t0 = performance.now();
  const frame = (now: number) => {
    if (stop) return;
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h * 0.46;
    const maxD = Math.hypot(cx, cy);
    for (let y = GAP / 2; y < h; y += GAP) {
      for (let x = GAP / 2; x < w; x += GAP) {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy);
        // merkezden dışa yayılan halka + yavaş çapraz akış
        const ring = Math.sin(d * 0.028 - t * 2.4);
        const flow = Math.sin(x * 0.011 + y * 0.017 + t * 0.9) * Math.cos(y * 0.009 - x * 0.006 - t * 0.6);
        let v = ring * 0.65 + flow * 0.6;
        v = Math.min(1, Math.max(0, v));
        const fade = 1 - Math.min(1, d / maxD) * 0.35;
        const a = (0.14 + v * 0.86) * fade;
        const r = 1.1 + v * 2.6;
        // yeşilden maviye, dalganın tepesinde beyaza yakın
        const mix = (x / w) * 0.7 + v * 0.3;
        const R = Math.round(105 + (56 - 105) * mix + v * 60);
        const G = Math.round(240 + (189 - 240) * mix);
        const B = Math.round(174 + (248 - 174) * mix);
        const rgb = light ? "15, 118, 110" : `${Math.min(255, R)}, ${G}, ${B}`;
        // dalganın tepesindeki noktaların çevresinde yumuşak hale
        if (v > 0.55) {
          ctx.fillStyle = `rgba(${rgb}, ${(v - 0.55) * 0.35 * fade})`;
          ctx.beginPath();
          ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${rgb}, ${a})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!still) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}
onMounted(() => draw());
onBeforeUnmount(() => {
  stop = true;
  cancelAnimationFrame(raf);
  if (onResize) window.removeEventListener("resize", onResize);
});
</script>

<template>
  <div
    class="nl"
    :class="{ 'nl--fullscreen': fullscreen }"
    role="status"
    aria-live="polite"
    :aria-label="heading"
  >
    <canvas ref="canvas" class="nl__field" aria-hidden="true" />
    <span class="nl__veil" aria-hidden="true" />

    <div class="nl__copy">
      <p class="nl__brand">npmrungame</p>
    </div>

  </div>
</template>

<style scoped>
.nl {
  --nl-a: color-mix(in srgb, #69f0ae var(--gk, 100%), var(--gb, #2563eb));
  --nl-b: #38bdf8;
  position: relative;
  width: 100%;
  min-height: 280px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2.2rem;
  overflow: hidden;
  isolation: isolate;
  background: color-mix(in srgb, #05070b var(--dk, 100%), #f8fafc);
  color: color-mix(in oklab, #fff var(--tn, 100%), #0f172a);
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
}
.nl--fullscreen { position: fixed; inset: 0; z-index: 9999; min-height: 100vh; min-height: 100dvh; }

/* tam ekran nokta alanı; yazının arkası hafifçe karartılır */
.nl__field { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; }
.nl__veil { position: absolute; inset: 0; z-index: -1; pointer-events: none; background: radial-gradient(ellipse 34rem 18rem at 50% 50%, color-mix(in srgb, #05070b var(--dk, 100%), #f8fafc) 0%, color-mix(in srgb, color-mix(in srgb, #05070b var(--dk, 100%), #f8fafc) 70%, transparent) 45%, transparent 75%); }

/* yazılar */
.nl__copy { display: grid; justify-items: center; gap: 0.15rem; padding: 0 1.5rem; text-align: center; }
.nl__brand {
  margin: 0; font-size: clamp(1.8rem, 5vw, 2.8rem); font-weight: 900; letter-spacing: 0.04em;
  background: linear-gradient(100deg, color-mix(in oklab, #fff var(--tn, 100%), #0f172a) 30%, var(--nl-a) 45%, var(--nl-b) 55%, color-mix(in oklab, #fff var(--tn, 100%), #0f172a) 70%);
  background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
  animation: nl-shine 3s ease-in-out infinite;
}

@keyframes nl-shine { 0%, 100% { background-position: 100% 0; } 50% { background-position: 0 0; } }

@media (prefers-reduced-motion: reduce) {
  .nl__brand { animation: none; }
}
</style>
