<script setup lang="ts">
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import SubtitleNavLink from "~/components/layout/SubtitleNavLink.vue";
/**
 * SEO landing — Google sitelink / zengin sonuç için crawlable anasayfa.
 * Girişli kullanıcı da burayı görebilir; panelden dönüş mümkün.
 */
import { collection, getDocs, type Db } from "~/data/docs";
import { resolveDiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import { CHANNEL_OWNER_UID } from "~/utils/games/channelOwnerGames";
import PwaInstallButton from "~/components/pwa/PwaInstallButton.vue";

definePageMeta({
  layout: false,
});

const { waitForAuth } = useAuthReady();
const { $db } = useNuxtApp();
const route = useRoute();
const isLoggedIn = ref(false);
const navOpen = ref(false);
const heroWords = tt("Oyun Takip Uygulaması").split(" ");

function closeNav() {
  navOpen.value = false;
}

watch(navOpen, (open) => {
  if (!import.meta.client) return;
  document.documentElement.style.overflow = open ? "hidden" : "";
});

watch(
  () => route.path,
  () => closeNav()
);

onUnmounted(() => {
  if (import.meta.client) {
    document.documentElement.style.overflow = "";
    window.removeEventListener("resize", syncShortCols);
  }
});

type TrendVideo = {
  id: string;
  title: string;
  thumb: string;
  url: string;
  publishedAt?: string | null;
  viewCount?: number;
  isShort?: boolean;
  channelId?: string;
  channelTitle?: string | null;
  channelThumb?: string | null;
  source?: "owner" | "community";
};

const videos = ref<TrendVideo[]>([]);
const shorts = ref<TrendVideo[]>([]);
const videosLoading = ref(true);
const videosError = ref("");
/** yt3.ggpht bazen referrer yüzünden 403 — kırılanları harf avatara düş */
const brokenChannelThumbs = reactive<Record<string, boolean>>({});

/** Sitede YouTube bağlı kullanıcı kanallarını topla (owner hariç). */
async function loadCommunityChannelIds(): Promise<string[]> {
  const db = $db as Db | undefined;
  if (!db) return [];
  try {
    const snap = await getDocs(collection(db, "registered_users"));
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const d of snap.docs) {
      const data = d.data() as Record<string, any>;
      const rowUid = String(data.uid || d.id).trim();
      if (!rowUid || rowUid === CHANNEL_OWNER_UID) continue;
      const privacy = resolveDiscoverPrivacy(data);
      if (!privacy.visible || !privacy.showPlatforms) continue;
      const yt = String(data.youtubeChannelId || "").trim();
      if (!yt.startsWith("UC") || yt.length < 10) continue;
      if (seen.has(yt)) continue;
      seen.add(yt);
      ids.push(yt);
    }
    // Her yenilemede farklı kanallar öne çıksın (çok kanal varsa rastgele 10)
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    }
    return ids.slice(0, 10);
  } catch {
    return [];
  }
}

async function loadTrendVideos() {
  videosLoading.value = true;
  videosError.value = "";
  try {
    const community = await loadCommunityChannelIds();
    const res = await $fetch<{
      videos?: TrendVideo[];
      shorts?: TrendVideo[];
    }>("/api/youtube-videos", {
      query: {
        maxResults: 6,
        // Satırı doldurmak için fazladan çek; ekranda sütun sayısı kadar gösterilir
        shortsMax: 12,
        ...(community.length ? { channels: community.join(",") } : {}),
      },
    });
    videos.value = res.videos || [];
    shorts.value = res.shorts || [];
  } catch (e: any) {
    videosError.value =
      e?.data?.message || e?.message || tt("Videolar yüklenemedi.");
    videos.value = [];
    shorts.value = [];
  } finally {
    videosLoading.value = false;
  }
}

/** 1.234 → "1,2 B", 3.400.000 → "3,4 Mn" */
function fmtViews(n: number) {
  const f = (x: number) =>
    x.toLocaleString(dateLocale(), { maximumFractionDigits: 1 });
  if (n >= 1_000_000_000) return `${f(n / 1_000_000_000)} ${isEnglish() ? "B" : "Mr"}`;
  if (n >= 1_000_000) return `${f(n / 1_000_000)} ${isEnglish() ? "M" : "Mn"}`;
  if (n >= 1_000) return `${f(n / 1_000)} ${isEnglish() ? "K" : "B"}`;
  return String(n);
}

