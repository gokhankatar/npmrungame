<script setup lang="ts">
/** Sayfa yüklenirken gelecek içerikle aynı yerleşimde iskelet kartlar. */
defineProps<{ variant: "fit" | "quiz" | "quiz-cats" }>();
const { locale } = useAppLocale();
</script>

<template>
  <div class="sk" role="status" :aria-label="locale === 'en' ? 'Loading' : 'Yükleniyor'">
    <template v-if="variant === 'fit'">
      <div class="sk__count"><i style="width: 2.4rem; height: 2.6rem" /><i style="width: 9rem; height: 1.1rem" /></div>
      <div class="sk__box sk__modes"><i /><i /></div>
      <div class="sk__box sk__pick">
        <i class="sk__art" />
        <div class="sk__lines"><i style="width: 55%; height: 1.6rem" /><i style="width: 92%" /><i style="width: 78%" /></div>
        <i class="sk__pill" />
      </div>
      <div class="sk__box sk__intro">
        <i class="sk__ring" />
        <div class="sk__lines">
          <i style="width: 60%; height: 1.5rem; margin-bottom: 0.8rem" />
          <template v-for="n in 4" :key="n"><i style="width: 45%; height: 1.1rem" /><i :style="{ width: `${92 - n * 6}%`, marginBottom: '0.7rem' }" /></template>
        </div>
      </div>
    </template>
    <template v-else>
      <div class="sk__goals"><div v-for="n in 3" :key="n" class="sk__box"><i class="sk__dot" /><div class="sk__lines"><i style="width: 70%" /><i style="width: 90%; height: 0.6rem" /></div></div></div>
      <div class="sk__box sk__modes sk__modes--3"><i /><i /><i /></div>
      <ul v-if="variant === 'quiz'" class="sk__posters">
        <li v-for="n in 10" :key="n" class="sk__box"><i /><div class="sk__lines"><i style="width: 80%; height: 1.1rem" /><i style="width: 55%" /></div></li>
      </ul>
      <ul v-else class="sk__cats">
        <li v-for="n in 9" :key="n" class="sk__box">
          <div class="sk__fan"><i /><i /><i /></div>
          <div class="sk__count"><i class="sk__dot" /><div class="sk__lines"><i style="width: 60%; height: 1.1rem" /><i style="width: 40%" /></div></div>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.sk { display: grid; gap: 1.25rem; width: 100%; }
.sk ul { margin: 0; padding: 0; list-style: none; }
/* Tek ışık tüm parçalardan aynı anda geçer */
.sk i { display: block; height: 0.9rem; border-radius: 0.5rem; background: linear-gradient(100deg, rgb(148 163 184 / 0.14) 35%, rgb(148 163 184 / 0.32) 50%, rgb(148 163 184 / 0.14) 65%) fixed; background-size: 200vw 100%; animation: sk-move 1.6s linear infinite; }
@keyframes sk-move { from { background-position-x: 200vw; } to { background-position-x: 0; } }
.sk__box { border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.2)); border-radius: 1.25rem; background: var(--panel-card); }
.sk__lines { display: grid; flex: 1; gap: 0.55rem; min-width: 0; }
.sk__count { display: flex; align-items: center; gap: 0.9rem; }
.sk__modes { display: grid; grid-template-columns: 1fr 1fr; gap: 0.4rem; padding: 0.4rem; }
.sk__modes--3 { grid-template-columns: repeat(3, 1fr); }
.sk__modes i { height: 4.2rem; border-radius: 0.95rem; }
.sk__modes--3 i { height: 2.9rem; }
.sk__pick { display: grid; grid-template-columns: 8.25rem minmax(0, 1fr) 12rem; align-items: center; gap: 1.4rem; padding: 1.1rem; }
.sk__art { height: 8.25rem !important; border-radius: 1rem !important; }
.sk__pill { height: 3.9rem !important; border-radius: 99px !important; }
.sk__intro { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); align-items: center; gap: 2rem; padding: 2rem; }
.sk__ring { justify-self: center; width: 14rem; height: 14rem !important; border-radius: 50% !important; }
.sk__dot { flex: none; width: 2.75rem; height: 2.75rem !important; border-radius: 0.8rem !important; }
.sk__goals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.9rem; }
.sk__goals > div { display: flex; align-items: center; gap: 0.9rem; padding: 1rem; }
.sk__posters { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 1rem; }
.sk__posters li { overflow: hidden; }
.sk__posters li > i { height: auto; aspect-ratio: 2 / 3; border-radius: 0; }
.sk__posters .sk__lines { padding: 0.9rem; }
.sk__cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr)); gap: 1rem; }
.sk__cats li { overflow: hidden; }
.sk__fan { display: flex; justify-content: center; gap: 0.6rem; height: 9.5rem; padding-top: 1.1rem; overflow: hidden; }
.sk__fan i { width: 6.2rem; height: 11rem; }
.sk__cats .sk__count { padding: 1rem; border-top: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.2)); }
@media (max-width: 760px) {
  .sk__pick { grid-template-columns: 5.5rem minmax(0, 1fr); }
  .sk__art { height: 5.5rem !important; }
  .sk__pill { grid-column: 1 / -1; }
  .sk__intro { grid-template-columns: minmax(0, 1fr); padding: 1.25rem; }
  .sk__goals { grid-template-columns: minmax(0, 1fr); }
  .sk__posters, .sk__cats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.7rem; }
  .sk__fan i { width: 4rem; }
  .sk__fan i:last-child { display: none; }
}
@media (prefers-reduced-motion: reduce) { .sk i { animation: none; } }
</style>
