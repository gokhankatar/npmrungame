<script setup lang="ts">
/** Forum yazısı: düz metin; bağlantılar tıklanır, ||spoiler|| kapalı başlar. v-html kullanılmaz */
import { forumParts } from "~/utils/forum/forum";

const props = defineProps<{ body: string }>();
const parts = computed(() => forumParts(props.body));
const shown = ref<Record<number, boolean>>({});
</script>

<template>
  <div class="fb">
    <template v-for="(p, i) in parts" :key="i"
      ><a v-if="p.t === 'link'" :href="p.v" target="_blank" rel="ugc nofollow noopener noreferrer">{{ p.v }}</a
      ><button v-else-if="p.t === 'spoiler' && !shown[i]" type="button" class="fb__spoiler" @click="shown[i] = true"><v-icon icon="mdi-eye-off-outline" size="15" />{{ tt("Spoiler, görmek için dokun") }}</button
      ><span v-else :class="{ fb__open: p.t === 'spoiler' }">{{ p.v }}</span></template
    >
  </div>
</template>

<style scoped>
.fb { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; }
.fb a { color: color-mix(in oklab, #7dd3fc var(--ck), #075985); text-decoration: underline; text-underline-offset: 2px; }
.fb__spoiler { display: inline-flex; align-items: center; gap: 0.35rem; min-height: 1.9rem; padding: 0 0.7rem; border: 1px dashed rgb(148 163 184 / 0.55); border-radius: 0.6rem; background: rgb(var(--ink) / 0.06); font-size: 0.85rem; font-weight: 700; white-space: normal; }
.fb__open { padding: 0.05rem 0.3rem; border-radius: 0.4rem; background: rgb(var(--ink) / 0.08); }
</style>
