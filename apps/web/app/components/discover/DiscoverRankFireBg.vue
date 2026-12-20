<script setup lang="ts">
/**
 * 1. sıra kartı — fire-anim.md paletli hafif canvas 2D alev şeridi
 * (tam WebGL raymarch kart satırında görünmez / pahalı; 2D sparks + glow)
 */
const canvasRef = ref<HTMLCanvasElement | null>(null);
const rootRef = ref<HTMLElement | null>(null);

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  hue: number;
};

let ctx: CanvasRenderingContext2D | null = null;
let raf = 0;
let visible = true;
let reduced = false;
let sparks: Spark[] = [];
let ro: ResizeObserver | null = null;
let io: IntersectionObserver | null = null;
let w = 1;
let h = 1;

function spawn(n = 1) {
  for (let i = 0; i < n; i++) {
    sparks.push({
      x: Math.random() * w,
      y: h * (0.55 + Math.random() * 0.5),
      vx: (Math.random() - 0.5) * 0.55,
      vy: -(0.45 + Math.random() * 1.1),
      life: 0,
      max: 40 + Math.random() * 55,
      size: 1.2 + Math.random() * 3.2,
      hue: 18 + Math.random() * 28,
    });
  }
}

function resize() {
  const canvas = canvasRef.value;
  const root = rootRef.value;
  if (!canvas || !root) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  w = Math.max(1, Math.floor(root.clientWidth * dpr));
  h = Math.max(1, Math.floor(root.clientHeight * dpr));
  canvas.width = w;
  canvas.height = h;
  ctx = canvas.getContext("2d");
  if (sparks.length < 28) spawn(36);
}

function frame() {
  if (!ctx || !visible || reduced) {
    raf = 0;
    return;
  }

  ctx.clearRect(0, 0, w, h);

  // alttan sıcak glow bandı
  const g = ctx.createLinearGradient(0, h * 0.35, 0, h);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.45, "rgba(255, 90, 10, 0.12)");
  g.addColorStop(0.75, "rgba(255, 48, 0, 0.28)");
  g.addColorStop(1, "rgba(255, 120, 20, 0.45)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // hareketli noise-ish dalga (fire-anim smoke hissi)
  const t = performance.now() * 0.001;
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 5; i++) {
    const cx = ((Math.sin(t * 0.7 + i * 1.7) * 0.5 + 0.5) * w);
    const cy = h * (0.72 + Math.sin(t * 1.1 + i) * 0.08);
    const r = h * (0.55 + i * 0.12);
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, `hsla(${22 + i * 8}, 100%, 55%, ${0.22 - i * 0.03})`);
    rg.addColorStop(0.45, `hsla(${12 + i * 6}, 100%, 40%, ${0.1 - i * 0.015})`);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  if (sparks.length < 50) spawn(3);

  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]!;
    s.life += 1;
    s.x += s.vx + Math.sin(t * 3 + s.y * 0.04) * 0.25;
    s.y += s.vy;
    s.vy *= 0.995;
    s.size *= 0.992;

    const p = 1 - s.life / s.max;
    if (p <= 0 || s.y < -8) {
      sparks.splice(i, 1);
      continue;
    }

    const alpha = Math.min(1, p * 1.35);
    const rg = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.size * 3.2);
    rg.addColorStop(0, `hsla(${s.hue + 20}, 100%, 70%, ${alpha})`);
    rg.addColorStop(0.35, `hsla(${s.hue}, 100%, 50%, ${alpha * 0.75})`);
    rg.addColorStop(1, `hsla(${s.hue - 10}, 100%, 35%, 0)`);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.size * 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalCompositeOperation = "source-over";
  raf = requestAnimationFrame(frame);
}

function startLoop() {
  if (raf || reduced || !visible) return;
  raf = requestAnimationFrame(frame);
}

function stopLoop() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

onMounted(() => {
  reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  resize();
  if (!reduced) startLoop();

  const root = rootRef.value;
  if (!root) return;
  ro = new ResizeObserver(() => resize());
  ro.observe(root);
  io = new IntersectionObserver(
    (entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (visible) startLoop();
      else stopLoop();
    },
    { threshold: 0.05 }
  );
  io.observe(root);
});

onBeforeUnmount(() => {
  stopLoop();
  ro?.disconnect();
  io?.disconnect();
  ctx = null;
  sparks = [];
});
</script>

<template>
  <div ref="rootRef" class="rank-fire" aria-hidden="true">
    <canvas ref="canvasRef" class="rank-fire__canvas" />
    <div class="rank-fire__veil" />
  </div>
</template>

<style scoped>
.rank-fire {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
  border-radius: inherit;
}

.rank-fire__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.rank-fire__veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgb(8 4 2 / 0.45) 0%,
    rgb(8 4 2 / 0.12) 35%,
    rgb(8 4 2 / 0.2) 70%,
    rgb(8 4 2 / 0.5) 100%
  );
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .rank-fire__canvas {
    display: none;
  }
  .rank-fire__veil {
    background:
      radial-gradient(
        120% 100% at 50% 100%,
        rgba(255, 90, 20, 0.35),
        transparent 60%
      ),
      color-mix(in srgb, rgba(12, 6, 2, 0.35) var(--dk), rgb(255 255 255 / 0.35));
  }
}
</style>
