<script setup lang="ts">
/**
 * SEO landing — Google sitelink / zengin sonuç için crawlable anasayfa.
 * Girişli kullanıcı da burayı görebilir; panelden dönüş mümkün.
 */
definePageMeta({
  layout: false,
});

const { waitForAuth } = useAuthReady();
const isLoggedIn = ref(false);

type TrendVideo = {
  id: string;
  title: string;
  thumb: string;
  url: string;
  publishedAt?: string | null;
};

const videos = ref<TrendVideo[]>([]);
const videosLoading = ref(true);
const videosError = ref("");

async function loadTrendVideos() {
  videosLoading.value = true;
  videosError.value = "";
  try {
    const res = await $fetch<{ videos?: TrendVideo[] }>(
      "/api/youtube-videos",
      { query: { maxResults: 6 } }
    );
    videos.value = res.videos || [];
  } catch (e: any) {
    videosError.value =
      e?.data?.message || e?.message || "Videolar yüklenemedi.";
    videos.value = [];
  } finally {
    videosLoading.value = false;
  }
}

onMounted(async () => {
  loadTrendVideos();
  const uid = await waitForAuth();
  isLoggedIn.value = !!uid;
});

const features = [
  {
    title: "Oynuyorum",
    text: "Şu an bitirdiğin / bıraktığın oyunları notlarla takip et.",
    to: "/basla",
    icon: "mdi-gamepad-variant",
    tone: "green",
  },
  {
    title: "Radar & backlog",
    text: "Çıkacakları ve sıradakileri tek listede topla.",
    to: "/basla",
    icon: "mdi-radar",
    tone: "cyan",
  },
  {
    title: "Top 9",
    text: "En sevdiğin 9 oyunu seç, görsel üret ve paylaş.",
    to: "/top-9",
    icon: "mdi-view-grid",
    tone: "amber",
  },
  {
    title: "Steam hub",
    text: "Kütüphane, başarımlar ve yıllık özet — Steam bağlayınca.",
    to: "/basla",
    icon: "mdi-steam",
    tone: "blue",
  },
] as const;
</script>

