<script setup lang="ts">
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import TranslationVotes from "~/components/translate/TranslationVotes.vue";
import { useGameTranslation } from "~/composables/desktop/useGameTranslation";
import store from "~/store/store";
import { SUBTITLE_MIN_LEVEL, SUBTITLE_MIN_TOKENS, xpForLevel } from "~/utils/badges/badges";
import { desktopApp } from "~/utils/desktop/desktopApp";

definePageMeta({ layout: false });
/* Title/description: useSiteSeo + STATIC_ROUTE_SEO */

const STEPS = [
  { icon: "mdi-text-recognition", title: tt("Ekranı okur"), text: tt("Oyundaki İngilizce menüleri, ipuçlarını ve altyazıları sen oynarken okur.") },
  { icon: "mdi-translate", title: tt("Türkçesini bulur"), text: tt("Oyunun metni önceden çevrildi ve bilgisayarına indi; oynarken beklemezsin.") },
  { icon: "mdi-subtitles-outline", title: tt("Yerine yazar"), text: tt("Türkçesi oyunun üstünde, İngilizcesinin durduğu yerde çıkar.") },
] as const;
const NOTES = [
  { icon: "mdi-shield-check-outline", title: tt("Uygulama oyun dosyalarına dokunmaz"), text: tt("Oyunun üstünde duran ayrı bir penceredir. Yama ise oyunun bir dosyasını değiştirir, önce yedeğini alır.") },
  { icon: "mdi-account-group-outline", title: tt("Bir kez çevrilen herkese hazır"), text: tt("Her oyunun metni bir kez çevrilir, açan herkes aynı çeviriyi indirir.") },
  { icon: "mdi-microsoft-windows", title: tt("Windows uygulamamızın içinde"), text: tt("Ayrı bir program kurmazsın; oyunu açınca çeviri kendiliğinden başlar.") },
] as const;

const needText = tt("{0} jeton ya da {1}. seviye rozet gerekir", [SUBTITLE_MIN_TOKENS, SUBTITLE_MIN_LEVEL]);
const PATCH_PATHS = [
  { store: "Ubisoft", icon: "mdi-ubisoft", path: "C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\games\\RaymanLegendsRetold" },
  { store: "Steam", icon: "mdi-steam", path: "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Rayman Legends Retold", note: tt("Yama Steam sürümünde denenmedi. Dosyayı tanımazsa oyuna dokunmaz.") },
];
const PATCH_STEPS = [
  { icon: "mdi-zip-box", title: tt("Zip'i çıkar"), text: tt("Oyunu kapat. İnen zip dosyasını bir klasöre çıkar, içindeki RaymanTR programını aç.") },
  { icon: "mdi-folder-open", title: tt("Klasörü göster"), text: tt("Oyunun klasörünü programdaki kutuya yapıştır ya da Gözat ile seç. Genelde burada:"), path: true },
  { icon: "mdi-download", title: tt("Yamayı kur"), text: tt("\"Türkçe yamayı kur\" düğmesine bas ve \"Yama doğrulandı\" yazısını bekle.") },
  { icon: "mdi-play", title: tt("Oyunu başlat"), text: tt("Oyunun ayarlarından metin dilini İngilizce yap. Yazılar Türkçe çıkar.") },
];
const PATCH_NOTES = [
  { icon: "mdi-undo-variant", title: tt("Geri almak istersen"), text: tt("Aynı programda \"Özgün dosyayı geri yükle\" düğmesine bas.") },
  { icon: "mdi-alert-outline", title: tt("Windows uyarı verirse"), text: tt("Program imzalı olmadığı için \"bilinmeyen yayıncı\" uyarısı çıkabilir.") },
  { icon: "mdi-translate", title: tt("İkisini birden açma"), text: tt("Yama kuruluyken Windows uygulamasındaki çeviriyi kapat.") },
];
const pathStore = ref(0);
const shownPath = computed(() => PATCH_PATHS[pathStore.value]!);
const copied = ref("");
async function copyPath(path: string) {
  copied.value = await navigator.clipboard.writeText(path).then(() => path, () => "");
  setTimeout(() => (copied.value = ""), 2000);
}

