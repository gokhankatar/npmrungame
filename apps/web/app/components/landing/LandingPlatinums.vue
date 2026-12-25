<script setup lang="ts">
/** Anasayfa "Platinleyenler": tüm zamanlarda en çok platin alan oyuncular (en az 10 başarımlı oyunlar) */
import type { PlatinumBoardRow } from "~/utils/social/platinumBoard";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const { data, pending } = useLazyFetch<{ rows: PlatinumBoardRow[] }>("/api/discover/platinum-board", {
  key: "landing-platinum-board",
  server: false,
  default: () => ({ rows: [] }),
});
const rows = computed(() => data.value?.rows || []);
const max = computed(() => Math.max(1, ...rows.value.map((r) => r.total)));
const show = computed(() => pending.value || rows.value.length > 0);
const sum = computed(() => rows.value.reduce((s, r) => s + r.total, 0));

const PLAT = {
  psn: { icon: "mdi-sony-playstation", color: "#4f8bff", name: "PlayStation" },
  steam: { icon: "mdi-steam", color: "#66c0f4", name: "Steam" },
  xbox: { icon: "mdi-microsoft-xbox", color: "#52b043", name: "Xbox" },
  epic: { icon: EPIC_GAMES_ICON, color: "#d4d4d8", name: "Epic Games" },
} as const;
const parts = (r: PlatinumBoardRow) => (Object.keys(PLAT) as (keyof typeof PLAT)[]).filter((p) => r.by[p] > 0).map((p) => ({ p, n: r.by[p], ...PLAT[p] }));
const broken = reactive<Record<string, boolean>>({});
</script>

<template>
  <div v-if="show" class="lpl">
    <div class="lpl__head">
      <div>
        <p class="lpl__eyebrow"><v-icon icon="mdi-trophy-variant" size="16" />{{ L("Tüm zamanlar · Platin sıralaması", "All time · Platinum ranking") }}</p>
        <h2 id="land-plat">{{ L("Platinleyenler", "Platinum hunters") }}</h2>
        <p>
          {{
            L(
              "Bir oyunun bütün kupalarını, bütün başarımlarını tek tek toplayan efsaneler. PlayStation, Steam, Xbox ve Epic platinleri tek listede; sıradaki isim sen olabilirsin.",
              "Legends who collected every single trophy and achievement in a game. PlayStation, Steam, Xbox and Epic platinums on one list; the next name could be yours."
            )
          }}
        </p>
      </div>
      <div v-if="rows.length" class="lpl__sum">
        <span class="lpl__sumcup"><v-icon icon="mdi-trophy-variant" size="22" /></span>
        <b>{{ sum.toLocaleString(locale === "en" ? "en-US" : "tr-TR") }}</b>
        <span>{{ L("toplam platin", "total platinums") }}</span>
      </div>
    </div>

    <ol class="lpl__list">
      <template v-if="pending && !rows.length">
        <li v-for="i in 5" :key="`s${i}`" class="lpl__row lpl__row--skel" aria-hidden="true" />
      </template>
      <li v-for="(r, i) in rows" v-else :key="r.uid" class="lpl__row" :class="i < 3 && `lpl__row--top lpl__row--${i + 1}`" :style="{ '--i': i }">
        <NuxtLink :to="`/oyuncu/${r.uid}`" class="lpl__link">
          <span v-if="r.last?.art" class="lpl__art" aria-hidden="true"><img :src="r.last.art" alt="" loading="lazy" /></span>
          <span v-if="i === 0" class="lpl__shine" aria-hidden="true" />
          <span v-if="i > 0" class="lpl__rank">{{ i + 1 }}</span>
          <span class="lpl__avwrap">
            <span class="lpl__av">
              <img v-if="r.photo && !broken[r.uid]" :src="r.photo" :alt="r.name" loading="lazy" referrerpolicy="no-referrer" @error="broken[r.uid] = true" />
              <b v-else>{{ r.name.slice(0, 1) }}</b>
            </span>
            <i v-if="i === 0" class="lpl__no1">#1</i>
          </span>
          <span class="lpl__who">
            <span class="lpl__name">{{ r.name }}<i v-if="r.level" class="lpl__lvl">{{ L(`Sv ${r.level}`, `Lv ${r.level}`) }}</i></span>
            <span class="lpl__bar"><i :style="{ width: `${(r.total / max) * 100}%` }" /></span>
            <span class="lpl__meta">
              <span v-for="x in parts(r)" :key="x.p" class="lpl__plat" :style="{ '--c': x.color }" :title="`${x.name}: ${x.n}`"><v-icon :icon="x.icon" size="13" />{{ x.n }}</span>
              <span v-if="r.last" class="lpl__last">{{ L("Son:", "Last:") }} {{ r.last.game }}</span>
            </span>
          </span>
          <span class="lpl__total">
            <span class="lpl__cup"><v-icon icon="mdi-trophy" :size="i === 0 ? 22 : 15" /></span>
            <span class="lpl__num"><b>{{ r.total }}</b><small>{{ L("platin", "plat") }}</small></span>
          </span>
        </NuxtLink>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.lpl { position: relative; padding: 2rem 2.2rem; border-radius: 28px; overflow: hidden; background: radial-gradient(120% 140% at 100% 0%, rgb(186 230 253 / 0.13), transparent 55%), radial-gradient(100% 120% at 0% 100%, rgb(148 163 184 / 0.12), transparent 60%), rgb(15 20 32 / 0.6); border: 1px solid rgb(255 255 255 / 0.09); }
