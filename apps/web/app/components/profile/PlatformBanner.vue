<script setup lang="ts">
/** Profildeki tam genişlik platform özeti: renkli banner, sayılar ve "Detaylı gör" ile yerinde açılan alan (slot). */
defineProps<{
  platform: string;
  icon: string;
  label: string;
  note?: string | null;
  stats: { v: string; l: string }[];
  image?: string | null;
  loading?: boolean;
  message?: string;
  retry?: boolean;
  /** Açılacak detay var mı */
  expandable?: boolean;
  open?: boolean;
}>();
const emit = defineEmits<{ toggle: []; retry: [] }>();
const id = useId();
</script>

<template>
  <section class="plb" :class="{ 'plb--open': open && expandable }" :data-p="platform" :aria-label="tt(`{0} özeti`, [label])" :aria-busy="loading">
    <div class="plb__top k-dark">
      <img v-if="image" class="plb__art" :src="image" alt="" loading="lazy" referrerpolicy="no-referrer" />
      <span class="plb__logo" aria-hidden="true"><v-icon :icon="icon" size="28" /></span>
      <div class="plb__who">
        <h3>{{ label }}</h3>
        <small v-if="note">{{ note }}</small>
      </div>
      <p v-if="loading" class="plb__sk" aria-hidden="true"><i v-for="n in 3" :key="n" /></p>
      <p v-else-if="message" class="plb__msg">{{ message }} <button v-if="retry" type="button" @click="emit('retry')">{{ tt("Tekrar dene") }}</button></p>
      <ul v-else class="plb__stats">
        <li v-for="s in stats" :key="s.l"><strong>{{ s.v }}</strong><span>{{ s.l }}</span></li>
      </ul>
      <button v-if="expandable && !loading" type="button" class="plb__btn" :aria-expanded="!!open" :aria-controls="id" @click="emit('toggle')">
        {{ open ? tt("Kapat") : tt("Detaylı gör") }}<v-icon icon="mdi-chevron-down" size="20" />
      </button>
    </div>
    <div v-if="expandable" :id="id" class="plb__more" :inert="!open">
      <div><div class="plb__in"><slot v-if="open" /></div></div>
    </div>
  </section>
</template>

<style scoped>
.plb { --c: #66c0f4; --d: #123a56; overflow: hidden; border: 1px solid color-mix(in srgb, var(--c) 32%, transparent); border-radius: 1.1rem; background: color-mix(in srgb, #090e17 var(--dk), #fff); color: color-mix(in oklab, #eef3fa var(--tn), #0f172a); transition: border-color 0.2s ease; }
.plb[data-p="psn"] { --c: #5aa9ff; --d: #0a2f73; }
.plb[data-p="xbox"] { --c: #6fd15f; --d: #11501a; }
.plb[data-p="epic"] { --c: color-mix(in oklab, #dbe1ea var(--dk), #a3aebd); --d: #353b46; }
.plb[data-p="nintendo"] { --c: #ff7b7b; --d: #7d0a14; }
.plb[data-p="youtube"] { --c: #ff8080; --d: #7a1010; }
.plb:hover, .plb--open { border-color: color-mix(in srgb, var(--c) 70%, transparent); }
.plb__top { position: relative; display: flex; align-items: center; gap: 1rem; min-height: 7.25rem; padding: 1rem 1.25rem 1rem var(--plb-pad, 1.25rem); overflow: hidden; isolation: isolate; background: linear-gradient(100deg, var(--d), color-mix(in srgb, #090e17 var(--dk), #fff) 78%); }
.plb__art { position: absolute; inset: 0 0 0 auto; z-index: -1; width: 62%; height: 100%; object-fit: cover; object-position: 50% 30%; opacity: 0.5; -webkit-mask-image: linear-gradient(90deg, transparent, #000 75%); mask-image: linear-gradient(90deg, transparent, #000 75%); }
.plb__logo { display: grid; flex: none; place-items: center; width: 3.25rem; height: 3.25rem; border-radius: 0.9rem; background: rgb(var(--ink) / 0.12); color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.plb__who { flex: none; width: 8.5rem; min-width: 0; }
.plb h3 { margin: 0; font-size: 1.1rem; font-weight: 800; line-height: 1.25; }
.plb small { display: block; overflow: hidden; color: color-mix(in oklab, #d0d9e6 var(--tn), #0f172a); font-size: 0.78rem; text-overflow: ellipsis; white-space: nowrap; }
.plb__stats { display: flex; flex: 1; flex-wrap: wrap; gap: 0.5rem 1.5rem; min-width: 0; margin: 0; padding: 0; list-style: none; }
.plb__stats li { display: grid; text-shadow: 0 1px 8px rgb(0 0 0 / calc(0.7 * var(--sh))); }
.plb__stats strong { font-size: 1.4rem; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.2; }
.plb__stats span { color: color-mix(in oklab, #d0d9e6 var(--tn), #0f172a); font-size: 0.78rem; font-weight: 600; }
.plb__msg { flex: 1; margin: 0; color: color-mix(in oklab, #d0d9e6 var(--tn), #0f172a); font-size: 0.86rem; }
.plb__msg button { color: var(--c); font-weight: 700; text-decoration: underline; }
.plb__sk { display: flex; flex: 1; gap: 1.5rem; margin: 0; }
.plb__sk i { width: 3.6rem; height: 2.4rem; border-radius: 0.5rem; background: rgb(var(--ink) / 0.16); animation: plb-sk 1s ease-in-out infinite alternate; }
@keyframes plb-sk { to { opacity: 0.4; } }
.plb__btn { display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 0.25rem; min-height: 2.6rem; margin-left: auto; padding: 0 0.8rem 0 1.1rem; border-radius: 99px; background: var(--c); color: #071019; font-size: 0.86rem; font-weight: 800; box-shadow: 0 4px 16px rgb(0 0 0 / calc(0.4 * var(--sh))); transition: filter 0.15s ease; }
.plb__btn:hover { filter: brightness(1.12); }
.plb__btn .v-icon { transition: transform 0.25s ease; }
.plb__btn[aria-expanded="true"] .v-icon { transform: rotate(180deg); }
.plb button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.plb__more { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.3s ease; }
.plb--open .plb__more { grid-template-rows: 1fr; }
.plb__more > div { min-height: 0; overflow: hidden; }
.plb__in { padding: 1rem 1.25rem 1.25rem; }
@media (max-width: 680px) {
  .plb__top { flex-wrap: wrap; gap: 0.75rem 0.9rem; padding: 1rem 1rem 1rem var(--plb-pad, 1rem); }
  .plb__logo { width: 2.75rem; height: 2.75rem; }
  .plb__who { flex: 1; width: auto; }
  .plb__stats, .plb__sk, .plb__msg { flex: 1 0 100%; }
  .plb__stats { gap: 0.5rem 1.35rem; }
  .plb__stats strong { font-size: 1.25rem; }
  .plb__btn { width: 100%; }
  .plb__art { width: 100%; height: 70%; -webkit-mask-image: linear-gradient(200deg, #000, transparent 75%); mask-image: linear-gradient(200deg, #000, transparent 75%); }
  .plb__in { padding: 0.9rem 1rem 1rem; }
}
@media (prefers-reduced-motion: reduce) { .plb__more, .plb__btn .v-icon { transition: none; } .plb__sk i { animation: none; } }
</style>
