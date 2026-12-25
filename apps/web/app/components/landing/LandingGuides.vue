<script setup lang="ts">
/** Anasayfa: rehberi hazır oyunlar. Kartlar herkese açık; içerik üyelere (rozet seviyesi GUIDE_MIN_LEVEL+) */
import type { GuideCard } from "../../../../../packages/shared/src/guide";
import { GUIDE_MIN_LEVEL } from "~/utils/badges/badges";

const props = defineProps<{ loggedIn: boolean }>();
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const { data, pending } = useLazyFetch<GuideCard[]>("/api/guides", { key: "landing-guides", server: false, default: () => [] });
/** Son yayınlanan 4 rehber; eksik kalan yerler "yolda" kartıyla dolar */
const cards = computed(() => [...(data.value || [])].sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0)).slice(0, 4));
const soon = computed(() => Math.max(0, 4 - cards.value.length));
const DAY = 86_400_000;
const isNew = (g: GuideCard) => Date.now() - (g.publishedAtMs || 0) < 14 * DAY;
function ago(ms: number) {
  const d = Math.max(0, Math.floor((Date.now() - ms) / DAY));
  if (d < 1) return L("Bugün", "Today");
  if (d < 30) return L(`${d} gün önce`, `${d}d ago`);
  const m = Math.floor(d / 30);
  return m < 12 ? L(`${m} ay önce`, `${m}mo ago`) : L(`${Math.floor(m / 12)} yıl önce`, `${Math.floor(m / 12)}y ago`);
}
const show = computed(() => pending.value || cards.value.length > 0);
</script>

<template>
  <div v-if="show" class="lg">
    <div class="lg__head">
      <div>
        <p class="lg__eyebrow"><v-icon icon="mdi-compass-outline" size="16" />{{ L("Uçtan uca rehberler", "End-to-end guides") }}</p>
        <h2 id="land-guides">{{ L("Oyunu baştan sona, Türkçe anlatıyoruz", "Every game, start to finish") }}</h2>
        <p>
          {{
            L(
              "Her rehber, yüzlerce saatlik oynanış videosunun tek tek analiz edilmesi ve ağır algoritmik hesaplarla hazırlanır. Başlangıç ipuçları, karakter gelişimi, ekipman, ana hikâye, yan görevler ve başarımlar tek sayfada; spoiler içeren bölümler sen açana kadar kapalı kalır.",
              "Every guide is built from a detailed analysis of hundreds of hours of gameplay video and heavy algorithmic number-crunching. Starter tips, progression, gear, main story, side quests and achievements on one page; spoiler sections stay hidden until you open them."
            )
          }}
        </p>
      </div>
      <NuxtLink :to="props.loggedIn ? '/oyun-rehberi' : '/auth/register?next=/oyun-rehberi'" class="lg__cta">
        <v-icon :icon="props.loggedIn ? 'mdi-book-open-variant' : 'mdi-account-plus-outline'" size="18" />
        <span>{{ props.loggedIn ? L("Uçtan uca rehberler", "End-to-end guides") : L("Üye ol, rehberleri aç", "Sign up to unlock") }}</span>
      </NuxtLink>
    </div>

    <ul class="lg__grid">
      <template v-if="pending && !cards.length">
        <li v-for="i in 4" :key="`s${i}`" class="lg__card lg__card--skel" aria-hidden="true">
          <span class="lg__img" />
          <span class="lg__line" />
          <span class="lg__line lg__line--short" />
        </li>
      </template>
      <li v-for="(g, i) in cards" v-else :key="g.slug" class="lg__card" :style="{ '--i': i }">
        <NuxtLink :to="`/oyun-rehberi/${g.slug}`" class="lg__link">
          <span class="lg__img">
            <b v-if="isNew(g)" class="lg__new">{{ L("Yeni", "New") }}</b>
            <img :src="g.header" :alt="g.name" width="460" height="215" loading="lazy" />
            <span class="lg__lock" :title="L(`Rozet seviyesi ${GUIDE_MIN_LEVEL}+ üyelere açık`, `Open to members with badge level ${GUIDE_MIN_LEVEL}+`)">
              <v-icon icon="mdi-lock-outline" size="13" /><span class="lg__locktxt">{{ L(`Seviye ${GUIDE_MIN_LEVEL}+`, `Level ${GUIDE_MIN_LEVEL}+`) }}</span>
            </span>
          </span>
          <span class="lg__name">{{ g.name }}</span>
          <span class="lg__meta"><v-icon icon="mdi-format-list-bulleted" size="14" />{{ g.sections }} {{ L("bölüm", "sections") }}<b v-if="g.improving" class="lg__grow">{{ L("Gelişiyor", "Improving") }}</b><i v-if="g.publishedAtMs" class="lg__ago">{{ ago(g.publishedAtMs) }}</i></span>
        </NuxtLink>
      </li>
      <template v-if="!pending">
        <li v-for="i in soon" :key="`soon${i}`" class="lg__card lg__card--soon" :style="{ '--i': cards.length + i }" aria-hidden="true">
          <span class="lg__soonicon"><v-icon icon="mdi-feather" size="22" /></span>
          <b>{{ L("Yeni rehber yolda", "New guide on the way") }}</b>
          <small>{{ L("Bölümleri yazılıyor", "Sections being written") }}</small>
        </li>
      </template>
    </ul>
  </div>
