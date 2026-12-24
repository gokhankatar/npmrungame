<script setup lang="ts">
/** Anasayfa: rehberi hazır oyunlar. Kartlar herkese açık; içerik üyelere (rozet seviyesi GUIDE_MIN_LEVEL+) */
import type { GuideCard } from "../../../../../packages/shared/src/guide";
import { GUIDE_MIN_LEVEL } from "~/utils/badges/badges";

const props = defineProps<{ loggedIn: boolean }>();
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const { data, pending } = useLazyFetch<GuideCard[]>("/api/guides", { key: "landing-guides", server: false, default: () => [] });
const cards = computed(() => (data.value || []).slice(0, 8));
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
              "Başlangıç ipuçları, karakter gelişimi, ekipman, ana hikâye, yan görevler ve başarımlar tek sayfada. Spoiler içeren bölümler sen açana kadar kapalı kalır.",
              "Starter tips, progression, gear, main story, side quests and achievements on one page. Spoiler sections stay hidden until you open them."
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
            <img :src="g.header" :alt="g.name" width="460" height="215" loading="lazy" />
            <span class="lg__lock" :title="L(`Rozet seviyesi ${GUIDE_MIN_LEVEL}+ üyelere açık`, `Open to members with badge level ${GUIDE_MIN_LEVEL}+`)">
              <v-icon icon="mdi-lock-outline" size="13" />{{ L(`Seviye ${GUIDE_MIN_LEVEL}+`, `Level ${GUIDE_MIN_LEVEL}+`) }}
            </span>
          </span>
          <span class="lg__name">{{ g.name }}</span>
          <span class="lg__meta"><v-icon icon="mdi-format-list-bulleted" size="14" />{{ g.sections }} {{ L("bölüm", "sections") }}<b v-if="g.improving" class="lg__grow">{{ L("Gelişiyor", "Improving") }}</b></span>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>

<style scoped>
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
.lg__grow { margin-left: 0.35rem; padding: 0.05rem 0.45rem; border-radius: 999px; font-size: 0.68rem; font-weight: 800; color: #69f0ae; background: rgb(105 240 174 / 0.12); border: 1px solid rgb(105 240 174 / 0.35); }

.lg__card--skel { display: grid; gap: 0.55rem; padding: 0.6rem 0.6rem 0.9rem; border-radius: 18px; border: 1px solid rgb(255 255 255 / 0.06); background: rgb(15 20 32 / 0.45); }
.lg__card--skel .lg__img, .lg__line { background: linear-gradient(90deg, rgb(255 255 255 / 0.05) 0%, rgb(255 255 255 / 0.13) 50%, rgb(255 255 255 / 0.05) 100%); background-size: 200% 100%; animation: lg-shimmer 1.2s linear infinite; }
.lg__line { display: block; height: 0.8rem; border-radius: 999px; }
.lg__line--short { width: 45%; }

:global(html.light) .lg__link, :global(html.light) .lg__card--skel { background: #fff; border-color: rgb(15 23 42 / 0.1); }

@keyframes lg-in { from { opacity: 0; transform: translateY(10px); } }
@keyframes lg-shimmer { to { background-position: -200% 0; } }
@media (max-width: 980px) { .lg__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 640px) {
  .lg__head { flex-direction: column; align-items: stretch; }
  .lg__cta { justify-content: center; }
  .lg__grid { gap: 0.7rem; }
  .lg__name { font-size: 0.88rem; }
}
@media (prefers-reduced-motion: reduce) { .lg__card, .lg__card--skel .lg__img, .lg__line { animation: none; } }
</style>
