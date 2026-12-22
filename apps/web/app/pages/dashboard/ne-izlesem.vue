<script setup lang="ts">
/**
 * Ne izlesem: kısa anket + oynadığı oyunlardan çıkan zevk → film / dizi önerisi.
 * Öneri sunucuda, kendi kataloğumuzdan yapılır (TMDB'ye gidilmez). Katalog boşsa "hazırlanıyor" kartı.
 */
import WatchSoon from "~/components/watch/WatchSoon.vue";
import WatchFreshRail from "~/components/watch/WatchFreshRail.vue";
import {
  DEFAULT_TASTE,
  GENRE_NAME,
  posterUrl,
  TMDB_IMG,
  WATCH_MOODS,
  type WatchCard,
  type WatchMark,
  type WatchMe,
  type WatchReason,
  type WatchResult,
  type WatchTaste,
} from "~/utils/watch/watchFit";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
useSeoMeta({ title: () => `${L("Ne izlesem", "What to watch")} | npmrungame`, robots: "noindex, nofollow" });

const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();
async function api<T>(url: string, body?: Record<string, unknown>): Promise<T> {
  await waitForAuth();
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch(url, { method: body ? "POST" : "GET", body, headers: { Authorization: `Bearer ${token || ""}` }, retry: 0 })) as T;
}

const me = ref<WatchMe | null>(null);
const loading = ref(true);
const failed = ref(false);
const taste = reactive<WatchTaste>({ ...DEFAULT_TASTE });
const result = ref<WatchResult | null>(null);
const busy = ref(false);
const err = ref("");
const resultsEl = ref<HTMLElement | null>(null);

/* ---- vitrin: haftanın trendleri + platformlara yeni gelenler ---- */
const home = ref<{ trending: WatchCard[]; fresh: WatchCard[] } | null>(null);
const slide = ref(0);
const hovering = ref(false);
/** Kayma süresi: aktif noktanın dolma animasyonu bitince sıradakine geçilir (üstüne gelince ya da pencere açıkken durur) */
const SLIDE_MS = 6500;
const autoplay = ref(false);
const paused = computed(() => hovering.value);
const hero = computed(() => home.value?.trending[slide.value] || null);
function go(i: number) {
  const n = home.value?.trending.length || 0;
  if (n) slide.value = (i + n) % n;
}

onMounted(async () => {
  try {
    me.value = await api<WatchMe>("/api/watch-fit/me");
    if (me.value.taste) Object.assign(taste, me.value.taste);
    if (me.value.catalog.films + me.value.catalog.series > 0) {
      home.value = await api<{ trending: WatchCard[]; fresh: WatchCard[] }>("/api/watch-fit/home").catch(() => null);
      autoplay.value = (home.value?.trending.length || 0) > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
});
const ready = computed(() => !!me.value && me.value.catalog.films + me.value.catalog.series > 0);

/* ---- anket ---- */
const KINDS = computed(() => [
  { v: "any", t: L("Fark etmez", "Either"), i: "mdi-shuffle-variant" },
  { v: "film", t: L("Film", "Film"), i: "mdi-movie-open-outline" },
  { v: "series", t: L("Dizi", "Series"), i: "mdi-television-classic" },
] as const);
const TIMES = computed(() => [
  { v: "any", t: L("Fark etmez", "Any"), i: "mdi-shuffle-variant" },
  { v: "short", t: L("Kısa", "Short"), i: "mdi-clock-fast" },
  { v: "evening", t: L("Akşamlık", "An evening"), i: "mdi-weather-night" },
  { v: "long", t: L("Uzun soluklu", "Long haul"), i: "mdi-infinity" },
] as const);
const ERAS = computed(() => [
  { v: "any", t: L("Fark etmez", "Any"), i: "mdi-shuffle-variant" },
  { v: "new", t: L("Son 5 yıl", "Last 5 years"), i: "mdi-sparkles" },
  { v: "classic", t: L("Klasikler", "Classics"), i: "mdi-movie-roll" },
] as const);
function toggleMood(k: string) {
  const i = taste.moods.indexOf(k);
  if (i >= 0) taste.moods.splice(i, 1);
  else if (taste.moods.length < 3) taste.moods.push(k);
}
function toggleProvider(id: number) {
  const i = taste.providers.indexOf(id);
  if (i >= 0) taste.providers.splice(i, 1);
  else taste.providers.push(id);
}
const providerById = computed(() => new Map((me.value?.providers || []).map((p) => [p.id, p])));

/* ---- öneri hakkı: Ne oynasam jetonlarıyla ortak; 1 jeton = perToken tur ---- */
const quota = computed(() => me.value?.quota || null);
const outOfRounds = computed(() => !!quota.value && quota.value.rounds <= 0 && quota.value.tokens <= 0);
const quotaText = computed(() => {
  const q = quota.value;
  if (!q) return "";
  if (q.rounds > 0) return L(`Bu jetondan ${q.rounds} öneri hakkın kaldı`, `${q.rounds} suggestion${q.rounds === 1 ? "" : "s"} left on this token`);
  if (q.tokens > 0) return L(`Öneri istediğinde 1 jeton harcanır ve ${q.perToken} öneri hakkı açılır · ${q.tokens} jetonun var`, `Asking spends 1 token and unlocks ${q.perToken} suggestions · you have ${q.tokens}`);
  const when = q.renewAt ? new Date(q.renewAt).toLocaleDateString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "long" }) : "";
  return when ? L(`Jetonun kalmadı · sıradaki ${when} günü gelir`, `Out of tokens · next one on ${when}`) : L("Jetonun kalmadı", "Out of tokens");
});

