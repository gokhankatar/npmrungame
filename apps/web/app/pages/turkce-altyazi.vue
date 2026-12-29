<script setup lang="ts">
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import { useGameTranslation } from "~/composables/desktop/useGameTranslation";
import store from "~/store/store";
import { levelFromXp, SUBTITLE_MIN_LEVEL, xpForLevel } from "~/utils/badges/badges";
import { desktopApp } from "~/utils/desktop/desktopApp";

definePageMeta({ layout: false });
/* Title/description: useSiteSeo + STATIC_ROUTE_SEO */

const STEPS = [
  { icon: "mdi-text-recognition", title: tt("Ekranı okur"), text: tt("Oyundaki İngilizce menüleri, ipuçlarını ve altyazıları sen oynarken okur.") },
  { icon: "mdi-translate", title: tt("Türkçesini bulur"), text: tt("Oyunun metni önceden çevrildi ve bilgisayarına indi; oynarken beklemezsin.") },
  { icon: "mdi-subtitles-outline", title: tt("Yerine yazar"), text: tt("Türkçesi oyunun üstünde, İngilizcesinin durduğu yerde çıkar.") },
] as const;
const NOTES = [
  { icon: "mdi-shield-check-outline", title: tt("Oyun dosyalarına dokunmaz"), text: tt("Yama ya da mod değil: oyunun üstünde duran ayrı bir pencere.") },
  { icon: "mdi-account-group-outline", title: tt("Bir kez çevrilen herkese hazır"), text: tt("Her oyunun metni bir kez çevrilir, açan herkes aynı çeviriyi indirir.") },
  { icon: "mdi-microsoft-windows", title: tt("Windows uygulamamızın içinde"), text: tt("Ayrı bir program kurmazsın; oyunu açınca çeviri kendiliğinden başlar.") },
] as const;

/* Metni önceden çevrilen oyunlar. Ortak hafıza gelince sunucudan okunacak */
const IMG = "https://images.igdb.com/igdb/image/upload";
const GAMES = [
  { slug: "rayman-legends-retold", name: "Rayman Legends Retold", cover: `${IMG}/t_cover_big_2x/coc5tb.jpg`, art: `${IMG}/t_1080p/sc13lgn.jpg`, texts: "2.700+" },
] as const;

const { bridge, games, allowed, installed, sync, readInstalled, open, request } = useGameTranslation();
const inApp = !!desktopApp();
const busy = ref("");
const note = ref("");

type Action = { icon: string; text: string; run?: () => Promise<unknown>; to?: string };
/** Kartın düğmesi: ne yazar, basılınca ne olur */
function action(slug: string): Action {
  if (!loggedIn.value) return { icon: "mdi-login", text: tt("Kullanmak için giriş yap"), to: "/auth/login" };
  const g = games.value[slug];
  if (!g) return { icon: "mdi-timer-sand", text: tt("Deneniyor, yakında açılacak") };
  if (g.opened) {
    if (!inApp) return { icon: "mdi-microsoft-windows", text: tt("Sana açık · Windows uygulamasını aç"), to: "/indir" };
    if (!bridge) return { icon: "mdi-refresh", text: tt("Sana açık · Uygulamayı güncelle"), to: "/indir" };
    const here = installed.value[slug];
    if (!here) return { icon: "mdi-download", text: tt("Çeviriyi indir"), run: sync };
    if (here.running) return { icon: "mdi-check-circle-outline", text: tt("Şu an oyunda çalışıyor") };
    return here.on
      ? { icon: "mdi-check-circle-outline", text: tt("Hazır, oyunu başlatman yeterli") }
      : { icon: "mdi-translate", text: tt("Türkçeyi aç"), run: () => turn(slug, true) };
  }
  if (allowed.value) return { icon: "mdi-translate", text: tt("Türkçeyi aç"), run: () => open(slug).then(sync) };
  if (g.request === "pending") return { icon: "mdi-timer-sand", text: tt("İsteğin iletildi, onay bekliyor") };
  return {
    icon: "mdi-gift-outline",
    text: tt("Çeviriden faydalanmak istiyorum"),
    run: async () => {
      if ((await request(slug)).request === "rejected") note.value = tt("Önceki isteğin onaylanmadı. Bir hafta sonra yeniden isteyebilirsin.");
      await sync();
    },
  };
}
const turn = (slug: string, on: boolean) => bridge!.setOn(slug, on).then(readInstalled);
async function act(slug: string) {
  const a = action(slug);
  if (a.to) return void navigateTo(a.to);
  if (!a.run || busy.value) return;
  busy.value = slug;
  note.value = "";
  try {
    await a.run();
  } catch {
    note.value = tt("Şu an olmadı, birazdan tekrar dene.");
  } finally {
    busy.value = "";
  }
}

