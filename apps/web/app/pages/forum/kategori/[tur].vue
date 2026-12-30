<script setup lang="ts">
import ForumListPage from "~/components/forum/ForumListPage.vue";
import { forumKindOf } from "~/utils/forum/forum";

definePageMeta({ layout: false, key: (r) => r.path, validate: (r) => !!forumKindOf(String(r.params.tur)) });
const kind = forumKindOf(String(useRoute().params.tur))!;
</script>

<template>
  <ForumListPage :kind="kind" />
</template>
