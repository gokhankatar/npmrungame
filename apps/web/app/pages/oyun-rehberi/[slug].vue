<script setup lang="ts">
/** Tek oyun rehberi (yayında olan). Site sahibi ?onizle=1 ile taslağı da görür */
import { guideIgdbId, type GuideView } from "../../../../../packages/shared/src/guide";
import GuideBody from "~/components/guide/GuideBody.vue";
import GuideShell from "~/components/guide/GuideShell.vue";
import { guideColor, guideIcon } from "~/utils/guide/guideText";
import store from "~/store/store";
import { GUIDE_MIN_LEVEL, levelFromXp, xpForLevel } from "~/utils/badges/badges";

definePageMeta({ layout: false });
const route = useRoute();
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);
const slug = computed(() => String(route.params.slug || ""));

const { data, error } = await useFetch<GuideView & { locked?: boolean }>(() => `/api/guides/${slug.value}`, { key: `guide-${slug.value}` });
if (error.value && !route.query.onizle && !import.meta.client) throw createError({ statusCode: 404, statusMessage: "Rehber bulunamadı", fatal: true });

/** Site sahibi taslağı önizler (yayında değilse) */
const preview = ref<GuideView | null>(null);
/** Rehberin tamamı: yalnızca üyeler, rozet seviyesi GUIDE_MIN_LEVEL ve üstü (sunucu denetler) */
const full = ref<GuideView | null>(null);
const checking = ref(true);
/** İstemci açıldı: iskelet yalnızca tarayıcıda gösterilir (sunucu çıktısı arama motoru için içerikli kalsın) */
const mounted = ref(false);
onMounted(() => (mounted.value = true));
const _store = store();
const loggedIn = computed(() => !!_store.user?.uid);
const xp = computed(() => Number((_store.user as Record<string, unknown> | null)?.badgeXp) || 0);
const level = computed(() => levelFromXp(xp.value).level);
const need = xpForLevel(GUIDE_MIN_LEVEL);
const { quizFetch } = useQuiz();
const { waitForAuth } = useAuthReady();
onMounted(async () => {
  try {
    const uid = await waitForAuth();
    if (!data.value) {
      if (route.query.onizle) preview.value = (await quizFetch<{ view: GuideView }>(`/api/admin/guides?preview=${encodeURIComponent(slug.value)}`).catch(() => null))?.view ?? null;
      return;
    }
    if (uid) full.value = await quizFetch<GuideView>(`/api/guides/full/${slug.value}`).catch(() => null);
  } finally {
    checking.value = false;
  }
});
const guide = computed(() => full.value ?? preview.value ?? data.value);
const locked = computed(() => !full.value && !preview.value && !!data.value?.locked);
/** "Gelişiyor": yüzde ve kalan süre (dakikada bir yenilenir) */
const now = ref(Date.now());
let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => (tick = setInterval(() => (now.value = Date.now()), 60_000)));
onBeforeUnmount(() => tick && clearInterval(tick));
const growPct = computed(() => {
  const g = guide.value?.improving;
  return g ? Math.min(99, Math.round((g.done / Math.max(1, g.total)) * 100)) : 0;
});
const growEta = computed(() => {
  const g = guide.value?.improving;
  if (!g) return "";
  const min = Math.max(1, Math.round((g.untilMs - now.value) / 60_000));
  if (min < 60) return L(`Tahmini ${min} dakika`, `About ${min} minutes left`);
  const h = Math.round(min / 60);
  return L(`Tahmini ${h} saat`, `About ${h} hours left`);
});
/** Kartın üç aşaması; yüzdeye göre biri etkin */
const growSteps = computed(() => {
  const p = growPct.value;
  const at = p < 34 ? 0 : p < 67 ? 1 : 2;
  return [
    { icon: "mdi-radar", label: L("Algoritmik tarama", "Algorithmic scan") },
    { icon: "mdi-chip", label: L("Ağır hesaplamalar", "Heavy computation") },
    { icon: "mdi-tune-variant", label: L("İnce ayar ve doğrulama", "Fine-tuning & checks") },
  ].map((x, i) => ({ ...x, state: i < at ? "done" : i === at ? "active" : "next" }));
});
/** Rehberin tamamı ya da taslak yükleniyor */
const loading = computed(() => mounted.value && checking.value);
/** Geniş banner: Steam'in library_hero görseli; yoksa kapak */
const heroFailed = ref(false);
const heroSrc = computed(() => (guide.value && !heroFailed.value && !guideIgdbId(guide.value.appId) ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${guide.value.appId}/library_hero.jpg` : guide.value?.header || ""));
const spoilers = computed(() => guide.value?.body.filter((s) => s.spoiler).length || 0);
const updated = computed(() =>
  guide.value ? new Date(guide.value.updatedAtMs || guide.value.publishedAtMs).toLocaleDateString(locale.value === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric" }) : ""
);

const title = computed(() => (guide.value ? L(`${guide.value.name} rehberi: ipuçları, karakter gelişimi ve görevler`, `${guide.value.name} guide: tips, progression and quests`) : L("Oyun rehberi", "Game guide")));
const description = computed(() => {
  const g = guide.value;
  if (!g) return "";
  const first = g.body[0]?.intro || "";
  return (first || L(`${g.name} için detaylı Türkçe rehber: ${g.body.map((s) => s.title.toLocaleLowerCase("tr")).join(", ")}.`, `Detailed ${g.name} guide.`)).slice(0, 160);
});
useSeoMeta({ title: () => `${title.value} | npmrungame`, description, ogImage: () => guide.value?.header, robots: () => (data.value ? undefined : "noindex, nofollow") });
useHead(() => ({
  script: data.value
    ? [
        {
          type: "application/ld+json",
          innerHTML: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Article",
            headline: title.value,
            description: description.value,
            image: data.value.header,
            inLanguage: "tr",
            datePublished: new Date(data.value.publishedAtMs).toISOString(),
            dateModified: new Date(data.value.updatedAtMs || data.value.publishedAtMs).toISOString(),
            about: { "@type": "VideoGame", name: data.value.name },
            publisher: { "@type": "Organization", name: "npmrungame", url: "https://www.npmrungame.com" },
          }),
        },
      ]
    : [],
}));
</script>

<template>
  <GuideShell>
    <template v-if="guide">
      <div class="gp__top"><NuxtLink to="/oyun-rehberi" class="gp__back"><v-icon icon="mdi-arrow-left" size="16" />{{ L("Uçtan uca rehberlere dön", "Back to end-to-end guides") }}</NuxtLink></div>
      <header class="gp__hero" :class="{ 'gp__hero--small': heroFailed }">
        <img class="gp__hero-bg" :src="heroSrc" :alt="guide.name" width="1920" height="620" fetchpriority="high" @error="heroFailed = true" />
        <div class="gp__hero-veil" aria-hidden="true" />
        <div class="gp__hero-body">
          <p class="gp__eyebrow"><v-icon icon="mdi-compass-outline" size="15" />{{ L("Uçtan uca rehber", "End-to-end guide") }}<span v-if="!data" class="gp__draft">{{ L("Taslak önizleme", "Draft preview") }}</span></p>
          <h1>{{ guide.name }}</h1>
          <ul class="gp__chips">
            <li><v-icon icon="mdi-format-list-bulleted" size="15" />{{ guide.body.length }} {{ L("bölüm", "sections") }}</li>
            <li v-if="spoilers"><v-icon icon="mdi-eye-off-outline" size="15" />{{ spoilers }} {{ L("spoiler bölüm kapalı", "spoiler sections hidden") }}</li>
            <li><v-icon icon="mdi-update" size="15" />{{ L("Güncellendi", "Updated") }} {{ updated }}</li>
            <li v-if="guide.improving" class="gp__chip--grow"><i class="gp__pulse" aria-hidden="true" /><span class="gp__shine">{{ L("Gelişiyor", "Improving") }}</span></li>
          </ul>
        </div>
      </header>

      <aside v-if="guide.improving" class="gp__grow" aria-live="polite">
        <span class="gp__grow-scan" aria-hidden="true" />
        <div class="gp__ring" role="progressbar" :aria-valuenow="growPct" aria-valuemin="0" aria-valuemax="100" :aria-label="L('Rehberin gelişimi', 'Guide progress')">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <defs>
              <linearGradient id="gp-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#69f0ae" /><stop offset="1" stop-color="#a78bfa" /></linearGradient>
            </defs>
            <circle cx="32" cy="32" r="26" class="gp__ring-bg" />
            <circle cx="32" cy="32" r="26" class="gp__ring-fg" :style="{ strokeDashoffset: `${163.4 * (1 - growPct / 100)}` }" />
          </svg>
          <span><b>{{ growPct }}</b><small>%</small></span>
        </div>
        <div class="gp__grow-main">
          <p class="gp__grow-kicker"><i class="gp__pulse" aria-hidden="true" />{{ L("Model çalışıyor", "Model at work") }}</p>
          <strong>{{ L("Bu rehber en iyi hâline geliyor", "This guide is getting even better") }}</strong>
          <p>{{ L(
            "Model, oyunun bütün kaynaklarını detaylı algoritmik taramayla uçtan uca inceliyor; ağır hesaplamalarla eksikleri tamamlayıp rehberi her saat biraz daha geliştiriyor.",
            "The model is running a detailed algorithmic scan of every source on the game, end to end, using heavy computation to fill the gaps and improve the guide hour by hour."
          ) }}</p>
          <ol class="gp__steps">
            <li v-for="(st, i) in growSteps" :key="i" :data-state="st.state">
              <span class="gp__step-dot"><v-icon :icon="st.state === 'done' ? 'mdi-check' : st.icon" size="14" /></span>
              {{ st.label }}
            </li>
          </ol>
        </div>
        <span class="gp__grow-eta"><v-icon icon="mdi-timer-sand" size="15" class="gp__sand" />{{ growEta }}</span>
      </aside>

      <div v-if="loading" class="gp__skel" role="status" :aria-label="L('Rehber yükleniyor', 'Loading guide')">
        <aside class="gp__skel-side">
          <span class="gp__sk gp__sk--input" />
          <span class="gp__sk gp__sk--label" />
          <span v-for="i in Math.max(4, guide.body.length)" :key="i" class="gp__sk gp__sk--toc" :style="{ '--d': `${i * 70}ms` }" />
        </aside>
        <div class="gp__skel-main">
          <span class="gp__sk gp__sk--eyebrow" />
          <span class="gp__sk gp__sk--h" />
          <span v-for="i in 3" :key="`p${i}`" class="gp__sk gp__sk--p" :style="{ '--w': `${[96, 88, 72][i - 1]}%` }" />
          <span class="gp__sk gp__sk--h2" />
          <span v-for="i in 4" :key="`q${i}`" class="gp__sk gp__sk--p" :style="{ '--w': `${[92, 98, 84, 60][i - 1]}%` }" />
          <span class="gp__sk gp__sk--box" />
        </div>
      </div>
      <section v-else-if="locked" class="gp__gate" aria-labelledby="gp-gate">
        <span class="gp__lvl" aria-hidden="true"><small>{{ L("Seviye", "Level") }}</small>{{ GUIDE_MIN_LEVEL }}</span>
        <div class="gp__gate-body">
          <h2 id="gp-gate">{{ L("Rehber üyelere açık", "Guides are for members") }}</h2>
          <p>{{ L(`Rehberin tamamı, rozet seviyesi en az ${GUIDE_MIN_LEVEL} olan üyelere açık. Oyunlarını ekleyip rozet kazandıkça seviyen yükselir.`, `The full guide is open to members with badge level ${GUIDE_MIN_LEVEL} or higher. Add your games and earn badges to level up.`) }}</p>
          <ClientOnly>
            <p v-if="checking" class="gp__mine">{{ L("Kontrol ediliyor…", "Checking…") }}</p>
            <template v-else-if="loggedIn">
              <p class="gp__mine">{{ L(`Şu an ${level}. seviyedesin, ${Math.max(0, need - xp)} puan kaldı.`, `You are level ${level}, ${Math.max(0, need - xp)} points to go.`) }}</p>
              <div class="gp__bar" aria-hidden="true"><i :style="{ width: `${Math.min(100, (xp / need) * 100)}%` }" /></div>
            </template>
          </ClientOnly>
        </div>
        <NuxtLink :to="loggedIn ? '/dashboard/rozetler' : `/auth/register?next=${encodeURIComponent(route.fullPath)}`" class="gp__btn">
          {{ loggedIn ? L("Rozetlerime git", "My badges") : L("Ücretsiz üye ol", "Sign up free") }}
        </NuxtLink>
      </section>
      <ol v-if="locked && !loading" class="gp__toc">
        <li v-for="(s, i) in guide.body" :key="s.key" :style="{ '--kc': guideColor(s.key), '--d': `${i * 50}ms` }">
          <div class="gp__thead">
            <span class="gp__tico"><v-icon :icon="guideIcon(s.key)" size="22" /></span>
            <span class="gp__tnum">{{ String(i + 1).padStart(2, "0") }}</span>
            <v-icon class="gp__tlock" icon="mdi-lock-outline" size="16" />
          </div>
          <strong>{{ s.title }}<span v-if="s.spoiler" class="gp__sp">{{ L("Spoiler", "Spoiler") }}</span></strong>
          <span v-if="s.intro" class="gp__tintro">{{ s.intro }}</span>
        </li>
      </ol>
      <GuideBody v-else-if="!loading" :sections="guide.body" :wiki="guide.wiki" :shots="guide.shots" />
    </template>
    <div v-else-if="loading" class="gp__skel-page" role="status" :aria-label="L('Rehber yükleniyor', 'Loading guide')">
      <span class="gp__sk gp__sk--back" />
      <div class="gp__sk gp__sk--hero">
        <span class="gp__sk-in gp__sk-in--eyebrow" />
        <span class="gp__sk-in gp__sk-in--title" />
        <span class="gp__sk-in gp__sk-in--chips" />
      </div>
      <div class="gp__skel">
        <aside class="gp__skel-side">
          <span class="gp__sk gp__sk--input" />
          <span class="gp__sk gp__sk--label" />
          <span v-for="i in 6" :key="i" class="gp__sk gp__sk--toc" :style="{ '--d': `${i * 70}ms` }" />
        </aside>
        <div class="gp__skel-main">
          <span class="gp__sk gp__sk--eyebrow" />
          <span class="gp__sk gp__sk--h" />
          <span v-for="i in 3" :key="`p${i}`" class="gp__sk gp__sk--p" :style="{ '--w': `${[96, 88, 72][i - 1]}%` }" />
          <span class="gp__sk gp__sk--h2" />
          <span v-for="i in 4" :key="`q${i}`" class="gp__sk gp__sk--p" :style="{ '--w': `${[92, 98, 84, 60][i - 1]}%` }" />
          <span class="gp__sk gp__sk--box" />
        </div>
      </div>
    </div>
    <div v-else class="gp__missing">
      <v-icon icon="mdi-book-open-variant" size="34" />
      <p>{{ L("Bu rehber bulunamadı.", "Guide not found.") }}</p>
      <NuxtLink to="/oyun-rehberi">{{ L("Uçtan uca rehberler", "End-to-end guides") }}</NuxtLink>
    </div>
  </GuideShell>
</template>

<style scoped>
.gp__top { display: flex; justify-content: flex-end; margin-top: 0.5rem; }
.gp__back { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.4rem 0.85rem 0.4rem 0.65rem; border-radius: 999px; color: inherit; text-decoration: none; font-size: 0.84rem; font-weight: 750; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.1); opacity: 0.85; transition: opacity 0.18s, border-color 0.18s, transform 0.18s; }
.gp__back:hover { opacity: 1; border-color: rgb(105 240 174 / 0.45); transform: translateX(-2px); }
.gp__hero { position: relative; isolation: isolate; display: flex; align-items: flex-end; min-height: clamp(240px, 30vw, 380px); margin: 1rem 0 1.75rem; padding: clamp(1.2rem, 3vw, 2.2rem); overflow: hidden; border-radius: 24px; border: 1px solid rgb(255 255 255 / 0.1); box-shadow: 0 30px 70px -30px rgb(0 0 0 / 0.7); }
.gp__hero-bg { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; object-position: center 30%; animation: gp-zoom 18s ease-out both; }
.gp__hero--small .gp__hero-bg { filter: blur(2px) saturate(1.1); transform: scale(1.04); }
.gp__hero-veil { position: absolute; inset: 0; z-index: -1; background: linear-gradient(0deg, rgb(8 12 22 / 0.92) 0%, rgb(8 12 22 / 0.55) 45%, rgb(8 12 22 / 0.1) 100%), linear-gradient(90deg, rgb(8 12 22 / 0.7) 0%, transparent 65%); }
.gp__hero-body { flex: 1; min-width: 0; max-width: 60rem; color: #f1f5fb; }
.gp__chip--grow { background: rgb(105 240 174 / 0.18) !important; border-color: rgb(105 240 174 / 0.45) !important; color: #b9f6ca; }
.gp__pulse { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: #69f0ae; box-shadow: 0 0 0 0 rgb(105 240 174 / 0.6); animation: gp-pulse 1.8s infinite; }
@keyframes gp-pulse { 70% { box-shadow: 0 0 0 0.45rem rgb(105 240 174 / 0); } 100% { box-shadow: 0 0 0 0 rgb(105 240 174 / 0); } }
/* "Gelişiyor" kartı: dönen ışıklı kenar, tarayan ışık, ilerleme halkası */
@property --gp-ang { syntax: "<angle>"; initial-value: 0deg; inherits: false; }
.gp__grow { position: relative; isolation: isolate; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: clamp(0.9rem, 2.5vw, 1.6rem); margin: 1.25rem 0 1.75rem; padding: clamp(1rem, 2.4vw, 1.4rem) clamp(1rem, 2.6vw, 1.6rem); overflow: hidden; border-radius: 1.25rem; background: radial-gradient(120% 140% at 0% 0%, rgb(105 240 174 / 0.12), transparent 55%), radial-gradient(120% 140% at 100% 100%, rgb(167 139 250 / 0.14), transparent 55%), rgb(12 18 30 / 0.78); box-shadow: 0 24px 60px -30px rgb(105 240 174 / 0.35); animation: gp-rise 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.gp__grow::before { content: ""; position: absolute; inset: 0; z-index: -1; padding: 1px; border-radius: inherit; background: conic-gradient(from var(--gp-ang), rgb(105 240 174 / 0.15), #69f0ae, rgb(167 139 250 / 0.9), rgb(105 240 174 / 0.15) 40%, rgb(105 240 174 / 0.15)); -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; animation: gp-spin 6s linear infinite; }
.gp__grow-scan { position: absolute; inset: 0; z-index: -1; background: linear-gradient(100deg, transparent 35%, rgb(105 240 174 / 0.09) 50%, transparent 65%); background-size: 260% 100%; animation: gp-shine 3.8s ease-in-out infinite; pointer-events: none; }
@keyframes gp-spin { to { --gp-ang: 360deg; } }
@keyframes gp-rise { from { opacity: 0; transform: translateY(10px) scale(0.985); } }
.gp__ring { position: relative; width: 4.6rem; height: 4.6rem; flex: none; }
.gp__ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.gp__ring circle { fill: none; stroke-width: 6; }
.gp__ring-bg { stroke: rgb(255 255 255 / 0.08); }
.gp__ring-fg { stroke: url(#gp-ring); stroke-linecap: round; stroke-dasharray: 163.4; transition: stroke-dashoffset 1.2s cubic-bezier(0.2, 0.8, 0.2, 1); filter: drop-shadow(0 0 6px rgb(105 240 174 / 0.55)); }
.gp__ring > span { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 1px; color: #fff; }
.gp__ring b { font-size: 1.25rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.gp__ring small { font-size: 0.75rem; font-weight: 800; opacity: 0.7; }
.gp__grow-main { display: grid; gap: 0.35rem; min-width: 0; }
.gp__grow-kicker { display: inline-flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 0.7rem; font-weight: 850; letter-spacing: 0.12em; text-transform: uppercase; color: #69f0ae; }
.gp__grow-main strong { font-size: clamp(1rem, 1.6vw, 1.15rem); font-weight: 900; }
.gp__grow-main > p:not(.gp__grow-kicker) { margin: 0; max-width: 62rem; font-size: 0.87rem; line-height: 1.55; opacity: 0.78; }
.gp__steps { display: flex; flex-wrap: wrap; gap: 0.45rem; margin: 0.4rem 0 0; padding: 0; list-style: none; }
.gp__steps li { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.28rem 0.7rem 0.28rem 0.32rem; border-radius: 999px; font-size: 0.76rem; font-weight: 750; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.08); opacity: 0.55; transition: opacity 0.3s, border-color 0.3s; }
.gp__step-dot { display: grid; place-items: center; width: 1.35rem; height: 1.35rem; border-radius: 50%; background: rgb(255 255 255 / 0.08); }
.gp__steps li[data-state="done"] { opacity: 0.85; }
.gp__steps li[data-state="done"] .gp__step-dot { background: rgb(105 240 174 / 0.2); color: #69f0ae; }
.gp__steps li[data-state="active"] { opacity: 1; border-color: rgb(105 240 174 / 0.5); background: rgb(105 240 174 / 0.1); }
.gp__steps li[data-state="active"] .gp__step-dot { background: #69f0ae; color: #08131f; animation: gp-throb 1.6s ease-in-out infinite; }
@keyframes gp-throb { 50% { box-shadow: 0 0 0 0.3rem rgb(105 240 174 / 0.18); } }
.gp__grow-eta { display: inline-flex; align-items: center; gap: 0.4rem; align-self: start; padding: 0.4rem 0.8rem; border-radius: 999px; white-space: nowrap; font-size: 0.8rem; font-weight: 800; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.1); }
.gp__sand { color: #a78bfa; animation: gp-flip 3s ease-in-out infinite; }
@keyframes gp-flip { 0%, 80% { transform: rotate(0); } 100% { transform: rotate(180deg); } }
@media (max-width: 700px) {
  .gp__grow { grid-template-columns: auto minmax(0, 1fr); }
  .gp__ring { width: 3.8rem; height: 3.8rem; align-self: start; }
  .gp__grow-eta { grid-column: 1 / -1; justify-self: start; }
}
@media (prefers-reduced-motion: reduce) { .gp__toc li { animation: none; } .gp__grow, .gp__grow::before, .gp__grow-scan, .gp__sand, .gp__steps li .gp__step-dot { animation: none !important; } }
/* "Gelişiyor": yazının üstünden geçen ışık */
.gp__shine { background: linear-gradient(100deg, #b9f6ca 0%, #b9f6ca 38%, #ffffff 50%, #b9f6ca 62%, #b9f6ca 100%); background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; animation: gp-shine 2.6s linear infinite; }
.gp__chip--grow { position: relative; overflow: hidden; }
.gp__chip--grow::after { content: ""; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, rgb(185 246 202 / 0.28) 50%, transparent 70%); background-size: 250% 100%; animation: gp-shine 2.6s linear infinite; pointer-events: none; }
@keyframes gp-shine { from { background-position: 125% 0; } to { background-position: -125% 0; } }

/* Yükleniyor iskeleti: sayfanın gerçek düzeni */
.gp__skel { display: grid; grid-template-columns: minmax(0, 15rem) minmax(0, 1fr); gap: clamp(1rem, 3vw, 2.5rem); align-items: start; margin-top: 1.25rem; }
.gp__skel-side, .gp__skel-main { display: grid; gap: 0.7rem; padding: 1rem; border-radius: 1.1rem; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.07); }
.gp__skel-main { gap: 0.8rem; padding: clamp(1.1rem, 2.5vw, 1.8rem); }
.gp__sk { position: relative; display: block; overflow: hidden; border-radius: 0.6rem; background: rgb(255 255 255 / 0.07); }
.gp__sk::after, .gp__sk-in::after { content: ""; position: absolute; inset: 0; transform: translateX(-100%); background: linear-gradient(90deg, transparent, rgb(255 255 255 / 0.09), transparent); animation: gp-sk 1.5s ease-in-out infinite; animation-delay: var(--d, 0ms); }
@keyframes gp-sk { to { transform: translateX(100%); } }
.gp__sk--input { height: 2.4rem; border-radius: 0.8rem; }
.gp__sk--label { width: 45%; height: 0.7rem; margin-top: 0.4rem; }
.gp__sk--toc { height: 2.1rem; }
.gp__sk--eyebrow { width: 7rem; height: 0.7rem; }
.gp__sk--h { width: 55%; height: 1.7rem; margin-bottom: 0.4rem; }
.gp__sk--h2 { width: 38%; height: 1.15rem; margin-top: 0.8rem; }
.gp__sk--p { width: var(--w, 100%); height: 0.85rem; }
.gp__sk--box { height: 5.5rem; margin-top: 0.8rem; border-radius: 0.9rem; }
.gp__sk--back { width: 13rem; height: 2rem; margin: 0.5rem 0 0 auto; border-radius: 999px; }
.gp__sk--hero { display: flex; flex-direction: column; justify-content: flex-end; gap: 0.7rem; min-height: clamp(240px, 30vw, 380px); margin: 1rem 0 0; padding: clamp(1.2rem, 3vw, 2.2rem); border-radius: 24px; background: linear-gradient(0deg, rgb(255 255 255 / 0.06), rgb(255 255 255 / 0.025)); }
.gp__sk-in { position: relative; display: block; overflow: hidden; border-radius: 0.6rem; background: rgb(255 255 255 / 0.1); }
.gp__sk-in--eyebrow { width: 10rem; height: 0.8rem; }
.gp__sk-in--title { width: min(30rem, 80%); height: clamp(1.8rem, 4.4vw, 3rem); }
.gp__sk-in--chips { width: min(26rem, 70%); height: 1.8rem; border-radius: 999px; }
@media (max-width: 860px) {
  .gp__skel { grid-template-columns: minmax(0, 1fr); }
  .gp__skel-side { grid-template-columns: minmax(0, 1fr) auto; padding: 0.6rem; }
  .gp__skel-side .gp__sk--label, .gp__skel-side .gp__sk--toc { display: none; }
  .gp__skel-side::after { content: ""; width: 2.4rem; height: 2.4rem; border-radius: 0.8rem; background: rgb(255 255 255 / 0.07); }
}
@media (prefers-reduced-motion: reduce) { .gp__sk::after, .gp__sk-in::after, .gp__shine, .gp__chip--grow::after, .gp__pulse { animation: none; } .gp__shine { color: #b9f6ca; background: none; } }
.gp__chips { display: flex; flex-wrap: wrap; gap: 0.45rem; margin: 0.9rem 0 0; padding: 0; list-style: none; }
.gp__chips li { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.3rem 0.7rem; border-radius: 999px; background: rgb(255 255 255 / 0.12); border: 1px solid rgb(255 255 255 / 0.14); backdrop-filter: blur(8px); font-size: 0.8rem; font-weight: 700; }
@keyframes gp-zoom { from { transform: scale(1.08); } }

.gp__eyebrow { display: flex; align-items: center; gap: 0.6rem; margin: 0; font-size: 0.75rem; font-weight: 850; letter-spacing: 0.12em; text-transform: uppercase; color: color-mix(in oklab, #66c0f4 var(--ck), #006894); }
.gp__draft { padding: 0.1rem 0.5rem; border-radius: 999px; letter-spacing: 0.04em; background: #fbbf24; color: #0b0f19; }
.gp__hero h1 { margin: 0.4rem 0 0; font-size: clamp(1.8rem, 4.4vw, 3.2rem); font-weight: 900; line-height: 1.05; text-shadow: 0 4px 24px rgb(0 0 0 / 0.5); }

.gp__gate { display: flex; align-items: center; gap: 1.1rem; margin: 0 0 1.25rem; padding: 1.1rem 1.25rem; border-radius: 18px; border: 1px solid rgba(102, 192, 244, 0.35); background: linear-gradient(135deg, rgba(102, 192, 244, 0.14), rgba(167, 139, 250, 0.1)); }
.gp__lvl { flex: none; display: grid; place-items: center; width: 64px; height: 64px; border-radius: 16px; background: linear-gradient(135deg, #66c0f4, #a78bfa); color: #0b0f19; font-size: 1.6rem; font-weight: 900; line-height: 1; }
.gp__lvl small { font-size: 0.6rem; letter-spacing: 0.08em; text-transform: uppercase; }
.gp__gate-body { flex: 1; min-width: 0; }
.gp__gate h2 { margin: 0 0 0.3rem; font-size: 1.1rem; font-weight: 850; }
.gp__gate p { margin: 0; font-size: 0.9rem; opacity: 0.85; }
.gp__gate .gp__mine { margin-top: 0.5rem; font-weight: 700; opacity: 1; }
.gp__bar { height: 6px; margin-top: 0.4rem; border-radius: 999px; background: rgba(255, 255, 255, 0.12); overflow: hidden; }
.gp__bar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #66c0f4, #a78bfa); }
.gp__btn { flex: none; padding: 0.6rem 1.1rem; border-radius: 999px; background: #66c0f4; color: #0b0f19; font-weight: 800; text-decoration: none; white-space: nowrap; }
.gp__toc { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr)); gap: 0.85rem; margin: 0; padding: 0; list-style: none; }
.gp__toc li { --kc: #66c0f4; position: relative; display: grid; align-content: start; gap: 0.45rem; padding: 1rem 1.1rem 1.1rem; border-radius: 1rem; overflow: hidden; border: 1px solid color-mix(in srgb, var(--kc) 22%, rgba(255, 255, 255, 0.06)); background: radial-gradient(120% 80% at 0% 0%, color-mix(in srgb, var(--kc) 14%, transparent), transparent 60%), rgba(15, 20, 32, 0.62); backdrop-filter: blur(6px); animation: gp-tin 0.45s ease both; animation-delay: var(--d); transition: transform 0.2s, border-color 0.2s; }
.gp__toc li:hover { transform: translateY(-3px); border-color: color-mix(in srgb, var(--kc) 50%, transparent); }
.gp__toc li::after { content: ""; position: absolute; inset: auto 0 0; height: 2px; background: linear-gradient(90deg, var(--kc), transparent); opacity: 0.6; }
@keyframes gp-tin { from { opacity: 0; transform: translateY(10px); } }
.gp__thead { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.15rem; }
.gp__tico { display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: 0.8rem; color: var(--kc); background: color-mix(in srgb, var(--kc) 15%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--kc) 32%, transparent); }
.gp__tnum { font-size: 0.78rem; font-weight: 900; letter-spacing: 0.08em; opacity: 0.35; }
.gp__tlock { margin-left: auto; opacity: 0.5; }
.gp__toc li strong { font-size: 1rem; font-weight: 850; line-height: 1.3; }
.gp__tintro { font-size: 0.84rem; line-height: 1.5; opacity: 0.7; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.gp__sp { margin-left: 0.5rem; padding: 0.05rem 0.45rem; border-radius: 999px; background: rgba(248, 113, 113, 0.2); color: #fca5a5; font-size: 0.65rem; font-weight: 800; text-transform: uppercase; vertical-align: middle; }
.gp__missing { display: grid; justify-items: center; gap: 0.6rem; margin-top: 3rem; text-align: center; }
.gp__missing a { color: #66c0f4; }
@media (max-width: 720px) {
  .gp__gate { flex-wrap: wrap; }
  .gp__btn { width: 100%; text-align: center; }
  .gp__hero { min-height: 220px; border-radius: 18px; }
  .gp__chips li { font-size: 0.74rem; }
}
.gp__hero .gp__eyebrow { color: #8fd3ff; gap: 0.45rem; }
@media (prefers-reduced-motion: reduce) { .gp__hero-bg { animation: none; } }
</style>