/** Shorts ızgarası sütun sayısı (CSS breakpoint'leriyle aynı) — satır tam dolsun */
const shortCols = ref(6);
function syncShortCols() {
  const w = window.innerWidth;
  shortCols.value = w <= 480 ? 2 : w <= 720 ? 3 : w <= 1100 ? 4 : 6;
}
const shortsShown = computed(() => shorts.value.slice(0, shortCols.value));

onMounted(async () => {
  syncShortCols();
  window.addEventListener("resize", syncShortCols);
  loadTrendVideos();
  const uid = await waitForAuth();
  isLoggedIn.value = !!uid;
});
</script>

<template>
  <div class="land">
    <div class="land__bg" aria-hidden="true">
      <CommonDailyBackdrop class="land__bg-img" />
      <div class="land__veil" />
          </div>

    <header class="land__nav" :class="{ 'land__nav--open': navOpen }">
      <NuxtLink to="/" class="land__brand" :aria-label="tt('npmrungame anasayfa')">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          class="land__logo"
          width="40"
          height="40"
        />
        <span class="land__brand-text">
          <strong>npmrungame</strong>
          <small>{{ tt("Oyun Takip Uygulaması") }}</small>
        </span>
      </NuxtLink>

      <button
        type="button"
        class="land__menu-btn"
        :aria-expanded="navOpen"
        aria-controls="land-nav-panel"
        :aria-label="navOpen ? tt('Menüyü kapat') : tt('Menüyü aç')"
        @click="navOpen = !navOpen"
      >
        <v-icon :icon="navOpen ? 'mdi-close' : 'mdi-menu'" size="22" />
      </button>

      <nav class="land__nav-links land__nav-links--desktop" :aria-label="tt('Ana menü')">
        <GiftNavLink chip />
        <SubtitleNavLink chip />
        <NuxtLink to="/kesfet">{{ tt("Keşfet") }}</NuxtLink>
        <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
        <NuxtLink
          v-if="isLoggedIn"
          to="/dashboard"
          class="land__cta-sm"
        >
          <v-icon icon="mdi-view-dashboard-outline" size="16" />
          {{ tt("Panele dön") }}
        </NuxtLink>
        <NuxtLink v-else to="/basla" class="land__cta-sm">
          <v-icon icon="mdi-rocket-launch" size="16" />
          {{ tt("Başla") }}
        </NuxtLink>
      </nav>
    </header>

    <div
      v-if="navOpen"
      id="land-nav-panel"
      class="land__nav-sheet"
      role="dialog"
      aria-modal="true"
      :aria-label="tt('Menü')"
    >
      <div class="land__nav-sheet__head">
        <NuxtLink to="/" class="land__brand" @click="closeNav">
          <img
            src="/media/brand/oyuntakip-logo.png"
            alt=""
            class="land__logo"
            width="40"
            height="40"
          />
          <span class="land__brand-text">
            <strong>npmrungame</strong>
            <small>{{ tt("Oyun Takip Uygulaması") }}</small>
          </span>
        </NuxtLink>
        <button
          type="button"
          class="land__menu-btn"
          :aria-label="tt('Menüyü kapat')"
          @click="closeNav"
        >
          <v-icon icon="mdi-close" size="22" />
        </button>
                </div>
      <nav class="land__nav-sheet__links" :aria-label="tt('Mobil menü')">
        <NuxtLink to="/kesfet" @click="closeNav">{{ tt("Keşfet") }}</NuxtLink>
        <GiftNavLink @click="closeNav" />
        <SubtitleNavLink @click="closeNav" />
        <NuxtLink to="/en-cok-oynananlar" @click="closeNav">{{ tt("En çok oynananlar") }}</NuxtLink>
        <NuxtLink
          v-if="isLoggedIn"
          to="/dashboard"
          class="land__cta-sm"
          @click="closeNav"
        >
          <v-icon icon="mdi-view-dashboard-outline" size="16" />
          {{ tt("Panele dön") }}
        </NuxtLink>
        <NuxtLink v-else to="/basla" class="land__cta-sm" @click="closeNav">
          <v-icon icon="mdi-rocket-launch" size="16" />
          {{ tt("Başla") }}
        </NuxtLink>
      </nav>
      <div class="land__nav-sheet__prefs">
        <CommonAppPreferences variant="inline" />
              </div>
              </div>

    <main>
      <section class="land__hero">
        <div class="land__hero-copy">
        <p class="land__eyebrow">{{ tt("Oyun takip · başarım · oynama süresi") }}</p>
        <h1 class="land__title">
          <span class="land__title-main" :aria-label="tt('Oyun Takip Uygulaması')">
            <span
              v-for="(word, i) in heroWords"
              :key="word"
              class="land__word"
              :style="{ '--i': i }"
              aria-hidden="true"
              >{{ word }}</span
            >
          </span>
        </h1>
        <p class="land__lead">
          {{ tt("Tüm platformlardaki") }}
          <span class="land__chip"
            ><v-icon icon="mdi-gamepad-variant-outline" size="15" />{{ tt("oyunların") }}</span
          >,
          <span class="land__chip"
            ><v-icon icon="mdi-trophy-outline" size="15" />{{ tt("başarımların") }}</span
          >
          {{ tt("ve") }}
          <span class="land__chip"
            ><v-icon icon="mdi-clock-outline" size="15" />{{ tt("oynama sürelerin") }}</span
          >
          {{ tt("tek panelde. Kaç saat oynadığını, hangi seviyede olduğunu gör; oyuncu kartını paylaş ve diğer oyuncularla kıyasla.") }}
        </p>
        <div class="land__actions">
          <NuxtLink
            v-if="isLoggedIn"
            to="/dashboard"
            class="land__btn land__btn--primary"
          >
            <span class="land__btn-glow" aria-hidden="true" />
            <span class="land__btn-label">{{ tt("Panele dön") }}</span>
            <v-icon icon="mdi-arrow-right" size="20" class="land__btn-ico" />
          </NuxtLink>
          <NuxtLink v-else to="/basla" class="land__btn land__btn--primary">
            <span class="land__btn-glow" aria-hidden="true" />
            <span class="land__btn-label">{{ tt("Başla") }}</span>
            <v-icon icon="mdi-arrow-right" size="20" class="land__btn-ico" />
          </NuxtLink>
          <NuxtLink to="/kesfet" class="land__btn land__btn--ghost">
            <v-icon icon="mdi-compass-outline" size="18" />
            <span class="land__btn-label">{{ tt("Keşfet") }}</span>
          </NuxtLink>
          </div>
        <PwaInstallButton />
        </div>
        <div class="land__hero-visual">
          <LandingHeroFlow />
        </div>
      </section>

      <LandingBanner
        :cta-to="isLoggedIn ? '/dashboard' : '/basla'"
        :cta-label="isLoggedIn ? tt('Panele dön') : tt('Takibe başla')"
      />

      <section class="land__section" aria-labelledby="land-identity">
        <LandingIdentity :logged-in="isLoggedIn" />
      </section>

      <section class="land__section" aria-labelledby="land-fit">
        <LandingPlayFit :logged-in="isLoggedIn" />
      </section>

      <section class="land__section" aria-labelledby="land-guides">
        <LandingGuides :logged-in="isLoggedIn" />
      </section>

      <section class="land__section" aria-labelledby="land-feat">
        <LandingFeatures :logged-in="isLoggedIn" />
      </section>

      <section class="land__section" aria-labelledby="land-videos">
        <div class="land__section-head">
          <h2 id="land-videos" class="land__h2">{{ tt("Trend videolar") }}</h2>
        </div>
        <p class="land__section-lead">
          {{ tt("npmrungame ve sitede YouTube bağlayanların en çok izlenenleri — eşit platform.") }}
        </p>

        <div v-if="videosLoading" class="land__videos-state">
          <v-progress-circular
            indeterminate
            color="#34d399"
            size="28"
            width="3"
          />
          <span>{{ tt("Videolar yükleniyor…") }}</span>
        </div>
        <p v-else-if="videosError" class="land__videos-state">
          {{ videosError }}
        </p>
        <template v-else>
          <div class="land__videos">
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
              <span v-if="v.channelTitle" class="land__video-channel">
                <img
                  v-if="v.channelThumb && !brokenChannelThumbs[v.id]"
                  :src="v.channelThumb"
                  alt=""
                  class="land__video-channel-av"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="brokenChannelThumbs[v.id] = true"
                />
                <span
                  v-else
                  class="land__video-channel-av land__video-channel-av--fb"
                  aria-hidden="true"
                  >{{ v.channelTitle.slice(0, 1) }}</span
                >
                <span class="land__video-channel-name">{{
                  v.channelTitle
            }}</span>
                <span
                  v-if="v.viewCount"
                  class="land__video-views"
                  :title="tt(`{0} görüntülenme`, [v.viewCount.toLocaleString('tr-TR')])"
                >
                  <v-icon icon="mdi-eye-outline" size="14" />
                  {{ fmtViews(v.viewCount) }}
                </span>
              </span>
            </a>
          </div>

          <div
            v-if="shorts.length"
            class="land__shorts-wrap"
            aria-labelledby="land-shorts"
          >
            <div class="land__section-head land__section-head--tight">
              <h3 id="land-shorts" class="land__h3">{{ tt("Trend shortslar") }}</h3>
            </div>
            <div class="land__shorts">
              <a
                v-for="s in shortsShown"
                :key="s.id"
                class="land__short"
                :href="`https://www.youtube.com/shorts/${s.id}`"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span class="land__short-thumb">
                  <img :src="s.thumb" :alt="s.title" loading="lazy" />
                  <span class="land__short-label">Shorts</span>
                </span>
                <span class="land__video-title">{{ s.title }}</span>
                <span v-if="s.channelTitle" class="land__video-channel">
                  <img
                    v-if="s.channelThumb && !brokenChannelThumbs[s.id]"
                    :src="s.channelThumb"
                    alt=""
                    class="land__video-channel-av"
                    loading="lazy"
                    referrerpolicy="no-referrer"
                    @error="brokenChannelThumbs[s.id] = true"
                  />
                  <span
                    v-else
                    class="land__video-channel-av land__video-channel-av--fb"
                    aria-hidden="true"
                    >{{ s.channelTitle.slice(0, 1) }}</span
                  >
                  <span class="land__video-channel-name">{{
                    s.channelTitle
                  }}</span>
                </span>
              </a>
          </div>
        </div>
        </template>
      </section>

      <section class="land__section" aria-labelledby="land-buddy">
        <LandingGameBuddy />
      </section>
    </main>

    <footer class="land__foot">
      <div class="land__foot-inner">
        <div class="land__foot-brand">
          <NuxtLink to="/" class="land__foot-logo" :aria-label="tt('npmrungame anasayfa')">
            <img
              src="/media/brand/oyuntakip-logo.png"
              alt=""
              width="44"
              height="44"
            />
            <span>npmrungame</span>
          </NuxtLink>
          <p>
            {{ tt("Steam, PlayStation, Xbox, Epic ve Nintendo oyunların, başarımların ve oynama sürelerin tek yerde.") }}
          </p>
          <NuxtLink to="/indir" class="land__foot-app">
            <v-icon icon="mdi-microsoft-windows" size="18" />
            {{ tt("Masaüstü uygulamasını indir") }}
          </NuxtLink>
        </div>

        <div class="land__foot-cols">
          <div class="land__foot-col">
            <h4>{{ tt("Keşfet") }}</h4>
            <NuxtLink to="/kesfet">{{ tt("Oyuncular") }}</NuxtLink>
            <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
            <NuxtLink to="/basla">{{ tt("Başla") }}</NuxtLink>
        </div>
          <div class="land__foot-col">
            <h4>{{ tt("Kaynaklar") }}</h4>
            <NuxtLink to="/rehber">{{ tt("Rehber") }}</NuxtLink>
            <NuxtLink to="/hakkimizda">{{ tt("Hakkımızda") }}</NuxtLink>
            <NuxtLink to="/iletisim">{{ tt("İletişim") }}</NuxtLink>
            <NuxtLink v-if="isLoggedIn" to="/dashboard">Panel</NuxtLink>
            <NuxtLink v-else to="/basla">{{ tt("Panele gir") }}</NuxtLink>
          </div>
        </div>
      </div>

      <div class="land__foot-bar">
        <div class="land__foot-bar-left">
          <span>© {{ new Date().getFullYear() }} npmrungame</span>
          <span class="land__foot-bar-dot" aria-hidden="true" />
          <span>
            <a
              href="https://gokhankatar.dev"
              class="land__foot-author"
              target="_blank"
              rel="noopener"
              >Gökhan Katar</a
            >
            {{ tt("tarafından geliştirildi") }}
          </span>
          </div>
        <div class="land__foot-prefs">
          <CommonAppPreferences variant="inline" />
        </div>
        <nav class="land__foot-legal" :aria-label="tt('Yasal linkler')">
          <NuxtLink to="/gizlilik">{{ tt("Gizlilik") }}</NuxtLink>
          <NuxtLink to="/kullanim-kosullari">{{ tt("Koşullar") }}</NuxtLink>
          <NuxtLink to="/cerez-politikasi">{{ tt("Çerezler") }}</NuxtLink>
        </nav>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.land {
  --land-ink: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  --land-muted: rgb(var(--ink) / 0.68);
  --land-accent: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  --land-accent-2: color-mix(in srgb, #10b981 var(--gk), var(--gb));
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
    linear-gradient(180deg, color-mix(in srgb, rgb(7 11 20 / 0.72) var(--dk), rgb(245 247 250 / 0.82)) 0%, color-mix(in srgb, rgb(7 11 20 / 0.88) var(--dk), rgb(245 247 250 / 0.98)) 45%, color-mix(in srgb, #070b14 var(--dk), rgb(245 247 250 / 1)) 100%),
    radial-gradient(ellipse 80% 50% at 70% 10%, color-mix(in srgb, rgb(16 185 129 / 0.22) var(--gk), rgb(37 99 235 / 0.22)), transparent 55%);
}

.land__nav,
main,
.land__foot {
  position: relative;
  z-index: 1;
}

.land__nav {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: max(1100px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1.25rem 1.25rem 0;
}

.land__menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  margin-left: auto;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.16);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  cursor: pointer;
  position: relative;
  z-index: 60;
}

.land__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  text-decoration: none;
  font-weight: 800;
  letter-spacing: -0.03em;
  font-size: 1.05rem;
}

.land__brand-text {
  display: grid;
  gap: 0.05rem;
  line-height: 1.1;
}

.land__brand-text strong {
  font-size: 1.05rem;
  font-weight: 850;
  letter-spacing: -0.03em;
}

.land__brand-text small {
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--land-accent);
}

