<script setup lang="ts">
/** Algoritma animasyonu: platform yörüngesi, 0/1'lerden oyun kapağına dönüşen orta daire ve özellik etiketleri */
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

const { locale } = useAppLocale();
const L = (tr: string, e: string) => (locale.value === "en" ? e : tr);

const PLATFORMS = ["mdi-steam", "mdi-sony-playstation", "mdi-microsoft-xbox", EPIC_GAMES_ICON, "mdi-nintendo-switch"];
/** Ortada sırayla dönen kapaklar; her oyun, alttaki özelliklerden birini yakar */
const GAMES = [
  { id: 292030, chip: ["Açık dünya", "Open world"] },
  { id: 1245620, chip: ["Souls tarzı", "Souls-like"] },
  { id: 1174180, chip: ["Hikâye", "Story"] },
  { id: 1426210, chip: ["Co-op", "Co-op"] },
  { id: 1593500, chip: ["Üçüncü şahıs", "Third person"] },
  { id: 1145350, chip: ["Roguelike", "Roguelike"] },
] as const;
const cover = (id: number) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900.jpg`;
const at = ref(0);
/** Kapak açık mı? Hareket kapalıysa hep açık kalır (animasyon hiç başlamaz) */
const shown = ref(true);

// Tur: 0/1'ler kapağın şeklinde birleşir → kapak açılır, durur → yeniden koda dağılır. Süre .fill animasyonuyla aynı.
const CYCLE_MS = 6000;
const BUILD_MS = 2500;
const OUT_MS = 5350;
const COLS = 9;
const ROWS = 13;
type Bit = { x: number; y: number; turn: number; far: number; wait: number; one: boolean; flip: number };
const core = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
let bits: Bit[] = [];
let startedAt = 0;
let frame = 0;
let onScreen = true;
let watcher: IntersectionObserver | null = null;
const fill = ref<SVGCircleElement | null>(null);

function newBits() {
  bits = Array.from({ length: COLS * ROWS }, (_, i) => ({
    x: ((i % COLS) + 0.5) / COLS - 0.5,
    y: (Math.floor(i / COLS) + 0.5) / ROWS - 0.5,
    turn: (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 2.2),
    far: 1.5 + Math.random() * 2,
    wait: Math.random() * 0.42,
    one: Math.random() < 0.5,
    flip: 0,
  }));
}

function draw(now: number) {
  frame = requestAnimationFrame(draw);
  const cv = canvas.value;
  const ctx = cv?.getContext("2d");
  if (!cv || !ctx || !core.value) return;
  const t = now - startedAt;
  shown.value = t >= BUILD_MS && t < OUT_MS;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = Math.round(core.value.clientWidth * dpr);
  if (!onScreen) return;
  if (cv.width !== size) cv.width = cv.height = size;
  ctx.clearRect(0, 0, size, size);
  // Kapak tamamen açıkken çizecek bir şey yok
  if (t > BUILD_MS + 800 && t < OUT_MS - 50) return;

  const w = size * 0.53;
  const h = w * 1.5;
  const leaving = t >= OUT_MS;
  const out = leaving ? Math.min(1, (t - OUT_MS) / (CYCLE_MS - OUT_MS)) : 0;
  ctx.font = `700 ${Math.round((w / COLS) * 1.35)}px ui-monospace, Consolas, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#34d399";
  for (const b of bits) {
    const raw = leaving ? 1 - out : Math.min(1, Math.max(0, t / (BUILD_MS * 0.82) - b.wait) / (1 - b.wait));
    const near = leaving ? raw : 1 - (1 - raw) ** 3;
    if (now > b.flip) {
      b.one = Math.random() < 0.5;
      b.flip = now + 60 + Math.random() * (near > 0.98 ? 420 : 160);
    }
    const k = 1 + (1 - near) * b.far;
    const a = (1 - near) * b.turn * (leaving ? 0.4 : 1);
    const x = b.x * w * k;
    const y = b.y * h * k;
    ctx.globalAlpha = Math.min(1, raw * 2.5) * (0.55 + (b.one ? 0.45 : 0.15));
    ctx.fillText(b.one ? "1" : "0", size / 2 + x * Math.cos(a) - y * Math.sin(a), size / 2 + x * Math.sin(a) + y * Math.cos(a));
  }
  // Yerine oturan rakamlar oyunun renklerini alır
  const img = core.value.querySelectorAll<HTMLImageElement>(".pfi__cover")[at.value];
  const tint = leaving ? 1 - out : Math.min(1, Math.max(0, (t - BUILD_MS * 0.6) / (BUILD_MS * 0.35)));
  if (tint > 0 && img?.complete && img.naturalWidth) {
    ctx.globalCompositeOperation = "source-atop";
    ctx.globalAlpha = tint * 0.85;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.globalAlpha = 1;
}

function startCycle(passed = 0) {
  startedAt = performance.now() - passed;
  shown.value = false;
  newBits();
  if (!frame) frame = requestAnimationFrame(draw);
}
function nextGame() {
  at.value = (at.value + 1) % GAMES.length;
  startCycle();
}
onMounted(() => {
  // Sunucudan gelen sayfada halka, bu kod yüklenmeden dönmeye başlamış olabilir → kaldığı yerden yakala
  const passed = Number(fill.value?.getAnimations?.()[0]?.currentTime || 0);
  if (!frame && passed > 0) startCycle(passed % CYCLE_MS);
  if (core.value && "IntersectionObserver" in window) {
    watcher = new IntersectionObserver((e) => (onScreen = !!e[0]?.isIntersecting));
    watcher.observe(core.value);
  }
});
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  watcher?.disconnect();
});
</script>