/* Metni önceden çevrilen oyunlar. Ortak hafıza gelince sunucudan okunacak */
const IMG = "https://images.igdb.com/igdb/image/upload";
const GAMES = [
  { slug: "rayman-legends-retold", name: "Rayman Legends Retold", cover: `${IMG}/t_cover_big_2x/coc5tb.jpg`, art: `${IMG}/t_1080p/sc13lgn.jpg`, texts: "2.700+", patch: true },
] as const;

const { bridge, games, me, allowed, installed, sync, readInstalled, open, request, downloadPatch } = useGameTranslation();
const inApp = !!desktopApp();
const busy = ref("");
const note = ref("");

/** Yama seçeneği: misafire tanıtılır, üyede sunucu ne diyorsa o */
const hasPatch = (g: (typeof GAMES)[number]) => (loggedIn.value ? !!games.value[g.slug]?.patch : g.patch);
/** Kurulum adımları açık olan oyun; yama inince kendiliğinden açılır */
const stepsOf = ref("");
const getPatch = (slug: string) =>
  downloadPatch(games.value[slug]!).then(() => {
    stepsOf.value = slug;
    note.value = tt("Yama indi. Kurmak için aşağıdaki adımları izle.");
  });
const canPatch = (slug: string) => loggedIn.value && (games.value[slug]?.opened || allowed.value);
/** Jeton rozeti: hakkı yetmeyen üyede gri; neyin eksik olduğunu gösterir */
const lacks = (slug: string) => ready.value && loggedIn.value && !!me.value && !canPatch(slug);
const NEED_XP = xpForLevel(SUBTITLE_MIN_LEVEL);
const gaps = computed(() => {
  const { tokens, level, xp } = me.value ?? { tokens: 0, level: 1, xp: 0 };
  const t = tokens ?? 0;
  return [
    { icon: "mdi-star", now: tt("{0} jetonun var", [t]), left: tt("{0} jeton eksik", [SUBTITLE_MIN_TOKENS - t]), pct: (t / SUBTITLE_MIN_TOKENS) * 100 },
    { icon: "mdi-shield-star-outline", now: tt("{0}. seviyedesin", [level]), left: tt("{0} puan eksik", [NEED_XP - xp]), pct: (xp / NEED_XP) * 100 },
  ];
});
const sizeOf = (slug: string) => (games.value[slug]!.patch!.size / 1_048_576).toFixed(1).replace(".", ",");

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
function act(slug: string) {
  const a = action(slug);
  if (a.to) return void navigateTo(a.to);
  if (a.run) return doIt(slug, a.run);
}
async function doIt(slug: string, run: () => Promise<unknown>) {
  if (busy.value) return;
  busy.value = slug;
  note.value = "";
  try {
    await run();
  } catch {
    note.value = tt("Şu an olmadı, birazdan tekrar dene.");
  } finally {
    busy.value = "";
  }
}

