<script lang="ts" setup>
import Navbar from "~/components/layout/Navbar.vue";
import Loading from "~/components/common/Loading.vue";
import Footer from "~/components/layout/Footer.vue";
const isLoading = ref(true);

onMounted(async () => {
  await nextTick();
  setTimeout(() => {
    isLoading.value = false;
  }, 500);
});
</script>

<template>
  <Loading v-if="isLoading" />
  <div v-show="!isLoading">
    <Navbar />
    <slot />
    <Footer />
  </div>
</template>
