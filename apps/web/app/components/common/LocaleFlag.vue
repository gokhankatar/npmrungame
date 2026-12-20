<script setup lang="ts">
import type { Locale } from "~/utils/site/i18nMessages";

defineProps<{ locale: Locale }>();
</script>

<template>
  <svg viewBox="0 0 20 15" aria-hidden="true">
    <template v-if="locale === 'tr'">
      <rect width="20" height="15" fill="#e30a17" />
      <circle cx="7" cy="7.5" r="3.75" fill="#fff" />
      <circle cx="7.9" cy="7.5" r="3" fill="#e30a17" />
      <path
      fill="#fff"
      d="M13.6 7.5l-1.9-.55.75 1.85-1.55-1.25-1.55 1.25.75-1.85-1.9.55 1.9.55-.75 1.85 1.55-1.25 1.55 1.25-.75-1.85z"
      />
    </template>
    <template v-else>
      <rect width="20" height="15" fill="#012169" />
      <path d="M0 0l20 15M20 0L0 15" stroke="#fff" stroke-width="3" />
      <path d="M0 0l20 15M20 0L0 15" stroke="#c8102e" stroke-width="1.2" />
      <path d="M10 0v15M0 7.5h20" stroke="#fff" stroke-width="5" />
      <path d="M10 0v15M0 7.5h20" stroke="#c8102e" stroke-width="3" />
    </template>
  </svg>
</template>
