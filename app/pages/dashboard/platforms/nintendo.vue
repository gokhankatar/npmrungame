<script setup lang="ts">
import PlatformInDevelopment from "~/components/panel/PlatformInDevelopment.vue";
import { useAppLocale } from "~/composables/useAppLocale";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx } = useAppLocale();

useSeoMeta({
  title: () => `${tx("panel.nav.platforms.nintendo")} | npmrungame`,
  robots: "noindex, nofollow",
});
</script>

<template>
  <!-- Nintendo entegrasyonu geliştirme aşamasında. Hazır olunca PlatformImportPanel geri açılır. -->
  <PlatformInDevelopment
    icon="mdi-nintendo-switch"
    :title="tx('panel.nav.platforms.nintendo')"
  />
</template>
