<script setup lang="ts">
import type { Chart as ChartJS, ChartConfiguration } from "chart.js";

type Series = {
  label: string;
  data: number[];
  color?: string;
  /** Kesik çizgi deseni (line) — örn. [6, 4] */
  dash?: number[];
};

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
    /** Legend hizası (varsayılan: line=start, bar=end, doughnut=center) */
    legendAlign?: "start" | "center" | "end";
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
      g.addColorStop(0, hexToRgba(color, i === 0 ? 0.3 : 0.16));
      g.addColorStop(1, hexToRgba(color, 0));
      return {
        label: s.label,
        data: s.data,
        borderColor: color,
        backgroundColor: g,
        fill: true,
        // Keskin, "spektrum" tarzı çizgi (yumuşatma yok)
        tension: 0,
        borderJoinStyle: "miter",
        borderWidth: 2,
        borderDash: s.dash || [],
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
      maxBarThickness: props.horizontal ? 26 : 44,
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
      cutout: isDoughnut ? "70%" : undefined,
      layout: isDoughnut ? { padding: { top: 14, bottom: 4, left: 14, right: 14 } } : undefined,
      plugins: {
        legend: {
          display: showLegend,
          onClick: isDoughnut
            ? (_e: any, item: any, legend: any) => {
                legend.chart.toggleDataVisibility(item.index);
                legend.chart.update();
              }
            : undefined,
          position: isDoughnut ? "bottom" : "top",
          align:
            props.legendAlign ??
            (isDoughnut ? "center" : isLine ? "start" : "end"),
          labels: isLine
            ? {
                color: text,
                usePointStyle: false,
                // Düz kare renk kutusu (degrade değil, çizgi rengi)
                boxWidth: 12,
                boxHeight: 12,
                borderRadius: 3,
                useBorderRadius: true,
                padding: 18,
                font: { size: 12, weight: 600 },
                generateLabels: (c: any) => {
                  const base =
                    ChartCtor!.defaults.plugins.legend.labels.generateLabels(c);
                  return base.map((l: any) => {
                    const ds: any = c.data.datasets[l.datasetIndex];
                    return {
                      ...l,
                      fillStyle: ds.borderColor,
                      strokeStyle: ds.borderColor,
                      lineWidth: 0,
                    };
                  });
                },
              }
            : {
                color: muted,
                usePointStyle: true,
                pointStyle: "circle",
                boxWidth: isDoughnut ? 8 : 20,
                boxHeight: isDoughnut ? 8 : 7,
                padding: isDoughnut ? 12 : 18,
                font: { size: 12 },
                // Doughnut: "Misafir · %67" biçiminde yüzde göster
                generateLabels: isDoughnut
                  ? (c: any) => {
                      const ds: any = c.data.datasets[0] || {};
                      const data: number[] = ds.data || [];
                      const total = data.reduce((a, b) => a + (Number(b) || 0), 0);
                      return (c.data.labels || []).map((lab: string, i: number) => {
                        const v = Number(data[i]) || 0;
                        const pct = total ? Math.round((v / total) * 100) : 0;
                        const col = Array.isArray(ds.backgroundColor)
                          ? ds.backgroundColor[i]
                          : ds.backgroundColor;
                        return {
                          text: `${lab} · ${pctText(pct)}`,
                          fillStyle: col,
                          strokeStyle: col,
                          fontColor: muted,
                          lineWidth: 0,
                          hidden: !c.getDataVisibility(i),
                          index: i,
                        };
                      });
                    }
                  : undefined,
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
            label: isDoughnut
              ? (item: any) => {
                  const data: number[] = item.dataset.data || [];
                  const total = data.reduce((a, b) => a + (Number(b) || 0), 0);
                  const v = Number(item.raw) || 0;
                  const pct = total ? Math.round((v / total) * 100) : 0;
                  return ` ${v} (${pctText(pct)})`;
                }
              : undefined,
          },
        },
      },
      scales: isDoughnut
        ? {}
        : {
            x: {
              grid: { display: props.horizontal, color: grid },
              border: { display: false },
              ticks:
                props.type === "bar" && !props.horizontal
                  ? {
                      // Dikey çubuk: her kategori görünsün, uzun etiketler eğik
                      color: text,
                      autoSkip: false,
                      maxRotation: 50,
                      minRotation: 0,
                      font: { size: 11 },
                    }
                  : {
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
