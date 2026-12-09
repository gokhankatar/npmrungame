<script setup lang="ts">
definePageMeta({
  layout: false,
});
</script>

<template>
  <div class="t9">
    <header class="t9__nav">
      <NuxtLink to="/" class="t9__brand">
        <img
          src="/media/brand/channel-avatar.jpg"
          alt=""
          width="36"
          height="36"
        />
        npmrungame
      </NuxtLink>
      <nav>
        <NuxtLink to="/hakkimizda">Hakkımızda</NuxtLink>
        <NuxtLink to="/basla" class="t9__pill">
          <v-icon icon="mdi-rocket-launch" size="16" />
          Başla
        </NuxtLink>
      </nav>
    </header>

    <main class="t9__main">
      <p class="t9__eyebrow">Top 9</p>
      <h1>En sevdiğin 9 oyunu tek karede paylaş</h1>
      <p class="t9__lead">
        3×3 ızgarada oyunlarını seç, başlık koy, görsel indir veya link olarak
        paylaş. Liste herkese açık slug ile yayınlanır.
      </p>

      <div class="t9__actions">
        <NuxtLink to="/basla" class="t9__btn t9__btn--primary">
          Başla
          <v-icon icon="mdi-arrow-right" size="18" />
        </NuxtLink>
      </div>

      <section>
        <h2>Nasıl çalışır?</h2>
        <ol>
          <li>Başla ile panele gir</li>
          <li>Top 9 stüdyosunu aç</li>
          <li>Dokuz oyunu seç, kaydet ve paylaş</li>
        </ol>
      </section>
    </main>
  </div>
</template>

<style scoped>
.t9 {
  min-height: 100vh;
  background:
    radial-gradient(ellipse 60% 45% at 80% 0%, rgb(52 211 153 / 0.2), transparent),
    linear-gradient(160deg, #0a1220, #070b14 55%);
  color: #e8eef7;
  font-family: Montserrat, system-ui, sans-serif;
}

.t9__nav {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  max-width: 760px;
  margin: 0 auto;
  padding: 1.25rem 1.25rem 0;
}

.t9__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: #fff;
  text-decoration: none;
  font-weight: 800;
}

.t9__brand img {
  border-radius: 0.55rem;
}

.t9__nav nav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem;
  align-items: center;
}

.t9__nav a {
  color: rgba(232, 238, 247, 0.7);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.9rem;
}

.t9__pill {
  display: inline-flex !important;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.95rem 0.45rem 0.75rem;
  border-radius: 999px;
  font-weight: 800 !important;
  letter-spacing: -0.02em;
  color: #04150e !important;
  background: linear-gradient(135deg, #6ee7b7 0%, #34d399 45%, #10b981 100%);
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow:
    0 0 0 1px rgba(52, 211, 153, 0.25),
    0 8px 20px rgba(16, 185, 129, 0.28);
  transition:
    transform 0.15s ease,
    filter 0.15s ease;
}

.t9__pill:hover {
  color: #04150e !important;
  filter: brightness(1.06);
  transform: translateY(-1px);
}

.t9__main {
  max-width: 760px;
  margin: 0 auto;
  padding: 2.75rem 1.25rem 4rem;
}

.t9__eyebrow {
  margin: 0;
  color: #34d399;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.t9__main h1 {
  margin: 0.5rem 0 0;
  font-size: clamp(1.85rem, 5vw, 2.55rem);
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 1.1;
}

.t9__lead {
  margin: 1rem 0 0;
  color: rgba(232, 238, 247, 0.72);
  line-height: 1.6;
  font-size: 1.05rem;
}

.t9__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  margin-top: 1.5rem;
}

.t9__btn {
  display: inline-flex;
  align-items: center;
  min-height: 2.7rem;
  padding: 0.55rem 1.1rem;
  border-radius: 0.8rem;
  text-decoration: none;
  font-weight: 700;
  border: 1px solid rgba(255, 255, 255, 0.18);
  color: #fff;
}

.t9__btn--primary {
  background: linear-gradient(135deg, #34d399, #10b981);
  border: none;
  color: #062016;
}

.t9__main section {
  margin-top: 2.25rem;
}

.t9__main h2 {
  margin: 0 0 0.65rem;
  font-size: 1.15rem;
  font-weight: 800;
}

.t9__main ol {
  margin: 0;
  padding-left: 1.2rem;
  color: rgba(232, 238, 247, 0.75);
  line-height: 1.7;
}
</style>