const _store = store();
const loggedIn = computed(() => !!_store.user?.uid);
/** Menüde "Panele dön": sunucu çizimiyle uyuşsun diye sayfa açıldıktan sonra */
const mounted = ref(false);
onMounted(() => (mounted.value = true));
const signedIn = computed(() => mounted.value && loggedIn.value);
/** Oturum ve üyenin oyunları belli olana dek kartta iskelet durur ("giriş yap" ya da "yakında" bir an görünmesin) */
const authChecked = ref(false);
const failed = ref(false);
const ready = computed(() => authChecked.value && (!loggedIn.value || failed.value || Object.keys(games.value).length > 0));
const { waitForAuth } = useAuthReady();
onMounted(() => void waitForAuth().finally(() => (authChecked.value = true)));
watch(loggedIn, (on) => on && import.meta.client && void sync().catch(() => (failed.value = true)), { immediate: true });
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
        <GiftNavLink chip />
        <NuxtLink to="/kesfet">{{ tt("Keşfet") }}</NuxtLink>
        <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
        <NuxtLink to="/indir">{{ tt("Windows uygulaması") }}</NuxtLink>
        <NuxtLink v-if="signedIn" to="/dashboard" class="sub__cta"><v-icon icon="mdi-view-dashboard-outline" size="16" /> {{ tt("Panele dön") }}</NuxtLink>
        <NuxtLink v-else to="/basla" class="sub__cta"><v-icon icon="mdi-rocket-launch" size="16" /> {{ tt("Başla") }}</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="sub__main">
      <h1 class="sub__title">{{ tt("Türkçe Çeviriler") }}</h1>
      <section :aria-label="tt('Türkçesi hazır oyunlar')">
        <ul class="sub__games">
          <li v-for="g in GAMES" :key="g.slug" class="sub__game">
            <img class="sub__game-art" :src="g.art" alt="" loading="lazy" />
            <img class="sub__game-cover" :src="g.cover" :alt="g.name" width="264" height="352" loading="lazy" />
            <div class="sub__game-head">
              <h3>{{ g.name }}</h3>
              <p>{{ tt("Menüler, ipuçları ve altyazılar Türkçe.") }}</p>
              <ul class="sub__chips">
                <li><v-icon icon="mdi-translate" size="16" />{{ tt("{0} metin çevrildi", [g.texts]) }}</li>
                <li><v-icon icon="mdi-lightning-bolt" size="16" />{{ tt("Oynarken beklemeden") }}</li>
                <li><v-icon icon="mdi-microsoft-windows" size="16" />PC</li>
              </ul>
            </div>
            <div class="sub__token" :class="{ 'sub__token--low': lacks(g.slug) }">
              <button type="button" class="sub__token-btn" :aria-label="needText" :aria-describedby="`jeton-${g.slug}`">
                <span class="sub__coin" aria-hidden="true"><v-icon icon="mdi-star" size="20" /></span>
                <strong aria-hidden="true">{{ lacks(g.slug) ? `${me!.tokens ?? 0}/${SUBTITLE_MIN_TOKENS}` : SUBTITLE_MIN_TOKENS }}</strong>
              </button>
              <div :id="`jeton-${g.slug}`" class="sub__tip">
                <p class="sub__tip-title">{{ ready && canPatch(g.slug) ? tt("Bu çeviri sana açık") : needText }}</p>
                <template v-if="lacks(g.slug)">
                  <div v-for="x in gaps" :key="x.icon" class="sub__gap">
                    <p><v-icon :icon="x.icon" size="16" /><b>{{ x.now }}</b><span>{{ x.left }}</span></p>
                    <div class="sub__gap-bar"><i :style="{ width: `${x.pct}%` }" /></div>
                  </div>
                  <button type="button" class="sub__ask" :disabled="!action(g.slug).run || !!busy" @click="act(g.slug)">{{ action(g.slug).text }}</button>
                </template>
              </div>
            </div>
            <div class="sub__ways">
              <template v-if="!ready">
                <div v-for="n in g.patch ? 2 : 1" :key="n" class="sub__box sub__skel" aria-hidden="true"><i /><i /><i /></div>
              </template>
              <template v-else>
                <div class="sub__box">
                  <h4 class="sub__way"><span v-if="hasPatch(g)">1</span>{{ tt("Windows uygulamasıyla") }}</h4>
                  <p class="sub__way-text">{{ tt("Oyunu nereden indirdiğin ve sürümü fark etmez. Oyun dosyaları değişmez, çeviri güncellenince kendiliğinden gelir.") }}</p>
                  <div class="sub__game-act">
                    <button type="button" class="sub__btn sub__game-btn" :disabled="!(action(g.slug).run || action(g.slug).to) || !!busy" @click="act(g.slug)">
                      <v-icon :icon="action(g.slug).icon" size="18" />
                      {{ action(g.slug).text }}
                    </button>
                    <button v-if="installed[g.slug]?.on" type="button" class="sub__game-off" @click="turn(g.slug, false)">{{ tt("Kapat") }}</button>
                  </div>
                  <p v-if="installed[g.slug]?.problem" class="sub__game-note" role="status">
                    {{
                      installed[g.slug]!.problem === "ocr_language"
                        ? tt("Çevirinin çalışması için Windows'a İngilizce dil paketi eklenmeli.")
                        : tt("Windows'ta İngilizce dil paketi yok, bazı yazılar çevrilmeyebilir. Eklersen daha iyi çalışır.")
                    }}
                    <button type="button" class="sub__game-link" @click="bridge?.openLanguageSettings()">{{ tt("Dil ayarlarını aç") }}</button>
                  </p>
                  <p v-if="inApp && installed[g.slug]?.on" class="sub__game-note">{{ tt("Oyunu kenarlıksız pencere (Borderless Window) modunda ve İngilizce oyna. Oyundayken Ctrl + Shift + F9 çeviriyi gizler / gösterir.") }}</p>
                </div>
                <div v-if="hasPatch(g)" class="sub__box sub__patch">
                  <h4 class="sub__way"><span>2</span>{{ tt("Yamayı indirerek") }}</h4>
                  <p class="sub__way-text">{{ tt("Ubisoft Connect'ten indirilen oyunun 11059809 sürümü için hazırlandı. Oyunun metin dosyasını değiştirir, istersen geri alırsın.") }}</p>
                  <button v-if="canPatch(g.slug)" type="button" class="sub__btn sub__game-btn" :disabled="!!busy" @click="doIt(g.slug, () => getPatch(g.slug))">
                    <v-icon icon="mdi-download" size="18" />
                    {{ tt("Yamayı indir ({0} MB)", [sizeOf(g.slug)]) }}
                  </button>
                  <p v-else class="sub__lock"><v-icon icon="mdi-lock-outline" size="16" />{{ tt("Seviye {0} ya da {1} jeton gerekir", [SUBTITLE_MIN_LEVEL, SUBTITLE_MIN_TOKENS]) }}</p>
                  <button v-if="canPatch(g.slug)" type="button" class="sub__toggle" :aria-expanded="stepsOf === g.slug" :aria-controls="`kurulum-${g.slug}`" @click="stepsOf = stepsOf === g.slug ? '' : g.slug">
                    {{ tt("Nasıl kurulur?") }}<v-icon icon="mdi-chevron-down" size="20" />
                  </button>
                </div>
              </template>
              <p v-if="note" class="sub__game-note" role="status">{{ note }}</p>
            </div>
            <div v-if="ready && hasPatch(g) && canPatch(g.slug) && stepsOf === g.slug" :id="`kurulum-${g.slug}`" class="sub__steps">
              <h4>{{ tt("Yama nasıl kurulur?") }}</h4>
              <ol>
                <li v-for="(p, i) in PATCH_STEPS" :key="p.title">
                  <span class="sub__step-ic"><v-icon :icon="p.icon" size="22" /></span>
                  <h5>{{ i + 1 }}. {{ p.title }}</h5>
                  <p>{{ p.text }}</p>
                  <div v-if="p.path" class="sub__path">
                    <div class="sub__switch" role="group" :aria-label="tt('Oyunu nereden indirdin?')">
                      <button v-for="(x, k) in PATCH_PATHS" :key="x.store" type="button" :aria-pressed="pathStore === k" @click="pathStore = k"><v-icon :icon="x.icon" size="18" />{{ x.store }}</button>
                    </div>
                    <div class="sub__path-box">
                      <code>{{ shownPath.path }}</code>
                      <button type="button" :aria-label="copied === shownPath.path ? tt('Kopyalandı') : tt('Yolu kopyala')" :title="copied === shownPath.path ? tt('Kopyalandı') : tt('Yolu kopyala')" @click="copyPath(shownPath.path)">
                        <v-icon :icon="copied === shownPath.path ? 'mdi-check' : 'mdi-content-copy'" size="18" />
                      </button>
                    </div>
                    <small v-if="shownPath.note">{{ shownPath.note }}</small>
                  </div>
                </li>
              </ol>
              <ul>
                <li v-for="n in PATCH_NOTES" :key="n.title">
                  <v-icon :icon="n.icon" size="20" />
                  <p><strong>{{ n.title }}</strong>{{ n.text }}</p>
                </li>
              </ul>
            </div>
          </li>
        </ul>
      </section>

      <TranslationVotes />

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
        <p>{{ tt("Uygulamamız çeviriyi kendisi indirir ve güncel tutar.") }}</p>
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
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.6rem 1rem;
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
.sub__nav-links a.sub__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
  background: linear-gradient(135deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), color-mix(in srgb, #10b981 var(--gk), var(--gb)));
  color: color-mix(in srgb, #04130d var(--gk), #fff);
}
.sub__main {
  display: grid;
  gap: 3rem;
  padding-bottom: 4rem;
}
/* Siyah beyaz: gri yazının üstünden ışık geçer (açık temada koyu gri üstünden) */
.sub__title {
  --dim: color-mix(in oklab, #8b95a5 var(--tn), #1f2937);
  --lit: color-mix(in oklab, #fff var(--tn), #9ca3af);
  width: fit-content;
  max-width: 100%;
  margin: 0.75rem auto -1rem;
  background: linear-gradient(110deg, var(--dim) 40%, var(--lit) 50%, var(--dim) 60%) 100% 0 / 250% 100%;
  background-clip: text;
  color: transparent;
  font-size: clamp(2rem, 6vw, 3.4rem);
  font-weight: 900;
  line-height: 1.2;
  letter-spacing: -0.03em;
  text-align: center;
  animation: sub-shimmer 3.5s ease-in-out infinite;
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
  --accent: #6ee7b7;
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template: "cover head token" auto "cover ways ways" 1fr "steps steps steps" auto / 17rem 1fr auto;
  gap: 1.25rem 1.75rem;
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
  background: linear-gradient(90deg, rgb(7 11 20 / 0.95) 20%, rgb(7 11 20 / 0.82) 65%, rgb(7 11 20 / 0.35));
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
  grid-area: cover;
  align-self: start;
  width: 100%;
  height: auto;
  border-radius: 0.8rem;
  box-shadow: 0 18px 40px rgb(0 0 0 / 0.55);
}
.sub__game-head {
  grid-area: head;
  min-width: 0;
}
.sub__token {
  grid-area: token;
  align-self: start;
  justify-self: start;
  position: relative;
  z-index: 2;
}
.sub__token-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border-radius: 99px;
}
.sub__token strong {
  font-size: 1.7rem;
  font-weight: 900;
  line-height: 1;
  color: #fde68a;
  text-shadow: 0 2px 8px rgb(0 0 0 / 0.7);
}
.sub__coin {
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 26%, #fff7d6, #fcd34d 42%, #d97706);
  box-shadow: inset 0 0 0 3px rgb(146 64 14 / 0.45), 0 4px 12px rgb(0 0 0 / 0.45);
  color: #92400e;
}
.sub__token--low .sub__coin {
  filter: grayscale(1) brightness(0.75);
}
.sub__token--low strong {
  color: #cbd5e1;
  font-size: 1.4rem;
}
/* Üstteki boşluk da kutunun parçası: fare düğmeye giderken kapanmaz */
.sub__tip {
  position: absolute;
  top: 100%;
  right: 0;
  width: 17.5rem;
  max-width: 78vw;
  padding-top: 0.6rem;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.15s, visibility 0.15s;
}
.sub__tip::before {
  content: "";
  position: absolute;
  inset: 0.6rem 0 0;
  z-index: -1;
  border-radius: 0.9rem;
  border: 1px solid rgb(255 255 255 / 0.2);
  background: #111827;
  box-shadow: 0 16px 36px rgb(0 0 0 / 0.55);
}
.sub__token:hover .sub__tip,
.sub__token:focus-within .sub__tip {
  opacity: 1;
  visibility: visible;
}
.sub__game .sub__tip p {
  margin: 0;
  color: #cbd5e1;
  font-size: 0.85rem;
  line-height: 1.4;
}
.sub__game .sub__tip .sub__tip-title {
  padding: 0.8rem 0.95rem;
  color: #fff;
  font-weight: 750;
}
.sub__gap {
  padding: 0 0.95rem 0.75rem;
}
.sub__gap p {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.sub__gap b {
  color: #fff;
}
.sub__gap span {
  margin-left: auto;
}
.sub__gap-bar {
  height: 0.4rem;
  margin-top: 0.35rem;
  overflow: hidden;
  border-radius: 1rem;
  background: rgb(255 255 255 / 0.16);
}
.sub__gap-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #fcd34d;
}
.sub__ask {
  width: calc(100% - 1.9rem);
  min-height: 2.6rem;
  margin: 0.15rem 0.95rem 0.95rem;
  padding: 0.5rem 0.75rem;
  border-radius: 0.7rem;
  background: #6ee7b7;
  color: #04150e;
  font-size: 0.86rem;
  font-weight: 800;
}
.sub__ask:disabled {
  background: rgb(255 255 255 / 0.12);
  color: #cbd5e1;
}
/* İki seçenek yan yana, satırları hizalı (adımlar açılınca diğer kutunun düğmesi kaymasın); yer daralınca alt alta */
.sub__ways {
  grid-area: ways;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  gap: 0 1rem;
  min-width: 0;
}
.sub__box {
  display: grid;
  grid-row: span 5;
  grid-template-rows: subgrid;
  justify-items: start;
  min-width: 0;
  padding: 1.15rem;
  border-radius: 1rem;
  border: 1px solid rgb(255 255 255 / 0.16);
  background: rgb(7 11 20 / 0.68);
}
.sub__ways > .sub__game-note {
  grid-column: 1 / -1;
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
  padding: 0.75rem 1rem;
  font-size: 0.92rem;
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
.sub__game .sub__game-note {
  margin: 0.7rem 0 0;
  font-size: 0.86rem;
}
.sub__skel {
  row-gap: 0.75rem;
}
.sub__skel i {
  display: block;
  width: 45%;
  height: 1.3rem;
  border-radius: 0.5rem;
  background: rgb(255 255 255 / 0.14);
  animation: sub-skel 1.3s ease-in-out infinite alternate;
}
.sub__skel i:nth-child(2) {
  width: 100%;
  height: 2.6rem;
}
.sub__skel i:nth-child(3) {
  width: 60%;
  height: 3rem;
  border-radius: 0.85rem;
}
.sub__game .sub__way {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
}
.sub__way span {
  display: grid;
  place-items: center;
  flex: none;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  background: #6ee7b7;
  color: #04150e;
  font-size: 0.8rem;
}
.sub__game .sub__way-text {
  margin: 0.45rem 0 1rem;
  font-size: 0.9rem;
}
.sub__game .sub__lock {
  align-self: center;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0;
  font-size: 0.86rem;
  font-weight: 700;
}
.sub__toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  min-height: 2.5rem;
  margin-top: 0.4rem;
  color: #fff;
  font-size: 0.9rem;
  font-weight: 700;
}
.sub__toggle :deep(.v-icon) {
  transition: transform 0.2s;
}
.sub__toggle[aria-expanded="true"] :deep(.v-icon) {
  transform: rotate(180deg);
}
.sub__steps {
  grid-area: steps;
  container-type: inline-size;
  min-width: 0;
  padding: 1.25rem;
  border-radius: 1rem;
  border: 1px solid rgb(255 255 255 / 0.16);
  background: rgb(7 11 20 / 0.86);
}
.sub__steps h4,
.sub__steps h5 {
  margin: 0;
  color: #fff;
  font-weight: 800;
}
.sub__steps h4 {
  font-size: 1.15rem;
}
.sub__steps h5 {
  margin-top: 0.75rem;
  font-size: 1rem;
}
.sub__steps ol,
.sub__steps ul {
  display: grid;
  margin: 1rem 0 0;
  padding: 0;
  list-style: none;
}
.sub__steps ol {
  gap: 0.8rem;
}
.sub__steps ol li {
  min-width: 0;
  padding: 1rem;
  border-radius: 0.85rem;
  background: rgb(255 255 255 / 0.07);
}
.sub__step-ic {
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 0.75rem;
  background: rgb(110 231 183 / 0.16);
  color: #6ee7b7;
}
.sub__game .sub__steps p {
  margin: 0.3rem 0 0;
  color: #cbd5e1;
  font-size: 0.9rem;
  line-height: 1.5;
}
.sub__path {
  margin-top: 0.7rem;
  color: #cbd5e1;
}
.sub__switch {
  display: inline-flex;
  max-width: 100%;
  padding: 0.2rem;
  border-radius: 99px;
  background: rgb(0 0 0 / 0.5);
}
.sub__switch button {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.25rem;
  padding: 0 0.65rem;
  border-radius: 99px;
  color: #cbd5e1;
  font-size: 0.82rem;
  font-weight: 750;
  white-space: nowrap;
}
.sub__switch button[aria-pressed="true"] {
  background: #6ee7b7;
  color: #04150e;
}
.sub__path-box {
  display: flex;
  align-items: center;
  margin-top: 0.5rem;
  border-radius: 0.5rem;
  background: rgb(0 0 0 / 0.5);
}
.sub__path code {
  flex: 1;
  min-width: 0;
  padding: 0.45rem 0 0.45rem 0.6rem;
  font-size: 0.76rem;
  overflow-wrap: anywhere;
}
.sub__path-box button {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.5rem;
  color: #6ee7b7;
}
.sub__path-box button:hover {
  background: rgb(110 231 183 / 0.16);
}
.sub__path small {
  display: block;
  margin-top: 0.3rem;
  font-size: 0.78rem;
  line-height: 1.4;
}
.sub__steps ul {
  gap: 0.8rem;
}
.sub__steps ul li {
  display: flex;
  gap: 0.65rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  border: 1px solid rgb(252 211 77 / 0.35);
  background: rgb(252 211 77 / 0.09);
}
.sub__steps ul :deep(.v-icon) {
  flex: none;
  color: #fcd34d;
}
.sub__game .sub__steps ul p {
  margin: 0;
  font-size: 0.84rem;
}
.sub__steps ul strong {
  display: block;
  color: #fff;
}
@container (min-width: 600px) {
  .sub__steps ol {
    grid-template-columns: 1fr 1fr;
  }
  .sub__steps ul {
    grid-template-columns: repeat(3, 1fr);
  }
}
@container (min-width: 1100px) {
  .sub__steps ol {
    grid-template-columns: 1fr 1.35fr 1fr 1fr;
  }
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
@keyframes sub-shimmer {
  60%,
  100% {
    background-position: 0 0;
  }
}
@keyframes sub-skel {
  to {
    opacity: 0.45;
  }
}
@media (max-width: 1000px) {
  .sub__ways {
    grid-template-columns: 1fr;
  }
  .sub__box + .sub__box {
    margin-top: 1rem;
  }
}
@media (max-width: 720px) {
  .sub__tip {
    right: auto;
    left: 0;
  }
  .sub__main {
    gap: 2.25rem;
  }
  .sub__grid {
    grid-template-columns: 1fr;
  }
  .sub__game {
    grid-template: "cover head" auto "token token" auto "ways ways" auto "steps steps" auto / 7.5rem 1fr;
    gap: 1.1rem 1rem;
    padding: 1.1rem;
  }
  .sub__game::before {
    background: rgb(7 11 20 / 0.82);
  }
  .sub__chips li {
    padding: 0.3rem 0.6rem;
    font-size: 0.74rem;
  }
  .sub .sub__game-btn {
    padding: 0.65rem 0.8rem;
    font-size: 0.8rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sub__title,
  .sub__skel i {
    animation: none;
  }
}
</style>
