<script setup lang="ts">
/**
 * Üst menüdeki "Oyun hediyesi" bağlantısı (kampanya sayfası /oyun-hediyesi). Geniş ekranda çip, mobil menüde düz satır.
 * GIFT_LIVE kapalıyken yalnızca site sahibi görür; kampanya bittikten 14 gün sonra kendiliğinden kalkar.
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { GIFT_ENDS_AT, GIFT_LIVE } from "~/utils/referral/referral";

defineProps<{ chip?: boolean }>();

const { waitForAuth } = useAuthReady();
const owner = ref(false);
onMounted(async () => {
  if (!GIFT_LIVE) owner.value = isChannelOwner((await waitForAuth().catch(() => null)) || undefined);
});
const show = computed(() => Date.now() < GIFT_ENDS_AT + 14 * 86_400_000 && (GIFT_LIVE || owner.value));
</script>

<template>
  <NuxtLink v-if="show" to="/oyun-hediyesi" class="gnl" :class="{ 'gnl--chip': chip }">
    <v-icon v-if="chip" icon="mdi-gift-outline" size="16" />
    <span class="gnl__text">{{ tt("Oyun hediyesi") }}<span class="gnl__tag">{{ tt("Ödüllü") }}</span></span>
  </NuxtLink>
</template>

<style scoped>
.gnl {
  white-space: nowrap;
}
.gnl__text {
  position: relative;
}
.gnl.gnl--chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-right: 0.5rem;
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #22c55e 55%, transparent);
  background: color-mix(in srgb, #22c55e 10%, transparent);
  transition: background 0.15s;
}
.gnl.gnl--chip:hover {
  background: color-mix(in srgb, #22c55e 20%, transparent);
}
.gnl--chip .gnl__text {
  position: static;
}
.gnl--chip .gnl__tag {
  right: -0.7rem;
  bottom: calc(100% - 0.6rem);
}
.gnl__tag {
  position: absolute;
  right: -1.1rem;
  bottom: calc(100% - 0.2rem);
  transform: rotate(9deg);
  padding: 0.12rem 0.4rem;
  border-radius: 999px;
  background: linear-gradient(100deg, #16a34a, #0d9488);
  color: #fff;
  font-size: 0.58rem;
  font-weight: 850;
  line-height: 1.25;
  animation: gnl-pulse 2.4s ease-out infinite;
}
@keyframes gnl-pulse {
  0% {
    box-shadow: 0 0 0 0 rgb(34 197 94 / 0.55);
  }
  60%,
  100% {
    box-shadow: 0 0 0 0.5rem rgb(34 197 94 / 0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .gnl__tag {
    animation: none;
  }
}
</style>
