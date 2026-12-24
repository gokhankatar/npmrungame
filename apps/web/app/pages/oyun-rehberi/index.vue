<script setup lang="ts">
/** Yayındaki oyun rehberleri */
import type { GuideCard } from "../../../../../packages/shared/src/guide";
import GuideShell from "~/components/guide/GuideShell.vue";
import store from "~/store/store";
import { GUIDE_MIN_LEVEL } from "~/utils/badges/badges";

definePageMeta({ layout: false });
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const { data } = await useFetch<GuideCard[]>("/api/guides", { key: "guides-list", default: () => [] });
const _store = store();
const loggedIn = computed(() => !!_store.user?.uid);
const q = ref("");
const shown = computed(() => {
  const term = q.value.trim().toLocaleLowerCase("tr");
  return term ? data.value.filter((g) => g.name.toLocaleLowerCase("tr").includes(term)) : data.value;
});

useSeoMeta({
  title: () => L("Uçtan uca oyun rehberleri | npmrungame", "End-to-end game guides | npmrungame"),
  description: () =>
    L(
      "Oyuncuların en çok oynadığı oyunlar için Türkçe, detaylı rehberler: başlarken, karakter gelişimi, önerilen yapılar, yan görevler, başarımlar ve ipuçları.",
      "Detailed game guides for the most played games: getting started, character progression, builds, side quests, achievements and tips."
    ),
});
</script>

<template>
  <GuideShell>
    <p class="gl__eyebrow">{{ L("Oyun rehberleri", "Game guides") }}</p>
    <h1 class="gl__title">{{ L("Uçtan uca rehberler", "End-to-end guides") }}</h1>
    <p class="gl__lead">
      {{ L("Oyuncularımızın en çok oynadığı oyunlar için Türkçe, detaylı rehberler. Başlarken bilmen gerekenler, karakter gelişimi, önerilen yapılar, yan görevler ve daha fazlası.", "Detailed guides for the games our players play most: getting started, progression, builds, side quests and more.") }}
    </p>

    <label v-if="data.length > 6" class="gl__search">
      <v-icon icon="mdi-magnify" size="18" />
      <input v-model="q" type="search" :placeholder="L('Oyun ara', 'Search games')" />
    </label>

    <div v-if="shown.length" class="gl__grid">
      <NuxtLink v-for="g in shown" :key="g.appId" :to="`/oyun-rehberi/${g.slug}`" class="gl__card">
        <img :src="g.header" :alt="g.name" loading="lazy" width="460" height="215" />
        <div>
          <strong>{{ g.name }}</strong>
          <span>{{ g.sections }} {{ L("bölüm", "sections") }}<b v-if="g.improving" class="gl__grow"><i aria-hidden="true" />{{ L("Gelişiyor", "Improving") }}</b></span>
        </div>
      </NuxtLink>
    </div>
    <div v-else-if="q" class="gl__none">
      <v-icon icon="mdi-magnify-close" size="26" />
      <p>{{ L(`"${q}" için rehber yok.`, `No guide for "${q}".`) }}</p>
      <button type="button" @click="q = ''">{{ L("Aramayı temizle", "Clear search") }}</button>
    </div>
    <section v-else class="gl__empty" aria-labelledby="gl-empty">
      <div class="gl__ghosts" aria-hidden="true">
        <span v-for="i in 3" :key="i" class="gl__ghost" :style="{ '--g': i }"><i /><b /><b /></span>
      </div>
      <div class="gl__ecard">
        <span class="gl__orb" aria-hidden="true"><v-icon icon="mdi-compass-outline" size="38" /></span>
        <h2 id="gl-empty">{{ L("İlk rehberler hazırlanıyor", "The first guides are on the way") }}</h2>
        <p>
          {{
            L(
              "Oyuncularımızın en çok oynadığı oyunlardan başlıyoruz: başlangıç ipuçları, karakter gelişimi, ekipman, ana hikâye ve yan görevler tek sayfada, Türkçe.",
              "We start with the games our players play most: starter tips, progression, gear, main story and side quests on one page."
            )
          }}
        </p>
        <ul class="gl__perks">
          <li><v-icon icon="mdi-book-open-page-variant-outline" size="16" />{{ L("Bölüm bölüm, uçtan uca", "Section by section") }}</li>
          <li><v-icon icon="mdi-eye-off-outline" size="16" />{{ L("Spoiler'lar kapalı başlar", "Spoilers start hidden") }}</li>
          <li><v-icon icon="mdi-shield-star-outline" size="16" />{{ L(`Rozet seviyesi ${GUIDE_MIN_LEVEL}+ üyelere`, `For badge level ${GUIDE_MIN_LEVEL}+ members`) }}</li>
        </ul>
        <NuxtLink :to="loggedIn ? '/dashboard/rozetler' : '/auth/register?next=/oyun-rehberi'" class="gl__ecta">
          <v-icon :icon="loggedIn ? 'mdi-medal-outline' : 'mdi-account-plus-outline'" size="18" />
          {{ loggedIn ? L("Rozetlerime bak", "See my badges") : L("Üye ol, ilk sen oku", "Sign up, read first") }}
        </NuxtLink>
      </div>
    </section>
  </GuideShell>
