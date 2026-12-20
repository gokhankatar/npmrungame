<script setup lang="ts">
import Contact_Section from "~/components/layout/Contact_Section.vue";

definePageMeta({
  layout: "contact",
});

useSeoMeta({
  title: "İletişim | npmrungame",
  description:
    "npmrungame’e yaz — öneri, işbirliği veya soru için iletişim formu.",
  ogTitle: "İletişim | npmrungame",
  ogDescription:
    "Öneri, işbirliği veya soru için formu doldur; mesajın doğrudan bize ulaşır.",
});
</script>

<template>
  <Contact_Section />
</template>
