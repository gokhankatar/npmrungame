<script setup lang="ts">
/** Analiz sonucunun sonu: oyun hangi cihazlarda var, mağazalarda kaça satılıyor. */
import { useRadarPrices } from "~/composables/games/useRadarPrices";
import type { FitResult } from "~/utils/play-fit/playFit";

const props = defineProps<{ game: FitResult["game"] }>();
const emit = defineEmits<{ cheapest: [string] }>();
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (tr: string, e: string) => (en.value ? e : tr);

/** IGDB platform kimlikleri. store: fiyatını okuyamadığımız mağazada arama bağlantısı */
const DEVICES: { key: string; icon: string; name: string; ids: [number, string][]; store?: { name: string; url: (q: string) => string } }[] = [
  { key: "pc", icon: "mdi-microsoft-windows", name: "PC", ids: [[6, "Windows"], [14, "Mac"], [3, "Linux"]] },
  { key: "psn", icon: "mdi-sony-playstation", name: "PlayStation", ids: [[167, "PS5"], [48, "PS4"], [9, "PS3"], [8, "PS2"], [46, "PS Vita"]], store: { name: "PS Store", url: (q) => `https://store.playstation.com/tr-tr/search/${q}` } },
  { key: "microsoft", icon: "mdi-microsoft-xbox", name: "Xbox", ids: [[169, "Series X|S"], [49, "One"], [12, "360"]], store: { name: "Xbox", url: (q) => `https://www.xbox.com/tr-TR/search?q=${q}` } },
  { key: "nintendo", icon: "mdi-nintendo-switch", name: "Nintendo", ids: [[508, "Switch 2"], [130, "Switch"], [37, "3DS"], [41, "Wii U"]], store: { name: "Nintendo", url: (q) => `https://www.nintendo.com/us/search/#q=${q}` } },
  { key: "mobile", icon: "mdi-cellphone", name: L("Telefon", "Phone"), ids: [[39, "iOS"], [34, "Android"]] },
];
const devices = computed(() =>
  DEVICES.map((d) => {
    const on = d.ids.filter(([id]) => props.game.platforms?.includes(id));
    return { ...d, has: on.length > 0, models: on.map(([, n]) => n).filter(Boolean).join(", ") };
  }).filter((d) => d.has)
);

const { prices, loading } = useRadarPrices(computed(() => [{ id: props.game.id, name: props.game.name, steamAppId: props.game.steamAppId || undefined }]));
const STORE_ICON: Record<string, string> = { steam: "mdi-steam", psn: "mdi-sony-playstation", microsoft: "mdi-microsoft-xbox", epic: "mdi-alpha-e-box", gog: "mdi-alpha-g-box", ubisoft: "mdi-alpha-u-box", ea: "mdi-alpha-e-circle", battlenet: "mdi-alpha-b-box" };
const rows = computed(() => {
  const list = [...(prices.value[String(props.game.id)] || [])].sort((a, b) => (a.amountTry ?? Infinity) - (b.amountTry ?? Infinity));
  const low = list[0]?.amountTry ?? null;
  const top = Math.max(...list.map((p) => p.amountTry || 0));
  return list.map((p) => ({
    ...p,
    icon: STORE_ICON[p.store] || "mdi-storefront-outline",
    free: p.amountTry === 0,
    best: list.length > 1 && low !== null && p.amountTry === low && low < top,
    share: p.amountTry !== null && top > 0 ? Math.max(3, (p.amountTry / top) * 100) : null,
  }));
});
/** Üst alandaki fiyat düğmesi */
watch(rows, ([p]) => emit("cheapest", !p || p.amountTry === null ? "" : p.free ? L("Ücretsiz", "Free") : p.finalText), { immediate: true });
/** En ucuz ile en pahalı mağaza arasındaki fark */
const saving = computed(() => {
  const v = rows.value.map((p) => p.amountTry).filter((x): x is number => x !== null);
  const gap = v.length > 1 ? Math.round(Math.max(...v) - Math.min(...v)) : 0;
  return gap >= 10 ? gap : 0;
});
const approx = computed(() => rows.value.some((p) => p.approx));
/** Fiyatını okuyamadığımız mağazalar: oyuncu kendisi baksın */
const links = computed(() =>
  devices.value
    .filter((d) => d.store && !rows.value.some((p) => p.store === d.key))
    .map((d) => ({ key: d.key, icon: d.icon, name: d.store!.name, url: d.store!.url(encodeURIComponent(props.game.name)) }))
);
</script>

