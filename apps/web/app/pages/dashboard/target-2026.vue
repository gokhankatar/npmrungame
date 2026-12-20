<script setup lang="ts">
definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

useSeoMeta({
  title: tt("Bu yıl bitirdiklerim | npmrungame"),
  robots: "noindex, nofollow",
});
</script>

<template>
  <User_Target_2026_Games />
</template>