async function run(more = false) {
  busy.value = true;
  err.value = "";
  try {
    result.value = await api<WatchResult>("/api/watch-fit/suggest", { taste: { ...taste, moods: [...taste.moods], providers: [...taste.providers] }, more });
    if (me.value && result.value.rounds != null) me.value.quota = { ...me.value.quota, rounds: result.value.rounds, tokens: result.value.tokens ?? me.value.quota.tokens };
    if (!result.value.items.length) err.value = L("Bu seçimlere uyan bir şey kalmadı. Birkaç filtreyi gevşet.", "Nothing left that fits. Loosen a filter or two.");
    await nextTick();
    if (!more) resultsEl.value?.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e: any) {
    if (e?.statusCode === 403 && me.value) me.value.quota = { ...me.value.quota, rounds: 0, tokens: 0 };
    err.value = e?.statusCode === 403 ? L("Jetonun kalmadı. Yeni jeton gelince tekrar öneri alabilirsin.", "You're out of tokens. You can get suggestions again when a new one arrives.") : e?.statusCode === 429 ? L("Biraz yavaş kanka, birkaç saniye sonra tekrar dene.", "Slow down a bit, try again in a few seconds.") : L("Öneriler alınamadı, tekrar dene.", "Could not get suggestions, try again.");
  } finally {
    busy.value = false;
  }
}

/* ---- işaretler ---- */
/** Aynı yapım vitrinde, sonuçlarda ve pencerede ayrı kopya olabilir: hepsi birlikte güncellenir */
function copies(key: string): WatchCard[] {
  return [...(result.value?.items || []), ...(home.value?.trending || []), ...(home.value?.fresh || [])].filter((x) => x.key === key);
}
async function mark(c: WatchCard, m: WatchMark | null) {
  const prev = c.mark;
  for (const x of copies(c.key)) x.mark = m;
  c.mark = m;
  try {
    await api("/api/watch-fit/mark", { key: c.key, mark: m });
    if (me.value) {
      const list = me.value.list.filter((x) => x.key !== c.key);
      me.value.list = m === "list" ? [{ ...c, mark: "list" }, ...list] : list;
    }
  } catch {
    for (const x of copies(c.key)) x.mark = prev;
    c.mark = prev;
  }
}
const MARK_LABEL = computed<Record<WatchMark, string>>(() => ({
  seen: L("İzledim", "Seen it"),
  like: L("Beğendim", "Loved it"),
  dislike: L("Beğenmedim", "Not for me"),
  list: L("Listende", "On your list"),
  skip: L("Önermeyeceğiz", "We won't suggest it"),
}));

/** Ayrıntı: film / dizi detay sayfası */
const openTitle = (c: WatchCard) => navigateTo(`/dashboard/izle/${c.key}`);

/* ---- metinler ---- */
const title = (c: WatchCard) => (en.value ? c.titleEn || c.title : c.title);
const overview = (c: WatchCard) => (en.value ? c.overviewEn || c.overview : c.overview || c.overviewEn);
const genre = (g: keyof typeof GENRE_NAME) => GENRE_NAME[g]?.[en.value ? 1 : 0] || g;
const moodName = (k: string) => {
  const m = WATCH_MOODS.find((x) => x.key === k);
  return m ? (en.value ? m.nameEn : m.name) : k;
};
const fmtVotes = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}${L(" bin", "k")}` : String(n));
const fmtTime = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} ${L("sa", "h")}${m ? ` ${m} ${L("dk", "m")}` : ""}` : `${m} ${L("dk", "m")}`;
};
function meta(c: WatchCard) {
  const out = [c.kind === "film" ? L("Film", "Film") : L("Dizi", "Series")];
  if (c.year) out.push(String(c.year));
  if (c.kind === "film" && c.runtime) out.push(fmtTime(c.runtime));
  if (c.kind === "series" && c.seasons) out.push(L(`${c.seasons} sezon`, `${c.seasons} season${c.seasons > 1 ? "s" : ""}`));
  return out.join(" · ");
}
function reason(r: WatchReason): { icon: string; text: string } {
  switch (r.k) {
    case "adapt":
      return { icon: "mdi-controller", text: L(`Oynadığın ${r.game} oyununun uyarlaması`, `Adapted from ${r.game}, which you played`) };
    case "game":
      return r.kw
        ? { icon: "mdi-controller-classic-outline", text: L(`${r.game} sevdiysen: "${r.kw}" teması`, `If you liked ${r.game}: "${r.kw}"`) }
        : { icon: "mdi-controller-classic-outline", text: L(`${r.game} oynadığın için: ${genre(r.genre!)}`, `Because you played ${r.game}: ${genre(r.genre!)}`) };
    case "mood":
      return { icon: "mdi-emoticon-outline", text: L(`"${moodName(r.mood)}" dedin: ${genre(r.genre)}`, `You said "${moodName(r.mood)}": ${genre(r.genre)}`) };
    case "liked":
      return { icon: "mdi-thumb-up-outline", text: L(`Beğendiğin ${r.title} gibi`, `Like ${r.title}, which you loved`) };
    case "rating":
      return { icon: "mdi-star", text: L(`${r.rating.toFixed(1)} puan · ${fmtVotes(r.votes)} oy`, `${r.rating.toFixed(1)} rating · ${fmtVotes(r.votes)} votes`) };
    case "provider":
      return { icon: "mdi-play-circle-outline", text: L(`${providerById.value.get(r.id)?.name || "Platformunda"} içinde var`, `On ${providerById.value.get(r.id)?.name || "your service"}`) };
    case "time":
      return { icon: "mdi-clock-outline", text: fmtTime(r.minutes) };
    case "gem":
      return { icon: "mdi-diamond-stone", text: L("Az bilinen bir cevher", "A hidden gem") };
  }
}
const FROM_ICON = { mood: "mdi-emoticon-outline", game: "mdi-controller-classic-outline", liked: "mdi-thumb-up-outline" } as const;
</script>

