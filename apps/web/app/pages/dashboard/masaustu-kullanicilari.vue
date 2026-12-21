<script setup lang="ts">
/** Masaüstü uygulamasını kullanan üyeler (owner ya da rol yönetiminde "Masaüstü kullanıcıları" açık rol) */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import AdminDesktopUsers from "~/components/admin/AdminDesktopUsers.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { tx } = useAppLocale();
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const ready = ref(false);

useSeoMeta({ title: () => `${tx("panel.services.desktop")} | npmrungame`, robots: "noindex, nofollow" });

watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (!roleCaps.can("page.desktop")) void router.replace("/dashboard");
    else ready.value = true;
  },
  { immediate: true }
);
</script>

<template>
  <div class="adm-page">
    <header class="adm-page__head">
      <PanelPageTitle :text="tx('panel.services.desktop')" />
      <p class="adm-page__lead">{{ tx("panel.services.desktopDesc") }}</p>
    </header>
    <AdminDesktopUsers v-if="ready" />
  </div>
</template>

<style scoped>
.adm-page {
  max-width: 1180px;
  margin: 0 auto;
  padding: 1.5rem 1rem 3rem;
}
.adm-page__head {
  margin-bottom: 1.2rem;
}
.adm-page__lead {
  margin-top: 0.35rem;
  color: rgb(var(--v-theme-on-surface) / 0.62);
  font-size: 0.92rem;
}
@media (max-width: 600px) {
  .adm-page {
    padding: 1rem 0.75rem 2rem;
  }
}
</style>
