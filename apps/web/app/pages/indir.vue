<script setup lang="ts">
/** Windows uygulamasının indirme sayfası. Dosya: /api/connector/download (GitHub'daki son sürüm) */
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import { useAppDownload } from "~/composables/ui/useAppDownload";
import { desktopApp } from "~/utils/desktop/desktopApp";

definePageMeta({ layout: false });

const { latest, released, started, load, start } = useAppDownload();
await load();

const FEATURES = [
  { icon: "mdi-sony-playstation", title: tt("PlayStation bir girişle bağlanır"), text: tt("Sony'nin sayfasından giriş yaparsın, kod kopyalamak gerekmez.") },
  { icon: "mdi-sync", title: tt("Epic ve Nintendo kendiliğinden güncellenir"), text: tt("Epic oyununu kapattıktan kısa süre sonra yeni başarımların hesabına gelir.") },
  { icon: "mdi-bell-outline", title: tt("Bildirimler Windows'ta çıkar"), text: tt("Pencere kapalıyken de mesajları ve oyuna giren arkadaşlarını görürsün.") },
  { icon: "mdi-update", title: tt("Kendini günceller"), text: tt("Bir kez kurarsın, yeni sürümler arkada iner.") },
];
const STEPS = [
  tt("İndir butonuna bas ve inen dosyayı aç."),
  tt("Windows mavi bir ekran gösterirse «Ek bilgi»ye, sonra «Yine de çalıştır»a bas."),
  tt("Uygulama açılınca hesabına giriş yap."),
];

const onPhone = ref(false);
const inApp = ref(false);
onMounted(() => {
  onPhone.value = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  inApp.value = !!desktopApp();
});
onBeforeUnmount(() => (started.value = false));
</script>

<template>
  <div class="dl">
    <div class="dl__bg" aria-hidden="true"><CommonDailyBackdrop /></div>

    <header class="dl__nav">
      <NuxtLink to="/" class="dl__brand" :aria-label="tt('npmrungame anasayfa')">
        <img src="/media/brand/oyuntakip-logo.png" alt="" width="36" height="36" />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="dl__links pnm-desktop">
        <NuxtLink to="/kesfet">{{ tt("Keşfet") }}</NuxtLink>
        <NuxtLink to="/rehber">{{ tt("Rehberler") }}</NuxtLink>
        <NuxtLink to="/dashboard">{{ tt("Panel") }}</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="dl__main">
      <section class="dl__hero">
        <div>
          <h1>{{ tt("npmrungame artık bilgisayarında") }}</h1>
          <p class="dl__lead">{{ tt("Panelin kendi penceresinde açılır, hesapların arkada güncel kalır.") }}</p>

          <p v-if="inApp" class="dl__state"><v-icon icon="mdi-check-circle" size="20" /> {{ tt("Uygulama zaten açık, hazırsın.") }}</p>
          <p v-else-if="!released" class="dl__state"><v-icon icon="mdi-clock-outline" size="20" /> {{ tt("Çok yakında burada.") }}</p>
          <template v-else>
            <a class="dl__btn" href="/api/connector/download" data-track="app_download" @click.prevent="start">
              <v-icon icon="mdi-microsoft-windows" size="24" />
              {{ started ? tt("Yeniden indir") : tt("Windows için indir") }}
            </a>
            <p v-if="started" class="dl__meta" role="status">{{ tt("İndirme başladı. Bitince inen dosyayı aç.") }}</p>
            <p v-else class="dl__meta">{{ tt("Ücretsiz · Windows 10 ve 11 · Sürüm") }} {{ latest }}</p>
          </template>
          <p v-if="onPhone" class="dl__phone">{{ tt("Telefondasın: bu uygulama bilgisayar için. Telefonda siteyi tarayıcı menüsünden ana ekranına ekleyebilirsin.") }}</p>
        </div>

        <!-- Uygulamanın açılış ekranının küçüğü (apps/desktop/src/ui/splash.html) -->
        <div class="dl__win" aria-hidden="true">
          <div class="dl__winbar"><span>npmrungame</span><v-icon icon="mdi-window-minimize" size="14" /><v-icon icon="mdi-window-maximize" size="14" /><v-icon icon="mdi-close" size="14" /></div>
          <div class="dl__winbody">
            <CommonDailyBackdrop />
            <div class="dl__wincopy">
              <img src="/media/brand/oyuntakip-logo.png" alt="" width="40" height="40" />
              <strong>{{ tt("Oyunların hazırlanıyor") }}</strong>
              <i />
            </div>
          </div>
        </div>
      </section>

      <ul class="dl__features">
        <li v-for="f in FEATURES" :key="f.icon">
          <v-icon :icon="f.icon" size="26" />
          <h2>{{ f.title }}</h2>
          <p>{{ f.text }}</p>
        </li>
      </ul>

      <section class="dl__steps">
        <h2>{{ tt("Nasıl kurulur?") }}</h2>
        <ol>
          <li v-for="s in STEPS" :key="s">{{ s }}</li>
        </ol>
        <p>{{ tt("Mavi ekran, uygulamanın yayıncı imzası henüz olmadığı için çıkar. Dosyayı yalnızca bu sayfadan indir.") }}</p>
        <h2 class="dl__old">{{ tt("Masaüstünde eski simge varsa") }}</h2>
        <p>{{ tt("Siteyi daha önce tarayıcıdan masaüstüne eklediysen uygulama ilk açılışta eskisini kaldırmayı teklif eder. Hesabın ve oyunların silinmez.") }}</p>
      </section>
    </main>
  </div>