<template>
  <div class="land">
    <div class="land__bg" aria-hidden="true">
      <img
        src="/media/misc/auth-bg.jpg"
        alt=""
        class="land__bg-img"
        width="1920"
        height="1080"
      />
      <div class="land__veil" />
    </div>

    <header class="land__nav">
      <NuxtLink to="/" class="land__brand" aria-label="npmrungame anasayfa">
        <img
          src="/media/brand/channel-avatar.jpg"
          alt=""
          class="land__logo"
          width="40"
          height="40"
        />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="land__nav-links" aria-label="Ana menü">
        <NuxtLink to="/hakkimizda">Hakkımızda</NuxtLink>
        <NuxtLink to="/rehber">Rehber</NuxtLink>
        <NuxtLink to="/top-9">Top 9</NuxtLink>
        <NuxtLink
          v-if="isLoggedIn"
          to="/dashboard"
          class="land__cta-sm"
        >
          <v-icon icon="mdi-view-dashboard-outline" size="16" />
          Panele dön
        </NuxtLink>
        <NuxtLink v-else to="/basla" class="land__cta-sm">
          <v-icon icon="mdi-rocket-launch" size="16" />
          Başla
        </NuxtLink>
      </nav>
    </header>

    <main>
      <section class="land__hero">
        <p class="land__eyebrow">Kişisel oyun paneli · en yeni AAA’lar</p>
        <h1 class="land__title">npmrungame</h1>
        <p class="land__lead">
          En yeni AAA çıkışları, bitirdiklerin, radarın ve Top 9 listen — hepsi
          tek panelde. Steam bağla, ilerlemeni gör, listelerini paylaş.
        </p>
        <div class="land__actions">
          <NuxtLink
            v-if="isLoggedIn"
            to="/dashboard"
            class="land__btn land__btn--primary"
          >
            <span class="land__btn-glow" aria-hidden="true" />
            <span class="land__btn-label">Panele dön</span>
            <v-icon icon="mdi-arrow-right" size="20" class="land__btn-ico" />
          </NuxtLink>
          <NuxtLink v-else to="/basla" class="land__btn land__btn--primary">
            <span class="land__btn-glow" aria-hidden="true" />
            <span class="land__btn-label">Başla</span>
            <v-icon icon="mdi-arrow-right" size="20" class="land__btn-ico" />
          </NuxtLink>
        </div>
      </section>

      <section class="land__section" aria-labelledby="land-feat">
        <h2 id="land-feat" class="land__h2">Panelde neler var?</h2>
        <p class="land__section-lead">
          Liste tut, not al, Steam özetini gör — dağınık Excel’lere gerek yok.
        </p>
        <div class="land__grid">
          <NuxtLink
            v-for="f in features"
            :key="f.title"
            :to="f.to"
            class="land__card"
            :class="`land__card--${f.tone}`"
          >
            <span class="land__card-ico" aria-hidden="true">
              <v-icon :icon="f.icon" size="22" />
            </span>
            <div class="land__card-body">
              <h3>{{ f.title }}</h3>
              <p>{{ f.text }}</p>
            </div>
            <span class="land__card-arrow" aria-hidden="true">
              <v-icon icon="mdi-arrow-right" size="18" />
            </span>
          </NuxtLink>
        </div>
      </section>

      <section class="land__section" aria-labelledby="land-videos">
        <div class="land__section-head">
          <h2 id="land-videos" class="land__h2">Trend videolar</h2>
          <a
            class="land__yt-link"
            href="https://www.youtube.com/@npmrungame"
            target="_blank"
            rel="noopener noreferrer"
          >
            <v-icon icon="mdi-youtube" size="18" />
            Kanala git
          </a>
        </div>

        <div v-if="videosLoading" class="land__videos-state">
          <v-progress-circular
            indeterminate
            color="#34d399"
            size="28"
            width="3"
          />
          <span>Videolar yükleniyor…</span>
        </div>
        <p v-else-if="videosError" class="land__videos-state">
          {{ videosError }}
        </p>
        <div v-else class="land__videos">
          <a
            v-for="v in videos"
            :key="v.id"
            class="land__video"
            :href="v.url"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span class="land__video-thumb">
              <img :src="v.thumb" :alt="v.title" loading="lazy" />
              <span class="land__video-play" aria-hidden="true">
                <v-icon icon="mdi-play" size="22" />
              </span>
            </span>
            <span class="land__video-title">{{ v.title }}</span>
          </a>
        </div>
      </section>
    </main>

    <footer class="land__foot">
      <p>
        © {{ new Date().getFullYear() }} npmrungame ·
        <NuxtLink to="/rehber">Rehber</NuxtLink>
        ·
        <a
          href="https://www.youtube.com/@npmrungame"
          target="_blank"
          rel="noopener noreferrer"
          >YouTube</a
        >
      </p>
    </footer>
  </div>
</template>

<style scoped>
.land {
  --land-ink: #e8eef7;
  --land-muted: rgba(232, 238, 247, 0.68);
  --land-accent: #34d399;
  --land-accent-2: #10b981;
  position: relative;
  min-height: 100vh;
  color: var(--land-ink);
  font-family: Montserrat, system-ui, sans-serif;
  overflow-x: hidden;
}

.land__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
}

.land__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.04);
  filter: saturate(1.05) contrast(1.05);
}

.land__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, rgb(7 11 20 / 0.72) 0%, rgb(7 11 20 / 0.88) 45%, #070b14 100%),
    radial-gradient(ellipse 80% 50% at 70% 10%, rgb(16 185 129 / 0.22), transparent 55%);
}

.land__nav,
main,
.land__foot {
  position: relative;
  z-index: 1;
}

.land__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: 1100px;
  margin: 0 auto;
  padding: 1.25rem 1.25rem 0;
}

.land__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  color: #fff;
  text-decoration: none;
  font-weight: 800;
  letter-spacing: -0.03em;
  font-size: 1.05rem;
}