:global(html.light) .lpl { background: radial-gradient(120% 140% at 100% 0%, rgb(125 211 252 / 0.18), transparent 55%), #fff; border-color: rgb(15 23 42 / 0.1); }
.lpl__head { display: flex; justify-content: space-between; align-items: flex-end; gap: 1.5rem; margin-bottom: 1.25rem; }
.lpl__head > div:first-child { max-width: 46rem; }
.lpl__eyebrow { display: inline-flex; align-items: center; gap: 0.35rem; margin: 0 0 0.4rem; color: #bae6fd; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
:global(html.light) .lpl__eyebrow { color: #0369a1; }
.lpl__head h2 { margin: 0 0 0.5rem; font-size: clamp(1.4rem, 2.4vw, 2rem); font-weight: 900; line-height: 1.15; background: linear-gradient(100deg, #f8fafc, #bae6fd 45%, #e2e8f0); -webkit-background-clip: text; background-clip: text; color: transparent; }
:global(html.light) .lpl__head h2 { background: linear-gradient(100deg, #0f172a, #0369a1); -webkit-background-clip: text; background-clip: text; }
.lpl__head p { margin: 0; opacity: 0.78; line-height: 1.55; }
.lpl__sum { flex: none; display: grid; grid-template-columns: auto auto; grid-template-rows: auto auto; column-gap: 0.7rem; align-items: center; padding: 0.75rem 1.1rem; border-radius: 18px; background: linear-gradient(135deg, rgb(186 230 253 / 0.12), rgb(186 230 253 / 0.03)); border: 1px solid rgb(186 230 253 / 0.22); }
.lpl__sumcup { grid-row: 1 / 3; display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: 14px; color: #0b0f19; background: linear-gradient(135deg, #f8fafc, #7dd3fc); box-shadow: 0 0 24px -4px rgb(125 211 252 / 0.7); }
.lpl__sum b { font-size: 1.6rem; font-weight: 900; line-height: 1; }
.lpl__sum > span:last-child { font-size: 0.75rem; opacity: 0.7; }

.lpl__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; margin: 0; padding: 0; list-style: none; }
.lpl__row { animation: lpl-in 0.4s ease both; animation-delay: calc(var(--i, 0) * 50ms); }
.lpl__row--1 { grid-column: 1 / -1; }
.lpl__link { position: relative; display: grid; grid-template-columns: 2rem 2.6rem minmax(0, 1fr) auto; align-items: center; gap: 0.75rem; height: 100%; padding: 0.65rem 0.9rem; border-radius: 16px; overflow: hidden; border: 1px solid rgb(255 255 255 / 0.08); background: rgb(15 20 32 / 0.55); color: inherit; text-decoration: none; transition: transform 0.2s ease, border-color 0.2s ease; }
.lpl__link:hover, .lpl__link:focus-visible { transform: translateY(-2px); border-color: rgb(186 230 253 / 0.45); }
:global(html.light) .lpl__link { background: #fff; border-color: rgb(15 23 42 / 0.1); }
.lpl__art { position: absolute; inset: 0 0 0 auto; z-index: 0; width: 60%; -webkit-mask-image: linear-gradient(90deg, transparent, #000 70%); mask-image: linear-gradient(90deg, transparent, #000 70%); }
.lpl__art img { width: 100%; height: 100%; object-fit: cover; opacity: 0.32; transition: opacity 0.3s ease, transform 0.5s ease; }
.lpl__link:hover .lpl__art img { opacity: 0.5; transform: scale(1.05); }
.lpl__row--1 .lpl__art { width: 75%; }
.lpl__row--1 .lpl__art img { opacity: 0.55; }
.lpl__shine { position: absolute; inset: 0; z-index: 0; background: linear-gradient(110deg, transparent 30%, rgb(224 242 254 / 0.12) 45%, transparent 60%); background-size: 250% 100%; animation: lpl-shine 4.5s ease-in-out infinite; pointer-events: none; }
.lpl__link > :not(.lpl__art, .lpl__shine) { position: relative; z-index: 1; }
.lpl__row--1 .lpl__link { min-height: 6.5rem; padding: 1.1rem 1.4rem; border-color: rgb(186 230 253 / 0.45); background: radial-gradient(80% 140% at 0% 50%, rgb(125 211 252 / 0.16), transparent 60%), rgb(11 15 25 / 0.9); box-shadow: 0 22px 50px -28px rgb(125 211 252 / 0.9), inset 0 1px 0 rgb(255 255 255 / 0.08); color: #f8fafc; }
.lpl__row--2 .lpl__link { border-color: rgb(203 213 225 / 0.3); }
.lpl__row--3 .lpl__link { border-color: rgb(194 133 90 / 0.35); }
.lpl__rank { display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 10px; font-weight: 900; font-size: 0.9rem; background: rgb(255 255 255 / 0.06); }
.lpl__row--1 .lpl__rank { color: #0b0f19; background: linear-gradient(135deg, #f8fafc, #bae6fd); }
.lpl__row--2 .lpl__rank { color: #0b0f19; background: linear-gradient(135deg, #e2e8f0, #94a3b8); }
.lpl__row--3 .lpl__rank { color: #0b0f19; background: linear-gradient(135deg, #fcd9b6, #c2855a); }
.lpl__av { display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: 999px; overflow: hidden; background: rgb(186 230 253 / 0.15); font-weight: 800; text-transform: uppercase; }
.lpl__row--1 .lpl__av { width: 3.8rem; height: 3.8rem; box-shadow: 0 0 0 2px #0b0f19, 0 0 0 4px #bae6fd, 0 0 30px -2px rgb(125 211 252 / 0.8); }
.lpl__row--1 .lpl__link { grid-template-columns: 4rem minmax(0, 1fr) auto; gap: 1.1rem; }
.lpl__avwrap { position: relative; display: grid; place-items: center; }
.lpl__no1 { position: absolute; bottom: -0.35rem; left: 50%; transform: translateX(-50%); padding: 0.05rem 0.45rem; border-radius: 999px; font-style: normal; font-size: 0.68rem; font-weight: 900; color: #0b0f19; background: linear-gradient(135deg, #f8fafc, #7dd3fc); box-shadow: 0 0 0 2px #0b0f19; }
.lpl__av img { width: 100%; height: 100%; object-fit: cover; }
.lpl__who { display: grid; gap: 0.3rem; min-width: 0; }
.lpl__name { display: flex; align-items: center; gap: 0.4rem; min-width: 0; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lpl__row--1 .lpl__name { font-size: 1.25rem; }
.lpl__row--1 .lpl__bar { height: 7px; max-width: 26rem; }
.lpl__lvl { flex: none; padding: 0.05rem 0.4rem; border-radius: 999px; font-style: normal; font-size: 0.66rem; font-weight: 800; background: rgb(255 255 255 / 0.08); opacity: 0.85; }
.lpl__bar { display: block; height: 5px; border-radius: 999px; background: rgb(255 255 255 / 0.07); overflow: hidden; }
.lpl__bar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #38bdf8, #e0f2fe, #38bdf8); background-size: 200% 100%; animation: lpl-bar 3s linear infinite; box-shadow: 0 0 10px rgb(125 211 252 / 0.6); }
:global(html.light) .lpl__bar { background: rgb(15 23 42 / 0.08); }
:global(html.light) .lpl__bar i { background: linear-gradient(90deg, #0284c7, #7dd3fc); }
.lpl__meta { display: flex; align-items: center; gap: 0.45rem; min-width: 0; font-size: 0.74rem; }
.lpl__plat { flex: none; display: inline-flex; align-items: center; gap: 0.2rem; color: var(--c); font-weight: 800; }
.lpl__last { min-width: 0; opacity: 0.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lpl__total { display: inline-flex; align-items: center; gap: 0.6rem; padding-left: 0.5rem; }
.lpl__cup { display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 10px; color: #bae6fd; background: rgb(186 230 253 / 0.1); border: 1px solid rgb(186 230 253 / 0.2); }
.lpl__row--1 .lpl__cup { width: 2.8rem; height: 2.8rem; border-radius: 14px; color: #0b0f19; background: linear-gradient(135deg, #f8fafc, #7dd3fc); box-shadow: 0 0 26px -4px rgb(125 211 252 / 0.9); }
.lpl__num { display: grid; justify-items: end; line-height: 1; }
.lpl__num b { font-size: 1.3rem; font-weight: 900; color: var(--land-text, inherit); }
.lpl__num small { font-size: 0.62rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.6; }
.lpl__row--1 .lpl__num b { font-size: 2.2rem; color: #f8fafc; }
:global(html.light) .lpl__total { color: #0284c7; }
:global(html.light) .lpl__row--1 .lpl__link, :global(html.light) .lpl__row--1 .lpl__total b { color: #f8fafc; }
:global(html.light) .lpl__row--1 .lpl__link:not(:has(.lpl__art)) { color: inherit; }
:global(html.light) .lpl__row--1 .lpl__link:not(:has(.lpl__art)) .lpl__total b { color: inherit; }

.lpl__row--skel { height: 4rem; border-radius: 16px; background: linear-gradient(90deg, rgb(255 255 255 / 0.04) 0%, rgb(255 255 255 / 0.1) 50%, rgb(255 255 255 / 0.04) 100%); background-size: 200% 100%; animation: lpl-shimmer 1.2s linear infinite; }
.lpl__row--skel:first-child { grid-column: 1 / -1; height: 5rem; }

@keyframes lpl-in { from { opacity: 0; transform: translateY(8px); } }
@keyframes lpl-shine { 0%, 40% { background-position: 150% 0; } 100% { background-position: -100% 0; } }
@keyframes lpl-bar { to { background-position: -200% 0; } }
@keyframes lpl-shimmer { to { background-position: -200% 0; } }
@media (max-width: 860px) { .lpl { padding: 1.5rem 1.2rem; } .lpl__list { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 640px) {
  .lpl__head { flex-direction: column; align-items: stretch; }
  .lpl__sum { justify-items: start; justify-content: start; align-self: flex-start; }
  .lpl__link { gap: 0.55rem; padding: 0.6rem 0.7rem; }
  .lpl__last { display: none; }
}
@media (max-width: 640px) {
  .lpl__row--1 .lpl__link { grid-template-columns: 3.2rem minmax(0, 1fr) auto; gap: 0.7rem; padding: 0.9rem; }
  .lpl__row--1 .lpl__av { width: 3rem; height: 3rem; }
  .lpl__row--1 .lpl__cup { display: none; }
  .lpl__row--1 .lpl__num b { font-size: 1.7rem; }
  .lpl__cup { display: none; }
}
@media (prefers-reduced-motion: reduce) { .lpl__row, .lpl__row--skel, .lpl__shine, .lpl__bar i { animation: none; } }
</style>