</template>

<style scoped>
.dl {
  --acc: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  --soft: color-mix(in oklab, #b6c2d2 var(--tk), #0b1220);
  position: relative;
  min-height: 100vh;
  overflow: hidden;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  background: color-mix(in srgb, #04070d var(--dk), #f5f7fa);
}
.dl__bg {
  position: absolute;
  inset: 0 0 auto;
  height: 46rem;
  pointer-events: none;
  opacity: 0.2;
  mask-image: linear-gradient(#000, transparent);
  -webkit-mask-image: linear-gradient(#000, transparent);
}
.dl__bg img,
.dl__winbody > img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.dl__nav,
.dl__main {
  position: relative;
  max-width: 74rem;
  margin: 0 auto;
  padding: 1rem 1.25rem;
}
.dl__nav,
.dl__brand,
.dl__links {
  display: flex;
  align-items: center;
}
.dl__nav {
  justify-content: space-between;
}
.dl__brand {
  gap: 0.65rem;
  color: inherit;
  font-weight: 800;
  text-decoration: none;
}
.dl__brand img,
.dl__wincopy img {
  border-radius: 50%;
}
.dl__links {
  gap: 1.4rem;
}
.dl__links a {
  color: var(--soft);
  font-size: 0.9rem;
  font-weight: 700;
  text-decoration: none;
}
.dl__links a:hover {
  color: var(--acc);
}
.dl__hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  align-items: center;
  gap: clamp(2rem, 5vw, 4.5rem);
  padding: clamp(1.5rem, 6vh, 4.5rem) 0;
}
.dl h1 {
  margin: 0;
  font-size: clamp(2.1rem, 4.6vw, 3.5rem);
  font-weight: 850;
  letter-spacing: -0.035em;
  line-height: 1.07;
  text-wrap: balance;
}
.dl__lead {
  margin: 1.1rem 0 0;
  max-width: 30rem;
  font-size: 1.08rem;
  line-height: 1.55;
  color: var(--soft);
}
.dl__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1.8rem;
  padding: 1rem 1.7rem;
  border-radius: 1rem;
  background: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  color: color-mix(in srgb, #04150e var(--gk), #fff);
  font-size: 1.08rem;
  font-weight: 800;
  text-decoration: none;
  transition: filter 0.2s ease;
}
.dl__btn:hover {
  filter: brightness(1.08);
}
.dl__btn:focus-visible {
  outline: 3px solid var(--acc);
  outline-offset: 3px;
}
.dl__meta,
.dl__phone {
  margin: 0.8rem 0 0;
  font-size: 0.86rem;
  line-height: 1.5;
  color: var(--soft);
}
.dl__phone {
  max-width: 28rem;
}
.dl__state {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  margin: 1.8rem 0 0;
  font-weight: 750;
  color: var(--acc);
}
.dl__win {
  overflow: hidden;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.16);
  background: #0b1018;
  color: #e8eef7;
  box-shadow: 0 30px 70px rgb(0 0 0 / calc(0.5 * var(--sh)));
}
.dl__winbar {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.55rem 0.9rem;
  font-size: 0.75rem;
}
.dl__winbar span {
  flex: 1;
}
.dl__winbody {
  position: relative;
  aspect-ratio: 16 / 10;
}
.dl__winbody::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(to top, rgb(4 8 15 / 0.95), rgb(4 8 15 / 0.1) 65%);
}
.dl__wincopy {
  position: absolute;
  z-index: 1;
  inset: auto 0 0;
  display: grid;
  gap: 0.7rem;
  padding: 1.4rem;
}
.dl__wincopy strong {
  font-size: 1.35rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.dl__wincopy i {
  height: 4px;
  border-radius: 99px;
  background: linear-gradient(90deg, #34d399 62%, rgb(255 255 255 / 0.18) 62%);
}
.dl__features {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2rem;
  margin: 0;
  padding: 2.2rem 0;
  list-style: none;
  border-top: 1px solid rgb(var(--ink) / 0.12);
  border-bottom: 1px solid rgb(var(--ink) / 0.12);
}
.dl__features :deep(.v-icon) {
  color: var(--acc);
}
.dl__features h2 {
  margin: 0.8rem 0 0;
  font-size: 1rem;
  font-weight: 800;
  line-height: 1.35;
}
.dl__features p,
.dl__steps p,
.dl__steps li {
  margin: 0.4rem 0 0;
  font-size: 0.9rem;
  line-height: 1.6;
  color: var(--soft);
}
.dl__steps {
  max-width: 44rem;
  padding: 2.4rem 0 3rem;
}
.dl__steps h2 {
  margin: 0 0 0.8rem;
  font-size: 1.4rem;
  font-weight: 850;
  letter-spacing: -0.02em;
}
.dl__steps .dl__old {
  margin-top: 1.8rem;
  font-size: 1.1rem;
}
.dl__steps ol {
  margin: 0 0 1rem;
  padding-left: 1.3rem;
}
@media (max-width: 900px) {
  .dl__hero {
    grid-template-columns: 1fr;
  }
  .dl__features {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 520px) {
  .dl__features {
    grid-template-columns: 1fr;
    gap: 1.5rem;
  }
  .dl__btn {
    display: flex;
    justify-content: center;
  }
}
</style>