.land__logo {
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 0.65rem;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.18);
}

.land__nav-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem 0.9rem;
}

.land__nav-links a {
  color: var(--land-muted);
  text-decoration: none;
  font-size: 0.88rem;
  font-weight: 600;
}

.land__nav-links a:hover {
  color: #fff;
}

.land__cta-sm {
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
    filter 0.15s ease,
    box-shadow 0.15s ease;
}

.land__cta-sm:hover {
  color: #04150e !important;
  filter: brightness(1.06);
  transform: translateY(-1px);
  box-shadow:
    0 0 0 1px rgba(110, 231, 183, 0.45),
    0 10px 24px rgba(16, 185, 129, 0.38);
}

.land__hero {
  max-width: 1100px;
  margin: 0 auto;
  padding: clamp(3.5rem, 12vh, 7rem) 1.25rem 3rem;
}

.land__eyebrow {
  margin: 0 0 0.75rem;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--land-accent);
}

.land__title {
  margin: 0;
  font-size: clamp(2.8rem, 9vw, 5.4rem);
  font-weight: 900;
  letter-spacing: -0.055em;
  line-height: 0.95;
  color: #fff;
  text-shadow: 0 12px 40px rgb(0 0 0 / 0.45);
  animation: land-rise 0.7s ease both;
}

.land__lead {
  margin: 1.15rem 0 0;
  max-width: 34rem;
  font-size: clamp(1rem, 2.2vw, 1.2rem);
  line-height: 1.55;
  color: var(--land-muted);
  animation: land-rise 0.7s ease 0.08s both;
}

.land__actions {
  display: flex;
  flex-wrap: wrap;
  margin-top: 1.85rem;
  animation: land-rise 0.7s ease 0.16s both;
}

.land__btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  overflow: hidden;
  isolation: isolate;
  min-height: 3.15rem;
  padding: 0.8rem 1.55rem 0.8rem 1.65rem;
  border-radius: 999px;
  font-weight: 800;
  font-size: 1.02rem;
  letter-spacing: -0.02em;
  text-decoration: none;
  border: 1px solid rgba(255, 255, 255, 0.18);
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease,
    filter 0.2s ease;
}

.land__btn:hover {
  transform: translateY(-2px) scale(1.02);
}

.land__btn:active {
  transform: translateY(0) scale(0.99);
}

.land__btn--primary {
  color: #04150e;
  background:
    linear-gradient(135deg, #6ee7b7 0%, #34d399 42%, #059669 100%);
  box-shadow:
    0 0 0 1px rgba(52, 211, 153, 0.35),
    0 14px 36px rgba(16, 185, 129, 0.38),
    0 4px 12px rgba(0, 0, 0, 0.35);
}

.land__btn--primary:hover {
  filter: brightness(1.06);
  box-shadow:
    0 0 0 1px rgba(110, 231, 183, 0.55),
    0 18px 44px rgba(16, 185, 129, 0.48),
    0 6px 14px rgba(0, 0, 0, 0.4);
}

.land__btn-glow {
  position: absolute;
  inset: -40% -20%;
  background: linear-gradient(
    115deg,
    transparent 30%,
    rgba(255, 255, 255, 0.45) 48%,
    transparent 62%
  );
  transform: translateX(-60%);
  animation: land-shine 2.8s ease-in-out infinite;
  pointer-events: none;
  z-index: 0;
}

.land__btn-label,
.land__btn-ico {
  position: relative;
  z-index: 1;
}

.land__btn-ico {
  transition: transform 0.2s ease;
}

.land__btn:hover .land__btn-ico {
  transform: translateX(3px);
}

@keyframes land-shine {
  0%,
  55% {
    transform: translateX(-70%);
  }
  100% {
    transform: translateX(70%);
  }
}

.land__section {
  max-width: 1100px;
  margin: 0 auto;
  padding: 1.5rem 1.25rem 2.5rem;
}

.land__h2 {
  margin: 0;
  font-size: clamp(1.35rem, 3vw, 1.75rem);
  font-weight: 800;
  letter-spacing: -0.03em;
}

.land__section-lead {
  margin: 0.45rem 0 0;
  color: var(--land-muted);
  max-width: 36rem;
  line-height: 1.5;
}

.land__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
  margin-top: 1.35rem;
}