</template>

<style scoped>
.gl__eyebrow { margin: 1rem 0 0; font-size: 0.75rem; font-weight: 850; letter-spacing: 0.12em; text-transform: uppercase; color: color-mix(in oklab, #66c0f4 var(--ck), #006894); }
.gl__title { margin: 0.35rem 0 0; font-size: clamp(1.8rem, 4vw, 2.6rem); font-weight: 900; }
.gl__lead { margin: 0.7rem 0 0; max-width: 42rem; line-height: 1.6; color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220); }
.gl__search { display: flex; align-items: center; gap: 0.5rem; max-width: 24rem; margin-top: 1.25rem; padding: 0.6rem 0.9rem; border-radius: 999px; background: rgb(var(--ink, 255 255 255) / 0.06); border: 1px solid rgb(var(--ink, 255 255 255) / 0.1); }
.gl__search input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: inherit; font: inherit; }
.gl__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr)); gap: 1rem; margin-top: 1.5rem; }
.gl__card { overflow: hidden; border-radius: 1.1rem; color: inherit; text-decoration: none; background: rgb(var(--ink, 255 255 255) / 0.045); border: 1px solid rgb(var(--ink, 255 255 255) / 0.09); transition: transform 0.18s, border-color 0.18s; }
.gl__card:hover { transform: translateY(-3px); border-color: rgb(105 240 174 / 0.45); }
.gl__card img { display: block; width: 100%; aspect-ratio: 460 / 215; object-fit: cover; }
.gl__card div { display: grid; gap: 0.2rem; padding: 0.8rem 0.95rem 0.95rem; }
.gl__card strong { font-size: 1rem; font-weight: 850; }
.gl__card span { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8rem; opacity: 0.65; }
.gl__grow { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.1rem 0.5rem; border-radius: 999px; font-size: 0.7rem; font-weight: 800; color: #69f0ae; background: rgb(105 240 174 / 0.12); border: 1px solid rgb(105 240 174 / 0.35); }
.gl__grow i { width: 0.4rem; height: 0.4rem; border-radius: 50%; background: currentColor; }
.gl__none { display: grid; justify-items: center; gap: 0.5rem; margin: 3rem auto 0; text-align: center; opacity: 0.85; }
.gl__none p { margin: 0; }
.gl__none button { padding: 0.4rem 0.95rem; border-radius: 999px; border: 1px solid rgb(255 255 255 / 0.2); color: inherit; font-weight: 700; font-size: 0.85rem; }
.gl__empty { position: relative; display: grid; place-items: center; min-height: 26rem; margin-top: 2.5rem; }
.gl__ghosts { position: absolute; inset: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; align-items: center; opacity: 0.35; filter: blur(1.5px); -webkit-mask-image: radial-gradient(ellipse at center, transparent 22%, #000 75%); mask-image: radial-gradient(ellipse at center, transparent 22%, #000 75%); pointer-events: none; }
.gl__ghost { display: grid; gap: 0.6rem; padding: 0.7rem; border-radius: 1.1rem; border: 1px solid rgb(255 255 255 / 0.08); background: rgb(255 255 255 / 0.03); transform: translateY(calc((var(--g) - 2) * 18px)); }
.gl__ghost i, .gl__ghost b { display: block; border-radius: 0.7rem; background: linear-gradient(90deg, rgb(255 255 255 / 0.05), rgb(255 255 255 / 0.14), rgb(255 255 255 / 0.05)); background-size: 200% 100%; animation: gl-shimmer 1.6s linear infinite; animation-delay: calc(var(--g) * 0.2s); }
.gl__ghost i { aspect-ratio: 460 / 215; }
.gl__ghost b { height: 0.75rem; border-radius: 999px; }
.gl__ghost b:last-child { width: 55%; }
.gl__ecard { position: relative; display: grid; justify-items: center; gap: 0.8rem; max-width: 34rem; padding: 2rem clamp(1.25rem, 4vw, 2.5rem); border-radius: 1.6rem; text-align: center; border: 1px solid rgb(102 192 244 / 0.25); background: radial-gradient(120% 90% at 50% 0%, rgb(102 192 244 / 0.14), transparent 60%), rgb(11 15 25 / 0.82); backdrop-filter: blur(14px); box-shadow: 0 30px 70px -30px rgb(0 0 0 / 0.8); animation: gl-in 0.45s ease both; }
.gl__orb { position: relative; display: grid; place-items: center; width: 76px; height: 76px; border-radius: 50%; color: #8fd3ff; background: radial-gradient(circle, rgb(102 192 244 / 0.25), rgb(167 139 250 / 0.12) 70%); }
.gl__orb::before { content: ""; position: absolute; inset: -6px; border-radius: 50%; border: 2px dashed rgb(102 192 244 / 0.35); animation: gl-spin 14s linear infinite; }
.gl__orb :deep(.v-icon) { animation: gl-needle 4s ease-in-out infinite; }
.gl__ecard h2 { margin: 0.2rem 0 0; font-size: clamp(1.25rem, 2.6vw, 1.6rem); font-weight: 900; }
.gl__ecard p { margin: 0; line-height: 1.6; opacity: 0.8; }
.gl__perks { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.45rem; margin: 0.2rem 0 0; padding: 0; list-style: none; }
.gl__perks li { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.3rem 0.7rem; border-radius: 999px; font-size: 0.8rem; font-weight: 700; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.1); }
.gl__perks li :deep(.v-icon) { color: #69f0ae; }
.gl__ecta { display: inline-flex; align-items: center; gap: 0.45rem; margin-top: 0.4rem; padding: 0.7rem 1.3rem; border-radius: 999px; background: linear-gradient(135deg, #66c0f4, #a78bfa); color: #0b0f19; font-weight: 800; text-decoration: none; transition: transform 0.18s ease, box-shadow 0.18s ease; }
.gl__ecta:hover { transform: translateY(-2px); box-shadow: 0 14px 30px -14px rgb(102 192 244 / 0.8); }
:global(html.light) .gl__ecard { background: radial-gradient(120% 90% at 50% 0%, rgb(102 192 244 / 0.16), transparent 60%), rgb(255 255 255 / 0.92); }
@keyframes gl-shimmer { to { background-position: -200% 0; } }
@keyframes gl-spin { to { transform: rotate(360deg); } }
@keyframes gl-needle { 0%, 100% { transform: rotate(-12deg); } 50% { transform: rotate(14deg); } }
@keyframes gl-in { from { opacity: 0; transform: translateY(12px) scale(0.98); } }
@media (max-width: 640px) {
  .gl__ghosts { grid-template-columns: minmax(0, 1fr); padding: 0 1.5rem; }
  .gl__ghost:not(:nth-child(2)) { display: none; }
  .gl__empty { min-height: 0; margin-top: 1.5rem; }
}
@media (prefers-reduced-motion: reduce) { .gl__ghost i, .gl__ghost b, .gl__orb::before, .gl__orb :deep(.v-icon), .gl__ecard { animation: none; } }
:global(html.wide) .gl__grid { grid-template-columns: repeat(auto-fill, minmax(calc(17rem * var(--wide-k, 1)), 1fr)); }
</style>
