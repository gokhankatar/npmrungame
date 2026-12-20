<script setup lang="ts">
/**
 * En Zengin Kütüphane 1. sıra — hafif para yağmuru (₺ / coin)
 */
const canvasRef = ref<HTMLCanvasElement | null>(null);
const rootRef = ref<HTMLElement | null>(null);

type Bill = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  kind: "coin" | "note";
  life: number;
};

let ctx: CanvasRenderingContext2D | null = null;
let raf = 0;
let visible = true;
let reduced = false;
let bills: Bill[] = [];
let ro: ResizeObserver | null = null;
let io: IntersectionObserver | null = null;
let w = 1;
let h = 1;

function spawn(n = 1) {
  for (let i = 0; i < n; i++) {
    const kind = Math.random() > 0.45 ? "coin" : "note";
    bills.push({
      x: Math.random() * w,
      y: -8 - Math.random() * h * 0.4,
      vx: (Math.random() - 0.5) * 0.7,
      vy: 0.55 + Math.random() * 1.15,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.08,
      size: kind === "coin" ? 3.2 + Math.random() * 3.5 : 5 + Math.random() * 6,
      kind,
      life: 0,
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
  if (bills.length < 18) spawn(24);
}

function drawCoin(c: CanvasRenderingContext2D, b: Bill) {
  c.save();
  c.translate(b.x, b.y);
  c.rotate(b.rot);
  const r = b.size;
  const g = c.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, "#fff6c2");
  g.addColorStop(0.45, "#fbbf24");
  g.addColorStop(1, "#b45309");
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = "rgba(120, 53, 15, 0.55)";
  c.lineWidth = Math.max(0.8, r * 0.12);
  c.stroke();
  c.fillStyle = "rgba(69, 26, 3, 0.75)";
  c.font = `bold ${Math.max(6, r * 1.1)}px Montserrat, system-ui, sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("₺", 0, 0.4);
  c.restore();
}

function drawNote(c: CanvasRenderingContext2D, b: Bill) {
  c.save();
  c.translate(b.x, b.y);
  c.rotate(b.rot);
  const nw = b.size * 1.7;
  const nh = b.size * 0.95;
  c.fillStyle = "rgba(16, 185, 129, 0.88)";
  c.strokeStyle = "rgba(6, 95, 70, 0.7)";
  c.lineWidth = 1;
  c.beginPath();
  // rounded rect
  const rr = 1.5;
  c.moveTo(-nw / 2 + rr, -nh / 2);
  c.arcTo(nw / 2, -nh / 2, nw / 2, nh / 2, rr);
  c.arcTo(nw / 2, nh / 2, -nw / 2, nh / 2, rr);
  c.arcTo(-nw / 2, nh / 2, -nw / 2, -nh / 2, rr);
  c.arcTo(-nw / 2, -nh / 2, nw / 2, -nh / 2, rr);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = "rgba(236, 253, 245, 0.9)";
  c.font = `bold ${Math.max(5.5, nh * 0.7)}px Montserrat, system-ui, sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("₺", 0, 0.5);
  c.restore();
}

function frame() {
  if (!ctx || !visible || reduced) {
    raf = 0;
    return;
  }

  ctx.clearRect(0, 0, w, h);

  // zemin glow (zengin / yeşil-altın)
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "rgba(16, 185, 129, 0.08)");
  g.addColorStop(0.45, "rgba(251, 191, 36, 0.07)");
  g.addColorStop(1, "rgba(16, 185, 129, 0.22)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const t = performance.now() * 0.001;
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 4; i++) {
    const cx = (Math.sin(t * 0.55 + i * 1.9) * 0.5 + 0.5) * w;
    const cy = h * (0.35 + Math.sin(t * 0.8 + i) * 0.12);
    const r = h * (0.7 + i * 0.1);
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, `rgba(251, 191, 36, ${0.14 - i * 0.02})`);
    rg.addColorStop(0.5, `rgba(16, 185, 129, ${0.08 - i * 0.012})`);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";

  if (bills.length < 32) spawn(2);

  for (let i = bills.length - 1; i >= 0; i--) {
    const b = bills[i]!;
    b.life += 1;
    b.x += b.vx + Math.sin(t * 2.2 + b.y * 0.03) * 0.35;
    b.y += b.vy;
    b.rot += b.vr;
    b.vy = Math.min(b.vy + 0.012, 2.2);

    if (b.kind === "coin") drawCoin(ctx, b);
    else drawNote(ctx, b);

    if (b.y > h + 24 || b.life > 420) bills.splice(i, 1);
  }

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
  bills = [];
});
</script>

<template>
  <div ref="rootRef" class="rich-money" aria-hidden="true">
    <canvas ref="canvasRef" class="rich-money__canvas" />
    <div class="rich-money__veil" />
  </div>
</template>

<style scoped>
.rich-money {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
  border-radius: inherit;
}

.rich-money__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.rich-money__veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgb(4 12 10 / 0.5) 0%,
    rgb(4 12 10 / 0.12) 40%,
    rgb(4 12 10 / 0.22) 70%,
    rgb(4 12 10 / 0.55) 100%
  );
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .rich-money__canvas {
    display: none;
  }
  .rich-money__veil {
    background:
      radial-gradient(
        120% 100% at 50% 0%,
        rgba(251, 191, 36, 0.22),
        transparent 55%
      ),
      color-mix(in srgb, rgba(6, 40, 30, 0.35) var(--dk), rgb(255 255 255 / 0.35));
  }
}
</style>