@media (max-width: 720px) {
  .land__grid {
    grid-template-columns: 1fr;
  }
}

.land__card {
  --card-accent: #69f0ae;
  position: relative;
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 0.9rem;
  align-items: center;
  padding: 1.15rem 1.15rem;
  border-radius: 1.15rem;
  text-decoration: none;
  color: inherit;
  overflow: hidden;
  background:
    radial-gradient(
      ellipse 90% 80% at 0% 0%,
      color-mix(in srgb, var(--card-accent) 16%, transparent),
      transparent 55%
    ),
    rgba(255, 255, 255, 0.035);
  border: 1px solid color-mix(in srgb, var(--card-accent) 22%, rgba(255, 255, 255, 0.08));
  transition:
    border-color 0.2s ease,
    background 0.2s ease,
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

.land__card--green {
  --card-accent: #69f0ae;
}

.land__card--cyan {
  --card-accent: #4dd0e1;
}

.land__card--amber {
  --card-accent: #ffd54f;
}

.land__card--blue {
  --card-accent: #66c0f4;
}

.land__card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--card-accent) 55%, transparent);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.28);
  background:
    radial-gradient(
      ellipse 100% 90% at 0% 0%,
      color-mix(in srgb, var(--card-accent) 24%, transparent),
      transparent 58%
    ),
    rgba(255, 255, 255, 0.05);
}

.land__card-ico {
  display: inline-flex;
  width: 2.75rem;
  height: 2.75rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.85rem;
  flex-shrink: 0;
  color: var(--card-accent);
  background: color-mix(in srgb, var(--card-accent) 16%, transparent);
  border: 1px solid color-mix(in srgb, var(--card-accent) 32%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.land__card-body {
  min-width: 0;
}

.land__card h3 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.land__card p {
  margin: 0.35rem 0 0;
  color: var(--land-muted);
  font-size: 0.88rem;
  line-height: 1.45;
}

.land__card-arrow {
  display: inline-flex;
  color: var(--card-accent);
  opacity: 0.55;
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.land__card:hover .land__card-arrow {
  opacity: 1;
  transform: translateX(3px);
}

.land__section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.land__yt-link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: #ff6b6b;
  text-decoration: none;
  font-weight: 700;
  font-size: 0.9rem;
  padding: 0.45rem 0.8rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 82, 82, 0.35);
  background: rgba(255, 82, 82, 0.1);
}

.land__yt-link:hover {
  background: rgba(255, 82, 82, 0.18);
}

.land__videos-state {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1.25rem;
  color: var(--land-muted);
  font-size: 0.92rem;
}

.land__videos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.9rem;
  margin-top: 1.25rem;
}

@media (max-width: 900px) {
  .land__videos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .land__videos {
    grid-template-columns: 1fr;
  }
}

.land__video {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  text-decoration: none;
  color: inherit;
  border-radius: 0.9rem;
  transition: transform 0.15s ease;
}

.land__video:hover {
  transform: translateY(-2px);
}

.land__video-thumb {
  position: relative;
  display: block;
  aspect-ratio: 16 / 9;
  border-radius: 0.85rem;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(0, 0, 0, 0.35);
}

.land__video-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.land__video-play {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.28);
  color: #fff;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.land__video:hover .land__video-play {
  opacity: 1;
}

.land__video-title {
  font-size: 0.88rem;
  font-weight: 650;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.9);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.land__foot {
  max-width: 1100px;
  margin: 0 auto;
  padding: 1rem 1.25rem 2.5rem;
  color: var(--land-muted);
  font-size: 0.85rem;
}

.land__foot a {
  color: var(--land-accent);
}

@keyframes land-rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