.land__logo {
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 50%;
  object-fit: cover;
  border: 0;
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
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.land__nav-sheet {
  display: none;
}

@media (max-width: 720px) {
  .land__menu-btn {
    display: inline-flex;
  }

  .land__nav-links--desktop {
    display: none !important;
  }

  .land__nav-sheet {
    display: flex;
    flex-direction: column;
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    min-height: 100dvh;
    z-index: 50;
    padding: 1.15rem 1.25rem 2rem;
    background: color-mix(in srgb, #070b14 var(--dk), #fff);
    box-sizing: border-box;
  }

  .land__nav-sheet__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  .land__nav-sheet__links {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    flex: 1;
  }

  .land__nav-sheet__links a {
    display: flex;
    align-items: center;
    padding: 1rem 1rem;
    border-radius: 0.9rem;
    color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
    text-decoration: none;
    font-size: 1.15rem;
    font-weight: 750;
    letter-spacing: -0.02em;
    border: 1px solid rgb(var(--ink) / 0.08);
    background: rgb(var(--ink) / 0.03);
  }

  .land__nav-sheet__links a:hover {
    background: rgb(var(--ink) / 0.06);
  }

  .land__nav-sheet__links .land__cta-sm {
    justify-content: center;
    margin-top: 0.75rem;
    min-height: 3rem;
    border-radius: 0.9rem;
    color: color-mix(in srgb, #04150e var(--gk), #fff) !important;
    background: linear-gradient(
      135deg,
      color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)) 0%,
      color-mix(in srgb, #34d399 var(--gk), var(--gb)) 45%,
      color-mix(in srgb, #10b981 var(--gk), var(--gb)) 100%
    ) !important;
    border: 1px solid rgb(var(--ink) / 0.22);
    box-shadow:
      0 0 0 1px color-mix(in srgb, rgba(52, 211, 153, 0.25) var(--gk), rgb(37 99 235 / 0.25)),
      0 8px 20px color-mix(in srgb, rgba(16, 185, 129, 0.28) var(--gk), rgb(37 99 235 / 0.28));
  }

  .land__nav-sheet__links .land__cta-sm :deep(.v-icon) {
    color: #04150e;
  }

  .land__nav-sheet__prefs {
    margin-top: auto;
    padding-top: 1.25rem;
    padding-bottom: env(safe-area-inset-bottom, 0);
  }
}

.land__cta-sm {
  display: inline-flex !important;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.95rem 0.45rem 0.75rem;
  border-radius: 999px;
  font-weight: 800 !important;
  letter-spacing: -0.02em;
  color: color-mix(in srgb, #04150e var(--gk), #fff) !important;
  background: linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)) 0%, color-mix(in srgb, #34d399 var(--gk), var(--gb)) 45%, color-mix(in srgb, #10b981 var(--gk), var(--gb)) 100%);
  border: 1px solid rgb(var(--ink) / 0.22);
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(52, 211, 153, 0.25) var(--gk), rgb(37 99 235 / 0.25)),
    0 8px 20px color-mix(in srgb, rgba(16, 185, 129, 0.28) var(--gk), rgb(37 99 235 / 0.28));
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
    0 0 0 1px color-mix(in srgb, rgba(110, 231, 183, 0.45) var(--gk), rgb(37 99 235 / 0.45)),
    0 10px 24px color-mix(in srgb, rgba(16, 185, 129, 0.38) var(--gk), rgb(37 99 235 / 0.38));
}

.land__hero {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  align-items: center;
  gap: 2rem 3rem;
  max-width: max(1100px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: clamp(3.5rem, 12vh, 7rem) 1.25rem 3rem;
}

.land__hero-copy {
  min-width: 0;
}

.land__hero-visual {
  min-width: 0;
}

@media (max-width: 900px) {
  .land__hero {
    grid-template-columns: minmax(0, 1fr);
  }

  .land__hero-visual {
    max-width: 26rem;
    width: 100%;
    margin-inline: auto;
  }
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
  display: grid;
  gap: 0.35rem;
  margin: 0;
}

.land__title-main {
  display: block;
  font-size: clamp(2.35rem, 8.2vw, 5rem);
  font-weight: 900;
  letter-spacing: -0.055em;
  line-height: 1.02;
  max-width: 14ch;
}

.land__word {
  display: inline-block;
  margin-right: 0.22em;
  padding-bottom: 0.06em;
  /* parlama (yatay) + dikey gradient */
  background:
    linear-gradient(
      105deg,
      transparent 38%,
      rgb(var(--ink) / calc(0.95 + var(--ia))) 50%,
      transparent 62%
    )
      -150% 0 / 250% 100% no-repeat,
    linear-gradient(180deg, color-mix(in oklab, #fff var(--tn), #0f172a) 18%, color-mix(in oklab, #a7f3d0 var(--gk), var(--gt)) 78%, color-mix(in oklab, #34d399 var(--gk), var(--gt)) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  opacity: 0;
  animation:
    land-word-in 0.85s cubic-bezier(0.2, 0.8, 0.2, 1) both,
    land-word-shine 1.4s ease-in-out both,
    land-word-shine 5s ease-in-out infinite;
  animation-delay:
    calc(0.15s + var(--i) * 0.14s),
    calc(0.9s + var(--i) * 0.16s),
    calc(4s + var(--i) * 0.16s);
}

@keyframes land-word-in {
  from {
    opacity: 0;
    transform: translateY(0.5em) scale(0.96);
    filter: blur(14px);
    letter-spacing: 0.08em;
  }
  to {
    opacity: 1;
    transform: none;
    filter: blur(0);
    letter-spacing: -0.055em;
  }
}

@keyframes land-word-shine {
  from {
    background-position:
      -150% 0,
      0 0;
  }
  to {
    background-position:
      250% 0,
      0 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .land__word {
    animation: none;
    opacity: 1;
  }
}

.land__lead {
  margin: 1.15rem 0 0;
  max-width: 34rem;
  font-size: clamp(1rem, 2.2vw, 1.2rem);
  line-height: 1.55;
  color: var(--land-muted);
  animation: land-rise 0.7s ease 0.08s both;
}

.land__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  margin: 0.12rem 0;
  padding: 0.12rem 0.6rem 0.12rem 0.45rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgb(52 211 153 / 0.12) var(--gk), rgb(37 99 235 / 0.12));
  color: color-mix(in oklab, #d1fae5 var(--gk), var(--gt));
  font-size: 0.92em;
  font-weight: 700;
  line-height: 1.5;
  white-space: nowrap;
  vertical-align: baseline;
}

.land__chip .v-icon {
  color: var(--land-accent);
}

.land__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem;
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
  border: 1px solid rgb(var(--ink) / 0.18);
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
  color: color-mix(in srgb, #04150e var(--gk), #fff);
  background:
    linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)) 0%, color-mix(in srgb, #34d399 var(--gk), var(--gb)) 42%, color-mix(in srgb, #059669 var(--gk), var(--gb)) 100%);
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35)),
    0 14px 36px color-mix(in srgb, rgba(16, 185, 129, 0.38) var(--gk), rgb(37 99 235 / 0.38)),
    0 4px 12px rgb(0 0 0 / calc(0.35 * var(--sh)));
}

.land__btn--primary:hover {
  filter: brightness(1.06);
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(110, 231, 183, 0.55) var(--gk), rgb(37 99 235 / 0.55)),
    0 18px 44px color-mix(in srgb, rgba(16, 185, 129, 0.48) var(--gk), rgb(37 99 235 / 0.48)),
    0 6px 14px rgb(0 0 0 / calc(0.4 * var(--sh)));
}

.land__btn--ghost {
  gap: 0.45rem;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  background: color-mix(in srgb, rgba(8, 14, 24, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  border-color: rgba(148, 163, 184, 0.35);
  box-shadow: 0 10px 28px rgb(0 0 0 / calc(0.28 * var(--sh)));
}

.land__btn--ghost:hover {
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.5) var(--gk), rgb(37 99 235 / 0.5));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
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
  max-width: max(1100px * var(--wide-k, 1), var(--wide-min, 0px));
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

.land__section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.land__section-head--tight {
  margin-top: 2rem;
}

.land__h3 {
  margin: 0;
  font-size: clamp(1.1rem, 2.4vw, 1.35rem);
  font-weight: 800;
  letter-spacing: -0.02em;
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
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--shade) / calc(0.35 * var(--sh)));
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
  background: rgb(var(--shade) / calc(0.28 * var(--sh)));
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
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
  color: rgb(var(--ink) / calc(0.9 + var(--ia)));
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.land__video-channel {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: -0.15rem;
  min-width: 0;
  width: 100%;
}

/* görüntülenme: kanal adıyla aynı satırda, en sağda */
.land__video-views {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-left: auto;
  flex-shrink: 0;
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--land-muted);
  font-variant-numeric: tabular-nums;
}

