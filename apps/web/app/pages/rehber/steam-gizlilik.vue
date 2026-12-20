<script setup lang="ts">
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import GuideContactCta from "~/components/layout/GuideContactCta.vue";
definePageMeta({
  layout: false,
});

useSeoMeta({
  title: tt("Steam gizlilik ayarları rehberi | npmrungame"),
  description:
    tt("Steam istek listesi, başarımlar ve oyun detaylarını npmrungame panelinde görmek için gizlilik ayarlarını nasıl herkese açık yaparsın — adım adım."),
  ogTitle: tt("Steam gizlilik ayarları rehberi | npmrungame"),
  ogDescription:
    tt("İstek listesi ve başarımların panelde görünmesi için Steam profil gizliliği nasıl açılır."),
});

const steps = [
  {
    n: "1",
    title: tt("Steam gizlilik sayfasını aç"),
    body: tt("Steam istemcisinde veya tarayıcıda profil gizlilik ayarlarına gir."),
    link: "https://steamcommunity.com/my/edit/settings",
    linkLabel: "steamcommunity.com/my/edit/settings",
  },
  {
    n: "2",
    title: "My profile → Public",
    body: tt("Profilin en azından Public olsun. Friends Only / Private ise API çoğu veriyi vermez."),
  },
  {
    n: "3",
    title: tt("Oyun detayları → Herkese Açık"),
    body: tt("Bu tek ayar hem istek listesini, hem başarımları / platini, hem oyun süresini açar. Friends Only / Sadece arkadaşlar yetmez."),
  },
  {
    n: "4",
    title: tt("(İsteğe bağlı) Oynama süresini gizleme kutusunu işaretleme"),
    body: tt("“Oynama süremi her zaman gizli tut” kutusu işaretliyse saatler gelmez; başarımlar / istek listesi için asıl kritik olan yine Oyun detayları = Public."),
  },
  {
    n: "5",
    title: tt("Panele dönüp yenile"),
    body: tt("npmrungame’de Steam sayfasını veya backlog’u yenile. Değişiklik bazen 1–2 dakika sürebilir."),
  },
] as const;

const checklist = [
  {
    title: tt("Başarımlar / platin görünmüyor"),
    need: tt("Oyun detayları = Herkese Açık"),
  },
  {
    title: tt("İstek listesi boş geliyor"),
    need: tt("Oyun detayları = Herkese Açık (ayrı Wishlist yok)"),
  },
  {
    title: tt("Kütüphane / saatler eksik"),
    need: tt("Profilim + Oyun detayları = Public; süre gizleme kutusu kapalı"),
  },
  {
    title: tt("Arkadaş listesi yok"),
    need: tt("Arkadaş listesi = Herkese Açık (isteğe bağlı)"),
  },
] as const;
</script>