<template>
  <div class="pfi__art" aria-hidden="true">
    <div class="pfi__orbit">
      <span v-for="(p, i) in PLATFORMS" :key="p" :style="{ '--i': i }"><b><v-icon :icon="p" size="22" /></b></span>
    </div>
    <div class="pfi__sweep" />
    <svg class="pfi__ring" viewBox="0 0 120 120">
      <circle cx="60" cy="60" r="52" />
      <circle ref="fill" class="fill" cx="60" cy="60" r="52" pathLength="100" @animationstart="startCycle()" @animationiteration="nextGame" />
    </svg>
    <div ref="core" class="pfi__core">
      <div v-for="(g, i) in GAMES" :key="g.id" class="pfi__game" :class="{ on: shown && i === at }">
        <img class="pfi__glow" :src="cover(g.id)" alt="" />
        <img class="pfi__cover" :src="cover(g.id)" alt="" />
      </div>
      <canvas ref="canvas" />
    </div>
    <ul class="pfi__chips"><li v-for="(g, i) in GAMES" :key="g.id" :class="{ on: shown && i === at }">{{ L(g.chip[0], g.chip[1]) }}</li></ul>
  </div>
</template>

<style scoped>
.pfi__chips { margin: 0; padding: 0; list-style: none; }
.pfi__art { position: relative; display: grid; place-items: center; width: 100%; max-width: 21rem; aspect-ratio: 1; margin: 0 auto 4.2rem; }
.pfi__art > * { grid-area: 1 / 1; }
.pfi__orbit, .pfi__sweep { position: absolute; inset: 6%; border-radius: 50%; }
.pfi__orbit { border: 1px dashed color-mix(in srgb, rgb(52 211 153 / 0.35) var(--gk), rgb(37 99 235 / 0.35)); animation: pfi-spin 40s linear infinite; }
.pfi__orbit span { position: absolute; inset: 0; transform: rotate(calc(var(--i) * 72deg)); }
.pfi__orbit b { position: absolute; top: -1.4rem; left: calc(50% - 1.4rem); display: grid; place-items: center; width: 2.8rem; height: 2.8rem; border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.4) var(--gk), rgb(37 99 235 / 0.4)); border-radius: 50%; background: color-mix(in srgb, #0f1b2d var(--dk), #fff); color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a); rotate: calc(var(--i) * -72deg); animation: pfi-back 40s linear infinite; }
.pfi__sweep { background: conic-gradient(from 0deg, color-mix(in srgb, rgb(52 211 153 / 0.28) var(--gk), rgb(37 99 235 / 0.28)), transparent 28%); animation: pfi-spin 5s linear infinite reverse; }
.pfi__ring { width: 52%; transform: rotate(-90deg); border-radius: 50%; background: color-mix(in srgb, #0b1424 var(--dk), #fff); }
.pfi__ring circle { fill: none; stroke: color-mix(in oklab, rgb(148 163 184 / 0.2) var(--tk), rgb(11 18 32 / 0.4)); stroke-width: 9; }
.pfi__ring .fill { stroke: color-mix(in oklab, #34d399 var(--gk), var(--gt)); stroke-linecap: round; stroke-dasharray: 100; stroke-dashoffset: 13; animation: pfi-fill 6s linear infinite; }
.pfi__core { position: relative; width: 41%; aspect-ratio: 1; overflow: hidden; border-radius: 50%; }
.pfi__core canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.pfi__game { position: absolute; inset: 0; display: grid; grid-template: 100% / 100%; place-items: center; }
.pfi__game img { grid-area: 1 / 1; object-fit: cover; opacity: 0; }
.pfi__glow { width: 100%; height: 100%; filter: blur(14px) brightness(0.55); transform: scale(1.25); transition: opacity 0.6s ease; }
/* Kapak yukarıdan aşağı, rakamların üstünden açılır */
.pfi__cover { z-index: 1; width: 53%; aspect-ratio: 2 / 3; border-radius: 0.5rem; clip-path: inset(0 0 100% 0); transition: opacity 0.2s ease, clip-path 0s 0.2s; }
.pfi__game.on { z-index: 1; }
.pfi__game.on .pfi__glow, .pfi__game.on .pfi__cover { opacity: 1; }
.pfi__game.on .pfi__cover { clip-path: inset(0 0 0 0); transition: clip-path 0.7s cubic-bezier(0.4, 0, 0.2, 1); }
.pfi__chips { position: absolute; right: -0.5rem; top: calc(100% + 0.6rem); left: -0.5rem; display: flex; flex-wrap: wrap; justify-content: center; gap: 0.35rem; }
.pfi__chips li { padding: 0.25rem 0.7rem; border-radius: 99px; background: color-mix(in srgb, #14233a var(--dk), #fff); color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.76rem; font-weight: 700; transition: background 0.4s ease, color 0.4s ease; }
.pfi__chips li.on { background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); }

@keyframes pfi-spin { to { transform: rotate(360deg); } }
@keyframes pfi-back { to { transform: rotate(-360deg); } }
@keyframes pfi-fill { 0% { stroke-dashoffset: 100; } 41%, 89% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: 100; } }
@media (prefers-reduced-motion: reduce) {
  .pfi__art *, .pfi__orbit b { animation: none !important; transition: none !important; }
}
@media (max-width: 860px) {
  .pfi__art { max-width: 15rem; margin-bottom: 6.5rem; }
}
</style>
