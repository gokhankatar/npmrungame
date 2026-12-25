<script setup lang="ts">
/** Anasayfa tanıtımı: "Ne oynasam" örnek analizi. Süreler gerçek (IGDB), oyuncu örnektir. */
import PlayFitOrbit from "~/components/play-fit/PlayFitOrbit.vue";
import PlayFitResult from "~/components/play-fit/PlayFitResult.vue";
import { FIT_RENEW_DAYS, FIT_TIERS, FIT_WELCOME_TOTAL, type FitResult } from "~/utils/play-fit/playFit";

defineProps<{ loggedIn: boolean }>();
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");

/** Anket kartlarından üç görsel (IGDB) */
const FACES = ["ar3me6", "ar3lzg", "ar3m10"].map((id) => `https://images.igdb.com/igdb/image/upload/t_screenshot_med/${id}.jpg`);

const SAMPLE: FitResult = {
  v: 1,
  game: {
    id: 136879,
    name: "Black Myth: Wukong",
    cover: "https://images.igdb.com/igdb/image/upload/t_cover_big/co8h3y.jpg",
    year: 2024,
    upcoming: false,
    rating: 88,
    kind: "story",
    traits: ["g:12", "g:25", "t:17", "p:2"],
  },
  score: 9.1,
  parts: { taste: 8.9, similar: 8.4, quality: 8.8, length: 10 },
  confidence: "high",
  basedOn: { games: 64, hours: 1240, achievements: 870 },
  likes: [{ key: "g:25", games: 11, hours: 310, top: "Sekiro: Shadows Die Twice", delta: 0.6 }],
  risks: [],
  fresh: [],
  neighbors: [
    { id: 1, name: "Sekiro: Shadows Die Twice", cover: null, hours: 46, got: 31, total: 34, like: 9.4, match: 84, shared: [] },
  ],
  series: null,
  time: { main: 26, extra: 43.8, full: 68, count: 9, manual: false, you: 33, finish: 83, usual: 24 },
  input: { pad: 91, pick: "pad", reasons: ["action", "thirdperson"] },
  played: null,
  missing: [],
  at: 0,
};
</script>

<template>
  <div class="lpf">
    <div class="lpf__head">
      <div>
        <p class="lpf__eyebrow"><v-icon icon="mdi-auto-fix" size="16" />{{ en ? "Assistant · What to play" : "Asistan · Ne oynasam" }}</p>
        <h2 id="land-fit">{{ en ? "Not sure what to play?" : "Ne oynasam diye düşünme" }}</h2>
        <p>
          {{
            en
              ? "Find the right game for you with an advanced algorithm built around your unique player profile. It weighs your playtime, achievements and taste, then tells you how much you'd enjoy a game, how long it would take and what to play it with."
              : "Eşsiz oyuncu profiline göre çalışan gelişmiş algoritmamızla sana en doğru oyunu bul. Oynama sürelerini, başarımlarını ve zevkini tartar; ne kadar keyif alacağını, kaç saatte bitireceğini ve neyle oynaman gerektiğini söyler."
          }}
        </p>
        <NuxtLink :to="loggedIn ? '/dashboard/ne-oynasam?mod=oner' : '/basla'" class="lpf__cta">
          <v-icon icon="mdi-auto-fix" size="20" /><span>{{ en ? "Find me a game" : "Bana oyun bul" }}</span>
        </NuxtLink>
      </div>
      <PlayFitOrbit />
    </div>
    <PlayFitResult :r="SAMPLE" compact />
    <p class="lpf__foot">
      {{
        en
          ? `New members start with ${FIT_WELCOME_TOTAL} tokens. Everyone gets ${FIT_TIERS[1].analyses} tokens every ${FIT_RENEW_DAYS} days, ${FIT_TIERS[0].analyses} with ${FIT_TIERS[0].badges} badges.`
          : `Yeni üyeler ${FIT_WELCOME_TOTAL} jetonla başlar. Herkese ${FIT_RENEW_DAYS} günde ${FIT_TIERS[1].analyses} jeton, ${FIT_TIERS[0].badges} rozetle ${FIT_TIERS[0].analyses} jeton.`
      }}
    </p>

    <!-- Platformu / oyun geçmişi olmayanlar: zevk anketi -->
    <aside class="lpf__new">
      <div class="lpf__faces" aria-hidden="true"><img v-for="f in FACES" :key="f" :src="f" alt="" loading="lazy" decoding="async" /></div>
      <div class="lpf__say">
        <h3>{{ en ? "Not much of a gamer?" : "Oyunlarla hiç aran yok mu?" }}</h3>
        <p>
          {{
            en
              ? "We still know your game. No platform to link: answer 7 short questions and your first pick is on us."
              : "Senin oyununu da biz biliriz. Platform bağlamana gerek yok: 7 kısa soruyu cevapla, ilk önerin bizden."
          }}
        </p>
      </div>
      <NuxtLink :to="loggedIn ? '/dashboard/ne-oynasam' : '/auth/register?next=/dashboard/ne-oynasam'" class="lpf__go">
        {{ en ? "Let's start" : "Hadi başla" }} <v-icon icon="mdi-arrow-right" size="19" />
      </NuxtLink>
    </aside>
  </div>
