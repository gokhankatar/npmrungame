<script setup lang="ts">
/** "Ne oynasam" boş ekranı: analizin neye baktığı ve sonunda ne çıkardığı */
import PlayFitOrbit from "~/components/play-fit/PlayFitOrbit.vue";
import { TRAIT_COUNT } from "~/utils/play-fit/playFitText";

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (tr: string, e: string) => (en.value ? e : tr);

const steps = computed(() => [
  {
    icon: "mdi-bookshelf",
    title: L("Tüm kütüphaneni okur", "Reads your whole library"),
    text: L("Bağladığın platformlardaki oyunların, oynama sürelerin ve başarımların tek listede birleşir.", "Games, playtime and achievements from every platform you've linked come together in one list."),
  },
  {
    icon: "mdi-heart-pulse",
    title: L("Neyi gerçekten sevdiğini bulur", "Finds what you actually enjoy"),
    text: L("Bitirdiğin ve başarımını topladığın oyunlar puan kazanır, başında bıraktıkların kaybeder.", "Games you finished and collected achievements in gain weight; ones you dropped early lose it."),
  },
  {
    icon: "mdi-dna",
    title: L(`${TRAIT_COUNT} özelliğe göre karşılaştırır`, `Compares across ${TRAIT_COUNT} traits`),
    text: L("Tür, tema, kamera, zorluk, hikâye, co-op… Oyunları sevdiklerinle tek tek eşleştirir.", "Genre, theme, camera, difficulty, story, co-op… Every game is matched against the ones you love."),
  },
  {
    icon: "mdi-clock-check-outline",
    title: L("Temponu hesaba katar", "Factors in your pace"),
    text: L("Ortalama bitirme süresini senin oynayışına uyarlar, finali görme ihtimalini çıkarır.", "Average completion times are adjusted to how you play, with your odds of seeing the ending."),
  },
]);
</script>

<template>
  <section class="pfi" aria-labelledby="pfi-title">
    <PlayFitOrbit />

    <div class="pfi__body">
      <h2 id="pfi-title">{{ L("Gerisini algoritmamız yapsın", "Let our algorithm do the rest") }}</h2>
      <ol>
        <li v-for="s in steps" :key="s.title">
          <v-icon :icon="s.icon" size="22" />
          <div><h3>{{ s.title }}</h3><p>{{ s.text }}</p></div>
        </li>
      </ol>
      <p class="pfi__out">
        {{
          L(
            "Sonunda keyif puanını, kaç saatte bitireceğini, oyunun sana nasıl akacağını ve gamepad mi klavye mi oynaman gerektiğini görürsün.",
            "You'll get an enjoyment score, how many hours it'll take you, how it will flow and whether to grab a gamepad."
          )
        }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.pfi { display: grid; grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr); align-items: center; gap: 2.5rem; padding: 2rem 2.2rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.2)); border-radius: 1.4rem; background: var(--panel-card); }
.pfi h2, .pfi h3, .pfi p, .pfi ol, .pfi ul { margin: 0; padding: 0; }
.pfi ol, .pfi ul { list-style: none; }
.pfi h2 { font-size: 1.4rem; font-weight: 800; line-height: 1.3; text-wrap: balance; }
.pfi__body ol { display: grid; gap: 1.05rem; margin-top: 1.25rem; }
.pfi__body li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.9rem; }
.pfi__body li > .v-icon { margin-top: 0.1rem; color: color-mix(in oklab, #10b981 var(--gk), var(--gt)); }
.pfi h3 { font-size: 1rem; font-weight: 800; }
.pfi__body li p { margin-top: 0.15rem; color: var(--panel-muted, #94a3b8); font-size: 0.9rem; line-height: 1.5; }
.pfi .pfi__out { margin-top: 1.35rem; padding-top: 1.1rem; border-top: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.2)); font-size: 0.94rem; font-weight: 600; line-height: 1.55; }

@media (max-width: 860px) {
  .pfi { grid-template-columns: minmax(0, 1fr); gap: 1.75rem; padding: 2rem 1.2rem 1.4rem; }
  .pfi h2 { font-size: 1.2rem; }
}
</style>
