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
  title: () => `${tx("panel.nav.platforms.nintendo")} | npmrungame`,
  robots: "noindex, nofollow",
});
</script>

<template>
  <PlatformImportPanel
    platform="nintendo"
    icon="mdi-nintendo-switch"
    :title="tx('panel.nav.platforms.nintendo')"
  />
</template>
