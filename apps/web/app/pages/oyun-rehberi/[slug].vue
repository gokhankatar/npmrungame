<script setup lang="ts">
/** Tek oyun rehberi (yayında olan). Site sahibi ?onizle=1 ile taslağı da görür */
import type { GuideView } from "../../../../../packages/shared/src/guide";
import GuideBody from "~/components/guide/GuideBody.vue";
import GuideShell from "~/components/guide/GuideShell.vue";
import store from "~/store/store";
import { GUIDE_MIN_LEVEL, levelFromXp, xpForLevel } from "~/utils/badges/badges";
import { guideDaysLeft } from "~/utils/guide/guideText";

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
/** Geniş banner: Steam'in library_hero görseli; yoksa kapak */
const heroFailed = ref(false);
const heroSrc = computed(() => (guide.value && !heroFailed.value ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${guide.value.appId}/library_hero.jpg` : guide.value?.header || ""));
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
      <NuxtLink to="/oyun-rehberi" class="gp__back"><v-icon icon="mdi-arrow-left" size="16" />{{ L("Bütün rehberler", "All guides") }}</NuxtLink>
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
            <li v-if="guide.improving" class="gp__chip--grow"><i class="gp__pulse" aria-hidden="true" />{{ L("Gelişiyor", "Improving") }}</li>
          </ul>
        </div>
      </header>

      <aside v-if="guide.improving" class="gp__grow">
        <v-icon icon="mdi-movie-open-play-outline" size="22" />
        <div>
          <strong>{{ L("Bu rehber hâlâ gelişiyor", "This guide is still improving") }}</strong>
          <p>{{ L(
            `Tam çözüm videolarından öğrenip eksiklerini tamamlıyoruz: ${guide.improving.done}/${guide.improving.total} video izlendi, yaklaşık ${guideDaysLeft(guide.improving.untilMs)} gün içinde en iyi hâline gelecek.`,
            `We're learning from walkthrough videos to fill the gaps: ${guide.improving.done}/${guide.improving.total} videos watched, about ${guideDaysLeft(guide.improving.untilMs)} days to go.`
          ) }}</p>
          <div class="gp__bar" aria-hidden="true"><i :style="{ width: `${Math.round((guide.improving.done / Math.max(1, guide.improving.total)) * 100)}%` }" /></div>
        </div>
      </aside>

      <section v-if="locked" class="gp__gate" aria-labelledby="gp-gate">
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
      <ol v-if="locked" class="gp__toc">
        <li v-for="s in guide.body" :key="s.key">
          <strong>{{ s.title }}<span v-if="s.spoiler" class="gp__sp">{{ L("Spoiler", "Spoiler") }}</span></strong>
          <span v-if="s.intro">{{ s.intro }}</span>
          <v-icon icon="mdi-lock-outline" size="16" />
        </li>
      </ol>
      <GuideBody v-else :sections="guide.body" :wiki="guide.wiki" />
    </template>
    <div v-else class="gp__missing">
      <v-icon icon="mdi-book-open-variant" size="34" />
      <p>{{ L("Bu rehber bulunamadı.", "Guide not found.") }}</p>
      <NuxtLink to="/oyun-rehberi">{{ L("Bütün rehberler", "All guides") }}</NuxtLink>
    </div>
  </GuideShell>
</template>

<style scoped>
.gp__back { display: inline-flex; align-items: center; gap: 0.35rem; margin-top: 0.5rem; color: inherit; opacity: 0.7; text-decoration: none; font-size: 0.86rem; font-weight: 700; }
.gp__back:hover { opacity: 1; }
.gp__hero { position: relative; isolation: isolate; display: flex; align-items: flex-end; min-height: clamp(240px, 30vw, 380px); margin: 1rem 0 1.75rem; padding: clamp(1.2rem, 3vw, 2.2rem); overflow: hidden; border-radius: 24px; border: 1px solid rgb(255 255 255 / 0.1); box-shadow: 0 30px 70px -30px rgb(0 0 0 / 0.7); }
.gp__hero-bg { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; object-position: center 30%; animation: gp-zoom 18s ease-out both; }
.gp__hero--small .gp__hero-bg { filter: blur(2px) saturate(1.1); transform: scale(1.04); }
.gp__hero-veil { position: absolute; inset: 0; z-index: -1; background: linear-gradient(0deg, rgb(8 12 22 / 0.92) 0%, rgb(8 12 22 / 0.55) 45%, rgb(8 12 22 / 0.1) 100%), linear-gradient(90deg, rgb(8 12 22 / 0.7) 0%, transparent 65%); }
.gp__hero-body { flex: 1; min-width: 0; max-width: 60rem; color: #f1f5fb; }
.gp__chip--grow { background: rgb(105 240 174 / 0.18) !important; border-color: rgb(105 240 174 / 0.45) !important; color: #b9f6ca; }
.gp__pulse { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: #69f0ae; box-shadow: 0 0 0 0 rgb(105 240 174 / 0.6); animation: gp-pulse 1.8s infinite; }
@keyframes gp-pulse { 70% { box-shadow: 0 0 0 0.45rem rgb(105 240 174 / 0); } 100% { box-shadow: 0 0 0 0 rgb(105 240 174 / 0); } }
.gp__grow { display: flex; gap: 0.85rem; align-items: flex-start; margin: 1rem 0 0; padding: 0.95rem 1.1rem; border-radius: 1rem; background: linear-gradient(135deg, rgb(105 240 174 / 0.1), rgb(167 139 250 / 0.08)); border: 1px solid rgb(105 240 174 / 0.28); }
.gp__grow > .v-icon { color: #69f0ae; margin-top: 0.1rem; }
.gp__grow > div { flex: 1; min-width: 0; display: grid; gap: 0.35rem; }
.gp__grow strong { font-size: 0.98rem; font-weight: 850; }
.gp__grow p { margin: 0; font-size: 0.86rem; line-height: 1.5; opacity: 0.8; }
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
.gp__toc { display: grid; gap: 0.6rem; margin: 0; padding: 0; list-style: none; }
.gp__toc li { position: relative; display: grid; gap: 0.25rem; padding: 0.85rem 2.6rem 0.85rem 1rem; border-radius: 14px; border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(15, 20, 32, 0.55); }
.gp__toc li > span { font-size: 0.85rem; opacity: 0.7; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.gp__toc li :deep(.v-icon) { position: absolute; top: 0.95rem; right: 1rem; opacity: 0.55; }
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
