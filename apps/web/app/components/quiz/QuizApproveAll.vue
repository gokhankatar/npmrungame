<script setup lang="ts">
/** Quiz yönetimi: onay bekleyen her şeyi tek düğmeyle, sırayla yayına alır ve ilerlemeyi gösterir. */
import { type ApproveItem, useQuizApproveAll } from "~/composables/quiz/useQuizApproveAll";

const props = defineProps<{ items: ApproveItem[] }>();
const { state, leftSec, start, stop, clear } = useQuizApproveAll();
const asking = ref(false);
const count = computed(() => props.items.reduce((n, g) => n + g.pending, 0));
const finished = computed(() => state.done.length + state.failed.length);
const pct = computed(() => (state.total ? (finished.value / state.total) * 100 : 0));
const leftText = computed(() => {
  const s = leftSec.value;
  if (s === null) return "süre hesaplanıyor";
  return s >= 60 ? `yaklaşık ${Math.ceil(s / 60)} dakika kaldı` : `yaklaşık ${s} saniye kaldı`;
});
function go() {
  asking.value = false;
  void start(props.items.map(({ appId, name, pending }) => ({ appId, name, pending })));
}
</script>

<template>
  <section v-if="state.total" class="aa aa--run" aria-live="polite">
    <div class="aa__top">
      <span class="aa__ico" :class="{ on: state.running }"><v-icon :icon="state.running ? 'mdi-rocket-launch' : state.failed.length ? 'mdi-alert-circle-outline' : 'mdi-check-decagram'" size="26" /></span>
      <div class="aa__text">
        <strong>{{ state.total }} quizden {{ state.done.length }} tanesi yayında</strong>
        <small v-if="state.running">{{ state.stopping ? "Bu quiz bitince duracak" : leftText }}</small>
        <small v-else>{{ state.questions }} soru onaylandı{{ state.failed.length ? `, ${state.failed.length} quiz onaylanamadı` : "" }}</small>
      </div>
      <button v-if="state.running" type="button" class="aa__btn" :disabled="state.stopping" @click="stop">Durdur</button>
      <template v-else>
        <button v-if="state.failed.length" type="button" class="aa__btn aa__btn--main" @click="start([...state.failed])">Kalanları dene</button>
        <button type="button" class="aa__btn" @click="clear">Kapat</button>
      </template>
    </div>
    <div class="aa__track" role="progressbar" aria-label="Onaylanan quizler" aria-valuemin="0" :aria-valuemax="state.total" :aria-valuenow="finished"><i :class="{ on: state.running }" :style="{ width: `${Math.max(2, pct)}%` }" /></div>
    <p v-if="state.current" class="aa__now"><v-progress-circular indeterminate size="16" width="2" /> <b>{{ state.current.name }}</b> yayınlanıyor, {{ state.current.pending }} soru</p>
    <TransitionGroup tag="ul" name="aa" class="aa__log">
      <li v-for="d in state.done.slice(0, 4)" :key="d.appId"><v-icon icon="mdi-check-circle" size="18" /> {{ d.name }} yayınlandı <span>{{ d.pending }} soru</span></li>
      <li v-for="f in state.failed.slice(-3)" :key="`f${f.appId}`" class="bad"><v-icon icon="mdi-close-circle" size="18" /> {{ f.name }} onaylanamadı</li>
    </TransitionGroup>
  </section>

  <section v-else-if="items.length" class="aa">
    <div class="aa__top">
      <span class="aa__ico"><v-icon icon="mdi-check-all" size="26" /></span>
      <div class="aa__text">
        <strong>{{ asking ? "Hepsi yayına alınsın mı?" : `${items.length} quiz onayını bekliyor` }}</strong>
        <small>{{ asking ? `${count} soru tek tek okunmadan oyunculara açılır. Sonradan istediğin soruyu reddedebilirsin.` : `Oyun, film ve dizi toplam ${count} soru` }}</small>
      </div>
      <template v-if="asking">
        <button type="button" class="aa__btn aa__btn--main" @click="go">Evet, yayınla</button>
        <button type="button" class="aa__btn" @click="asking = false">Vazgeç</button>
      </template>
      <button v-else type="button" class="aa__btn aa__btn--main" @click="asking = true">Tümünü onayla</button>
    </div>
  </section>
</template>

<style scoped>
.aa { display: grid; gap: 0.9rem; margin-bottom: 1.25rem; padding: 1.1rem 1.25rem; border: 1px solid color-mix(in srgb, rgb(16 185 129 / 0.4) var(--gk), rgb(37 99 235 / 0.4)); border-radius: 1.2rem; background: radial-gradient(30rem 12rem at 0% 0%, color-mix(in srgb, rgb(16 185 129 / 0.14) var(--gk), rgb(37 99 235 / 0.14)), transparent 70%), var(--panel-card); }
.aa__top { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem 1rem; }
.aa__ico { display: grid; flex: none; place-items: center; width: 3rem; height: 3rem; border-radius: 0.9rem; background: color-mix(in srgb, #10b981 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); }
.aa__ico.on .v-icon { animation: aa-fly 1.4s ease-in-out infinite; }
.aa__text { display: grid; flex: 1 1 14rem; line-height: 1.4; }
.aa__text strong { font-size: 1.08rem; font-weight: 800; }
.aa__text small { color: var(--panel-muted, #94a3b8); font-size: 0.88rem; }
.aa__btn { min-height: 2.6rem; padding: 0 1.2rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.35)); border-radius: 99px; font-weight: 700; }
.aa__btn:hover { background: rgb(148 163 184 / 0.14); }
.aa__btn--main { border-color: transparent; background: color-mix(in srgb, #10b981 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); }
.aa__btn--main:hover { background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); }
.aa__btn:disabled { opacity: 0.5; }
.aa__btn:focus-visible { outline: 2px solid color-mix(in srgb, #10b981 var(--gk), var(--gb)); outline-offset: 2px; }
.aa__track { height: 0.8rem; overflow: hidden; border-radius: 99px; background: rgb(148 163 184 / 0.2); }
.aa__track i { position: relative; display: block; height: 100%; overflow: hidden; border-radius: 99px; background: color-mix(in srgb, #10b981 var(--gk), var(--gb)); transition: width 0.6s cubic-bezier(0.16, 1, 0.3, 1); }
.aa__track i.on::after { content: ""; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, rgb(255 255 255 / 0.5) 50%, transparent 70%); animation: aa-shine 1.6s linear infinite; }
.aa__now { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin: 0; }
.aa__log { display: grid; gap: 0.35rem; margin: 0; padding: 0; list-style: none; font-size: 0.92rem; }
.aa__log li .v-icon { color: color-mix(in oklab, #10b981 var(--gk), var(--gt)); }
.aa__log li.bad .v-icon { color: color-mix(in oklab, #f43f5e var(--ck), #ab243d); }
.aa__log span { color: var(--panel-muted, #94a3b8); }
.aa-enter-active { transition: opacity 0.3s ease, transform 0.3s ease; }
.aa-enter-from { opacity: 0; transform: translateY(-0.5rem); }
@keyframes aa-shine { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
@keyframes aa-fly { 50% { transform: translate(3px, -3px); } }
@media (prefers-reduced-motion: reduce) { .aa__ico.on .v-icon, .aa__track i.on::after { animation: none; } }
</style>