<template>
  <section v-if="devices.length || rows.length || loading" class="ps">
    <template v-if="devices.length">
      <h3>{{ L("Nerede oynayabilirsin?", "Where can you play it?") }}</h3>
      <ul class="ps__devices">
        <li v-for="d in devices" :key="d.key" :data-k="d.key">
          <v-icon :icon="d.icon" size="26" />
          <span><strong>{{ d.name }}</strong><small v-if="d.models">{{ d.models }}</small></span>
        </li>
      </ul>
    </template>

    <div class="ps__head">
      <h3>{{ L("Fiyat karşılaştırması", "Price comparison") }}</h3>
      <p v-if="saving">{{ L(`Doğru mağazada ${saving.toLocaleString("tr-TR")} TL cebinde kalır`, `The right store saves you ${saving.toLocaleString("en-US")} TL`) }}</p>
    </div>
    <div v-if="loading && !rows.length" class="ps__load" role="status"><v-progress-circular indeterminate size="20" width="2" /> {{ L("Mağaza fiyatlarına bakılıyor…", "Checking store prices…") }}</div>
    <ul v-else-if="rows.length" class="ps__prices">
      <li v-for="p in rows" :key="p.store" :class="{ best: p.best }">
        <component :is="p.url ? 'a' : 'div'" v-bind="p.url ? { href: p.url, target: '_blank', rel: 'noopener noreferrer' } : {}">
          <v-icon :icon="p.icon" size="26" class="ps__ico" />
          <span class="ps__name"><strong>{{ p.label }}</strong><em v-if="p.best">{{ L("En ucuz", "Cheapest") }}</em></span>
          <span class="ps__cost">
            <mark v-if="p.discountPct > 0">-{{ pctText(p.discountPct) }}</mark>
            <s v-if="p.initialText">{{ p.initialText }}</s>
            <b>{{ p.free ? L("Ücretsiz", "Free") : p.finalText }}</b>
          </span>
          <i v-if="p.share !== null && rows.length > 1" class="ps__bar" aria-hidden="true"><u :style="{ width: `${p.share}%` }" /></i>
        </component>
      </li>
    </ul>
    <p v-else class="ps__note">{{ game.upcoming ? L("Oyun henüz çıkmadı, fiyatı belli olunca burada görünür.", "Not released yet; prices will show up here.") : L("Bu oyun için mağaza fiyatı bulamadık.", "We couldn't find a store price for this game.") }}</p>

    <p v-if="links.length" class="ps__links">
      <span>{{ L("Konsol fiyatı için mağazasına bak:", "For console prices, check the store:") }}</span>
      <a v-for="l in links" :key="l.key" :href="l.url" target="_blank" rel="noopener noreferrer"><v-icon :icon="l.icon" size="18" /> {{ l.name }}</a>
    </p>
    <p v-if="approx" class="ps__note">{{ L("≈ işaretli fiyatlar dolardan güncel kurla çevrildi.", "Prices marked ≈ are converted from USD at the current rate.") }}</p>
  </section>
</template>

<style scoped>
.ps { padding: 0; }
.ps ul { margin: 0; padding: 0; list-style: none; }
.ps h3 { margin: 0; color: color-mix(in oklab, #fff var(--tn), #0f172a); font-size: 1.1rem; font-weight: 800; }
.ps__devices { display: flex; flex-wrap: wrap; gap: 0.7rem; margin: 0.9rem 0 1.6rem !important; }
.ps__devices li { --c: #38bdf8; display: flex; flex: 1 1 10rem; align-items: center; gap: 0.8rem; min-height: 4rem; padding: 0.7rem 1rem; border-radius: 0.9rem; background: color-mix(in srgb, var(--c) 12%, transparent); }
.ps__devices li[data-k="psn"] { --c: #818cf8; }
.ps__devices li[data-k="microsoft"] { --c: #4ade80; }
.ps__devices li[data-k="nintendo"] { --c: #fb7185; }
.ps__devices li[data-k="mobile"] { --c: #fbbf24; }
.ps__devices .v-icon { color: var(--c); }
.ps__devices span { display: grid; line-height: 1.3; }
.ps__devices small { color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.82rem; }
.ps__head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.2rem 1rem; margin-bottom: 0.9rem; }
.ps__head p { margin: 0; color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)); font-size: 0.92rem; font-weight: 700; }
.ps__load { display: flex; align-items: center; gap: 0.7rem; min-height: 3rem; color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); }
.ps__prices { display: grid; gap: 0.6rem; }
.ps__prices li > * { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.55rem 0.9rem; padding: 0.85rem 1rem; border: 1px solid transparent; border-radius: 0.9rem; background: rgb(var(--ink) / 0.045); color: color-mix(in oklab, #f8fafc var(--tn), #0f172a); text-decoration: none; transition: background 0.18s ease; }
.ps__prices a:hover { background: rgb(var(--ink) / 0.1); }
.ps a:focus-visible { outline: 2px solid color-mix(in srgb, #34d399 var(--gk), var(--gb)); outline-offset: 2px; }
.ps__prices .best > * { border-color: rgb(52 211 153 / 0.55); background: rgb(52 211 153 / 0.1); }
.ps__ico { color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); }
.best .ps__ico { color: color-mix(in oklab, #34d399 var(--gk), var(--gt)); }
.ps__name { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.6rem; }
.ps__name em { padding: 0.1rem 0.6rem; border-radius: 99px; background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); font-size: 0.76rem; font-style: normal; font-weight: 800; }
.ps__cost { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.15rem 0.6rem; font-variant-numeric: tabular-nums; }
.ps__cost b { font-size: 1.15rem; font-weight: 900; white-space: nowrap; }
.ps__cost s { color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220); font-size: 0.86rem; white-space: nowrap; }
.ps__cost mark { padding: 0.1rem 0.45rem; border-radius: 0.4rem; background: #fbbf24; color: #1c1403; font-size: 0.8rem; font-weight: 800; }
.ps__bar { grid-column: 1 / -1; height: 0.3rem; overflow: hidden; border-radius: 99px; background: rgb(var(--ink) / 0.08); }
.ps__bar u { display: block; height: 100%; border-radius: inherit; background: #64748b; }
.best .ps__bar u { background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); }
.ps__links { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin: 1rem 0 0; color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.9rem; }
.ps__links a { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.4rem; padding: 0 0.9rem; border: 1px solid rgb(148 163 184 / 0.35); border-radius: 99px; color: color-mix(in oklab, #f8fafc var(--tn), #0f172a); font-weight: 700; text-decoration: none; }
.ps__links a:hover { background: rgb(var(--ink) / 0.08); }
.ps__note { margin: 0.8rem 0 0; color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220); font-size: 0.84rem; }
@media (max-width: 600px) { .ps__devices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); } .ps__devices li { flex-basis: 8rem; padding: 0.6rem 0.8rem; } .ps__links > span { width: 100%; } }
</style>