</template>

<style scoped>
.lpf__head { position: relative; display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); align-items: center; gap: 1.5rem 3rem; padding: 2rem 2.2rem; border-radius: 28px; overflow: hidden; background: radial-gradient(120% 140% at 100% 0%, rgb(45 212 191 / 0.14), transparent 55%), radial-gradient(100% 120% at 0% 100%, rgb(105 240 174 / 0.1), transparent 60%), rgb(15 20 32 / 0.6); border: 1px solid rgb(255 255 255 / 0.09); }
.lpf__eyebrow { display: inline-flex; align-items: center; gap: 0.35rem; margin: 0 0 0.5rem !important; color: #5eead4; font-size: 0.78rem !important; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; opacity: 1 !important; }
:global(html.light) .lpf__head { background: radial-gradient(120% 140% at 100% 0%, rgb(45 212 191 / 0.16), transparent 55%), #fff; border-color: rgb(15 23 42 / 0.1); }
:global(html.light) .lpf__eyebrow { color: #0d9488; }
@media (min-width: 861px) { .lpf__head { grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr); } .lpf__head > :first-child { order: 2; } }
@media (max-width: 860px) { .lpf__head { grid-template-columns: minmax(0, 1fr); padding: 1.5rem 1.2rem; } }
.lpf h2 { margin: 0; font-size: clamp(1.35rem, 3vw, 1.75rem); font-weight: 800; }
.lpf__head p { max-width: 58ch; margin: 0.5rem 0 0; color: var(--land-muted); line-height: 1.6; }
.lpf__cta { position: relative; margin-top: 1.5rem; display: inline-flex; align-items: center; gap: 0.6rem; min-height: 3.4rem; padding: 0 1.8rem; border-radius: 99px; overflow: hidden; background: linear-gradient(100deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), color-mix(in srgb, #a7f3d0 var(--gk), var(--gb)) 45%, #22d3ee 70%, color-mix(in srgb, #34d399 var(--gk), var(--gb))); background-size: 250% 100%; color: color-mix(in srgb, #04150e var(--gk), #fff); font-size: 1.05rem; font-weight: 800; text-decoration: none; animation: lpf-flow 6s linear infinite, lpf-glow 2.8s ease-in-out infinite; transition: transform 0.2s ease; }
.lpf__cta::after { content: ""; position: absolute; inset: 0 auto 0 0; width: 30%; background: linear-gradient(100deg, transparent, rgb(255 255 255 / 0.7), transparent); transform: translateX(-150%); animation: lpf-sweep 4s ease-in-out infinite; }
.lpf__cta:hover { transform: translateY(-2px) scale(1.03); }
.lpf__cta:active { transform: scale(0.98); }
.lpf__cta:focus-visible { outline: 3px solid color-mix(in srgb, #a7f3d0 var(--gk), var(--gb)); outline-offset: 3px; }
.lpf__cta :deep(.v-icon) { animation: lpf-wand 4s ease-in-out infinite; }
@keyframes lpf-flow { to { background-position: -250% 0; } }
@keyframes lpf-glow { 0%, 100% { box-shadow: 0 6px 18px rgb(52 211 153 / 0.25); } 50% { box-shadow: 0 8px 34px rgb(52 211 153 / 0.6); } }
@keyframes lpf-sweep { 45%, 100% { transform: translateX(450%); } }
@keyframes lpf-wand { 0%, 50%, 100% { transform: none; } 60% { transform: rotate(-18deg) scale(1.15); } 72% { transform: rotate(14deg) scale(1.15); } 84% { transform: rotate(-6deg); } }
@media (prefers-reduced-motion: reduce) { .lpf__cta, .lpf__cta::after, .lpf__cta :deep(.v-icon) { animation: none; } }
@media (max-width: 599px) { .lpf__cta { width: 100%; justify-content: center; } }
.lpf :deep(.pf) { margin-top: 2.5rem; }
.lpf__foot { margin: 0.9rem 0 0; color: var(--land-muted); font-size: 0.9rem; }
.lpf__new { display: flex; align-items: center; gap: 1.5rem; margin-top: 1.5rem; padding: 1.1rem 1.5rem; border-radius: 1.25rem; background: color-mix(in srgb, rgb(52 211 153 / 0.09) var(--gk), rgb(37 99 235 / 0.09)); }
.lpf__faces { display: flex; flex: none; padding-left: 0.4rem; }
.lpf__faces img { width: 4.2rem; height: 5.2rem; object-fit: cover; border: 2px solid #0c1a1c; border-radius: 0.75rem; transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
.lpf__faces img:nth-child(1) { transform: rotate(-8deg); }
.lpf__faces img:nth-child(2) { z-index: 1; margin: 0 -1.1rem; transform: translateY(-0.3rem); }
.lpf__faces img:nth-child(3) { transform: rotate(8deg); }
.lpf__new:hover .lpf__faces img:nth-child(1) { transform: translateX(-0.4rem) rotate(-13deg); }
.lpf__new:hover .lpf__faces img:nth-child(2) { transform: translateY(-0.7rem); }
.lpf__new:hover .lpf__faces img:nth-child(3) { transform: translateX(0.4rem) rotate(13deg); }
.lpf__say { flex: 1; min-width: 0; }
.lpf__say h3 { margin: 0; font-size: 1.15rem; font-weight: 800; }
.lpf__say p { max-width: 56ch; margin: 0.3rem 0 0; color: var(--land-muted); line-height: 1.55; }
.lpf__go { display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 0.5rem; min-height: 3rem; padding: 0 1.4rem; border: 2px solid color-mix(in srgb, #34d399 var(--gk), var(--gb)); border-radius: 99px; color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt)); font-weight: 800; text-decoration: none; transition: background 0.2s ease, color 0.2s ease; }
.lpf__go:hover { background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); }
.lpf__go:focus-visible { outline: 3px solid color-mix(in srgb, #a7f3d0 var(--gk), var(--gb)); outline-offset: 3px; }
.lpf__go .v-icon { transition: transform 0.2s ease; }
.lpf__go:hover .v-icon { transform: translateX(4px); }
@media (max-width: 767px) { .lpf__new { flex-direction: column; gap: 1rem; padding: 1.4rem 1.1rem; text-align: center; } .lpf__go { width: 100%; } }
@media (prefers-reduced-motion: reduce) { .lpf__faces img, .lpf__go .v-icon { transition: none; } }
</style>
