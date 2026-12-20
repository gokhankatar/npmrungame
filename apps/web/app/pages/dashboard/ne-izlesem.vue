<script setup lang="ts">
/** Ne izlesem: film ve dizi önerisi hazırlanıyor (çok yakında tanıtımı, veri okumaz) */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { QUIZ_MEDIA, quizKind } from "~/utils/quiz/quizMedia";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);

useSeoMeta({ title: () => `${L("Ne izlesem", "What to watch")} | npmrungame`, robots: "noindex, nofollow" });

const PICKS = [
  "Interstellar", "Breaking Bad", "Inception", "Arcane", "Hometown Cha-Cha-Cha", "The Dark Knight Trilogy",
  "Stranger Things", "Spirited Away", "Game of Thrones", "Parasite", "The Last of Us", "Attack on Titan",
];
const deck = PICKS.flatMap((n) => QUIZ_MEDIA.filter((m) => m.nameEn === n && m.poster).slice(0, 1));

const at = ref(0);
/** Kartın öndeki karta uzaklığı: 0 = önde, ±1 / ±2 = yanlarda, gerisi gizli */
function slot(i: number) {
  const n = deck.length;
  const d = (i - at.value + n) % n;
  const s = d > n / 2 ? d - n : d;
  return Math.abs(s) <= 2 ? String(s) : "x";
}
const front = computed(() => deck[at.value]);

let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  if (deck.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  timer = setInterval(() => {
    if (!document.hidden) at.value = (at.value + 1) % deck.length;
  }, 2400);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});

const FEATS = computed(() => [
  { icon: "mdi-controller-classic-outline", text: L("Sevdiğin oyunlardan ve cevaplarından zevkini çıkarır", "Reads your taste from the games you love and your answers") },
  { icon: "mdi-movie-open-outline", text: L("Film mi dizi mi, bu akşam ne kadar vaktin var, ona göre seçer", "Picks a film or a series to fit the time you have tonight") },
  { icon: "mdi-television-classic", text: L("Hangi platformda izleyebileceğini söyler", "Tells you where you can stream it") },
]);
</script>

<template>
  <div class="ni">
    <header>
      <PanelPageTitle :text="L('Ne izlesem', 'What to watch')" />
      <p class="ni__lead">
        {{ L("Akşam ne izleyeceğini aramakla geçmesin. Film ve dizi önerilerini de biz bulalım.", "Stop scrolling all evening. Let us find your next film or series too.") }}
      </p>
    </header>

    <section class="ni__card k-dark">
      <span class="ni__beam" aria-hidden="true" />
      <div class="ni__copy">
        <span class="ni__soon"><i aria-hidden="true" />{{ L("Çok yakında", "Coming soon") }}</span>
        <h2>{{ L("Patlamış mısırı hazırla", "Get the popcorn ready") }}</h2>
        <p>{{ L("Ne oynasam'ın film ve dizi hâli üzerinde çalışıyoruz. Hazır olunca burada açılacak.", "We are building the film and series version of What to play. It will open right here.") }}</p>
        <ul>
          <li v-for="f in FEATS" :key="f.icon"><v-icon :icon="f.icon" size="20" /><span>{{ f.text }}</span></li>
        </ul>
        <NuxtLink to="/dashboard/quiz" class="ni__cta">
          <v-icon icon="mdi-head-question-outline" size="19" />
          {{ L("Beklerken film ve dizi quizi çöz", "Try a film or series quiz meanwhile") }}
        </NuxtLink>
      </div>

      <div class="ni__stage" aria-hidden="true">
        <div class="ni__deck">
          <div v-for="(m, i) in deck" :key="m.id" class="ni__poster" :data-s="slot(i)">
            <img :src="m.poster" alt="" decoding="async" />
          </div>
        </div>
        <p v-if="front" class="ni__now">
          <v-icon :icon="quizKind(front.id) === 'film' ? 'mdi-movie-open' : 'mdi-television-classic'" size="16" />
          <Transition name="ni-name" mode="out-in"><span :key="front.id">{{ en ? front.nameEn : front.name }}</span></Transition>
        </p>
        <v-icon icon="mdi-popcorn" size="64" class="ni__pop" />
        <i v-for="k in 6" :key="k" class="ni__corn" :style="{ '--k': k }" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.ni { container-type: inline-size; width: 100%; max-width: max(1144px * var(--wide-k, 1), var(--wide-min, 0px)); margin-inline: auto; display: grid; gap: 1.4rem; }