const _store = store();
const loggedIn = computed(() => !!_store.user?.uid);
const xp = computed(() => Number((_store.user as Record<string, unknown> | null)?.badgeXp) || 0);
const level = computed(() => levelFromXp(xp.value).level);
watch(loggedIn, (on) => on && import.meta.client && void sync().catch(() => {}), { immediate: true });
const need = xpForLevel(SUBTITLE_MIN_LEVEL);
const unlocked = computed(() => level.value >= SUBTITLE_MIN_LEVEL);
</script>

<template>
  <div class="sub">
    <div class="sub__bg" aria-hidden="true">
      <CommonDailyBackdrop class="sub__bg-img" />
      <div class="sub__veil" />
    </div>

    <header class="sub__nav">
      <NuxtLink to="/" class="sub__brand" :aria-label="tt('npmrungame anasayfa')">
        <img src="/media/brand/oyuntakip-logo.png" alt="" width="40" height="40" />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="sub__nav-links pnm-desktop" :aria-label="tt('Ana menü')">
        <NuxtLink to="/kesfet">{{ tt("Keşfet") }}</NuxtLink>
        <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
        <NuxtLink to="/indir">{{ tt("Windows uygulaması") }}</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="sub__main">
      <section class="sub__hero">
        <p class="sub__soon"><span class="sub__dot" aria-hidden="true" />{{ tt("Yeni") }}</p>
        <h1>{{ tt("Türkçesi olmayan oyunlara Türkçe çeviri") }}</h1>
        <p class="sub__lead">
          {{ tt("Menüler, ipuçları ve altyazılar oynarken Türkçe olur. Yama yok: Windows uygulamamızda oyunun Türkçesini aç, sonra oyunu başlat.") }}
        </p>
      </section>

      <figure class="sub__demo">
        <div class="sub__screen" role="img" :aria-label="tt('Örnek: İngilizce altyazının yerine Türkçesi geliyor')">
          <CommonDailyBackdrop class="sub__shot" />
          <div class="sub__lines" aria-hidden="true">
            <p class="sub__line sub__line--en" lang="en">We don't have much time. Take the horse and ride north.</p>
            <p class="sub__line sub__line--tr" lang="tr">Fazla vaktimiz yok. Atı al, kuzeye sür.</p>
          </div>
        </div>
        <figcaption>{{ tt("Temsili görüntü") }}</figcaption>
      </figure>

      <section aria-labelledby="sub-games">
        <h2 id="sub-games">{{ tt("Türkçesi hazır oyunlar") }}</h2>
        <ul class="sub__games">
          <li v-for="g in GAMES" :key="g.slug" class="sub__game">
            <img class="sub__game-art" :src="g.art" alt="" loading="lazy" />
            <img class="sub__game-cover" :src="g.cover" :alt="g.name" width="264" height="352" loading="lazy" />
            <div class="sub__game-body">
              <h3>{{ g.name }}</h3>
              <p>{{ tt("Menüler, ipuçları ve altyazılar Türkçe.") }}</p>
              <ul class="sub__chips">
                <li><v-icon icon="mdi-translate" size="16" />{{ tt("{0} metin çevrildi", [g.texts]) }}</li>
                <li><v-icon icon="mdi-lightning-bolt" size="16" />{{ tt("Oynarken beklemeden") }}</li>
                <li><v-icon icon="mdi-microsoft-windows" size="16" />PC</li>
              </ul>
              <ClientOnly>
                <div class="sub__game-act">
                  <button type="button" class="sub__btn sub__game-btn" :disabled="!(action(g.slug).run || action(g.slug).to) || !!busy" @click="act(g.slug)">
                    <v-icon :icon="action(g.slug).icon" size="18" />
                    {{ action(g.slug).text }}
                  </button>
                  <button v-if="installed[g.slug]?.on" type="button" class="sub__game-off" @click="turn(g.slug, false)">{{ tt("Kapat") }}</button>
                </div>
              </ClientOnly>
              <p v-if="installed[g.slug]?.problem" class="sub__game-note" role="status">
                {{
                  installed[g.slug]!.problem === "ocr_language"
                    ? tt("Çevirinin çalışması için Windows'a İngilizce dil paketi eklenmeli.")
                    : tt("Windows'ta İngilizce dil paketi yok, bazı yazılar çevrilmeyebilir. Eklersen daha iyi çalışır.")
                }}
                <button type="button" class="sub__game-link" @click="bridge?.openLanguageSettings()">{{ tt("Dil ayarlarını aç") }}</button>
              </p>
              <p v-if="inApp && installed[g.slug]?.on" class="sub__game-note">{{ tt("Oyunu kenarlıksız pencere (Borderless Window) modunda ve İngilizce oyna. Oyundayken Ctrl + Shift + F9 çeviriyi gizler / gösterir.") }}</p>
              <p v-if="note" class="sub__game-note" role="status">{{ note }}</p>
            </div>
          </li>
        </ul>
      </section>

      <section aria-labelledby="sub-how">
        <h2 id="sub-how">{{ tt("Nasıl çalışıyor?") }}</h2>
        <ol class="sub__grid">
          <li v-for="s in STEPS" :key="s.title" class="sub__card">
            <v-icon :icon="s.icon" size="26" />
            <h3>{{ s.title }}</h3>
            <p>{{ s.text }}</p>
          </li>
        </ol>
      </section>

      <section class="sub__gate" aria-labelledby="sub-gate">
        <span class="sub__lvl" aria-hidden="true"><small>{{ tt("Seviye") }}</small>{{ SUBTITLE_MIN_LEVEL }}</span>
        <div class="sub__gate-body">
          <h2 id="sub-gate">{{ tt("Kimler kullanabilir?") }}</h2>
          <p>{{ tt("Rozet seviyesi en az {0} olan üyeler çeviriyi doğrudan açar. Seviyen yetmiyorsa oyunun kartından istek gönderebilirsin.", [SUBTITLE_MIN_LEVEL]) }}</p>
          <ClientOnly>
            <template v-if="loggedIn">
              <p class="sub__mine">
                {{ unlocked ? tt("Şu an {0}. seviyedesin, hazırsın!", [level]) : tt("Şu an {0}. seviyedesin, {1} puan kaldı.", [level, need - xp]) }}
              </p>
              <div class="sub__bar" aria-hidden="true"><i :style="{ width: `${Math.min(100, (xp / need) * 100)}%` }" /></div>
            </template>
          </ClientOnly>
        </div>
        <NuxtLink :to="loggedIn ? '/dashboard/rozetler' : '/auth/register'" class="sub__btn">
          {{ loggedIn ? tt("Rozetlerime git") : tt("Ücretsiz üye ol") }}
        </NuxtLink>
      </section>

      <section aria-labelledby="sub-notes">
        <h2 id="sub-notes">{{ tt("Bilmen gerekenler") }}</h2>
        <ul class="sub__notes">
          <li v-for="n in NOTES" :key="n.title">
            <v-icon :icon="n.icon" size="22" />
            <div>
              <strong>{{ n.title }}</strong>
              <span>{{ n.text }}</span>
            </div>
          </li>
        </ul>
      </section>

      <section class="sub__end">
        <p>{{ tt("Çeviri Windows uygulamamızda çalışır. Uygulama kendini günceller.") }}</p>
        <NuxtLink to="/indir" class="sub__btn">
          <v-icon icon="mdi-microsoft-windows" size="18" />
          {{ tt("Windows uygulaması") }}
        </NuxtLink>
      </section>
    </main>
  </div>