.land__video-channel-av {
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
  border: 1px solid rgb(var(--ink) / 0.14);
}

.land__video-channel-av--fb {
  display: inline-grid;
  place-items: center;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.18) var(--gk), rgb(37 99 235 / 0.18));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
}

.land__video-channel-name {
  font-size: 0.78rem;
  font-weight: 650;
  color: var(--land-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.land__shorts-wrap {
  margin-top: 0.25rem;
}

.land__shorts {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: 1rem;
}

@media (max-width: 1100px) {
  .land__shorts {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .land__shorts {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 480px) {
  .land__shorts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.land__short {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  text-decoration: none;
  color: inherit;
  transition: transform 0.15s ease;
}

.land__short:hover {
  transform: translateY(-2px);
}

.land__short-thumb {
  position: relative;
  display: block;
  aspect-ratio: 9 / 16;
  border-radius: 0.85rem;
  overflow: hidden;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--shade) / calc(0.35 * var(--sh)));
}

.land__short-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.land__short-label {
  position: absolute;
  bottom: 0.4rem;
  left: 0.4rem;
  font-size: 0.65rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 0.15rem 0.4rem;
  border-radius: 0.35rem;
  color: #fff;
  background: rgba(255, 0, 0, 0.82);
}

.land__foot {
  margin-top: 1rem;
  border-top: 1px solid rgb(var(--ink) / 0.08);
  background:
    linear-gradient(180deg, transparent, color-mix(in srgb, rgba(5, 10, 18, 0.55) var(--dk), rgb(255 255 255 / 0.8)) 30%),
    radial-gradient(
      ellipse 70% 80% at 15% 100%,
      rgba(16, 185, 129, 0.12),
      transparent 55%
    );
}

.land__foot-inner {
  max-width: max(1100px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 2.75rem 1.25rem 1.75rem;
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 2.5rem 3rem;
  align-items: start;
}

@media (max-width: 720px) {
  .land__foot-inner {
    grid-template-columns: 1fr;
    gap: 2rem;
    padding-top: 2.25rem;
  }
}

.land__foot-brand {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  max-width: 22rem;
}

.land__foot-logo {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  text-decoration: none;
  color: var(--land-ink);
  font-weight: 800;
  font-size: 1.05rem;
  letter-spacing: -0.03em;
  width: fit-content;
}

.land__foot-logo img {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.7rem;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.14);
  box-shadow: 0 8px 20px rgb(0 0 0 / calc(0.35 * var(--sh)));
}

.land__foot-app {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 0.55rem;
  padding: 0.6rem 0.95rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.18);
  background: rgb(var(--ink) / 0.05);
  color: inherit;
  font-size: 0.88rem;
  font-weight: 700;
  text-decoration: none;
}
.land__foot-app:hover {
  background: rgb(var(--ink) / 0.1);
}
.land__foot-brand > p {
  margin: 0;
  color: var(--land-muted);
  font-size: 0.9rem;
  line-height: 1.55;
}

.land__foot-cols {
  display: grid;
  /* Sütunlar içeriğe göre daralır; en sağ sütunun sağ kenarı alttaki
     "Çerezler" ile aynı hizada biter */
  grid-template-columns: repeat(2, max-content);
  justify-content: end;
  gap: 1.5rem 3.5rem;
}

@media (max-width: 720px) {
  .land__foot-cols {
    justify-content: start;
    gap: 1.5rem 2.5rem;
  }
}

.land__foot-col {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.land__foot-col h4 {
  margin: 0 0 0.25rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.45) var(--tn), rgb(11 18 32 / 0.65));
}

.land__foot-col a {
  color: color-mix(in oklab, rgba(232, 238, 247, 0.82) var(--tn), rgb(11 18 32 / 1));
  text-decoration: none;
  font-size: 0.92rem;
  font-weight: 600;
  width: fit-content;
  transition:
    color 0.15s ease,
    transform 0.15s ease;
}

.land__foot-col a:hover {
  color: var(--land-accent);
  transform: translateX(2px);
}

.land__foot-bar {
  max-width: max(1100px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1rem 1.25rem 2rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 1rem;
  border-top: 1px solid rgb(var(--ink) / 0.06);
  color: color-mix(in oklab, rgba(232, 238, 247, 0.42) var(--tn), rgb(11 18 32 / 0.62));
  font-size: 0.8rem;
}

.land__foot-bar-left {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem 0.75rem;
}

.land__foot-author {
  color: var(--land-accent, #34d399);
  font-weight: 700;
  text-decoration: none;
}

.land__foot-author:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.land__foot-bar-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.55) var(--gk), rgb(37 99 235 / 0.55));
}

.land__foot-prefs {
  flex: 0 1 15.5rem;
  min-width: 13rem;
  margin-left: auto;
}
@media (max-width: 680px) {
  .land__foot-prefs {
    flex-basis: 100%;
  }
  /* Yukarı çık düğmesi linklerin üstüne gelmesin */
  .land__foot-bar {
    padding-bottom: 5rem;
  }
}

.land__foot-legal {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.75rem;
}

.land__foot-legal a {
  color: color-mix(in oklab, rgba(232, 238, 247, 0.38) var(--tn), rgb(11 18 32 / 0.58));
  text-decoration: none;
  font-size: 0.72rem;
  font-weight: 650;
}

.land__foot-legal a:hover {
  color: var(--land-accent, #34d399);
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