.ni__lead { margin: 0.4rem 0 0; max-width: 38rem; color: var(--panel-muted, #94a3b8); line-height: 1.55; }

/* Sinema salonu: iki temada da koyu */
.ni__card {
  position: relative; isolation: isolate; overflow: hidden;
  display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); align-items: center; gap: 2rem;
  padding: clamp(1.4rem, 3.5vw, 3rem);
  border-radius: 1.6rem; border: 1px solid rgb(248 113 113 / 0.25);
  background: radial-gradient(80% 120% at 85% 110%, rgb(127 29 29 / 0.6), transparent 65%), color-mix(in srgb, #12090d var(--dk), #fff);
  color: #f8ecec;
}
.ni__beam {
  position: absolute; z-index: -1; top: -12%; right: 24%; width: 34%; height: 125%;
  background: linear-gradient(to bottom, rgb(254 243 199 / 0.34), rgb(254 243 199 / 0.03) 85%, transparent);
  clip-path: polygon(46% 0, 54% 0, 100% 100%, 0 100%);
  transform-origin: 50% 0; animation: ni-beam 7s ease-in-out infinite alternate;
}
.ni__soon {
  display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.4rem 0.9rem; border-radius: 999px;
  background: #fbbf24; color: #1c1300; font-weight: 800; font-size: 0.82rem;
}
.ni__soon i { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: #b91c1c; animation: ni-rec 1.4s ease-in-out infinite; }
.ni__copy { position: relative; z-index: 2; }
.ni__copy h2 { margin: 1rem 0 0.6rem; font-size: clamp(1.6rem, 3.2vw, 2.4rem); font-weight: 800; line-height: 1.15; text-wrap: balance; color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.ni__copy > p { margin: 0; color: color-mix(in oklab, #dcc6c8 var(--tn), #0f172a); line-height: 1.6; max-width: 32rem; }
.ni__copy ul { list-style: none; margin: 1.3rem 0 1.6rem; padding: 0; display: grid; gap: 0.75rem; }
.ni__copy li { display: flex; gap: 0.7rem; align-items: flex-start; line-height: 1.45; font-size: 0.95rem; }
.ni__copy li .v-icon { color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01); flex: none; margin-top: 0.1rem; }
.ni__cta {
  display: inline-flex; align-items: center; gap: 0.55rem; padding: 0.8rem 1.3rem; border-radius: 999px;
  background: #f8ecec; color: #2a0d12 !important; font-weight: 700; text-decoration: none; transition: transform 0.2s ease, background 0.2s ease;
}
.ni__cta:hover { transform: translateY(-2px); background: #fff; }
.ni__cta:focus-visible { outline: 3px solid #fbbf24; outline-offset: 3px; }

.ni__stage { position: relative; min-height: 25rem; display: grid; place-items: center; }
.ni__deck { position: relative; width: 12.5rem; aspect-ratio: 2 / 3; margin-bottom: 2.6rem; perspective: 900px; }
.ni__poster {
  position: absolute; inset: 0; border-radius: 1rem; overflow: hidden; background: color-mix(in srgb, #2a1418 var(--dk), #fff);
  box-shadow: 0 1.4rem 2.6rem rgb(0 0 0 / calc(0.55 * var(--sh))); opacity: 0; transform: scale(0.6);
  transition: transform 0.8s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.6s ease, filter 0.6s ease;
}
.ni__poster img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ni__poster[data-s="0"] { opacity: 1; z-index: 3; transform: none; outline: 2px solid rgb(251 191 36 / 0.8); }
.ni__poster[data-s="1"] { opacity: 1; z-index: 2; transform: translateX(44%) rotate(7deg) scale(0.86); filter: brightness(0.6); }
.ni__poster[data-s="-1"] { opacity: 1; z-index: 2; transform: translateX(-44%) rotate(-7deg) scale(0.86); filter: brightness(0.6); }
.ni__poster[data-s="2"] { opacity: 0.8; z-index: 1; transform: translateX(78%) rotate(13deg) scale(0.72); filter: brightness(0.35); }
.ni__poster[data-s="-2"] { opacity: 0.8; z-index: 1; transform: translateX(-78%) rotate(-13deg) scale(0.72); filter: brightness(0.35); }
.ni__now {
  position: absolute; bottom: 0.4rem; z-index: 4; margin: 0; max-width: 88%;
  display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.45rem 0.95rem; border-radius: 999px;
  background: rgb(0 0 0 / 0.65); color: #fff; font-weight: 700; font-size: 0.88rem;
}
.ni__now span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ni__pop { position: absolute !important; right: 4%; bottom: 2.4rem; z-index: 5; color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01); animation: ni-pop 2.4s ease-in-out infinite; }
.ni__corn {
  position: absolute; z-index: 5; bottom: 6rem; right: calc(4% + 0.5rem + var(--k) * 0.42rem);
  width: 0.55rem; height: 0.5rem; border-radius: 55% 45% 60% 40%; background: #fff3c4; opacity: 0;
  --x: calc((var(--k) - 3.5) * 0.9rem);
  animation: ni-corn 2.4s ease-out infinite; animation-delay: calc(var(--k) * 0.17s);
}
.ni-name-enter-active, .ni-name-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.ni-name-enter-from { opacity: 0; transform: translateY(6px); }
.ni-name-leave-to { opacity: 0; transform: translateY(-6px); }

@keyframes ni-beam { from { transform: rotate(-7deg); } to { transform: rotate(7deg); } }
@keyframes ni-rec { 50% { opacity: 0.25; } }
@keyframes ni-pop { 0%, 100% { transform: rotate(-5deg); } 50% { transform: rotate(5deg) translateY(-4px); } }
@keyframes ni-corn {
  0% { opacity: 0; transform: none; }
  12% { opacity: 1; }
  45% { transform: translate(var(--x), -4.6rem) rotate(160deg); }
  80% { opacity: 1; }
  100% { opacity: 0; transform: translate(calc(var(--x) * 1.7), -0.6rem) rotate(320deg); }
}

/* Panel daralınca afişler yazının üstüne binmesin */
@container (max-width: 1000px) {
  .ni__deck { width: 9.2rem; }
}
@media (max-width: 860px) {
  .ni__card { grid-template-columns: minmax(0, 1fr); gap: 1.2rem; }
  .ni__stage { order: -1; min-height: 20rem; }
  .ni__deck { width: 9.5rem; }
  .ni__beam { right: 20%; width: 60%; height: 60%; }
  .ni__cta { width: 100%; justify-content: center; text-align: center; }
}
@media (prefers-reduced-motion: reduce) {
  .ni__beam, .ni__soon i, .ni__pop, .ni__corn { animation: none; }
}
</style>
