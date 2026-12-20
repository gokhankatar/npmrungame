<template>
  <div class="top10-page">
    <div class="top10-page-glow top10-page-glow--left" aria-hidden="true" />
    <div class="top10-page-glow top10-page-glow--right" aria-hidden="true" />

    <v-container class="top10-container pa-3 pa-md-6 pa-lg-10">
      <div v-if="isLoading" class="d-flex justify-center py-16">
        <v-progress-circular indeterminate color="green-accent-2" size="48" width="3" />
      </div>

      <div v-else-if="!list" class="top10-not-found">
        <v-icon icon="mdi-playlist-remove" size="64" color="grey-darken-1" />
        <h1 class="text-h5 text-grey-lighten-1 default-title-letter mt-4">{{ tt("Liste bulunamadı") }}</h1>
        <p class="text-caption text-grey-darken-1 default-title-letter mt-2">
          {{ tt("Bu bağlantı geçersiz olabilir veya liste henüz paylaşılmamış.") }}
        </p>
        <v-btn
          color="green-accent-2"
          variant="flat"
          rounded="pill"
          class="text-black text-capitalize default-title-letter mt-4"
          prepend-icon="mdi-plus"
          :text="tt('Kendi listeni oluştur')"
          :ripple="false"
          to="/top-10"
        />
      </div>

      <template v-else>
        <header class="top10-public-hero">
          <div class="top10-hero-badge default-title-letter">
            <v-icon icon="mdi-numeric-9-plus-box-multiple-outline" size="16" color="#69f0ae" />
            Top 9
          </div>
          <h1 class="top10-hero-title default-title-letter">{{ list.title }}</h1>
          <p class="top10-hero-sub default-title-letter">
            {{ list.username }} · {{ list.gameCount }} {{ tt("oyun") }}
          </p>

          <div class="top10-public-meta">
            <v-chip
              size="small"
              variant="tonal"
              color="green-accent-2"
              prepend-icon="mdi-share-variant"
              :text="tt(`{0} oyunluk liste`, [list.gameCount])"
            />
            <v-chip
              v-if="list.viewCount"
              size="small"
              variant="outlined"
              color="grey-lighten-1"
              prepend-icon="mdi-eye-outline"
              :text="tt(`{0} görüntülenme`, [list.viewCount])"
            />
          </div>

          <div class="top10-public-actions">
            <v-btn
              color="green-accent-2"
              variant="flat"
              rounded="pill"
              class="text-black text-capitalize default-title-letter"
              prepend-icon="mdi-link-variant"
              :text="tt('Linki kopyala')"
              :ripple="false"
              @click="copyLink"
            />
            <v-btn
              variant="tonal"
              color="grey-lighten-1"
              rounded="pill"
              class="text-capitalize default-title-letter"
              prepend-icon="mdi-plus"
              :text="tt('Sen de yap')"
              :ripple="false"
              to="/top-10"
            />
            <v-btn
              variant="outlined"
              color="grey-lighten-1"
              rounded="pill"
              class="text-capitalize default-title-letter"
              prepend-icon="mdi-twitter"
              :text="tt('X\'te paylaş')"
              :ripple="false"
              :href="twitterShareUrl"
              target="_blank"
              rel="noopener noreferrer"
            />
          </div>

          <v-snackbar v-model="snackbar" color="green-accent-2" :timeout="2500">
            <span class="text-black default-title-letter">{{ tt("Link kopyalandı!") }}</span>
          </v-snackbar>
        </header>

        <Top10_Share_Card
          :title="list.title"
          :username="list.username"
          :games="list.games"
          :display-mode="list.displayMode ?? 'wallpaper'"
        />
      </template>
    </v-container>
  </div>
</template>

<script lang="ts" setup>
import Top10_Share_Card from "~/components/top10/Top10_Share_Card.vue";
import type { UserTop10List } from "~/composables/core/top10";
import {
  fetchTop10BySlug,
  getTop10ShareUrl,
  incrementTop10ViewCount,
} from "~/composables/games/useTop10";
import { buildPageUrl, DEFAULT_OG_IMAGE } from "~/utils/site/siteSeo";

definePageMeta({
  layout: "bare",
});

const route = useRoute();
const { $firestore } = useNuxtApp();
const display = useDisplay();
const { setPageSeo } = useSiteSeo();

const smallScreen = computed(() => display.smAndDown.value);
const slug = computed(() => String(route.params.slug ?? ""));

const list = ref<UserTop10List | null>(null);
const isLoading = ref(true);
const snackbar = ref(false);
const viewCounted = ref(false);

watch(
  list,
  (value) => {
    if (!value) {
      setPageSeo({
        title: tt("Top 9 Listesi | npmrungame"),
        description: tt("npmrungame Top 9 oyun listesi."),
        path: `/top-10/${slug.value}`,
        image: DEFAULT_OG_IMAGE,
      });
      return;
    }
    const names = value.games
      .slice(0, 3)
      .map((g) => g.name)
      .join(", ");
    const cover =
      value.games.find((g) => g.cover_image || g.background_image)
        ?.cover_image ||
      value.games.find((g) => g.background_image)?.background_image ||
      DEFAULT_OG_IMAGE;
    setPageSeo({
      title: `${value.title} | npmrungame Top 9`,
      description: tt(`{0} listesi: {1} ve daha fazlası. Kendi Top 9'unu oluştur.`, [value.username, names]),
      path: `/top-10/${slug.value}`,
      image: String(cover),
      imageAlt: tt(`{0} — Top 9 oyun listesi`, [value.title]),
    });
  },
  { immediate: true }
);

const shareUrl = computed(() => buildPageUrl(`/top-10/${slug.value}`));

const twitterShareUrl = computed(() => {
  if (!list.value) return "#";
  const text = encodeURIComponent(
    tt(`{0} · Top 9 oyun listesi 🎮\n{1}`, [list.value.username, list.value.title])
  );
  const url = encodeURIComponent(shareUrl.value);
  return `https://twitter.com/intent/tweet?text=${text}&url=${url}`;
});

const copyLink = async () => {
  try {
    await navigator.clipboard.writeText(shareUrl.value);
    snackbar.value = true;
  } catch {
    window.prompt(tt("Linki kopyala:"), shareUrl.value);
  }
};

const loadList = async () => {
  if (!slug.value) {
    list.value = null;
    isLoading.value = false;
    return;
  }

  try {
    isLoading.value = true;
    const data = await fetchTop10BySlug($firestore, slug.value);

    if (!data || !data.isPublic || data.gameCount < 1) {
      list.value = null;
      return;
    }

    list.value = data;

    if (!viewCounted.value && data.uid) {
      viewCounted.value = true;
      incrementTop10ViewCount($firestore, data.uid).catch(() => {});
    }
  } catch (e) {
    console.error("Top10 public load:", e);
    list.value = null;
  } finally {
    isLoading.value = false;
  }
};

watch(slug, loadList, { immediate: true });
</script>

<style scoped>
@import "~/assets/css/main.css";
@import "~/assets/css/top10.css";
</style>