<template>
  <div class="guide">
    <div class="guide__bg" aria-hidden="true">
      <CommonDailyBackdrop class="guide__bg-img" />
      <div class="guide__veil" />
    </div>

    <header class="guide__nav">
      <NuxtLink to="/" class="guide__brand" :aria-label="tt('npmrungame anasayfa')">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          width="40"
          height="40"
        />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="guide__nav-links pnm-desktop" :aria-label="tt('Ana menü')">
        <NuxtLink to="/rehber">{{ tt("Rehberler") }}</NuxtLink>
        <NuxtLink to="/dashboard/platforms/steam">Steam hub</NuxtLink>
        <NuxtLink to="/basla" class="guide__cta-sm">
          <v-icon icon="mdi-rocket-launch" size="16" />
          {{ tt("Başla") }}
        </NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="guide__main">
      <section class="guide__hero">
        <p class="guide__eyebrow">{{ tt("Rehber · Steam") }}</p>
        <h1>{{ tt("Steam gizlilik ayarları") }}</h1>
        <p class="guide__lead">
          {{ tt("Panelde başarımlar, platin ve istek listesi görünmüyorsa sorun büyük ihtimalle Steam tarafında. Ayrı bir “İstek listesi” ayarı") }}
          <strong>{{ tt("yok") }}</strong> {{ tt("— istek listesi") }}
          <strong>{{ tt("Oyun detayları (Game details)") }}</strong> {{ tt("ile birlikte gelir. Bunu") }} <strong>{{ tt("Herkese Açık / Public") }}</strong> {{ tt("yap; Friends Only yetmez.") }}
        </p>
        <div class="guide__actions">
          <a
            href="https://steamcommunity.com/my/edit/settings"
            class="guide__btn"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ tt("Steam gizlilik ayarlarını aç") }}
            <v-icon icon="mdi-open-in-new" size="18" />
          </a>
          <NuxtLink to="/dashboard/platforms/steam" class="guide__btn-ghost">
            {{ tt("Steam hub’a dön") }}
          </NuxtLink>
        </div>
      </section>

      <section class="guide__answer">
        <h2>{{ tt("Kısa cevap") }}</h2>
        <ul>
          <li>
            <strong>{{ tt("İstek listesi + başarımlar + platin") }}</strong> →
            <em>{{ tt("Oyun detayları / Game details = Herkese Açık") }}</em>
          </li>
          <li>
            {{ tt("Ayrı “Wishlist gizliliği” satırı yok; Steam açıklamasında da yazıyor: oyunlar, istek listesi, başarımlar, oynama süresi bu kategoride.") }}
          </li>
          <li>
            <em>{{ tt("Profilim") }}</em> {{ tt("de Herkese Açık olsun; Private bırakırsan bağlasan bile veri gelmez.") }}
          </li>
        </ul>
      </section>

      <section class="guide__steps">
        <h2>{{ tt("Adım adım") }}</h2>
        <ol>
          <li v-for="s in steps" :key="s.n" class="guide__step">
            <span class="guide__step-n" aria-hidden="true">{{ s.n }}</span>
            <div>
              <h3>{{ s.title }}</h3>
              <p>{{ s.body }}</p>
              <a
                v-if="s.link"
                :href="s.link"
                class="guide__inline-link"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ s.linkLabel }}
                <v-icon icon="mdi-open-in-new" size="14" />
              </a>
            </div>
          </li>
        </ol>
      </section>

      <section class="guide__check">
        <h2>{{ tt("Ne bozuldu → ne açacaksın") }}</h2>
        <div class="guide__check-grid">
          <article v-for="c in checklist" :key="c.title" class="guide__check-card">
            <h3>{{ c.title }}</h3>
            <p>{{ c.need }}</p>
          </article>
        </div>
      </section>

      <section class="guide__note">
        <v-icon icon="mdi-information-outline" size="22" />
        <div>
          <h2>{{ tt("Neden Public?") }}</h2>
          <p>
            {{ tt("Steam Web API, arkadaş-only veriyi uygulamalara vermez. npmrungame senin hesabına “içeriden” girmez; sadece Steam’in herkese açık bıraktığın özetini okur. İstediğin zaman tekrar Friends Only / Private yapabilirsin.") }}
          </p>
        </div>
      </section>

      <GuideContactCta />
    </main>
  </div>
</template>

<style scoped>
.guide {
  --g-text: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  --g-muted: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  --g-accent: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  position: relative;
  min-height: 100vh;
  color: var(--g-text);
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
}

.guide__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.guide__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: saturate(0.85) brightness(0.45);
}

.guide__veil {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse 70% 50% at 20% 0%, rgba(102, 192, 244, 0.18), transparent 55%),
    linear-gradient(180deg, color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(245 247 250 / 0.65)), color-mix(in srgb, rgba(8, 12, 22, 0.92) var(--dk), rgb(245 247 250 / 1)));
}

.guide__nav,
.guide__main {
  position: relative;
  z-index: 1;
}

