<script setup lang="ts">
import ForumListPage from "~/components/forum/ForumListPage.vue";
import { forumIdOf } from "~/utils/forum/forum";

definePageMeta({ layout: false, key: (r) => r.path, validate: (r) => forumIdOf(String(r.params.oyun)) > 0 });
const id = forumIdOf(String(useRoute().params.oyun));
</script>

<template>
  <ForumListPage :game-id="id" />
</template>