<template>
  <div class="wi">
    <div v-if="loading" class="wi__skel" aria-busy="true" :aria-label="L('Yükleniyor', 'Loading')">
      <!-- Vitrin -->
      <div class="sk sk--hero">
        <div class="sk__heroBody">
          <i class="sk__line" style="width: 9rem; height: 0.7rem" />
          <i class="sk__line" style="width: min(26rem, 70%); height: 2.2rem" />
          <i class="sk__line" style="width: 12rem; height: 0.8rem" />
          <i class="sk__line" style="width: min(30rem, 80%)" />
          <i class="sk__line" style="width: min(24rem, 65%)" />
          <span class="sk__row"><i class="sk__pill" style="width: 8.5rem" /><i class="sk__pill" style="width: 6.5rem" /></span>
        </div>
        <span class="sk__dots"><i v-for="k in 6" :key="k" /></span>
      </div>
      <!-- Yeni gelenler -->
      <div>
        <i class="sk__line" style="width: 13rem; height: 1rem; margin-bottom: 0.8rem" />
        <div class="sk__posters"><span v-for="k in 9" :key="k"><i class="sk__poster" /><i class="sk__line" style="width: 80%" /><i class="sk__line" style="width: 55%; height: 0.55rem" /></span></div>
      </div>
      <!-- Anket -->
      <div class="sk sk--survey">
        <i class="sk__line" style="width: 9rem; height: 1rem" />
        <span class="sk__row"><i v-for="k in 3" :key="k" class="sk__pill" style="width: 6.5rem" /></span>
        <i class="sk__line" style="width: 12rem; height: 1rem; margin-top: 0.6rem" />
        <div class="sk__moods"><i v-for="k in 9" :key="k" /></div>
      </div>
    </div>
    <p v-else-if="failed" class="wi__err">{{ L("Sayfa yüklenemedi, yenilemeyi dene.", "Could not load, try refreshing.") }}</p>
    <WatchSoon v-else-if="!ready" />

    <template v-else>
      <section v-if="hero" class="wi__hero k-dark" :aria-label="L('Bu hafta herkes bunu izliyor', 'Everyone is watching this week')" @mouseenter="hovering = true" @mouseleave="hovering = false">
        <Transition name="wi-fade">
          <div :key="hero.key" class="wi__heroArt" :style="{ backgroundImage: `url(${TMDB_IMG}w1280${hero.backdrop})` }" />
        </Transition>
        <Transition name="wi-up" mode="out-in">
          <img v-if="hero.poster" :key="hero.key" class="wi__heroPoster" :src="posterUrl(hero.poster, 'w342')!" :alt="title(hero)" @click="openTitle(hero)" />
        </Transition>
        <div class="wi__heroBody">
          <p class="wi__eyebrow"><v-icon icon="mdi-fire" size="16" /> {{ L("Bu hafta herkes bunu izliyor", "Everyone is watching this week") }} · {{ slide + 1 }}/{{ home!.trending.length }}</p>
          <Transition name="wi-up" mode="out-in">
            <div :key="hero.key">
              <h2>{{ title(hero) }}</h2>
              <p class="wi__meta">{{ meta(hero) }} · <v-icon icon="mdi-star" size="14" /> {{ hero.rating.toFixed(1) }}</p>
              <p class="wi__heroOv">{{ overview(hero) }}</p>
              <div v-if="hero.providers.some((p) => providerById.has(p))" class="wi__on wi__on--lg">
                <span>{{ L("Türkiye'de:", "In Türkiye:") }}</span>
                <img v-for="id in hero.providers.filter((p) => providerById.has(p)).slice(0, 5)" :key="id" :src="`${TMDB_IMG}w45${providerById.get(id)!.logo}`" :alt="providerById.get(id)!.name" :title="providerById.get(id)!.name" />
              </div>
            </div>
          </Transition>
          <div class="wi__heroActs">
            <button type="button" class="wi__heroBtn" :class="{ on: hero.mark === 'list' }" @click="mark(hero, hero.mark === 'list' ? null : 'list')">
              <v-icon :icon="hero.mark === 'list' ? 'mdi-bookmark-check' : 'mdi-bookmark-plus-outline'" size="19" />{{ hero.mark === "list" ? L("Listende", "On your list") : L("Listeme ekle", "Add to my list") }}
            </button>
            <button type="button" class="wi__heroBtn wi__heroBtn--ghost" @click="openTitle(hero)">
              <v-icon icon="mdi-information-outline" size="19" />{{ L("Ayrıntı", "Details") }}
            </button>
          </div>
        </div>
        <div class="wi__nav">
          <button type="button" class="wi__arrow" :aria-label="L('Önceki', 'Previous')" @click="go(slide - 1)"><v-icon icon="mdi-chevron-left" size="22" /></button>
          <div class="wi__dots" role="tablist" :class="{ paused }">
            <button v-for="(t, i) in home!.trending" :key="t.key" type="button" role="tab" :aria-selected="i === slide" :aria-label="title(t)" :class="{ on: i === slide }" @click="slide = i">
              <i v-if="autoplay && i === slide" :key="`${t.key}-${slide}`" :style="{ animationDuration: `${SLIDE_MS}ms` }" @animationend="go(slide + 1)" />
            </button>
          </div>
          <button type="button" class="wi__arrow" :aria-label="L('Sonraki', 'Next')" @click="go(slide + 1)"><v-icon icon="mdi-chevron-right" size="22" /></button>
        </div>
      </section>

      <WatchFreshRail v-if="home?.fresh.length" :items="home.fresh" :providers="providerById" :en="en" :mine="taste.providers.length > 0" :title="title" :meta="meta" @open="openTitle" />

      <section class="wi__survey k-dark" :aria-label="L('Anket', 'Survey')">
        <span class="wi__beam" aria-hidden="true" />
        <div class="wi__q">
          <h2>{{ L("Ne izleyelim?", "What are we watching?") }}</h2>
          <div class="wi__seg" role="radiogroup">
            <button v-for="k in KINDS" :key="k.v" type="button" role="radio" :aria-checked="taste.kind === k.v" :class="{ on: taste.kind === k.v }" @click="taste.kind = k.v">
              <v-icon :icon="k.i" size="18" />{{ k.t }}
            </button>
          </div>
        </div>

        <div class="wi__q">
          <h2>{{ L("Bu akşam nasıl bir şey?", "What's the mood tonight?") }} <small>{{ L("en fazla 3", "up to 3") }}</small></h2>
          <div class="wi__moods">
            <button
              v-for="m in WATCH_MOODS"
              :key="m.key"
              type="button"
              class="wi__mood"
              :class="{ on: taste.moods.includes(m.key) }"
              :aria-pressed="taste.moods.includes(m.key)"
              :style="me?.moodArt[m.key] ? { '--art': `url(${TMDB_IMG}w780${me.moodArt[m.key]})` } : {}"
              @click="toggleMood(m.key)"
            >
              <v-icon :icon="m.icon" size="24" /><span>{{ en ? m.nameEn : m.name }}</span>
              <v-icon v-if="taste.moods.includes(m.key)" class="wi__moodOk" icon="mdi-check-circle" size="20" />
            </button>
          </div>
        </div>

        <div class="wi__row">
          <div class="wi__q">
            <h2>{{ L("Ne kadar vaktin var?", "How much time do you have?") }}</h2>
            <div class="wi__seg wi__seg--sm" role="radiogroup">
              <button v-for="t in TIMES" :key="t.v" type="button" role="radio" :aria-checked="taste.time === t.v" :class="{ on: taste.time === t.v }" @click="taste.time = t.v"><v-icon :icon="t.i" size="16" />{{ t.t }}</button>
            </div>
          </div>
          <div class="wi__q">
            <h2>{{ L("Dönem", "Era") }}</h2>
            <div class="wi__seg wi__seg--sm" role="radiogroup">
              <button v-for="t in ERAS" :key="t.v" type="button" role="radio" :aria-checked="taste.era === t.v" :class="{ on: taste.era === t.v }" @click="taste.era = t.v"><v-icon :icon="t.i" size="16" />{{ t.t }}</button>
            </div>
          </div>
        </div>

        <div class="wi__toggles">
          <label><v-switch v-model="taste.games" color="amber" hide-details density="compact" inset /><span><b>{{ L("Oyunlarımdan zevkimi çıkar", "Learn from my games") }}</b><small>{{ L("Oynadığın türler önerilere katılır", "Genres you play shape the picks") }}</small></span></label>
          <label><v-switch v-model="taste.local" color="amber" hide-details density="compact" inset /><span><b>{{ L("Yerli yapım", "Turkish productions") }}</b><small>{{ L("Yalnızca Türk film ve dizileri", "Only Turkish films and series") }}</small></span></label>
          <label><v-switch v-model="taste.gems" color="amber" hide-details density="compact" inset /><span><b>{{ L("Az bilinen cevherler", "Hidden gems") }}</b><small>{{ L("Herkesin izlediklerini geri plana at", "Skip what everyone has seen") }}</small></span></label>
        </div>

        <div v-if="me?.providers.length" class="wi__q">
          <h2>{{ L("Hangi platformların var?", "Which services do you have?") }} <small>{{ L("seçmezsen hepsi", "none = all") }}</small></h2>
          <div class="wi__provs">
            <button v-for="p in me.providers" :key="p.id" type="button" class="wi__prov" :class="{ on: taste.providers.includes(p.id) }" :aria-pressed="taste.providers.includes(p.id)" :title="p.name" @click="toggleProvider(p.id)">
              <img :src="`${TMDB_IMG}w92${p.logo}`" :alt="p.name" loading="lazy" />
            </button>
          </div>
        </div>

        <div class="wi__goRow">
          <p v-if="quota" class="wi__quota" :class="{ out: outOfRounds }">
            <v-icon :icon="outOfRounds ? 'mdi-lock-clock' : 'mdi-ticket-confirmation-outline'" size="18" />
            <span>{{ quotaText }}</span>
          </p>
          <button type="button" class="wi__go" :disabled="busy || outOfRounds" @click="run(false)">
            <v-progress-circular v-if="busy" indeterminate size="18" width="2" />
            <v-icon v-else icon="mdi-popcorn" size="20" />
            {{ L("Bana öner", "Suggest something") }}
          </button>
        </div>
      </section>

      <p v-if="err" class="wi__err" role="alert">{{ err }}</p>

      <section v-if="result?.items.length" ref="resultsEl" class="wi__res" :aria-label="L('Öneriler', 'Suggestions')">
        <div class="wi__resHead">
          <div>
            <h2>{{ L("Sana özel seçtiklerimiz", "Picked for you") }}</h2>
            <p v-if="result.profile.length" class="wi__profile">
              <span v-for="p in result.profile.slice(0, 4)" :key="p.genre" :title="p.game || ''">
                <v-icon :icon="FROM_ICON[p.from]" size="14" />{{ genre(p.genre) }}
              </span>
              <em v-if="result.games">{{ L(`${result.games} oyunun hesaba katıldı`, `${result.games} of your games counted`) }}</em>
            </p>
          </div>
          <button type="button" class="wi__more" :disabled="busy || outOfRounds" @click="run(true)">
            <v-icon icon="mdi-refresh" size="18" />{{ L("Başka öner", "Show others") }}
            <small v-if="quota && quota.rounds > 0" class="wi__moreLeft">{{ quota.rounds }}</small>
          </button>
        </div>

        <div class="wi__grid">
          <article v-for="c in result.items" :key="c.key" class="wi__card" :class="{ 'is-marked': c.mark && c.mark !== 'list' }">
            <div class="wi__posterWrap">
              <button type="button" class="wi__poster" :aria-label="title(c)" @click="openTitle(c)">
                <img v-if="c.poster" :src="posterUrl(c.poster)!" :alt="title(c)" loading="lazy" />
                <span class="wi__match">%{{ c.match }}</span>
                <span v-if="c.mark" class="wi__badge">{{ MARK_LABEL[c.mark] }}</span>
              </button>
                <div class="wi__acts wi__acts--float">
                  <button type="button" :class="{ on: c.mark === 'list' }" :title="L('Listeme ekle', 'Add to my list')" :aria-label="L('Listeme ekle', 'Add to my list')" @click="mark(c, c.mark === 'list' ? null : 'list')"><v-icon :icon="c.mark === 'list' ? 'mdi-bookmark' : 'mdi-bookmark-outline'" size="18" /></button>
                  <button type="button" :class="{ on: c.mark === 'like' }" :title="L('İzledim, beğendim', 'Seen it, loved it')" :aria-label="L('İzledim, beğendim', 'Seen it, loved it')" @click="mark(c, c.mark === 'like' ? null : 'like')"><v-icon icon="mdi-thumb-up-outline" size="18" /></button>
                  <button type="button" :class="{ on: c.mark === 'dislike' }" :title="L('İzledim, beğenmedim', 'Seen it, not for me')" :aria-label="L('İzledim, beğenmedim', 'Seen it, not for me')" @click="mark(c, c.mark === 'dislike' ? null : 'dislike')"><v-icon icon="mdi-thumb-down-outline" size="18" /></button>
                  <button type="button" :class="{ on: c.mark === 'skip' }" :title="L('İlgilenmiyorum', 'Not interested')" :aria-label="L('İlgilenmiyorum', 'Not interested')" @click="mark(c, c.mark === 'skip' ? null : 'skip')"><v-icon icon="mdi-close" size="18" /></button>
                </div>
            </div>
            <div class="wi__body">
              <h3 :title="c.orig">{{ title(c) }}</h3>
              <p class="wi__meta">{{ meta(c) }}<template v-if="c.rating"> · <v-icon icon="mdi-star" size="13" /> {{ c.rating.toFixed(1) }}</template></p>
              <ul class="wi__why">
                <li v-for="(r, i) in c.reasons" :key="i"><v-icon :icon="reason(r).icon" size="14" />{{ reason(r).text }}</li>
              </ul>
              <div v-if="c.providers.length" class="wi__on">
                <img v-for="id in c.providers.filter((p) => providerById.has(p)).slice(0, 4)" :key="id" :src="`${TMDB_IMG}w45${providerById.get(id)!.logo}`" :alt="providerById.get(id)!.name" :title="providerById.get(id)!.name" loading="lazy" />
              </div>
            </div>
          </article>
        </div>
      </section>

      <section v-if="me?.list.length" class="wi__list" :aria-label="L('İzleme listem', 'My watchlist')">
        <h2><v-icon icon="mdi-bookmark-multiple-outline" size="20" /> {{ L("İzleme listem", "My watchlist") }} <span>{{ me.list.length }}</span></h2>
        <div class="wi__strip">
          <div v-for="c in me.list" :key="c.key" class="wi__listItem">
            <button type="button" class="wi__mini" :title="title(c)" @click="openTitle(c)">
              <img v-if="c.poster" :src="posterUrl(c.poster, 'w185')!" :alt="title(c)" loading="lazy" />
              <b>{{ title(c) }}</b>
              <small>{{ meta(c) }}</small>
            </button>
            <button type="button" class="wi__unlist" :title="L('Listemden çıkar', 'Remove from my list')" :aria-label="L('Listemden çıkar', 'Remove from my list')" @click="mark(c, null)">
              <v-icon icon="mdi-close" size="16" />
            </button>
          </div>
        </div>
      </section>
    </template>


  </div>
