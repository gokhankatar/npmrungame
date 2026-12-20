<script setup lang="ts">
/** Rehber sayfalarının altı: "Sorularınız mı var?" → iletişim formu */
</script>

<template>
  <section class="gcta">
    <span class="gcta__ico" aria-hidden="true">
      <v-icon icon="mdi-help-circle-outline" size="26" />
    </span>
    <div class="gcta__text">
      <h2>{{ tt("Sorularınız mı var?") }}</h2>
      <p>{{ tt("Aradığınızı bulamadıysanız bize yazın.") }}</p>
    </div>
    <NuxtLink to="/iletisim" class="gcta__btn">
      {{ tt("İletişime geç") }}
      <v-icon icon="mdi-arrow-right" size="18" />
    </NuxtLink>
  </section>
</template>

<style scoped>
.gcta {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  margin-top: 1.5rem;
  padding: 1.1rem 1.2rem;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.3) var(--gk), rgb(37 99 235 / 0.3));
  background: linear-gradient(135deg, color-mix(in srgb, rgba(16, 185, 129, 0.16) var(--gk), rgb(37 99 235 / 0.1)), color-mix(in srgb, rgba(8, 12, 18, 0.7) var(--dk), #fff));
}
.gcta__ico {
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}
.gcta__text {
  flex: 1;
  min-width: 0;
}
.gcta__text h2 {
  margin: 0;
  font-size: 1.08rem;
  font-weight: 850;
}
.gcta__text p {
  margin: 0.2rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.88rem;
  line-height: 1.45;
}
.gcta__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.65rem 1.15rem;
  border-radius: 999px;
  background: linear-gradient(135deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), color-mix(in srgb, #10b981 var(--gk), var(--gb)));
  color: color-mix(in srgb, #04130d var(--gk), #fff);
  font-weight: 850;
  font-size: 0.92rem;
  text-decoration: none;
  white-space: nowrap;
}
@media (max-width: 560px) {
  .gcta {
    flex-wrap: wrap;
  }
  .gcta__btn {
    width: 100%;
  }
}
</style>
