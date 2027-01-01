<script setup lang="ts">
import PlatformImportPanel from "~/components/panel/PlatformImportPanel.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx } = useAppLocale();

useSeoMeta({
  title: () => `${tx("panel.nav.platforms.ubisoft")} | npmrungame`,
  robots: "noindex, nofollow",
});
</script>

<template>
  <PlatformImportPanel
    platform="ubisoft"
    icon="mdi-ubisoft"
    :title="tx('panel.nav.platforms.ubisoft')"
  />
</template>