</template>

<style scoped>
.wi { container-type: inline-size; width: 100%; max-width: max(1144px * var(--wide-k, 1), var(--wide-min, 0px)); margin-inline: auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.4rem; }
.wi__err { margin: 0; padding: 0.8rem 1rem; border-radius: 0.9rem; background: rgb(251 191 36 / 0.1); border: 1px solid rgb(251 191 36 / 0.3); }
.wi__skel { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.4rem; }
/* Parlayan dolgu: çizgi, hap, afiş, kutucuk */
.sk__line, .sk__pill, .sk__poster, .sk__moods i, .sk__dots i {
  display: block; border-radius: 0.5rem; height: 0.75rem;
  background: linear-gradient(90deg, rgb(148 163 184 / 0.1), rgb(148 163 184 / 0.22), rgb(148 163 184 / 0.1)); background-size: 200% 100%; animation: wi-sh 1.4s linear infinite;
}
.sk { border-radius: 1.6rem; border: 1px solid rgb(148 163 184 / 0.12); background: rgb(148 163 184 / 0.05); }
.sk--hero { position: relative; min-height: clamp(20rem, 38vw, 27rem); display: flex; align-items: flex-end; background: radial-gradient(70% 90% at 85% 20%, rgb(148 163 184 / 0.1), transparent 70%), rgb(148 163 184 / 0.05); }
.sk__heroBody { display: grid; gap: 0.65rem; width: 100%; padding: clamp(1.2rem, 3.5vw, 2.6rem); }
.sk__row { display: flex; flex-wrap: wrap; gap: 0.55rem; margin-top: 0.3rem; }
.sk__pill { height: 2.6rem; border-radius: 999px; }
.sk__dots { position: absolute; right: 1.4rem; bottom: 1.5rem; display: flex; gap: 0.4rem; }
.sk__dots i { width: 9px; height: 9px; border-radius: 999px; }
.sk__dots i:first-child { width: 26px; }
.sk__posters { display: flex; gap: 0.8rem; overflow: hidden; }
.sk__posters > span { flex: none; width: 112px; display: grid; gap: 0.35rem; }
.sk__poster { width: 112px; height: 168px; border-radius: 0.8rem; }
.sk--survey { display: grid; gap: 0.7rem; padding: clamp(1.1rem, 3vw, 2.2rem); }
.sk__moods { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.7rem; }
.sk__moods i { height: 6.2rem; border-radius: 1.1rem; }
@keyframes wi-sh { to { background-position: -200% 0; } }

