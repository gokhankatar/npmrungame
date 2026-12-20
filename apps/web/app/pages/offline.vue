<script setup lang="ts">
definePageMeta({
  layout: false,
});

useSeoMeta({
  title: "Çevrimdışı · npmrungame",
  robots: "noindex, nofollow",
});

function retryOnline() {
  window.location.reload();
}
</script>

<template>
  <main class="offline">
    <img
      src="/pwa/icon-192.png"
      alt=""
      width="72"
      height="72"
      class="offline__icon"
    />
    <h1>Çevrimdışısın</h1>
    <p>
      Bağlantı yok. Bağlanınca paneli ve Keşfet’i tekrar açabilirsin — yüklenen
      sayfalar önbellekten gelebilir.
    </p>
    <div class="offline__actions">
      <button type="button" class="offline__btn" @click="retryOnline">
        Yeniden dene
      </button>
      <NuxtLink to="/" class="offline__link">Anasayfa</NuxtLink>
    </div>
  </main>
</template>

<style scoped>
.offline {
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0.75rem;
  padding: 2rem
    max(1.25rem, env(safe-area-inset-right))
    max(2rem, env(safe-area-inset-bottom))
    max(1.25rem, env(safe-area-inset-left));
  text-align: center;
  color: #e8eef7;
  background: #070b14;
  font-family: Montserrat, system-ui, sans-serif;
}

.offline__icon {
  border-radius: 1rem;
  margin-bottom: 0.35rem;
}

.offline h1 {
  margin: 0;
  font-size: 1.55rem;
  font-weight: 900;
  letter-spacing: -0.03em;
}

.offline p {
  margin: 0;
  max-width: 26rem;
  color: rgba(232, 238, 247, 0.68);
  font-size: 0.92rem;
  font-weight: 600;
  line-height: 1.45;
}

.offline__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  justify-content: center;
  margin-top: 0.75rem;
}

.offline__btn {
  min-height: 2.5rem;
  padding: 0 1.1rem;
  border-radius: 999px;
  border: 1px solid rgba(52, 211, 153, 0.4);
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
  font-weight: 800;
  cursor: pointer;
}

.offline__link {
  display: inline-flex;
  align-items: center;
  min-height: 2.5rem;
  padding: 0 1.1rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #e8eef7;
  text-decoration: none;
  font-weight: 750;
}
</style>
