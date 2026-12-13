<script setup lang="ts">
import type { Chart as ChartJS, ChartConfiguration } from "chart.js";

type Series = { label: string; data: number[]; color?: string };

const props = withDefaults(
  defineProps<{
    type: "line" | "bar" | "doughnut";
    labels: string[];
    series: Series[];
    /** Yatay çubuk (bar) */
    horizontal?: boolean;
    height?: number;
    /** Doughnut / bar için ayrı renkler */
    colors?: string[];
    /** Eksen etiketi kısaltma uzunluğu */
    maxLabel?: number;
    /** Tooltip başlığı için tam etiketler (kısaltılan etiketler için) */
    fullLabels?: string[];
  }>(),
  { horizontal: false, height: 220, maxLabel: 22 }
);

const wrap = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
let chart: ChartJS | null = null;
let observer: MutationObserver | null = null;
let ChartCtor: typeof ChartJS | null = null;

const FALLBACK = ["#69f0ae", "#60a5fa", "#fbbf24", "#f472b6", "#a78bfa", "#fb923c"];

function cssVar(name: string, fallback: string) {
  const el = wrap.value;
  if (!el) return fallback;
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}

function hexToRgba(color: string, alpha: number) {
  const m = color.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return color;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function short(s: string) {
  const max = props.maxLabel;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function build(): ChartConfiguration {
  const accent = cssVar("--panel-accent", "#69f0ae");
  const text = cssVar("--panel-text", "#e8eef7");
  const muted = cssVar("--panel-muted", "#94a3b8");
  const border = cssVar("--panel-border", "rgba(148,163,184,0.2)");
  const grid = border.startsWith("#") ? hexToRgba(border, 0.25) : border;

  const palette = props.colors?.length
    ? props.colors
    : [accent, ...FALLBACK.slice(1)];

  const ctx = canvas.value!.getContext("2d")!;
  const isLine = props.type === "line";
  const isDoughnut = props.type === "doughnut";

  const datasets = props.series.map((s, i) => {
    const color = s.color || palette[i % palette.length]!;
    if (isDoughnut) {
      return {
        label: s.label,
        data: s.data,
        backgroundColor: props.labels.map((_, k) => palette[k % palette.length]),
        borderColor: "transparent",
        borderWidth: 0,
        hoverOffset: 6,
      };
    }
    if (isLine) {
      const g = ctx.createLinearGradient(0, 0, 0, props.height);
      g.addColorStop(0, hexToRgba(color, 0.28));
      g.addColorStop(1, hexToRgba(color, 0));
      return {
        label: s.label,
        data: s.data,
        borderColor: color,
        backgroundColor: g,
        fill: i === 0,
        tension: 0.35,
        borderWidth: 2.5,
        pointRadius: 0,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: color,
      };
    }
    return {
      label: s.label,
      data: s.data,
      backgroundColor: hexToRgba(color, 0.78),
      hoverBackgroundColor: color,
      borderRadius: 8,
      borderSkipped: false,
      maxBarThickness: 26,
    };
  });

  const showLegend = isDoughnut || props.series.length > 1;

  return {
    type: props.type,
    data: {
      labels: props.horizontal || !isLine ? props.labels.map(short) : props.labels,
      datasets: datasets as any,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: props.horizontal ? "y" : "x",
      interaction: { mode: isDoughnut ? "nearest" : "index", intersect: false },
      animation: { duration: 650, easing: "easeOutCubic" },
      cutout: isDoughnut ? "68%" : undefined,
      plugins: {
        legend: {
          display: showLegend,
          position: isDoughnut ? "bottom" : "top",
          align: isDoughnut ? "center" : "end",
          labels: {
            color: muted,
            usePointStyle: true,
            pointStyle: "circle",
            boxWidth: 8,
            font: { size: 12 },
          },
        },
        tooltip: {
          backgroundColor: "rgba(10,16,28,0.96)",
          titleColor: "#e8eef7",
          bodyColor: "#cbd5e1",
          borderColor: "rgba(148,163,184,0.25)",
          borderWidth: 1,
          padding: 10,
          cornerRadius: 10,
          callbacks: {
            title: (items: any[]) => {
              const i = items[0]?.dataIndex ?? 0;
              return props.fullLabels?.[i] || props.labels[i] || "";
            },
          },
        },
      },
      scales: isDoughnut
        ? {}
        : {
            x: {
              grid: { display: props.horizontal, color: grid },
              border: { display: false },
              ticks: {
                color: muted,
                maxRotation: 0,
                autoSkip: true,
                maxTicksLimit: props.horizontal ? 6 : 8,
                font: { size: 11 },
              },
              beginAtZero: true,
            },
            y: {
              grid: { display: !props.horizontal, color: grid },
              border: { display: false },
              ticks: {
                color: props.horizontal ? text : muted,
                precision: 0,
                font: { size: 11 },
              },
              beginAtZero: true,
            },
          },
    },
  };
}

async function render() {
  if (!canvas.value) return;
  if (!ChartCtor) {
    const mod = await import("chart.js/auto");
    ChartCtor = mod.default as unknown as typeof ChartJS;
  }
  chart?.destroy();
  chart = new ChartCtor(canvas.value, build());
}

onMounted(async () => {
  await render();
  // Tema değişince (panel-shell[data-theme]) renkleri yenile
  const shell = wrap.value?.closest(".panel-shell");
  if (shell) {
    observer = new MutationObserver(() => void render());
    observer.observe(shell, { attributes: true, attributeFilter: ["data-theme"] });
  }
});

watch(
  () => [props.labels, props.series, props.type, props.horizontal],
  () => void render(),
  { deep: true }
);

onBeforeUnmount(() => {
  observer?.disconnect();
  chart?.destroy();
  chart = null;
});
</script>

<template>
  <div ref="wrap" class="pc" :style="{ height: height + 'px' }">
    <canvas ref="canvas" />
  </div>
</template>

<style scoped>
.pc {
  position: relative;
  width: 100%;
  min-width: 0;
}
</style>