.guide__nav {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  max-width: max(920px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1.1rem 1.25rem;
}

.guide__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: inherit;
  text-decoration: none;
  font-weight: 850;
}

.guide__brand img {
  border-radius: 0.55rem;
}

.guide__nav-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  align-items: center;
}

.guide__nav-links a {
  color: var(--g-muted);
  text-decoration: none;
  font-size: 0.88rem;
  font-weight: 700;
}

.guide__cta-sm {
  display: inline-flex !important;
  align-items: center;
  gap: 0.3rem;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  background: rgba(102, 192, 244, 0.16);
  color: color-mix(in oklab, #d7eefc var(--tn), #0f172a) !important;
}

.guide__main {
  max-width: max(920px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1rem 1.25rem 4rem;
}

.guide__eyebrow {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 850;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--g-accent);
}

.guide__hero h1,
.guide__steps h2,
.guide__check h2,
.guide__answer h2,
.guide__note h2 {
  margin: 0.35rem 0 0;
  font-weight: 900;
  letter-spacing: -0.03em;
}

.guide__hero h1 {
  font-size: clamp(1.85rem, 4vw, 2.6rem);
}

.guide__lead {
  margin: 0.85rem 0 0;
  max-width: 40rem;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  line-height: 1.6;
  font-size: 1.02rem;
}

.guide__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  margin-top: 1.25rem;
}

.guide__btn,
.guide__btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.6rem;
  padding: 0.55rem 1.05rem;
  border-radius: 999px;
  font-weight: 800;
  text-decoration: none;
}

.guide__btn {
  background: color-mix(in srgb, #1b2838 var(--dk), #fff);
  border: 1px solid rgba(102, 192, 244, 0.45);
  color: color-mix(in oklab, #c7d5e0 var(--tn), #0f172a);
}

.guide__btn-ghost {
  border: 1px solid rgb(var(--ink) / 0.14);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.guide__answer,
.guide__steps,
.guide__check,
.guide__note {
  margin-top: 2.25rem;
}

.guide__answer,
.guide__note {
  padding: 1.1rem 1.2rem;
  border-radius: 1rem;
  border: 1px solid rgba(102, 192, 244, 0.28);
  background: color-mix(in srgb, rgba(27, 40, 56, 0.72) var(--dk), rgb(255 255 255 / 0.72));
}

.guide__answer ul {
  margin: 0.75rem 0 0;
  padding-left: 1.15rem;
  color: color-mix(in oklab, #dbe7f3 var(--tn), #0f172a);
  line-height: 1.65;
}

.guide__steps ol {
  list-style: none;
  margin: 1rem 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
}

.guide__step {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.85rem;
  padding: 1rem 1.05rem;
  border-radius: 0.95rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.guide__step-n {
  display: inline-flex;
  width: 2.1rem;
  height: 2.1rem;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: rgba(102, 192, 244, 0.18);
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  font-weight: 900;
}

.guide__step h3 {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 850;
}

.guide__step p {
  margin: 0.3rem 0 0;
  color: var(--g-muted);
  line-height: 1.5;
  font-size: 0.92rem;
}

.guide__inline-link {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.45rem;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  font-size: 0.86rem;
  font-weight: 750;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.guide__check-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: 0.9rem;
}

@media (max-width: 700px) {
  .guide__check-grid {
    grid-template-columns: 1fr;
  }
}

.guide__check-card {
  padding: 0.95rem 1rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.guide__check-card h3 {
  margin: 0;
  font-size: 0.92rem;
  font-weight: 800;
}

.guide__check-card p {
  margin: 0.35rem 0 0;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 0.88rem;
  font-weight: 750;
}

.guide__note {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.75rem;
  align-items: start;
}

.guide__note p {
  margin: 0.4rem 0 0;
  color: var(--g-muted);
  line-height: 1.55;
  font-size: 0.92rem;
}
</style>
