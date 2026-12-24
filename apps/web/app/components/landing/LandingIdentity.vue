<script setup lang="ts">
/** Anasayfa: Oyuncu Kimliği tanıtımı (yalnızca üyeler: kayıt ol → bağlı tüm platformlardan kart). */
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

const props = defineProps<{ loggedIn?: boolean }>();
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);
const to = computed(() => (props.loggedIn ? "/dashboard/oyuncu-kimligi" : "/auth/register"));
const PLATS = [
  { icon: "mdi-steam", name: "Steam" },
  { icon: "mdi-sony-playstation", name: "PlayStation" },
  { icon: "mdi-microsoft-xbox", name: "Xbox" },
  { icon: EPIC_GAMES_ICON, name: "Epic Games" },
  { icon: "mdi-nintendo-switch", name: "Nintendo" },
];
</script>

<template>
  <div class="li">
    <div class="li__copy">
      <p class="li__eyebrow"><v-icon icon="mdi-creation" size="16" />{{ L("Yeni · Oyuncu Kimliği", "New · Gamer Identity") }}</p>
      <h2 id="land-identity">{{ L("Hayatının kaç günü oyunda geçti?", "How many days of your life went to games?") }}</h2>
      <p>
        {{
          L(
            "Steam, PlayStation, Xbox, Epic ve Nintendo: hepsi tek kartta. Oyuna verdiğin günler, kütüphanenin TL değeri, hiç açmadığın oyunlar, Türkçe oyunların, birikmiş oyunlarını hangi yıl bitireceğin ve oyuncu tipin. Story boyutunda indir, paylaş.",
            "Steam, PlayStation, Xbox, Epic and Nintendo, all on one card. Days spent gaming, your library's value, games you never opened, Turkish games, the year you'll clear your backlog and your player type. Download it story-sized and share."
          )
        }}
      </p>
      <div class="li__plats" :aria-label="L('Desteklenen platformlar', 'Supported platforms')">
        <span v-for="p in PLATS" :key="p.name" :title="p.name"><v-icon :icon="p.icon" size="18" /></span>
      </div>
      <div class="li__acts">
        <NuxtLink :to="to" class="li__go"><v-icon :icon="loggedIn ? 'mdi-sparkles' : 'mdi-account-plus-outline'" size="17" />{{ loggedIn ? L("Kartımı çıkar", "Make my card") : L("Ücretsiz kayıt ol, kartını çıkar", "Sign up free and make your card") }}</NuxtLink>
        <NuxtLink v-if="!loggedIn" to="/auth/login" class="li__login">{{ L("Zaten üyeyim", "I have an account") }}</NuxtLink>
      </div>
      <ul class="li__chips">
        <li><v-icon icon="mdi-bookshelf" size="14" />{{ L("Raf Koleksiyoncusu", "Shelf Collector") }}</li>
        <li><v-icon icon="mdi-run-fast" size="14" />{{ L("Maratoncu", "Marathoner") }}</li>
        <li><v-icon icon="mdi-compass-rose" size="14" />{{ L("Yarım Bırakan Kâşif", "Restless Explorer") }}</li>
        <li><v-icon icon="mdi-heart-pulse" size="14" />{{ L("Tek Oyun Sadakatçisi", "One-Game Loyalist") }}</li>
      </ul>
    </div>

    <NuxtLink :to="to" class="li__visual" :aria-label="L('Oyuncu Kimliği sayfasına git', 'Open Gamer Identity')">
      <div class="li__card" aria-hidden="true">
        <span class="li__label">{{ L("OYUNCU KİMLİĞİ", "GAMER IDENTITY") }}</span>
        <span class="li__ico"><v-icon icon="mdi-bookshelf" size="22" /></span>
        <b class="li__arch">{{ L("Raf Koleksiyoncusu", "Shelf Collector") }}</b>
        <span class="li__big">142,3 <small>{{ L("gün", "days") }}</small></span>
        <span class="li__grid">
          <span><b>48.920 TL</b><small>{{ L("kütüphane", "library") }}</small></span>
          <span><b>{{ L("37 oyun", "37 games") }}</b><small>{{ L("hiç açılmamış", "never opened") }}</small></span>
        </span>
        <span class="li__finish">{{ L("Bu tempoyla birikmiş oyunlarını 2034'te bitirirsin.", "At this pace you'll clear your backlog in 2034.") }}</span>
      </div>
      <span class="li__sample">{{ L("Örnek kart", "Sample card") }}</span>
    </NuxtLink>
  </div>
</template>