</template>

<style scoped>
.lg { position: relative; padding: 2rem 2.2rem; border-radius: 28px; overflow: hidden; background: radial-gradient(120% 140% at 100% 0%, rgb(167 139 250 / 0.16), transparent 55%), radial-gradient(100% 120% at 0% 100%, rgb(102 192 244 / 0.12), transparent 60%), rgb(15 20 32 / 0.6); border: 1px solid rgb(255 255 255 / 0.09); }
:global(html.light) .lg { background: radial-gradient(120% 140% at 100% 0%, rgb(167 139 250 / 0.16), transparent 55%), radial-gradient(100% 120% at 0% 100%, rgb(102 192 244 / 0.12), transparent 60%), #fff; border-color: rgb(15 23 42 / 0.1); }
.lg__head { display: flex; justify-content: space-between; align-items: flex-end; gap: 1.5rem; margin-bottom: 1.25rem; }
.lg__head > div { max-width: 46rem; }
.lg__eyebrow { display: inline-flex; align-items: center; gap: 0.35rem; margin: 0 0 0.4rem; color: #66c0f4; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
.lg__head h2 { margin: 0 0 0.5rem; font-size: clamp(1.4rem, 2.4vw, 2rem); font-weight: 900; line-height: 1.15; }
.lg__head p { margin: 0; opacity: 0.78; line-height: 1.55; }
.lg__cta { flex: none; display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.7rem 1.15rem; border-radius: 999px; background: linear-gradient(135deg, #66c0f4, #a78bfa); color: #0b0f19; font-weight: 800; text-decoration: none; transition: transform 0.18s ease, box-shadow 0.18s ease; }
.lg__cta:hover { transform: translateY(-2px); box-shadow: 0 12px 28px -14px rgb(102 192 244 / 0.8); }

.lg__grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin: 0; padding: 0; list-style: none; }
.lg__card { animation: lg-in 0.4s ease both; animation-delay: calc(var(--i, 0) * 60ms); }
.lg__link { display: grid; gap: 0.45rem; height: 100%; padding: 0.6rem 0.6rem 0.8rem; border-radius: 18px; border: 1px solid rgb(255 255 255 / 0.08); background: rgb(15 20 32 / 0.6); color: inherit; text-decoration: none; transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease; }
.lg__link:hover, .lg__link:focus-visible { transform: translateY(-4px); border-color: rgb(102 192 244 / 0.45); box-shadow: 0 18px 40px -22px rgb(102 192 244 / 0.7); }
.lg__img { position: relative; display: block; aspect-ratio: 460 / 215; overflow: hidden; border-radius: 12px; background: rgb(255 255 255 / 0.06); }
.lg__img img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.4s ease; }
.lg__link:hover .lg__img img { transform: scale(1.06); }
.lg__lock { position: absolute; top: 0.5rem; right: 0.5rem; display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.15rem 0.5rem; border-radius: 999px; background: rgb(11 15 25 / 0.78); backdrop-filter: blur(6px); color: #e8eef7; font-size: 0.7rem; font-weight: 800; }
.lg__name { padding: 0 0.25rem; font-weight: 800; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.lg__meta { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0 0.25rem; font-size: 0.8rem; opacity: 0.65; }
.lg__ago { margin-left: auto; font-style: normal; font-size: 0.72rem; }
.lg__meta { width: 100%; }
.lg__new { position: absolute; z-index: 1; top: 0.5rem; left: 0.5rem; padding: 0.12rem 0.5rem; border-radius: 999px; background: linear-gradient(135deg, #66c0f4, #a78bfa); color: #0b0f19; font-size: 0.68rem; font-weight: 900; letter-spacing: 0.04em; text-transform: uppercase; }
.lg__card--soon { display: grid; place-content: center; justify-items: center; gap: 0.3rem; min-height: 11rem; padding: 1rem; border-radius: 18px; border: 1px dashed rgb(167 139 250 / 0.35); background: rgb(167 139 250 / 0.05); text-align: center; }
.lg__card--soon b { font-size: 0.9rem; }
.lg__card--soon small { font-size: 0.76rem; opacity: 0.6; }
.lg__soonicon { display: grid; place-items: center; width: 2.6rem; height: 2.6rem; margin-bottom: 0.2rem; border-radius: 14px; color: #c4b5fd; background: rgb(167 139 250 / 0.14); }
:global(html.light) .lg__card--soon { border-color: rgb(124 58 237 / 0.3); background: rgb(124 58 237 / 0.04); }
:global(html.light) .lg__soonicon { color: #7c3aed; }
.lg__grow { margin-left: 0.35rem; padding: 0.05rem 0.45rem; border-radius: 999px; font-size: 0.68rem; font-weight: 800; color: #69f0ae; background: rgb(105 240 174 / 0.12); border: 1px solid rgb(105 240 174 / 0.35); }

.lg__card--skel { display: grid; gap: 0.55rem; padding: 0.6rem 0.6rem 0.9rem; border-radius: 18px; border: 1px solid rgb(255 255 255 / 0.06); background: rgb(15 20 32 / 0.45); }
.lg__card--skel .lg__img, .lg__line { background: linear-gradient(90deg, rgb(255 255 255 / 0.05) 0%, rgb(255 255 255 / 0.13) 50%, rgb(255 255 255 / 0.05) 100%); background-size: 200% 100%; animation: lg-shimmer 1.2s linear infinite; }
.lg__line { display: block; height: 0.8rem; border-radius: 999px; }
.lg__line--short { width: 45%; }

:global(html.light) .lg__link, :global(html.light) .lg__card--skel { background: #fff; border-color: rgb(15 23 42 / 0.1); }

@keyframes lg-in { from { opacity: 0; transform: translateY(10px); } }
@keyframes lg-shimmer { to { background-position: -200% 0; } }
@media (max-width: 980px) { .lg__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 860px) { .lg { padding: 1.5rem 1.2rem; } }
@media (max-width: 640px) {
  .lg__card--soon { min-height: 8.5rem; }
  .lg__locktxt, .lg__ago { display: none; }
  .lg__lock { padding: 0.2rem; }
  .lg__head { flex-direction: column; align-items: stretch; }
  .lg__cta { justify-content: center; }
  .lg__grid { gap: 0.7rem; }
  .lg__name { font-size: 0.88rem; }
}
@media (prefers-reduced-motion: reduce) { .lg__card, .lg__card--skel .lg__img, .lg__line { animation: none; } }
</style>
