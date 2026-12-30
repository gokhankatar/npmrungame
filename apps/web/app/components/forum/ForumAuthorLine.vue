<script setup lang="ts">
/** Yazar: ad, rozet seviyesi, lakap ve platin sayısı */
import type { ForumAuthor } from "~/utils/forum/forum";
import { playerCardTitleKey } from "~/utils/ranking/playerCardTitle";

defineProps<{ author: ForumAuthor; starter?: boolean }>();
const { tx } = useAppLocale();
</script>

<template>
  <span class="fa">
    <NuxtLink v-if="author.uid" :to="`/oyuncu/${author.uid}`" class="fa__name">{{ author.name }}</NuxtLink>
    <span v-else class="fa__name fa__name--gone">{{ tt(author.name) }}</span>
    <em v-if="starter" class="fa__chip fa__chip--op">{{ tt("Konuyu açan") }}</em>
    <em v-if="author.level" class="fa__chip">{{ tt("Seviye {0}", [author.level]) }}</em>
    <em v-if="author.score" class="fa__chip">{{ tx(playerCardTitleKey(author.score)) }}</em>
    <em v-if="author.platinum" class="fa__chip fa__chip--plat"><v-icon icon="mdi-trophy" size="12" />{{ tt("{0} platin", [author.platinum]) }}</em>
  </span>
</template>

<style scoped>
.fa { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.4rem; min-width: 0; }
.fa__name { color: inherit; font-weight: 800; text-decoration: none; overflow-wrap: anywhere; }
a.fa__name:hover { text-decoration: underline; }
.fa__name--gone { opacity: 0.7; font-style: italic; }
.fa__chip { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.1rem 0.5rem; border: 1px solid rgb(var(--ink) / 0.14); border-radius: 99px; background: rgb(var(--ink) / 0.05); font-size: 0.72rem; font-style: normal; font-weight: 700; white-space: nowrap; }
.fa__chip--op { border-color: color-mix(in srgb, rgb(52 211 153 / 0.5) var(--gk), rgb(37 99 235 / 0.5)); color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)); }
.fa__chip--plat { position: relative; overflow: hidden; border-color: rgb(186 230 253 / 0.6); background: linear-gradient(120deg, #e0f2fe, #a5c9ee 55%, #dbeafe); color: #0c2d57; font-weight: 850; }
.fa__chip--plat::after { content: ""; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 30%, rgb(255 255 255 / 0.95) 50%, transparent 70%); transform: translateX(-110%); animation: fa-shine 3s ease-in-out infinite; }
@keyframes fa-shine { 55%, 100% { transform: translateX(110%); } }
@media (prefers-reduced-motion: reduce) { .fa__chip--plat::after { animation: none; } }
</style>