</template>

<style scoped>
.sub {
  --text: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  --muted: color-mix(in oklab, #a8b5c8 var(--tk), #334155);
  --accent: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  position: relative;
  min-height: 100vh;
  overflow-x: hidden;
  color: var(--text);
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
}
.sub__bg {
  position: fixed;
  inset: 0;
  pointer-events: none;
}
.sub__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.sub__veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, rgb(7 11 20 / 0.84) var(--dk), rgb(245 247 250 / 0.9)),
    color-mix(in srgb, rgb(7 11 20 / 0.97) var(--dk), rgb(245 247 250 / 1)) 55%
  );
}
.sub__nav,
.sub__main {
  position: relative;
  max-width: max(980px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1.1rem 1.25rem;
}
.sub__nav {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}
.sub__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  color: inherit;
  text-decoration: none;
  font-weight: 800;
}
.sub__brand img {
  border-radius: 50%;
}
.sub__nav-links {
  display: flex;
  gap: 1rem;
}
.sub__nav-links a {
  color: var(--text);
  text-decoration: none;
  font-size: 0.9rem;
  font-weight: 650;
}
.sub__nav-links a:hover {
  color: var(--accent);
}
.sub__main {
  display: grid;
  gap: 3rem;
  padding-bottom: 4rem;
}
.sub__hero {
  padding-top: 1.75rem;
  text-align: center;
}
.sub__soon {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  padding: 0.35rem 0.85rem;
  border-radius: 999px;
  background: linear-gradient(100deg, #ea580c, #dc2626);
  color: #fff;
  font-size: 0.82rem;
  font-weight: 800;
}
.sub__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: #fff;
  animation: sub-dot 1.6s ease-out infinite;
}
.sub h1 {
  margin: 1rem auto 0;
  max-width: 20ch;
  font-size: clamp(1.9rem, 5.2vw, 3.2rem);
  font-weight: 900;
  line-height: 1.12;
  letter-spacing: -0.03em;
  text-wrap: balance;
}
.sub__lead {
  margin: 1rem auto 0;
  max-width: 38rem;
  color: var(--muted);
  font-size: 1.05rem;
  line-height: 1.6;
  text-wrap: pretty;
}
.sub__demo {
  margin: 0;
}
.sub__screen {
  position: relative;
  aspect-ratio: 16 / 8;
  overflow: hidden;
  border-radius: 1.1rem;
  border: 1px solid rgb(var(--ink) / 0.16);
  background: #070b14;
}
.sub__shot {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.sub__lines {
  position: absolute;
  inset: auto 0 0;
  display: grid;
  padding: 3.5rem 1rem 1.6rem;
  background: linear-gradient(transparent, rgb(0 0 0 / 0.85));
  text-align: center;
}
/* İki satır üst üste durur: Türkçesi İngilizcenin yerine gelir */
.sub__line {
  grid-area: 1 / 1;
  align-self: end;
  margin: 0;
  color: #fff;
  font-size: clamp(0.9rem, 2.5vw, 1.4rem);
  font-weight: 650;
  line-height: 1.35;
  text-shadow: 0 2px 4px rgb(0 0 0 / 0.9);
  animation: sub-en 6s infinite;
}
.sub__line--tr {
  color: #fde68a;
  animation-name: sub-tr;
}
.sub__demo figcaption {
  margin-top: 0.5rem;
  color: var(--muted);
  font-size: 0.8rem;
  text-align: center;
}
.sub h2 {
  margin: 0 0 1rem;
  font-size: 1.45rem;
  font-weight: 850;
  letter-spacing: -0.02em;
}
.sub__grid,
.sub__notes {
  display: grid;
  gap: 0.9rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.sub__grid {
  grid-template-columns: repeat(3, 1fr);
}
.sub__card {
  padding: 1.15rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: rgb(var(--ink) / 0.05);
}
.sub__card :deep(.v-icon),
.sub__notes :deep(.v-icon) {
  color: var(--accent);
}
.sub__card h3 {
  margin: 0.7rem 0 0.3rem;
  font-size: 1.05rem;
  font-weight: 800;
}
.sub__card p {
  margin: 0;
  color: var(--muted);
  font-size: 0.92rem;
  line-height: 1.5;
}
.sub__notes li {
  display: flex;
  gap: 0.85rem;
  align-items: flex-start;
  padding-bottom: 0.9rem;
  border-bottom: 1px solid rgb(var(--ink) / 0.1);
}
.sub__notes li:last-child {
  border-bottom: 0;
}
.sub__notes strong,
.sub__notes span {
  display: block;
}
.sub__notes span {
  margin-top: 0.2rem;
  color: var(--muted);
  font-size: 0.92rem;
  line-height: 1.5;
}
.sub__games,
.sub__chips {
  margin: 0;
  padding: 0;
  list-style: none;
}
.sub__games {
  display: grid;
  gap: 1rem;
}
/* Kart her temada koyu: yazı oyun görselinin üstünde */
.sub__game {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  gap: 1.75rem;
  padding: 1.75rem;
  overflow: hidden;
  border-radius: 1.25rem;
  border: 1px solid rgb(255 255 255 / 0.14);
  background: #070b14;
  color: #fff;
}
.sub__game::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(90deg, rgb(7 11 20 / 0.95) 20%, rgb(7 11 20 / 0.72) 60%, rgb(7 11 20 / 0.25));
}
.sub__game-art {
  position: absolute;
  inset: 0;
  z-index: -2;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.sub__game-cover {
  flex: none;
  width: 11rem;
  height: auto;
  border-radius: 0.8rem;
  box-shadow: 0 18px 40px rgb(0 0 0 / 0.55);
}
.sub__game-body {
  min-width: 0;
}
.sub__game h3 {
  margin: 0;
  font-size: clamp(1.3rem, 3.4vw, 2rem);
  font-weight: 900;
  line-height: 1.15;
  letter-spacing: -0.02em;
}
.sub__game p {
  margin: 0.5rem 0 1rem;
  color: #cbd5e1;
  line-height: 1.5;
}
.sub__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.sub__chips li {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.13);
  font-size: 0.82rem;
  font-weight: 700;
}
.sub__chips :deep(.v-icon) {
  color: #6ee7b7;
}
.sub .sub__game-btn {
  margin-top: 1.25rem;
  border: 0;
  cursor: pointer;
}
.sub .sub__game-btn:disabled {
  cursor: default;
}
.sub__game-act {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 1rem;
}
.sub__game-off,
.sub__game-link {
  min-height: 2.5rem;
  color: #fff;
  font-weight: 700;
  text-decoration: underline;
}
.sub__game-off {
  margin-top: 1.25rem;
}
.sub__game .sub__game-note {
  margin: 0.7rem 0 0;
  font-size: 0.86rem;
}
.sub__gate {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1.1rem 1.4rem;
  padding: 1.35rem;
  border-radius: 1.1rem;
  border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
  background: color-mix(in srgb, var(--accent) 9%, transparent);
}
.sub__lvl {
  display: grid;
  place-items: center;
  align-content: center;
  width: 5rem;
  height: 5rem;
  border-radius: 50%;
  border: 3px solid var(--accent);
  color: var(--accent);
  font-size: 1.9rem;
  font-weight: 900;
  line-height: 1;
}
.sub__lvl small {
  font-size: 0.68rem;
  font-weight: 750;
  margin-bottom: 0.15rem;
}
.sub__gate-body {
  flex: 1 1 18rem;
}
.sub__gate h2 {
  margin: 0 0 0.3rem;
}
.sub__gate p {
  margin: 0;
  color: var(--muted);
  line-height: 1.5;
}
.sub__gate .sub__mine {
  margin-top: 0.6rem;
  color: var(--text);
  font-weight: 700;
}
.sub__bar {
  height: 0.5rem;
  margin-top: 0.45rem;
  overflow: hidden;
  border-radius: 1rem;
  background: rgb(var(--ink) / 0.14);
}
.sub__bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
}
.sub__end {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}
.sub__end p {
  flex: 1 1 20rem;
  margin: 0;
  line-height: 1.55;
}
.sub__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.8rem 1.25rem;
  border-radius: 0.85rem;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  background: color-mix(in srgb, var(--accent) 16%, transparent);
  color: var(--accent);
  font-weight: 800;
  text-decoration: none;
  transition: background 0.15s;
}
.sub__btn:hover {
  background: color-mix(in srgb, var(--accent) 26%, transparent);
}
@keyframes sub-dot {
  0% {
    box-shadow: 0 0 0 0 rgb(255 255 255 / 0.7);
  }
  100% {
    box-shadow: 0 0 0 0.5rem rgb(255 255 255 / 0);
  }
}
@keyframes sub-en {
  0%,
  30% {
    opacity: 1;
  }
  36%,
  94% {
    opacity: 0;
  }
}
@keyframes sub-tr {
  0%,
  34% {
    opacity: 0;
  }
  40%,
  92% {
    opacity: 1;
  }
  98%,
  100% {
    opacity: 0;
  }
}
@media (max-width: 720px) {
  .sub__main {
    gap: 2.25rem;
  }
  .sub__grid {
    grid-template-columns: 1fr;
  }
  .sub__game {
    gap: 1rem;
    padding: 1.1rem;
    align-items: flex-start;
  }
  .sub__game::before {
    background: rgb(7 11 20 / 0.82);
  }
  .sub__game-cover {
    width: 5.5rem;
  }
  .sub__chips li {
    padding: 0.3rem 0.6rem;
    font-size: 0.74rem;
  }
  .sub .sub__game-btn {
    padding: 0.65rem 0.8rem;
    font-size: 0.8rem;
  }
  .sub__screen {
    aspect-ratio: 4 / 3;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sub__dot,
  .sub__line {
    animation: none;
  }
  .sub__line--en {
    display: none;
  }
}
</style>
