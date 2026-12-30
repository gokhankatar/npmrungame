<script setup lang="ts">
/** Konu türü kartları: arka planda oyun görseli, üstünde konu sayısı. Seçili karta yeniden basınca süzgeç kalkar */
import { FORUM_KIND_META } from "~/composables/forum/useForum";
import { FORUM_KINDS, forumKindPath, type ForumKind } from "~/utils/forum/forum";

defineProps<{ kind: ForumKind | null; counts: Partial<Record<ForumKind, number>> | null; failed?: boolean; }>();
</script>

<template>
  <nav class="fk" :aria-label="tt('Konu türleri')">
    <NuxtLink v-for="k in FORUM_KINDS" :key="k" :to="kind === k ? '/forum' : forumKindPath(k)" class="fk__card" :class="{ on: kind === k, off: kind && kind !== k }" :style="{ '--tone': FORUM_KIND_META[k].tone }" :aria-current="kind === k ? 'true' : undefined">
      <img :src="FORUM_KIND_META[k].art.replace('{s}', 't_720p')" alt="" width="640" height="360" />
      <span class="fk__ic"><v-icon :icon="FORUM_KIND_META[k].icon" size="22" /></span>
      <v-icon v-if="kind === k" icon="mdi-close" size="20" class="fk__x" :aria-label="tt('Seçimi kaldır')" />
      <strong>{{ tt(FORUM_KIND_META[k].label) }}</strong>
      <small v-if="counts">{{ counts[k] ? tt("{0} konu", [counts[k]!.toLocaleString(dateLocale())]) : tt("Henüz konu yok") }}</small>
      <i v-else-if="!failed" class="fk__skel" aria-hidden="true" />
    </NuxtLink>
  </nav>
</template>

<style scoped>
.fk { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.85rem; margin-top: 1.25rem; }
/* Kartın zemini görsel inene kadar iskelet; yazılar her temada koyu görselin üstünde beyaz */
.fk__card { position: relative; display: flex; flex-direction: column; justify-content: flex-end; gap: 0.15rem; min-height: 10.5rem; padding: 1rem; overflow: hidden; isolation: isolate; border-radius: 1.25rem; background: linear-gradient(100deg, #151d2e 35%, #26324a 50%, #151d2e 65%) 0 0 / 250% 100%; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12), 0 16px 28px -24px rgb(0 0 0 / 0.7); color: #fff; text-decoration: none; animation: fk-skel 1.5s linear infinite; transition: transform 0.22s, box-shadow 0.22s, opacity 0.22s; }
.fk__card img { position: absolute; z-index: -2; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: transform 0.6s ease; }
.fk__card::before { content: ""; position: absolute; z-index: -1; inset: 0; background: linear-gradient(180deg, rgb(6 10 18 / 0.12) 15%, rgb(6 10 18 / 0.9) 82%), linear-gradient(0deg, color-mix(in srgb, var(--tone) 34%, transparent), transparent 55%); }
.fk__card::after { content: ""; position: absolute; inset: 0; border: 2px solid transparent; border-radius: inherit; pointer-events: none; transition: border-color 0.2s; }
.fk__card:hover { transform: translateY(-4px); box-shadow: 0 26px 46px -26px color-mix(in srgb, var(--tone) 70%, #000); }
.fk__card:hover img { transform: scale(1.06); }
.fk__card:hover::after, .fk__card:focus-visible::after, .fk__card.on::after { border-color: var(--tone); }
.fk__card:focus-visible { outline: 0; }
.fk__card.off { opacity: 0.62; }
.fk__card.off:hover { opacity: 1; }
.fk__ic { position: absolute; top: 0.85rem; left: 0.9rem; display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: 0.85rem; background: rgb(6 10 18 / 0.72); color: var(--tone); }
.fk__x { position: absolute; top: 1rem; right: 1rem; }
.fk__card strong { font-size: 1.05rem; font-weight: 850; line-height: 1.25; }
.fk__card small { font-size: 0.86rem; font-weight: 650; opacity: 0.88; }
.fk__skel { width: 4.5rem; height: 0.8rem; margin-top: 0.3rem; border-radius: 99px; background: rgb(255 255 255 / 0.28); animation: fk-pulse 1s ease-in-out infinite alternate; }
@keyframes fk-skel { from { background-position: 100% 0; } to { background-position: -50% 0; } }
@keyframes fk-pulse { to { opacity: 0.4; } }
@media (max-width: 900px) { .fk { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 640px) { .fk { gap: 0.6rem; } .fk__card { min-height: 8.2rem; padding: 0.8rem; } .fk__card strong { font-size: 0.94rem; } .fk__ic { top: 0.65rem; left: 0.7rem; width: 2.2rem; height: 2.2rem; } }
@media (prefers-reduced-motion: reduce) { .fk__card, .fk__skel { animation: none; transition: none; } .fk__card:hover, .fk__card:hover img { transform: none; } }
</style>
