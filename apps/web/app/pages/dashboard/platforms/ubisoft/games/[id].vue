<script setup lang="ts">
import StoreGameDetail from "~/components/panel/StoreGameDetail.vue";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });
</script>

<template>
  <StoreGameDetail platform="ubisoft" />
</template>
