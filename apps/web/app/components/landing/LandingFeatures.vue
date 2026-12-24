<script setup lang="ts">
/** Anasayfa "Panelde neler var?": her özellik kendi küçük görseliyle */
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

const props = defineProps<{ loggedIn: boolean }>();
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (tr: string, e: string) => (en.value ? e : tr);
/** Panel sayfaları giriş ister */
const panel = (to: string) => (props.loggedIn ? to : "/basla");
const steam = (id: number) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900.jpg`;

const PLATFORMS = [
  { name: "Steam", icon: "mdi-steam", bg: "#1b4b73" },
  { name: "PlayStation", icon: "mdi-sony-playstation", bg: "#0050b5" },
  { name: "Xbox", icon: "mdi-microsoft-xbox", bg: "#107c10" },
  { name: "Epic Games", icon: EPIC_GAMES_ICON, bg: "#3a3a40" },
  { name: "Nintendo", icon: "mdi-nintendo-switch", bg: "#d1001a" },
  { name: "YouTube", icon: "mdi-youtube", bg: "#c4120c" },
];
const MEDALS = [
  { id: "finisher", t: 1 },
  { id: "marathoner", t: 2 },
  { id: "platinum_hunter", t: 4 },
  { id: "quiz_master", t: 3 },
  { id: "collector", t: 2 },
];
const QUIZ = [
  "https://static.tvmaze.com/uploads/images/medium_portrait/536/1340287.jpg",
  steam(292030),
  "https://upload.wikimedia.org/wikipedia/en/b/bc/Interstellar_film_poster.jpg",
];
const TOP9 = [1245620, 1174180, 1145350, 1593500, 413150, 1091500, 367520, 620, 1426210].map(steam);
</script>

<template>
  <div class="lfe">
    <h2 id="land-feat">{{ L("Panelde neler var?", "What's in the panel?") }}</h2>
    <p class="lfe__lead">
      {{ L("Platformlarını bağla, gerisi kendiliğinden dolsun. Oyunlarını takip et, quiz çöz, rozet topla, arkadaşlarınla kıyasla.", "Link your platforms and the rest fills itself in. Track games, solve quizzes, collect badges and compare with friends.") }}
    </p>

    <div class="lfe__grid">
      <NuxtLink :to="panel('/dashboard/account?tab=platforms')" class="lfe__tile lfe__tile--wide" style="--c: 56 189 248">
        <div class="lfe__art lfe__plats" aria-hidden="true">
          <span v-for="(p, i) in PLATFORMS" :key="p.name" :style="{ background: p.bg, '--i': i }"><v-icon :icon="p.icon" size="30" /></span>
        </div>
        <h3>{{ L("Altı platform, tek panel", "Six platforms, one panel") }}</h3>
        <p>{{ L("Steam, PlayStation, Xbox, Epic, Nintendo ve YouTube. Oyunların, sürelerin ve başarımların bir arada.", "Steam, PlayStation, Xbox, Epic, Nintendo and YouTube. Games, hours and achievements together.") }}</p>
      </NuxtLink>

      <NuxtLink :to="panel('/dashboard/rozetler')" class="lfe__tile" style="--c: 251 191 36">
        <div class="lfe__art lfe__medals" aria-hidden="true">
          <BadgeMedal v-for="m in MEDALS" :key="m.id" :id="m.id" :t="m.t" :size="m.t === 4 ? 68 : 46" :title="false" />
        </div>
        <h3>{{ L("Rozetler", "Badges") }}</h3>
        <p>{{ L("Oynadıkça bronzdan platine yüksel, Ne oynasam için jeton kazan.", "Climb from bronze to platinum as you play and earn What to play tokens.") }}</p>
      </NuxtLink>

      <NuxtLink :to="panel('/dashboard/quiz')" class="lfe__tile" style="--c: 244 114 182">
        <div class="lfe__art lfe__fan" aria-hidden="true"><img v-for="q in QUIZ" :key="q" :src="q" alt="" loading="lazy" decoding="async" /></div>
        <h3>{{ L("Quizler", "Quizzes") }}</h3>
        <p>{{ L("Oyun, film ve dizi. Üç zorluk var, her doğru cevap puan.", "Games, films and series. Three levels, points for every right answer.") }}</p>
      </NuxtLink>

      <NuxtLink :to="panel('/dashboard/playing')" class="lfe__tile" style="--c: 52 211 153">
        <div class="lfe__art lfe__auto" aria-hidden="true">
          <img :src="steam(1145350)" alt="" loading="lazy" decoding="async" />
          <span class="lfe__line"><i /></span>
          <span class="lfe__done"><img :src="steam(1145350)" alt="" loading="lazy" decoding="async" /><b><v-icon icon="mdi-check-bold" size="17" /></b></span>
        </div>
        <h3>{{ L("Kendi dolan listeler", "Lists that fill themselves") }}</h3>
        <p>{{ L("Oynadığın oyun listene girer, hikâyesini bitirince Bitirdiklerim'e eklenir.", "What you play joins your list, and moves on to Completed when you finish it.") }}</p>
      </NuxtLink>

      <NuxtLink to="/kesfet" class="lfe__tile" style="--c: 45 212 191">
        <div class="lfe__art lfe__radar" aria-hidden="true"><span /><span /><span /><v-icon icon="mdi-compass" size="46" /></div>
        <h3>{{ L("Keşfet", "Discover") }}</h3>
        <p>{{ L("Kim ne oynuyor, hangi başarımı açtı, sıralamada kim önde, gör.", "See who is playing what, which achievements they got and who leads the ranking.") }}</p>
      </NuxtLink>

      <NuxtLink :to="panel('/dashboard/radar')" class="lfe__tile" style="--c: 167 139 250">
        <div class="lfe__art lfe__deal" aria-hidden="true">
          <img :src="steam(1593500)" alt="" loading="lazy" decoding="async" />
          <ul><li><v-icon icon="mdi-steam" size="18" /><span /></li><li class="best"><v-icon :icon="EPIC_GAMES_ICON" size="18" /><span /><v-icon icon="mdi-tag-outline" size="16" /></li><li><v-icon icon="mdi-sony-playstation" size="18" /><span /></li></ul>
        </div>
        <h3>{{ L("Radar ve fiyat alarmı", "Radar and price alerts") }}</h3>
        <p>{{ L("Almayı düşündüğün oyunu ekle. Steam TR'de indirime girince ya da en düşük fiyatını görünce haber veririz.", "Add a game you're eyeing. We tell you when it goes on sale on Steam or hits its lowest price yet.") }}</p>
      </NuxtLink>

      <NuxtLink :to="panel('/dashboard/friends')" class="lfe__tile" style="--c: 251 113 133">
        <div class="lfe__art lfe__chat" aria-hidden="true">
          <span>{{ L("Akşam co-op?", "Co-op tonight?") }}</span><span>{{ L("Geldim bile", "Already there") }} 🎮</span>
        </div>
        <h3>{{ L("Arkadaşlar ve mesajlar", "Friends and messages") }}</h3>
        <p>{{ L("Arkadaş ekle, oyuna girince haberin olsun, panelden yazış.", "Add friends, hear when they start playing and chat in the panel.") }}</p>
      </NuxtLink>

      <NuxtLink to="/top-9" class="lfe__tile" style="--c: 251 146 60">
        <div class="lfe__art lfe__nine" aria-hidden="true"><img v-for="t in TOP9" :key="t" :src="t" alt="" loading="lazy" decoding="async" /></div>
        <h3>Top 9</h3>
        <p>{{ L("En sevdiğin 9 oyunu seç, görselini indir ve paylaş.", "Pick your 9 favourite games, download the image and share it.") }}</p>
      </NuxtLink>
    </div>
  </div>
</template>

<style scoped>
.lfe h2 { margin: 0; font-size: clamp(1.35rem, 3vw, 1.75rem); font-weight: 800; }
.lfe__lead { max-width: 62ch; margin: 0.5rem 0 0; color: var(--land-muted); line-height: 1.6; }
.lfe__grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.9rem; margin-top: 1.4rem; }
.lfe__tile { position: relative; display: flex; flex-direction: column; overflow: hidden; border-radius: 1.25rem; background: color-mix(in srgb, #0d1524 var(--dk), #fff); color: inherit; text-decoration: none; transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.25s ease; }
.lfe__tile--wide { grid-column: span 2; }
.lfe__tile:hover { transform: translateY(-3px); box-shadow: 0 1rem 2rem rgb(0 0 0 / calc(0.35 * var(--sh))); }
.lfe__tile:focus-visible { outline: 3px solid rgb(var(--c)); outline-offset: 3px; }
.lfe__tile h3 { margin: 1rem 1.2rem 0; font-size: 1.08rem; font-weight: 800; }
.lfe__tile p { margin: 0.3rem 1.2rem 1.2rem; color: var(--land-muted); font-size: 0.92rem; line-height: 1.5; }
.lfe__art { position: relative; display: flex; align-items: center; justify-content: center; height: 9.5rem; overflow: hidden; background: rgb(var(--c) / 0.13); }
.lfe__art img { display: block; object-fit: cover; border-radius: 0.6rem; }

.lfe__plats { gap: clamp(0.5rem, 1.6vw, 1.1rem); padding: 0 0.8rem; }
.lfe__plats span { display: grid; place-items: center; width: 4rem; aspect-ratio: 1; border-radius: 1.1rem; color: #fff; transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1) calc(var(--i) * 35ms); }
.lfe__tile:hover .lfe__plats span { transform: translateY(-0.45rem); }

.lfe__medals { gap: 0.35rem; }
.lfe__medals > * { transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
.lfe__tile:hover .lfe__medals > :nth-child(3) { transform: scale(1.14) rotate(-6deg); }

.lfe__fan img { width: 5rem; aspect-ratio: 2 / 3; box-shadow: 0 0.5rem 1rem rgb(0 0 0 / calc(0.4 * var(--sh))); transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1); }
.lfe__fan img:nth-child(1) { transform: translateX(0.9rem) rotate(-9deg); }
.lfe__fan img:nth-child(2) { z-index: 1; }
.lfe__fan img:nth-child(3) { transform: translateX(-0.9rem) rotate(9deg); }
.lfe__tile:hover .lfe__fan img:nth-child(1) { transform: rotate(-13deg); }
.lfe__tile:hover .lfe__fan img:nth-child(3) { transform: rotate(13deg); }

.lfe__auto { gap: 0.7rem; }
.lfe__auto img { width: 4.6rem; aspect-ratio: 2 / 3; }
.lfe__line { width: 4.2rem; height: 0.4rem; border-radius: 1rem; overflow: hidden; background: rgb(var(--c) / 0.22); }
.lfe__line i { display: block; height: 100%; border-radius: inherit; background: rgb(var(--c)); transform-origin: 0 50%; animation: lfe-fill 4s ease-in-out infinite; }
.lfe__done { position: relative; }
.lfe__done b { position: absolute; right: -0.5rem; bottom: -0.4rem; display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 50%; background: rgb(var(--c)); color: #04150e; animation: lfe-check 4s ease-in-out infinite; }

.lfe__radar { color: color-mix(in oklab, rgb(var(--c)) var(--tk), #0b1220); }
.lfe__radar span { position: absolute; width: 5rem; aspect-ratio: 1; border: 1.5px solid rgb(var(--c) / 0.7); border-radius: 50%; animation: lfe-ping 4.5s linear infinite; }
.lfe__radar span:nth-child(2) { animation-delay: -1.5s; }
.lfe__radar span:nth-child(3) { animation-delay: -3s; }

.lfe__deal { gap: 1rem; }
.lfe__deal > img { width: 4.8rem; aspect-ratio: 2 / 3; }
.lfe__deal ul { display: grid; gap: 0.45rem; margin: 0; padding: 0; list-style: none; }
.lfe__deal li { display: flex; align-items: center; gap: 0.5rem; width: 8rem; padding: 0.4rem 0.6rem; border-radius: 0.6rem; background: rgb(var(--shade) / calc(0.3 * var(--sh))); color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); }
.lfe__deal li span { flex: 1; height: 0.45rem; border-radius: 1rem; background: rgb(203 213 225 / 0.35); }
.lfe__deal li.best { background: rgb(var(--c)); color: #160c2e; }
.lfe__deal li.best span { background: color-mix(in srgb, rgb(22 12 46 / 0.55) var(--dk), rgb(255 255 255 / 0.55)); }

.lfe__chat { flex-direction: column; gap: 0.5rem; padding: 0 1.4rem; }
.lfe__chat span { align-self: flex-start; padding: 0.55rem 0.95rem; border-radius: 1.1rem 1.1rem 1.1rem 0.3rem; background: color-mix(in srgb, #1d2a40 var(--dk), #fff); font-size: 0.92rem; font-weight: 600; }
.lfe__chat span:last-child { align-self: flex-end; border-radius: 1.1rem 1.1rem 0.3rem; background: rgb(var(--c)); color: #2a0710; transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
.lfe__tile:hover .lfe__chat span:last-child { transform: translateY(-0.3rem); }

.lfe__nine { display: grid; grid-template-columns: repeat(3, 4.6rem); grid-auto-rows: 2.75rem; gap: 0.35rem; align-content: center; }
.lfe__nine img { width: 100%; height: 100%; border-radius: 0.4rem; object-position: 50% 30%; }

@keyframes lfe-fill { 0% { transform: scaleX(0); } 60%, 92% { transform: scaleX(1); } 100% { transform: scaleX(1); opacity: 0; } }
@keyframes lfe-check { 0%, 55% { transform: scale(0); } 65% { transform: scale(1.2); } 72%, 94% { transform: scale(1); } 100% { transform: scale(0); } }
@keyframes lfe-ping { from { transform: scale(0.7); opacity: 0.9; } to { transform: scale(3); opacity: 0; } }

@media (max-width: 900px) { .lfe__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) {
  .lfe__grid { grid-template-columns: minmax(0, 1fr); }
  .lfe__tile--wide { grid-column: auto; }
  .lfe__art { height: 8.5rem; }
  .lfe__plats { flex-wrap: wrap; align-content: center; gap: 0.6rem 0.9rem; padding: 0 3rem; }
  .lfe__plats span { width: 3.2rem; }
}
@media (prefers-reduced-motion: reduce) {
  .lfe__art * { animation: none !important; transition: none !important; }
  .lfe__radar span:nth-child(2) { transform: scale(1.5); }
  .lfe__radar span:nth-child(3) { transform: scale(2.1); }
}
</style>