<style scoped>
.li { position: relative; display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); align-items: center; gap: 2.5rem; padding: 2rem 2.2rem; border-radius: 28px; overflow: hidden; background: radial-gradient(120% 140% at 100% 0%, rgb(251 191 36 / 0.14), transparent 55%), radial-gradient(100% 120% at 0% 100%, rgb(105 240 174 / 0.12), transparent 60%), rgb(15 20 32 / 0.6); border: 1px solid rgb(255 255 255 / 0.09); }
.li__eyebrow { display: inline-flex; align-items: center; gap: 0.35rem; margin: 0 0 0.5rem; color: #fbbf24; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
.li h2 { margin: 0 0 0.6rem; font-size: clamp(1.6rem, 3vw, 2.4rem); font-weight: 900; line-height: 1.1; }
.li__copy > p { margin: 0 0 1.2rem; opacity: 0.8; line-height: 1.6; }
.li__plats { display: flex; flex-wrap: wrap; gap: 0.45rem; margin: 0 0 1.1rem; }
.li__plats span { display: grid; place-items: center; width: 2.4rem; height: 2.4rem; border-radius: 0.8rem; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.12); }
.li__acts { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; }
.li__go { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.8rem 1.15rem; border-radius: 0.85rem; font-size: 0.92rem; font-weight: 850; color: #1a1206; text-decoration: none; background: linear-gradient(135deg, #fbbf24, #f59e0b); box-shadow: 0 16px 40px -16px rgb(251 191 36 / 0.7); transition: transform 0.2s; }
.li__go:hover { transform: translateY(-1px); }
.li__login { font-size: 0.88rem; font-weight: 750; color: inherit; opacity: 0.8; }
.li__chips { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 1rem 0 0; padding: 0; list-style: none; }
.li__chips li { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.25rem 0.65rem; border-radius: 999px; font-size: 0.74rem; font-weight: 750; opacity: 0.85; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.1); }

.li__visual { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.3rem; min-height: 20rem; color: inherit; text-decoration: none; }
.li__card { display: grid; gap: 0.55rem; width: 15rem; padding: 1.1rem 1.1rem 1.2rem; border-radius: 22px; color: #f1f5f9; background: linear-gradient(170deg, #1c1a14 0%, #0b0f19 55%); border: 1px solid rgb(251 191 36 / 0.35); box-shadow: 0 30px 70px -25px rgb(251 191 36 / 0.55); transform: rotate(-5deg); transition: transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1); animation: li-float 5s ease-in-out infinite; }
.li__visual:hover .li__card { transform: rotate(0) scale(1.03); }
@keyframes li-float { 50% { translate: 0 -8px; } }
.li__label { justify-self: start; padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.58rem; font-weight: 900; letter-spacing: 0.14em; color: #fbbf24; border: 1px solid rgb(251 191 36 / 0.45); }
.li__ico { display: grid; place-items: center; width: 2.3rem; height: 2.3rem; margin-top: 0.3rem; border-radius: 0.8rem; color: #0b0f19; background: #fbbf24; }
.li__arch { font-size: 1.3rem; font-weight: 900; line-height: 1.1; color: #fbbf24; }
.li__big { font-size: 2.4rem; font-weight: 900; line-height: 1; letter-spacing: -0.03em; }
.li__big small { font-size: 1rem; color: #fbbf24; }
.li__grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.4rem; }
.li__grid > span { display: grid; padding: 0.45rem 0.55rem; border-radius: 0.7rem; background: rgb(255 255 255 / 0.06); }
.li__grid b { font-size: 0.85rem; }
.li__grid small { font-size: 0.6rem; opacity: 0.7; }
.li__finish { padding: 0.5rem 0.6rem; border-radius: 0.7rem; font-size: 0.68rem; font-weight: 750; line-height: 1.4; background: rgb(251 191 36 / 0.12); border: 1px solid rgb(251 191 36 / 0.3); }
.li__sample { font-size: 0.7rem; font-weight: 700; opacity: 0.5; }

:global(html.light) .li { background: radial-gradient(120% 140% at 100% 0%, rgb(251 191 36 / 0.18), transparent 55%), #fff; border-color: rgb(15 23 42 / 0.1); }
:global(html.light) .li__plats span, :global(html.light) .li__chips li { background: rgb(15 23 42 / 0.04); border-color: rgb(15 23 42 / 0.12); }

@media (max-width: 860px) {
  .li { grid-template-columns: minmax(0, 1fr); gap: 1.5rem; padding: 1.5rem 1.2rem; }
  .li__visual { min-height: 18rem; }
}
@media (max-width: 480px) {
  .li__go { width: 100%; justify-content: center; }
  .li__acts { justify-content: center; }
}
@media (prefers-reduced-motion: reduce) { .li__card { animation: none; } }
</style>