/* Vitrin: haftanın trendleri */
.wi__hero { position: relative; isolation: isolate; overflow: hidden; min-height: clamp(20rem, 38vw, 27rem); display: flex; align-items: flex-end; border-radius: 1.6rem; background: #0b0710; color: #fff; }
.wi__heroArt { position: absolute; inset: 0; z-index: -1; background: center 25% / cover no-repeat; }
.wi__heroArt::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, rgb(8 5 12 / 0.95) 0%, rgb(8 5 12 / 0.75) 38%, rgb(8 5 12 / 0.1) 75%), linear-gradient(0deg, rgb(8 5 12 / 0.85), transparent 55%); }
.wi__heroBody { padding: clamp(1.2rem, 3.5vw, 2.6rem); max-width: 40rem; display: grid; gap: 0.55rem; }
.wi__eyebrow { margin: 0; display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.8rem; font-weight: 800; color: #fbbf24; letter-spacing: 0.02em; }
.wi__heroBody h2 { margin: 0; font-size: clamp(1.6rem, 3.6vw, 2.6rem); font-weight: 900; line-height: 1.1; text-wrap: balance; }
.wi__heroBody .wi__meta { opacity: 0.85; font-size: 0.88rem; }
.wi__heroOv { margin: 0.35rem 0 0.5rem; line-height: 1.55; font-size: 0.95rem; color: #e5e0ea; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
.wi__heroActs { display: flex; flex-wrap: wrap; gap: 0.55rem; margin-top: 0.3rem; }
.wi__heroBtn { display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.7rem 1.2rem; border-radius: 999px; font-weight: 800; font-size: 0.9rem; background: #fbbf24; color: #1c1300; transition: transform 0.15s; }
.wi__heroBtn:hover { transform: translateY(-2px); }
.wi__heroBtn.on { background: #fde68a; }
.wi__heroBtn--ghost { background: rgb(255 255 255 / 0.14); color: #fff; backdrop-filter: blur(6px); }
.wi__nav { position: absolute; right: 1.2rem; bottom: 1.1rem; display: flex; align-items: center; gap: 0.6rem; }
.wi__dots { display: flex; gap: 0.4rem; }
.wi__dots button { position: relative; overflow: hidden; width: 9px; height: 9px; border-radius: 999px; background: rgb(255 255 255 / 0.35); transition: width 0.25s, background 0.25s; }
.wi__dots button.on { width: 34px; background: rgb(251 191 36 / 0.35); }
.wi__dots button.on:not(:has(i)) { background: #fbbf24; }
/* Geri sayım: aktif nokta soldan dolar */
.wi__dots button i { position: absolute; inset: 0; border-radius: inherit; background: #fbbf24; transform-origin: left; animation: wi-fill linear forwards; }
.wi__dots.paused button i { animation-play-state: paused; }
@keyframes wi-fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.wi__heroPoster { position: absolute; right: clamp(1.2rem, 4vw, 3.5rem); top: 50%; translate: 0 -55%; width: clamp(9rem, 15vw, 12.5rem); aspect-ratio: 2 / 3; object-fit: cover; border-radius: 1rem; cursor: pointer; box-shadow: 0 24px 50px -18px #000, 0 0 0 1px rgb(255 255 255 / 0.12); rotate: 3deg; transition: rotate 0.3s; }
.wi__heroPoster:hover { rotate: 0deg; }
.wi__arrow { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: rgb(255 255 255 / 0.12); color: #fff; backdrop-filter: blur(6px); transition: background 0.2s; }
.wi__arrow:hover { background: rgb(255 255 255 / 0.25); }
.wi-fade-enter-active, .wi-fade-leave-active { transition: opacity 0.7s ease; }
.wi-fade-enter-from, .wi-fade-leave-to { opacity: 0; }
.wi-up-enter-active, .wi-up-leave-active { transition: opacity 0.3s ease, transform 0.3s ease; }
.wi-up-enter-from { opacity: 0; transform: translateY(10px); }
.wi-up-leave-to { opacity: 0; transform: translateY(-6px); }
.wi__list h2 small { font-size: 0.75rem; font-weight: 600; opacity: 0.6; }

/* Anket: sinema salonu */
.wi__survey {
  position: relative; isolation: isolate; overflow: hidden; display: grid; gap: 1.3rem;
  padding: clamp(1.1rem, 3vw, 2.2rem); border-radius: 1.6rem; border: 1px solid rgb(248 113 113 / 0.25);
  background: radial-gradient(70% 110% at 100% 0%, rgb(127 29 29 / 0.55), transparent 65%), color-mix(in srgb, #12090d var(--dk), #fff);
  color: #f8ecec;
}
.wi__beam { position: absolute; z-index: -1; top: -20%; right: 8%; width: 30%; height: 90%; background: linear-gradient(to bottom, rgb(254 243 199 / 0.22), transparent 85%); clip-path: polygon(46% 0, 54% 0, 100% 100%, 0 100%); transform: rotate(-12deg); }
.wi__q { display: grid; gap: 0.6rem; min-width: 0; }
.wi__q h2 { margin: 0; font-size: 1rem; font-weight: 800; color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.wi__q h2 small { font-weight: 600; font-size: 0.75rem; opacity: 0.6; margin-left: 0.3rem; }
.wi__row { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 1.2rem; }
.wi__seg { display: inline-flex; flex-wrap: wrap; gap: 0.4rem; }
.wi__seg button { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.55rem 1rem; border-radius: 999px; font-weight: 700; font-size: 0.88rem; color: inherit; border: 1px solid rgb(255 255 255 / 0.14); background: rgb(255 255 255 / 0.05); transition: background 0.15s, border-color 0.15s; }
.wi__seg--sm button { padding: 0.45rem 0.85rem; font-size: 0.82rem; }
.wi__seg button.on { background: #fbbf24; border-color: #fbbf24; color: #1c1300; }
.wi__moods { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.7rem; }
/* Ruh hali kartı: türüne uyan bir yapımın görseli üstünde */
.wi__mood {
  position: relative; isolation: isolate; overflow: hidden; display: flex; align-items: flex-end; gap: 0.55rem; min-height: 9.5rem; padding: 1rem 1.15rem; font-size: 1.05rem;
  border-radius: 1.1rem; text-align: left; font-weight: 800; font-size: 1.02rem; line-height: 1.2; color: #fff;
  border: 0; outline: 1px solid rgb(255 255 255 / 0.1); outline-offset: -1px; background: var(--art, linear-gradient(135deg, #3a1d24, #1a1020)) center 30% / cover no-repeat;
  transition: transform 0.2s, border-color 0.2s, box-shadow 0.2s;
}
.wi__mood::before { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(0deg, rgb(10 6 12 / 0.92) 10%, rgb(10 6 12 / 0.45) 60%, rgb(10 6 12 / 0.25)); transition: background 0.2s; }
.wi__mood:hover { transform: translateY(-3px); }
.wi__mood:hover::before { background: linear-gradient(0deg, rgb(10 6 12 / 0.88) 10%, rgb(10 6 12 / 0.2) 70%, transparent); }
.wi__mood > .v-icon:first-child { color: #fbbf24; flex: none; }
.wi__mood span { min-width: 0; text-shadow: 0 1px 6px rgb(0 0 0 / 0.6); }
.wi__mood.on { outline: 2px solid #fbbf24; outline-offset: -2px; box-shadow: 0 0 0 3px rgb(251 191 36 / 0.25), 0 14px 30px -16px rgb(251 191 36 / 0.7); }
.wi__moodOk { position: absolute !important; top: 0.6rem; right: 0.6rem; color: #fbbf24; }
.wi__toggles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; }
.wi__toggles label { display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.7rem; border-radius: 1rem; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.08); cursor: pointer; }
.wi__toggles label > span { display: grid; line-height: 1.25; }
.wi__toggles b { font-size: 0.85rem; }
.wi__toggles small { font-size: 0.72rem; opacity: 0.65; }
.wi__toggles :deep(.v-switch) { flex: none; }
.wi__provs { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.wi__prov { width: 46px; height: 46px; border-radius: 12px; overflow: hidden; border: 2px solid transparent; opacity: 0.55; filter: grayscale(0.6); transition: opacity 0.15s, filter 0.15s, border-color 0.15s, transform 0.15s; }
.wi__prov img { width: 100%; height: 100%; object-fit: cover; display: block; }
.wi__prov:hover { opacity: 0.9; transform: translateY(-2px); }
.wi__prov.on { opacity: 1; filter: none; border-color: #fbbf24; }
.wi__goRow { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.wi__quota { display: flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 0.84rem; opacity: 0.8; }
.wi__quota .v-icon { color: #fbbf24; flex: none; }
.wi__quota.out .v-icon { color: #f87171; }
.wi__moreLeft { display: inline-grid; place-items: center; min-width: 1.3rem; height: 1.3rem; padding: 0 0.3rem; border-radius: 999px; font-size: 0.7rem; font-weight: 800; background: #fbbf24; color: #1c1300; }
.wi__go { margin-left: auto; display: inline-flex; align-items: center; gap: 0.55rem; padding: 0.85rem 1.6rem; border-radius: 999px; font-weight: 800; font-size: 1rem; background: #fbbf24; color: #1c1300; box-shadow: 0 10px 26px -12px rgb(251 191 36 / 0.8); transition: transform 0.15s; }
.wi__go:hover:not(:disabled) { transform: translateY(-2px); }
.wi__go:disabled { opacity: 0.7; }

/* Sonuçlar */
.wi__res { display: grid; gap: 1rem; scroll-margin-top: 5rem; }
.wi__resHead { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.wi__resHead h2 { margin: 0; font-size: 1.25rem; font-weight: 800; }
.wi__profile { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin: 0.45rem 0 0; font-size: 0.8rem; }
.wi__profile span { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.2rem 0.6rem; border-radius: 999px; background: rgb(251 191 36 / 0.12); border: 1px solid rgb(251 191 36 / 0.3); font-weight: 700; }
.wi__profile em { font-style: normal; opacity: 0.6; margin-left: 0.3rem; }
.wi__more { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.55rem 1rem; border-radius: 999px; font-weight: 700; font-size: 0.88rem; border: 1px solid rgb(148 163 184 / 0.3); color: inherit; white-space: nowrap; }
.wi__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(15.5rem, 1fr)); gap: 1rem; }
.wi__card { display: grid; grid-template-rows: auto 1fr; border-radius: 1.1rem; overflow: hidden; background: var(--panel-card, rgb(255 255 255 / 0.03)); border: 1px solid rgb(148 163 184 / 0.16); transition: opacity 0.2s; }
.wi__card.is-marked { opacity: 0.55; }
.wi__poster { position: relative; display: block; aspect-ratio: 2 / 3; background: #111827; overflow: hidden; }
.wi__poster img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.3s; }
.wi__poster:hover img { transform: scale(1.04); }
.wi__match { position: absolute; top: 0.6rem; left: 0.6rem; padding: 0.2rem 0.55rem; border-radius: 999px; font-weight: 800; font-size: 0.8rem; background: rgb(0 0 0 / 0.72); color: #fbbf24; backdrop-filter: blur(4px); }
.wi__badge { position: absolute; bottom: 0.6rem; left: 0.6rem; right: 0.6rem; padding: 0.3rem 0.5rem; border-radius: 0.6rem; text-align: center; font-weight: 800; font-size: 0.78rem; background: rgb(0 0 0 / 0.78); color: #fff; }
.wi__body { display: grid; align-content: start; gap: 0.45rem; padding: 0.8rem 0.85rem 0.85rem; }
.wi__body h3 { margin: 0; font-size: 1rem; font-weight: 800; line-height: 1.25; }
.wi__meta { margin: 0; display: flex; align-items: center; flex-wrap: wrap; gap: 0.2rem; font-size: 0.78rem; opacity: 0.7; }
.wi__meta .v-icon { color: #fbbf24; }
.wi__why { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.3rem; font-size: 0.78rem; line-height: 1.35; }
.wi__why li { display: flex; gap: 0.35rem; align-items: flex-start; }
.wi__why .v-icon { flex: none; margin-top: 0.08rem; color: #fbbf24; }
.wi__on { display: flex; align-items: center; gap: 0.3rem; flex-wrap: wrap; }
.wi__on img { width: 26px; height: 26px; border-radius: 7px; }
.wi__on--lg span { font-size: 0.8rem; opacity: 0.7; margin-right: 0.2rem; }
.wi__on--lg img { width: 32px; height: 32px; }
.wi__acts { display: flex; gap: 0.35rem; margin-top: 0.15rem; }
/* Kart işlemleri afişin sağ üstünde, cam bir sütun: masaüstünde üstüne gelince, dokunmatikte hep görünür */
.wi__posterWrap { position: relative; }
.wi__acts--float { position: absolute; top: 0.55rem; right: 0.55rem; flex-direction: column; gap: 0.3rem; margin: 0; padding: 0.3rem; border-radius: 999px; background: rgb(0 0 0 / 0.55); backdrop-filter: blur(8px); opacity: 0; translate: 6px 0; transition: opacity 0.2s, translate 0.2s; }
.wi__card:hover .wi__acts--float, .wi__acts--float:focus-within { opacity: 1; translate: 0 0; }
.wi__acts--float button { flex: none; width: 32px; height: 32px; border: 0; border-radius: 999px; color: #fff; }
.wi__acts--float button:hover { background: rgb(255 255 255 / 0.16); }
.wi__acts--float button.on { background: #fbbf24; color: #1c1300; }
@media (hover: none) { .wi__acts--float { opacity: 1; translate: 0 0; } }
.wi__acts button { flex: 1; display: grid; place-items: center; height: 34px; border-radius: 10px; border: 1px solid rgb(148 163 184 / 0.22); color: inherit; transition: background 0.15s, border-color 0.15s; }
.wi__acts button:hover { background: rgb(148 163 184 / 0.12); }
.wi__acts button.on { background: rgb(251 191 36 / 0.18); border-color: #fbbf24; color: #fbbf24; }

/* İzleme listesi */
.wi__list h2 { display: flex; align-items: center; gap: 0.4rem; margin: 0 0 0.7rem; font-size: 1.05rem; font-weight: 800; }
.wi__list h2 span { padding: 0 0.5rem; border-radius: 999px; font-size: 0.75rem; background: #fbbf24; color: #1c1300; }
.wi__strip { display: flex; gap: 0.8rem; overflow-x: auto; padding-bottom: 0.4rem; scrollbar-width: thin; }
.wi__listItem { position: relative; flex: none; }
.wi__unlist { position: absolute; top: 6px; right: 6px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 999px; color: #fff; background: rgb(0 0 0 / 0.65); backdrop-filter: blur(6px); opacity: 0; transition: opacity 0.15s, background 0.15s; }
.wi__listItem:hover .wi__unlist, .wi__unlist:focus-visible { opacity: 1; }
.wi__unlist:hover { background: #dc2626; }
@media (hover: none) { .wi__unlist { opacity: 1; } }
.wi__mini { flex: none; width: 112px; display: grid; gap: 0.2rem; text-align: left; color: inherit; }
.wi__mini img { width: 112px; aspect-ratio: 2 / 3; object-fit: cover; border-radius: 0.8rem; }
.wi__mini b { font-size: 0.8rem; line-height: 1.2; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.wi__mini small { font-size: 0.7rem; opacity: 0.6; }

/* Ayrıntı penceresi */


@media (max-width: 760px) {
  .sk--hero { min-height: 24rem; }
  .sk__dots { top: 1rem; bottom: auto; right: 1rem; }
  .sk__moods { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wi__mood { min-height: 7.5rem; font-size: 0.92rem; padding: 0.75rem 0.85rem; }
  .wi__hero { min-height: 24rem; }
  .wi__heroArt::after { background: linear-gradient(0deg, rgb(8 5 12 / 0.97) 30%, rgb(8 5 12 / 0.35) 80%); }
  .wi__heroOv { -webkit-line-clamp: 2; font-size: 0.88rem; }
  .wi__nav { top: 0.9rem; bottom: auto; right: 0.9rem; }
  .wi__heroPoster { display: none; }
  .wi__arrow { display: none; }
  .wi__row, .wi__toggles { grid-template-columns: minmax(0, 1fr); }
  .wi__moods { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wi__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.7rem; }
  .wi__body { padding: 0.65rem; }
  .wi__body h3 { font-size: 0.9rem; }
  .wi__why li:nth-child(n + 2) { display: none; }
  .wi__go { width: 100%; justify-content: center; }
}
@media (prefers-reduced-motion: reduce) {
  .sk__line, .sk__pill, .sk__poster, .sk__moods i, .sk__dots i { animation: none; }
  .wi-fade-enter-active, .wi-fade-leave-active, .wi-up-enter-active, .wi-up-leave-active { transition: none; }
}
</style>
