<script setup lang="ts">
/**
 * Tek tık “Başla”: girişliyse panel, değilse giriş.
 */
definePageMeta({
  layout: false,
});

const { waitForAuth } = useAuthReady();

onMounted(async () => {
  const uid = await waitForAuth();
  await navigateTo(uid ? "/dashboard" : "/auth/login", { replace: true });
});
</script>

<template>
  <CommonLoading />
</template>
