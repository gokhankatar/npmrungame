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
  WATCH_GENRES,
  MAX_FAV_GENRES,
  MAX_SEEDS,
  SCENE_MAX,
  SCENE_MIN,
  moodsForKind,
  type WatchGenre,
  type WatchSearchHit,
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
    if (me.value.taste) Object.assign(taste, { ...DEFAULT_TASTE, ...me.value.taste, favGenres: [...(me.value.taste.favGenres || [])], seeds: [...(me.value.taste.seeds || [])] });
    seedHits.value = me.value.seedHits || [];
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
  { v: "any", t: L("Fark etmez", "Either"), i: "mdi-shuffle-variant", d: L("Film de olur dizi de", "Films and series") },
  { v: "film", t: L("Film", "Film"), i: "mdi-movie-open-outline", d: L("Tek oturuşta bir hikâye", "One sitting, one story") },
  { v: "series", t: L("Dizi", "Series"), i: "mdi-television-classic", d: L("Bölüm bölüm bağımlılık", "Episode after episode") },
] as const);
const TIMES = computed(() => [
  { v: "any", t: L("Fark etmez", "Any"), i: "mdi-shuffle-variant", d: L("Ne gelirse", "Whatever comes") },
  { v: "short", t: L("Kısa", "Short"), i: "mdi-clock-fast", d: L("Kısa film, yarım saatlik bölüm", "Short film, half-hour episodes") },
  { v: "evening", t: L("Akşamlık", "An evening"), i: "mdi-weather-night", d: L("Bir akşamı dolduracak kadar", "Enough to fill an evening") },
  { v: "long", t: L("Uzun soluklu", "Long haul"), i: "mdi-infinity", d: L("Haftalarca sürecek bir yolculuk", "A journey for weeks") },
] as const);
/** Son dokunuş anahtarları */
const TOGGLES = computed(() => [
  { k: "games" as const, i: "mdi-gamepad-variant-outline", t: L("Oyunlarımdan zevkimi çıkar", "Learn from my games"), d: L("Oynadığın türler önerilere katılır", "Genres you play shape the picks") },
  { k: "local" as const, i: "mdi-flag-variant-outline", t: L("Yerli yapım", "Turkish productions"), d: L("Yalnızca Türk film ve dizileri", "Only Turkish films and series") },
  { k: "gems" as const, i: "mdi-diamond-stone", t: L("Az bilinen cevherler", "Hidden gems"), d: L("Herkesin izlediklerini geri plana at", "Skip what everyone has seen") },
]);
const ERAS = computed(() => [
  { v: "any", t: L("Fark etmez", "Any"), i: "mdi-shuffle-variant", d: L("Her dönemden", "Any decade") },
  { v: "new", t: L("Son 5 yıl", "Last 5 years"), i: "mdi-sparkles", d: L("Yeni ve taze", "Fresh and new") },
  { v: "classic", t: L("Klasikler", "Classics"), i: "mdi-movie-roll", d: L("Zamana meydan okuyanlar", "Stood the test of time") },
] as const);
/** Genel ruh hali kartları + seçilen türe (film / dizi) özel kategori kartları */
const generalMoods = WATCH_MOODS.filter((m) => !m.kinds);
const kindMoods = computed(() => moodsForKind(taste.kind).filter((m) => m.kinds));
watch(
  () => taste.kind,
  (k) => {
    const ok = new Set(moodsForKind(k).map((m) => m.key));
    for (let i = taste.moods.length - 1; i >= 0; i--) if (!ok.has(taste.moods[i]!)) taste.moods.splice(i, 1);
  }
);

/** Anket adım adım: tür → ruh hali → vakit ve dönem → son dokunuşlar */
const step = ref(0);
const STEPS = computed(() => [
  { k: "kind", t: L("Ne izleyelim?", "What to watch") },
  { k: "fav", t: L("Sevdiklerin", "Favourites") },
  { k: "mood", t: L("Ruh hali", "Mood") },
  { k: "time", t: L("Vakit ve dönem", "Time & era") },
  { k: "more", t: L("Son dokunuş", "Final touch") },
]);
function pickKind(k: typeof taste.kind) {
  taste.kind = k;
  // Tür seçimi tek tık: kısa bir an sonra ruh haline geç
  setTimeout(() => {
    if (step.value === 0) step.value = 1;
  }, 220);
}

/* ---- Sevdiklerin: favori türler + sevdiği yapımlar (benzerleri ve tozlu raflardakiler aranır) ---- */
const seedHits = ref<WatchSearchHit[]>([]);
const seedQ = ref("");
const seedFound = ref<WatchSearchHit[]>([]);
const seedBusy = ref(false);
/** Son aramanın sözcüğü: sonuç yoksa "bulamadık" notu bunun için gösterilir */
const seedAsked = ref("");
let seedTimer: ReturnType<typeof setTimeout> | null = null;
watch(seedQ, (q) => {
  if (seedTimer) clearTimeout(seedTimer);
  const s = q.trim();
  if (s.length < 2) {
    seedFound.value = [];
    seedAsked.value = "";
    return;
  }
  seedTimer = setTimeout(async () => {
    seedBusy.value = true;
    try {
      const kind = taste.kind === "any" ? "" : taste.kind;
      seedFound.value = await api<WatchSearchHit[]>(`/api/watch-fit/search?q=${encodeURIComponent(s)}&kind=${kind}`);
      seedAsked.value = s;
    } catch {
      seedFound.value = [];
    } finally {
      seedBusy.value = false;
    }
  }, 250);
});
function addSeed(h: WatchSearchHit) {
  if (taste.seeds.includes(h.key) || taste.seeds.length >= MAX_SEEDS) return;
  taste.seeds.push(h.key);
  seedHits.value = [...seedHits.value.filter((x) => x.key !== h.key), h];
  seedQ.value = "";
  seedFound.value = [];
}
function removeSeed(key: string) {
  const i = taste.seeds.indexOf(key);
  if (i >= 0) taste.seeds.splice(i, 1);
  seedHits.value = seedHits.value.filter((x) => x.key !== key);
}
const seedCards = computed(() => taste.seeds.map((k) => seedHits.value.find((h) => h.key === k)).filter((h): h is WatchSearchHit => !!h));
function toggleFavGenre(g: WatchGenre) {
  const i = taste.favGenres.indexOf(g);
  if (i >= 0) taste.favGenres.splice(i, 1);
  else if (taste.favGenres.length < MAX_FAV_GENRES) taste.favGenres.push(g);
}

/** Sonuç satırları: ana öneriler + tozlu raflardan */
const resultRows = computed(() => {
  const r = result.value;
  if (!r) return [];
  const rows: { k: "main" | "gems"; items: WatchCard[] }[] = [{ k: "main", items: r.items }];
  if (r.gems?.length) rows.push({ k: "gems", items: r.gems });
  return rows;
});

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
    result.value = await api<WatchResult>("/api/watch-fit/suggest", { taste: { ...taste, moods: [...taste.moods], providers: [...taste.providers], favGenres: [...taste.favGenres], seeds: [...taste.seeds] }, more });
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
  return [...(result.value?.items || []), ...(result.value?.gems || []), ...(home.value?.trending || []), ...(home.value?.fresh || []), ...(scene.items || [])].filter((x) => x.key === key);
}

/* ---- Hayalindeki hikâye: yazılan sahneye özeti en çok benzeyen yapımlar (sunucuda yerel model) ---- */
const scene = reactive({ text: "", kind: "any" as "any" | "film" | "series", busy: false, err: "", items: null as WatchCard[] | null, asked: "" });
const sceneEl = ref<HTMLElement | null>(null);
const SCENE_EXAMPLES = computed(() => [
  L("Zengin bir adam fakir bir kıza aşık olur ama aileleri karşı çıkar", "A rich man falls for a poor girl but their families object"),
  L("Uzayda tek başına kalan bir astronot hayatta kalmaya çalışır", "An astronaut stranded alone in space fights to survive"),
  L("Küçük bir sahil kasabasında herkesin bir sırrı var ve bir cinayet işlenir", "In a small seaside town everyone has a secret, then a murder happens"),
  L("Sıradan bir öğretmen yasa dışı bir işe girer ve yavaş yavaş değişir", "An ordinary teacher gets into crime and slowly changes"),
]);
const sceneReady = computed(() => scene.text.trim().length >= SCENE_MIN && !scene.busy);
/* Yükleyici: aşamalar zamanla ilerler; yanıt erken gelse de (önbellek) yolculuk kısa sürede tamamlanır */
const SCENE_STAGES = computed(() => [
  { at: 0, t: L("Anlattığın hikâyeyi çözümlüyoruz", "Understanding your story"), i: "mdi-text-recognition" },
  { at: 1.4, t: L("10.000+ film ve dizinin hikâyesini anlamına göre tarıyoruz", "Scanning 10,000+ plots by meaning"), i: "mdi-radar" },
  { at: 3.2, t: L("En yakın 60 adayın özetini tek tek okuyoruz", "Reading the closest 60 plots one by one"), i: "mdi-book-open-page-variant-outline" },
  { at: 7.5, t: L("Gerçekten uyanları puanlıyor, nedenini yazıyoruz", "Scoring the true matches and explaining why"), i: "mdi-check-decagram" },
]);
const SCENE_MIN_MS = 4600;
const sceneT = ref(0);
let sceneTimer: ReturnType<typeof setInterval> | null = null;
const sceneStage = computed(() => SCENE_STAGES.value.reduce((n, s, i) => (sceneT.value >= s.at ? i : n), 0));
const sceneProgress = computed(() => Math.min(96, 100 * (1 - Math.exp(-sceneT.value / 10))));
const scenePosters = computed(() => {
  const all = [...(home.value?.trending || []), ...(home.value?.fresh || [])].filter((x) => x.poster);
  const uniq = [...new Map(all.map((x) => [x.key, x])).values()].slice(0, 14);
  return uniq.length >= 6 ? [...uniq, ...uniq] : [];
});
onBeforeUnmount(() => sceneTimer && clearInterval(sceneTimer));
async function findScene() {
  if (!sceneReady.value) return;
  scene.busy = true;
  scene.err = "";
  scene.items = null;
  sceneT.value = 0;
  const started = Date.now();
  sceneTimer = setInterval(() => (sceneT.value = (Date.now() - started) / 1000), 100);
  try {
    const [r] = await Promise.all([
      api<{ items: WatchCard[]; ai: boolean }>("/api/watch-fit/scene", { text: scene.text.trim(), kind: scene.kind }),
      new Promise((ok) => setTimeout(ok, SCENE_MIN_MS)),
    ]);
    scene.items = r.items;
    scene.asked = scene.text.trim();
    await nextTick();
    sceneEl.value?.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e: any) {
    const code = e?.statusMessage || e?.data?.statusMessage;
    scene.err =
      code === "index_building"
        ? L("Hikâye dizinimiz hâlâ hazırlanıyor, biraz sonra tekrar dene.", "Our story index is still being built, try again a bit later.")
        : e?.statusCode === 429
          ? L("Biraz yavaşla: birkaç dakika sonra yeniden dene.", "Slow down a little: try again in a few minutes.")
          : L("Şu an arayamadık, tekrar dene.", "Could not search right now, try again.");
  } finally {
    if (sceneTimer) clearInterval(sceneTimer);
    sceneTimer = null;
    scene.busy = false;
  }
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
    case "scene":
      return { icon: "mdi-text-search", text: r.text };
    case "crowd":
      return { icon: "mdi-account-group-outline", text: L(`${r.title} sevenler bunu da sevdi`, `Fans of ${r.title} loved this too`) };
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
        <div class="wi__heroNav">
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

      <section id="sahne" class="sc" :aria-label="L('Hayalindeki hikâye', 'The story you have in mind')">
        <div class="sc__head">
          <span class="sc__tag"><v-icon icon="mdi-creation" size="14" />{{ L("Yeni algoritmamız", "Our new algorithm") }}</span>
          <h2>{{ L("Hayalindeki hikâyeyi anlat, filmini bulalım", "Describe the story you have in mind, we'll find it") }}</h2>
          <p>{{ L("Bir iki cümle yeter. Binlerce yapımın hikâyesini anlamına göre tarıyoruz; aynı kelimeleri kullanman gerekmez.", "A sentence or two is enough. We scan thousands of plots by meaning; you don't need the exact words.") }}</p>
        </div>
        <div class="sc__box">
          <textarea
            v-model="scene.text"
            :maxlength="SCENE_MAX"
            rows="3"
            :placeholder="L('Ör. Bir adam bir kadına aşık olur ama kadın fakirdir…', 'E.g. A man falls in love with a woman but she is poor…')"
            @keydown.enter.exact.prevent="findScene"
          />
          <div class="sc__bar">
            <div class="sc__kinds" role="radiogroup">
              <button v-for="k in KINDS" :key="k.v" type="button" role="radio" :aria-checked="scene.kind === k.v" :class="{ on: scene.kind === k.v }" @click="scene.kind = k.v">
                <v-icon :icon="k.i" size="15" />{{ k.t }}
              </button>
            </div>
            <span class="sc__count">{{ scene.text.length }}/{{ SCENE_MAX }}</span>
            <button type="button" class="sc__go" :disabled="!sceneReady" @click="findScene">
              <v-progress-circular v-if="scene.busy" indeterminate size="18" width="2" />
              <v-icon v-else icon="mdi-movie-search-outline" size="20" />{{ L("Hikâyeyi bul", "Find it") }}
            </button>
          </div>
        </div>
        <div class="sc__ex">
          <button v-for="x in SCENE_EXAMPLES" :key="x" type="button" @click="scene.text = x">{{ x }}</button>
        </div>
        <p v-if="scene.err" class="sc__err">{{ scene.err }}</p>
        <Transition name="wi-fade">
          <div v-if="scene.busy" class="sc__load" role="status" aria-live="polite">
            <div v-if="scenePosters.length" class="sc__strip" aria-hidden="true">
              <div class="sc__stripIn">
                <img v-for="(p, i) in scenePosters" :key="i" :src="posterUrl(p.poster, 'w154')!" alt="" />
              </div>
              <span class="sc__beam" />
            </div>
            <div class="sc__loadBody">
              <ol class="sc__stages">
                <li v-for="(s, i) in SCENE_STAGES" :key="i" :class="{ on: i === sceneStage, done: i < sceneStage }">
                  <span class="sc__stIco">
                    <v-icon v-if="i < sceneStage" icon="mdi-check" size="15" />
                    <v-progress-circular v-else-if="i === sceneStage" indeterminate size="16" width="2" />
                    <v-icon v-else :icon="s.i" size="15" />
                  </span>
                  {{ s.t }}
                </li>
              </ol>
              <div class="sc__prog"><i :style="{ width: sceneProgress + '%' }" /></div>
            </div>
          </div>
        </Transition>

        <div v-if="scene.items" ref="sceneEl" class="sc__res">
          <p class="sc__asked"><v-icon icon="mdi-format-quote-open" size="18" />{{ scene.asked }}</p>
          <p v-if="!scene.items.length" class="sc__err">{{ L("Buna benzeyen bir hikâye bulamadık, biraz daha anlatır mısın?", "No similar story found, could you tell a bit more?") }}</p>
          <div class="sc__grid">
            <article v-for="c in scene.items" :key="c.key" class="sc__card" :class="{ 'is-marked': c.mark && c.mark !== 'list' }">
              <button type="button" class="sc__poster" :aria-label="title(c)" @click="openTitle(c)">
                <picture v-if="c.poster || c.backdrop">
                  <source v-if="c.backdrop" media="(max-width: 760px)" :srcset="`${TMDB_IMG}w780${c.backdrop}`" />
                  <img :src="c.poster ? posterUrl(c.poster, 'w185')! : `${TMDB_IMG}w780${c.backdrop}`" :alt="title(c)" loading="lazy" />
                </picture>
                <span class="wi__match">%{{ c.match }}</span>
              </button>
              <div class="sc__body">
                <h3 :title="c.orig"><button type="button" @click="openTitle(c)">{{ title(c) }}</button></h3>
                <p class="wi__meta">{{ meta(c) }}<template v-if="c.rating"> · <v-icon icon="mdi-star" size="13" /> {{ c.rating.toFixed(1) }}</template></p>
                <p v-if="c.reasons[0]?.k === 'scene'" class="sc__why"><v-icon icon="mdi-check-decagram" size="15" />{{ (c.reasons[0] as { text: string }).text }}</p>
                <p class="sc__ov">{{ overview(c) }}</p>
                <div class="sc__acts">
                  <button type="button" :class="{ on: c.mark === 'list' }" @click="mark(c, c.mark === 'list' ? null : 'list')"><v-icon :icon="c.mark === 'list' ? 'mdi-bookmark' : 'mdi-bookmark-outline'" size="16" />{{ c.mark === "list" ? L("Listende", "On your list") : L("Listeme ekle", "Add to list") }}</button>
                  <button type="button" :class="{ on: c.mark === 'like' }" :title="L('İzledim, beğendim', 'Seen it, loved it')" :aria-label="L('İzledim, beğendim', 'Seen it, loved it')" @click="mark(c, c.mark === 'like' ? null : 'like')"><v-icon icon="mdi-thumb-up-outline" size="16" /></button>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section class="wi__survey k-dark" :aria-label="L('Anket', 'Survey')">
        <span class="wi__beam" aria-hidden="true" />
        <ol class="wi__steps" :aria-label="L('Adımlar', 'Steps')">
          <li v-for="(st, i) in STEPS" :key="st.k" :class="{ on: step === i, done: step > i }">
            <button type="button" :aria-current="step === i ? 'step' : undefined" @click="step = i">
              <span class="wi__stepNo"><v-icon v-if="step > i" icon="mdi-check" size="14" /><template v-else>{{ i + 1 }}</template></span>
              <span class="wi__stepT">{{ st.t }}</span>
            </button>
          </li>
        </ol>

        <Transition name="wi-step" mode="out-in">
          <div :key="step" class="wi__step">
            <template v-if="step === 0">
            <div class="wi__q">
              <h2>{{ L("Ne izleyelim?", "What are we watching?") }}</h2>
              <div class="wi__kinds" role="radiogroup">
                <button
                  v-for="k in KINDS"
                  :key="k.v"
                  type="button"
                  role="radio"
                  class="wi__mood wi__kind"
                  :aria-checked="taste.kind === k.v"
                  :class="{ on: taste.kind === k.v }"
                  :style="me?.kindArt?.[k.v] ? { '--art': `url(${TMDB_IMG}w780${me.kindArt[k.v]})` } : {}"
                  @click="pickKind(k.v)"
                >
                  <v-icon :icon="k.i" size="26" />
                  <span>{{ k.t }}<small>{{ k.d }}</small></span>
                  <v-icon v-if="taste.kind === k.v" class="wi__moodOk" icon="mdi-check-circle" size="20" />
                </button>
              </div>
            </div>
            </template>
            <template v-else-if="step === 1">
              <div class="wi__q">
                <h2>{{ L("Sevdiğin türler", "Genres you love") }} <small>{{ L("en fazla 3, isteğe bağlı", "up to 3, optional") }}</small></h2>
                <div class="wi__seg wi__seg--sm">
                  <button v-for="g in WATCH_GENRES" :key="g" type="button" :aria-pressed="taste.favGenres.includes(g)" :class="{ on: taste.favGenres.includes(g) }" @click="toggleFavGenre(g)">{{ genre(g) }}</button>
                </div>
              </div>
              <div class="wi__q">
                <h2>{{ L("Bayıldığın birkaç yapım", "A few titles you loved") }} <small>{{ L(`en fazla ${MAX_SEEDS}`, `up to ${MAX_SEEDS}`) }}</small></h2>
                <p class="wi__hint">{{ L("Benzerlerini bulalım: hem yeni çıkan ana akım yapımlar hem de tozlu raflarda kalmış cevherler.", "We'll find similar ones: new mainstream hits and forgotten gems.") }}</p>
                <div v-if="seedCards.length" class="wi__seeds">
                  <span v-for="h in seedCards" :key="h.key" class="wi__seed">
                    <img v-if="h.poster" :src="h.poster" alt="" loading="lazy" />
                    <span>{{ h.title }}<small v-if="h.year"> · {{ h.year }}</small></span>
                    <button type="button" :aria-label="L('Kaldır', 'Remove')" @click="removeSeed(h.key)"><v-icon icon="mdi-close" size="16" /></button>
                  </span>
                </div>
                <div v-if="taste.seeds.length < MAX_SEEDS" class="wi__seedSearch">
                  <v-icon icon="mdi-magnify" size="20" />
                  <input v-model="seedQ" type="search" :placeholder="taste.kind === 'series' ? L('Dizi ara: ör. Breaking Bad', 'Search a series, e.g. Breaking Bad') : taste.kind === 'film' ? L('Film ara: ör. Inception', 'Search a film, e.g. Inception') : L('Film ya da dizi ara', 'Search a film or series')" autocomplete="off" />
                  <v-progress-circular v-if="seedBusy" indeterminate size="16" width="2" />
                  <ul v-if="seedFound.length" class="wi__seedList" role="listbox">
                    <li v-for="h in seedFound" :key="h.key">
                      <button type="button" :disabled="taste.seeds.includes(h.key)" @click="addSeed(h)">
                        <img v-if="h.poster" :src="h.poster" alt="" loading="lazy" />
                        <span>{{ h.title }}<small>{{ h.kind === "series" ? L("Dizi", "Series") : L("Film", "Film") }}<template v-if="h.year"> · {{ h.year }}</template></small></span>
                        <v-icon v-if="taste.seeds.includes(h.key)" icon="mdi-check" size="16" />
                      </button>
                    </li>
                  </ul>
                  <p v-else-if="seedAsked && !seedBusy && seedAsked === seedQ.trim()" class="wi__seedList wi__seedNone">
                    {{ L("Kataloğumuzda bulamadık. Adın farklı yazımını ya da Türkçe adını dene.", "Not in our catalog. Try another spelling or the original title.") }}
                  </p>
                </div>
              </div>
            </template>
            <template v-else-if="step === 2">
            <div class="wi__q">
              <h2>{{ L("Bu akşam nasıl bir şey?", "What's the mood tonight?") }} <small>{{ L("en fazla 3", "up to 3") }}</small></h2>
              <div class="wi__moods">
                <button
                  v-for="m in generalMoods"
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
              <template v-if="kindMoods.length">
                <h3 class="wi__sub">
                  <v-icon :icon="taste.kind === 'series' ? 'mdi-television-classic' : 'mdi-filmstrip'" size="16" />
                  {{ taste.kind === "series" ? L("Diziye özel", "Series picks") : L("Filme özel", "Film picks") }}
                </h3>
                <div class="wi__moods">
                  <button
                    v-for="m in kindMoods"
                    :key="m.key"
                    type="button"
                    class="wi__mood wi__mood--kind"
                    :class="{ on: taste.moods.includes(m.key) }"
                    :aria-pressed="taste.moods.includes(m.key)"
                    :style="me?.moodArt[m.key] ? { '--art': `url(${TMDB_IMG}w780${me.moodArt[m.key]})` } : {}"
                    @click="toggleMood(m.key)"
                  >
                    <v-icon :icon="m.icon" size="24" /><span>{{ en ? m.nameEn : m.name }}</span>
                    <v-icon v-if="taste.moods.includes(m.key)" class="wi__moodOk" icon="mdi-check-circle" size="20" />
                  </button>
                </div>
              </template>
            </div>
            </template>
            <template v-else-if="step === 3">
            <div class="wi__q">
              <h2>{{ L("Ne kadar vaktin var?", "How much time do you have?") }}</h2>
              <div class="wi__times" role="radiogroup">
                <button
                  v-for="t in TIMES"
                  :key="t.v"
                  type="button"
                  role="radio"
                  class="wi__mood wi__pick"
                  :aria-checked="taste.time === t.v"
                  :class="{ on: taste.time === t.v }"
                  :style="me?.kindArt?.[`t_${t.v}`] ? { '--art': `url(${TMDB_IMG}w780${me.kindArt[`t_${t.v}`]})` } : {}"
                  @click="taste.time = t.v"
                >
                  <v-icon :icon="t.i" size="22" />
                  <span>{{ t.t }}<small>{{ t.d }}</small></span>
                  <v-icon v-if="taste.time === t.v" class="wi__moodOk" icon="mdi-check-circle" size="20" />
                </button>
              </div>
            </div>
            <div class="wi__q">
              <h2>{{ L("Dönem", "Era") }}</h2>
              <div class="wi__kinds" role="radiogroup">
                <button
                  v-for="t in ERAS"
                  :key="t.v"
                  type="button"
                  role="radio"
                  class="wi__mood wi__pick"
                  :aria-checked="taste.era === t.v"
                  :class="{ on: taste.era === t.v }"
                  :style="me?.kindArt?.[`e_${t.v}`] ? { '--art': `url(${TMDB_IMG}w780${me.kindArt[`e_${t.v}`]})` } : {}"
                  @click="taste.era = t.v"
                >
                  <v-icon :icon="t.i" size="22" />
                  <span>{{ t.t }}<small>{{ t.d }}</small></span>
                  <v-icon v-if="taste.era === t.v" class="wi__moodOk" icon="mdi-check-circle" size="20" />
                </button>
              </div>
            </div>
            </template>
            <template v-else>
            <div class="wi__toggles">
              <button
                v-for="o in TOGGLES"
                :key="o.k"
                type="button"
                role="switch"
                class="wi__tg"
                :class="[`wi__tg--${o.k}`, { on: taste[o.k] }]"
                :aria-checked="!!taste[o.k]"
                @click="taste[o.k] = !taste[o.k]"
              >
                <span class="wi__tgIco"><v-icon :icon="o.i" size="22" /></span>
                <span class="wi__tgTxt"><b>{{ o.t }}</b><small>{{ o.d }}</small></span>
                <span class="wi__tgSw" aria-hidden="true"><i /></span>
              </button>
            </div>

            <div v-if="me?.providers.length" class="wi__q">
              <h2>{{ L("Hangi platformların var?", "Which services do you have?") }} <small>{{ L("seçmezsen hepsi", "none = all") }}</small></h2>
              <div class="wi__provs">
                <button v-for="p in me.providers" :key="p.id" type="button" class="wi__prov" :class="{ on: taste.providers.includes(p.id) }" :aria-pressed="taste.providers.includes(p.id)" :title="p.name" @click="toggleProvider(p.id)">
                  <img :src="`${TMDB_IMG}w92${p.logo}`" alt="" loading="lazy" />
                  <span>{{ p.name }}</span>
                  <v-icon v-if="taste.providers.includes(p.id)" class="wi__provOk" icon="mdi-check-circle" size="18" />
                </button>
              </div>
            </div>
            </template>
          </div>
        </Transition>

        <div class="wi__goRow">
          <p v-if="quota" class="wi__quota" :class="{ out: outOfRounds }">
            <v-icon :icon="outOfRounds ? 'mdi-lock-clock' : 'mdi-ticket-confirmation-outline'" size="18" />
            <span>{{ quotaText }}</span>
          </p>
          <div class="wi__nav">
            <button v-if="step > 0" type="button" class="wi__back" @click="step--">
              <v-icon icon="mdi-arrow-left" size="18" />{{ L("Geri", "Back") }}
            </button>
            <button v-if="step < STEPS.length - 1" type="button" class="wi__next" @click="step++">
              {{ L("Devam", "Next") }}<v-icon icon="mdi-arrow-right" size="18" />
            </button>
            <button type="button" class="wi__go" :class="{ 'wi__go--ghost': step < STEPS.length - 1 }" :disabled="busy || outOfRounds" @click="run(false)">
              <v-progress-circular v-if="busy" indeterminate size="18" width="2" />
              <v-icon v-else icon="mdi-popcorn" size="20" />
              {{ step < STEPS.length - 1 ? L("Hemen öner", "Suggest now") : L("Bana öner", "Suggest something") }}
            </button>
          </div>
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

        <template v-for="row in resultRows" :key="row.k">
        <div v-if="row.k === 'gems'" class="wi__gemsHead">
          <div>
            <h3>{{ L("Tozlu raflardan", "From the dusty shelves") }}</h3>
            <p>{{ L("Pek bilinmiyor ama izleyenler bayılmış: senin zevkine de uyuyor", "Little known, much loved, and right up your alley") }}</p>
          </div>
        </div>
        <div class="wi__grid">
          <article v-for="c in row.items" :key="c.key" class="wi__card" :class="{ 'is-marked': c.mark && c.mark !== 'list' }">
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
        </template>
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
.wi { container-type: inline-size; width: 100%; max-width: max(1144px * var(--wide-k, 1), var(--wide-min, 0px)); margin-inline: auto; padding-top: clamp(0.75rem, 2vw, 1.4rem); display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.4rem; }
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
.wi__heroNav { position: absolute; right: 1.2rem; bottom: 1.1rem; display: flex; align-items: center; gap: 0.6rem; }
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

/* Aydınlık mod: anket kartı açık, sıcak tonda (görselli kartlar koyu kalır) */
:global(.panel-shell[data-theme="light"] .wi__survey) { color: #2a1418; border-color: rgb(225 29 72 / 0.18); background: radial-gradient(70% 110% at 100% 0%, rgb(251 113 133 / 0.18), transparent 65%), radial-gradient(60% 80% at 0% 100%, rgb(251 191 36 / 0.12), transparent 70%), #fffaf7; box-shadow: 0 18px 40px -28px rgb(127 29 29 / 0.35); }
:global(.panel-shell[data-theme="light"] .wi__beam) { background: linear-gradient(to bottom, rgb(251 191 36 / 0.22), transparent 85%); }
:global(.panel-shell[data-theme="light"] .wi__q h2) { color: #1f0f13; }
:global(.panel-shell[data-theme="light"] .wi__seg button), :global(.panel-shell[data-theme="light"] .wi__back), :global(.panel-shell[data-theme="light"] .wi__seedSearch) { border-color: rgb(42 20 24 / 0.16); background: #fff; }
:global(.panel-shell[data-theme="light"] .wi__seg button.on) { background: #fbbf24; border-color: #f59e0b; }
:global(.panel-shell[data-theme="light"] .wi__steps button) { border-bottom-color: rgb(42 20 24 / 0.12); }
:global(.panel-shell[data-theme="light"] .wi__steps li.on button) { border-color: #f59e0b; }
:global(.panel-shell[data-theme="light"] .wi__stepNo) { background: rgb(42 20 24 / 0.08); }
:global(.panel-shell[data-theme="light"] .wi__sub) { color: #b45309; }
:global(.panel-shell[data-theme="light"] .wi__go.wi__go--ghost) { color: #b45309; border-color: rgb(217 119 6 / 0.5); background: #fff; }
:global(.panel-shell[data-theme="light"] .wi__seed) { background: rgb(251 191 36 / 0.16); border-color: rgb(217 119 6 / 0.45); }
:global(.panel-shell[data-theme="light"] .wi__seed button:hover) { background: rgb(42 20 24 / 0.08); }
:global(.panel-shell[data-theme="light"] .wi__seedList) { background: #fff; border-color: rgb(42 20 24 / 0.12); box-shadow: 0 18px 40px -16px rgb(42 20 24 / 0.35); color: #1f0f13; }
:global(.panel-shell[data-theme="light"] .wi__seedList button:hover:not(:disabled)) { background: rgb(251 191 36 / 0.16); }
:global(.panel-shell[data-theme="light"] .wi__mood) { outline-color: rgb(42 20 24 / 0.1); }

/* Anket: sinema salonu */
.wi__survey {
  position: relative; isolation: isolate; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.3rem;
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
.wi__kinds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.8rem; }
.wi__mood.wi__kind { min-height: 12rem; font-size: 1.25rem; }
.wi__kind span, .wi__pick span { display: grid; gap: 0.15rem; }
.wi__kind small, .wi__pick small { font-size: 0.8rem; font-weight: 600; opacity: 0.8; }
.wi__times { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.7rem; }
.wi__mood.wi__pick { min-height: 8.5rem; }
.wi__sub { display: flex; align-items: center; gap: 0.4rem; margin: 0.4rem 0 0; font-size: 0.85rem; font-weight: 800; color: #fbbf24; }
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
.wi__toggles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.7rem; }
/* Son dokunuş: her anahtar kendi renginde parlayan bir kart */
.wi__tg { --c: 251 191 36; position: relative; overflow: hidden; display: flex; align-items: center; gap: 0.75rem; padding: 0.85rem 0.95rem; border-radius: 1.1rem; text-align: left; color: inherit; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.1); transition: border-color 0.2s, background 0.2s, box-shadow 0.2s, transform 0.15s; }
.wi__tg--local { --c: 248 113 113; }
.wi__tg--gems { --c: 103 232 249; }
.wi__tg:hover { transform: translateY(-2px); border-color: rgb(var(--c) / 0.45); }
.wi__tg.on { background: linear-gradient(135deg, rgb(var(--c) / 0.2), rgb(var(--c) / 0.04) 70%); border-color: rgb(var(--c) / 0.7); box-shadow: 0 10px 26px -16px rgb(var(--c) / 0.9); }
.wi__tgIco { flex: none; display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: 0.8rem; background: rgb(var(--c) / 0.12); color: rgb(var(--c)); transition: background 0.2s, color 0.2s; }
.wi__tg.on .wi__tgIco { background: rgb(var(--c)); color: #1c1300; }
.wi__tgTxt { flex: 1; min-width: 0; display: grid; gap: 0.1rem; line-height: 1.25; }
.wi__tgTxt b { font-size: 0.9rem; font-weight: 800; }
.wi__tgTxt small { font-size: 0.74rem; opacity: 0.65; }
.wi__tgSw { flex: none; position: relative; width: 2.5rem; height: 1.45rem; border-radius: 999px; background: rgb(148 163 184 / 0.35); transition: background 0.2s; }
.wi__tgSw i { position: absolute; top: 0.18rem; left: 0.18rem; width: 1.09rem; height: 1.09rem; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgb(0 0 0 / 0.3); transition: transform 0.22s cubic-bezier(0.3, 1.4, 0.5, 1); }
.wi__tg.on .wi__tgSw { background: rgb(var(--c)); }
.wi__tg.on .wi__tgSw i { transform: translateX(1.05rem); }
.wi__provs { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: 0.5rem; }
.wi__prov { position: relative; display: flex; align-items: center; gap: 0.6rem; min-width: 0; padding: 0.4rem 0.6rem 0.4rem 0.4rem; border-radius: 0.9rem; color: inherit; text-align: left; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.1); transition: border-color 0.15s, background 0.15s, transform 0.15s; }
.wi__prov img { flex: none; width: 36px; height: 36px; border-radius: 0.6rem; object-fit: cover; filter: grayscale(0.5); opacity: 0.75; transition: filter 0.15s, opacity 0.15s; }
.wi__prov span { flex: 1; min-width: 0; font-size: 0.8rem; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0.8; }
.wi__prov:hover { transform: translateY(-2px); border-color: rgb(251 191 36 / 0.45); }
.wi__prov.on { background: rgb(251 191 36 / 0.14); border-color: #fbbf24; }
.wi__prov.on img { filter: none; opacity: 1; }
.wi__prov.on span { opacity: 1; }
.wi__provOk { flex: none; color: #fbbf24; }
:global(.panel-shell[data-theme="light"] .wi__tg), :global(.panel-shell[data-theme="light"] .wi__prov) { background: #fff; border-color: rgb(42 20 24 / 0.12); }
:global(.panel-shell[data-theme="light"] .wi__tg.on) { background: linear-gradient(135deg, rgb(var(--c) / 0.22), #fff 75%); border-color: rgb(var(--c)); }
:global(.panel-shell[data-theme="light"] .wi__prov.on) { background: rgb(251 191 36 / 0.16); border-color: #f59e0b; }
:global(.panel-shell[data-theme="light"] .wi__provOk) { color: #d97706; }
.wi__hint { margin: -0.2rem 0 0; font-size: 0.82rem; opacity: 0.7; }
.wi__seeds { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.wi__seed { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.25rem 0.35rem 0.25rem 0.25rem; border-radius: 0.8rem; border: 1px solid rgb(251 191 36 / 0.45); background: rgb(251 191 36 / 0.1); font-weight: 750; font-size: 0.85rem; }
.wi__seed img { width: 28px; height: 42px; object-fit: cover; border-radius: 0.4rem; }
.wi__seed small { font-weight: 600; opacity: 0.65; }
.wi__seed button { display: grid; place-items: center; width: 1.6rem; height: 1.6rem; border-radius: 50%; color: inherit; opacity: 0.7; }
.wi__seed button:hover { opacity: 1; background: rgb(255 255 255 / 0.1); }
.wi__seedSearch { position: relative; display: flex; align-items: center; gap: 0.5rem; max-width: 32rem; padding: 0.6rem 0.9rem; border-radius: 999px; border: 1px solid rgb(255 255 255 / 0.16); background: rgb(255 255 255 / 0.05); }
.wi__seedSearch:focus-within { border-color: #fbbf24; }
.wi__seedSearch input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: inherit; font: inherit; font-size: 0.92rem; }
.wi__seedList { position: absolute; z-index: 20; top: calc(100% + 0.4rem); left: 0; right: 0; margin: 0; padding: 0.35rem; list-style: none; border-radius: 1rem; background: #17101a; border: 1px solid rgb(255 255 255 / 0.12); box-shadow: 0 18px 40px -12px rgb(0 0 0 / 0.7); max-height: 22rem; overflow: auto; }
.wi__seedList button { display: flex; align-items: center; gap: 0.65rem; width: 100%; padding: 0.4rem 0.5rem; border-radius: 0.7rem; color: inherit; text-align: left; }
.wi__seedList button:hover:not(:disabled) { background: rgb(251 191 36 / 0.12); }
.wi__seedList button:disabled { opacity: 0.55; }
.wi__seedNone { padding: 0.7rem 0.9rem; font-size: 0.84rem; font-weight: 600; opacity: 0.9; }
.wi__seedList img { width: 30px; height: 45px; object-fit: cover; border-radius: 0.35rem; flex: none; }
.wi__seedList span { display: grid; min-width: 0; font-weight: 750; font-size: 0.88rem; }
.wi__seedList small { font-weight: 600; opacity: 0.6; font-size: 0.75rem; }
.wi__gemsHead { display: flex; align-items: center; gap: 0.7rem; margin-top: 1.6rem; }
.wi__gemsHead h3 { margin: 0; width: fit-content; font-size: 1.2rem; font-weight: 900; background: linear-gradient(90deg, #a5f3fc 0%, #67e8f9 35%, #a78bfa 70%, #f0abfc 100%); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
.wi__gemsHead p { margin: 0.15rem 0 0; font-size: 0.82rem; opacity: 0.7; }
.wi__steps { display: flex; gap: 0.4rem; margin: 0; padding: 0; list-style: none; counter-reset: s; }
.wi__steps li { flex: 1; min-width: 0; }
.wi__steps button { min-width: 0; display: flex; align-items: center; gap: 0.5rem; width: 100%; padding: 0.5rem 0.6rem 0.65rem; color: inherit; border-bottom: 3px solid rgb(255 255 255 / 0.12); opacity: 0.6; transition: opacity 0.2s, border-color 0.2s; text-align: left; }
.wi__steps li.on button { opacity: 1; border-color: #fbbf24; }
.wi__steps li.done button { opacity: 0.9; border-color: rgb(251 191 36 / 0.5); }
.wi__stepNo { display: inline-grid; place-items: center; flex: none; width: 1.6rem; height: 1.6rem; border-radius: 50%; font-size: 0.78rem; font-weight: 800; background: rgb(255 255 255 / 0.1); }
.wi__steps li.on .wi__stepNo, .wi__steps li.done .wi__stepNo { background: #fbbf24; color: #1c1300; }
.wi__stepT { font-size: 0.82rem; font-weight: 750; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wi__step { display: grid; gap: 1.2rem; min-height: 14rem; align-content: start; }
.wi-step-enter-active, .wi-step-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.wi-step-enter-from { opacity: 0; transform: translateX(14px); }
.wi-step-leave-to { opacity: 0; transform: translateX(-14px); }
.wi__nav { margin-left: auto; display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.wi__back, .wi__next { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.75rem 1.2rem; border-radius: 999px; font-weight: 800; font-size: 0.95rem; color: inherit; border: 1px solid rgb(255 255 255 / 0.16); background: rgb(255 255 255 / 0.05); transition: background 0.15s, transform 0.15s; }
.wi__next { background: #fbbf24; color: #1c1300; border-color: transparent; }
.wi__back:hover, .wi__next:hover { transform: translateY(-2px); }
.wi__go.wi__go--ghost { background: transparent; color: #fbbf24; box-shadow: none; border: 1px solid rgb(251 191 36 / 0.45); padding: 0.75rem 1.2rem; font-size: 0.9rem; }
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

/* Hayalindeki hikâye */
.sc { position: relative; isolation: isolate; overflow: hidden; display: grid; gap: 1rem; padding: clamp(1.1rem, 3vw, 2rem); border-radius: 1.6rem; scroll-margin-top: 5rem;
  background: radial-gradient(60% 120% at 0% 0%, rgb(168 85 247 / 0.28), transparent 60%), radial-gradient(50% 100% at 100% 100%, rgb(236 72 153 / 0.22), transparent 65%), #0e0a18; color: #f3eefc; border: 1px solid rgb(192 132 252 / 0.3); }
.sc__head { display: grid; gap: 0.35rem; max-width: 46rem; }
.sc__tag { display: inline-flex; align-items: center; gap: 0.3rem; width: fit-content; padding: 0.2rem 0.65rem; border-radius: 999px; font-size: 0.74rem; font-weight: 800; color: #f5d0fe; background: rgb(192 132 252 / 0.18); border: 1px solid rgb(192 132 252 / 0.4); }
.sc__head h2 { margin: 0; font-size: clamp(1.25rem, 2.6vw, 1.7rem); font-weight: 900; line-height: 1.2; width: fit-content; background: linear-gradient(90deg, #f0abfc, #c4b5fd 45%, #93c5fd); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
.sc__head p { margin: 0; font-size: 0.9rem; opacity: 0.75; line-height: 1.5; }
.sc__box { display: grid; gap: 0.6rem; padding: 0.8rem; border-radius: 1.1rem; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.12); transition: border-color 0.2s, box-shadow 0.2s; }
.sc__box:focus-within { border-color: rgb(192 132 252 / 0.7); box-shadow: 0 0 0 4px rgb(192 132 252 / 0.15); }
.sc__box textarea { width: 100%; resize: vertical; min-height: 4.5rem; background: none; border: 0; outline: 0; color: inherit; font: inherit; font-size: 1rem; line-height: 1.5; }
.sc__box textarea::placeholder { color: rgb(243 238 252 / 0.45); }
.sc__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; }
.sc__kinds { display: inline-flex; flex-wrap: wrap; gap: 0.3rem; }
.sc__kinds button { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.35rem 0.75rem; border-radius: 999px; font-size: 0.8rem; font-weight: 700; color: inherit; border: 1px solid rgb(255 255 255 / 0.14); }
.sc__kinds button.on { background: #c084fc; border-color: #c084fc; color: #1e0b33; }
.sc__count { margin-left: auto; font-size: 0.74rem; opacity: 0.55; }
.sc__go { display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.7rem 1.3rem; border-radius: 999px; font-weight: 800; color: #1e0b33; background: linear-gradient(90deg, #f0abfc, #c084fc); box-shadow: 0 10px 26px -12px rgb(192 132 252 / 0.9); transition: transform 0.15s, opacity 0.15s; }
.sc__go:hover:not(:disabled) { transform: translateY(-2px); }
.sc__go:disabled { opacity: 0.5; cursor: not-allowed; }
.sc__ex { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; font-size: 0.8rem; }
.sc__ex span { opacity: 0.6; font-weight: 700; }
.sc__ex button { padding: 0.3rem 0.7rem; border-radius: 999px; color: inherit; font-size: 0.78rem; background: rgb(255 255 255 / 0.06); border: 1px dashed rgb(255 255 255 / 0.2); text-align: left; transition: background 0.15s, border-color 0.15s; }
.sc__ex button:hover { background: rgb(192 132 252 / 0.15); border-color: rgb(192 132 252 / 0.55); }
.sc__load { position: relative; overflow: hidden; display: grid; gap: 1.1rem; padding: 1rem; border-radius: 1.3rem; background: linear-gradient(140deg, rgb(88 28 135 / 0.35), rgb(15 8 24 / 0.6)); border: 1px solid rgb(192 132 252 / 0.35); box-shadow: 0 0 0 1px rgb(192 132 252 / 0.08), 0 20px 50px -25px rgb(192 132 252 / 0.6); }
.sc__load::before { content: ""; position: absolute; inset: -40%; z-index: -1; background: conic-gradient(from 0deg, transparent, rgb(192 132 252 / 0.18), transparent 30%); animation: sc-spin 5s linear infinite; }
.sc__strip { position: relative; overflow: hidden; border-radius: 0.9rem; mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent); }
.sc__stripIn { display: flex; gap: 0.5rem; width: max-content; animation: sc-strip 28s linear infinite; }
.sc__stripIn img { width: 4.6rem; aspect-ratio: 2 / 3; object-fit: cover; border-radius: 0.55rem; filter: grayscale(0.6) brightness(0.65); }
.sc__beam { position: absolute; top: 0; bottom: 0; width: 22%; background: linear-gradient(90deg, transparent, rgb(216 180 254 / 0.45), transparent); mix-blend-mode: screen; animation: sc-beam 2.2s ease-in-out infinite alternate; }
.sc__beam::after { content: ""; position: absolute; top: 0; bottom: 0; left: 50%; width: 2px; background: #f5d0fe; box-shadow: 0 0 14px 3px #c084fc; }
.sc__loadBody { display: grid; gap: 0.9rem; }
.sc__stages { display: grid; gap: 0.55rem; margin: 0; padding: 0; list-style: none; }
.sc__stages li { display: flex; align-items: center; gap: 0.65rem; font-size: 0.9rem; font-weight: 700; opacity: 0.4; transition: opacity 0.3s; }
.sc__stages li.on { opacity: 1; color: #f5d0fe; }
.sc__stages li.done { opacity: 0.75; }
.sc__stIco { display: inline-grid; place-items: center; flex: none; width: 1.7rem; height: 1.7rem; border-radius: 50%; background: rgb(255 255 255 / 0.08); color: #c084fc; }
.sc__stages li.done .sc__stIco { background: #c084fc; color: #1e0b33; }
.sc__prog { height: 6px; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.sc__prog i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #c084fc, #f0abfc, #818cf8); background-size: 200% 100%; animation: sc-shine 1.6s linear infinite; transition: width 0.3s; }
@keyframes sc-spin { to { transform: rotate(360deg); } }
@keyframes sc-strip { to { transform: translateX(-50%); } }
@keyframes sc-beam { from { left: -10%; } to { left: 88%; } }
@keyframes sc-shine { to { background-position: -200% 0; } }
.sc__err { margin: 0; padding: 0.6rem 0.9rem; border-radius: 0.8rem; font-size: 0.86rem; background: rgb(251 191 36 / 0.12); border: 1px solid rgb(251 191 36 / 0.3); }
.sc__res { display: grid; gap: 0.9rem; scroll-margin-top: 5rem; }
.sc__asked { display: flex; gap: 0.4rem; margin: 0; font-style: italic; opacity: 0.85; }
.sc__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 30rem), 1fr)); gap: 0.8rem; }
.sc__card { display: flex; gap: 0.85rem; padding: 0.7rem; border-radius: 1rem; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.1); transition: border-color 0.2s, opacity 0.2s; min-width: 0; }
.sc__card:hover { border-color: rgb(192 132 252 / 0.5); }
.sc__card.is-marked { opacity: 0.55; }
.sc__poster { position: relative; flex: none; width: 6.2rem; aspect-ratio: 2 / 3; border-radius: 0.7rem; overflow: hidden; background: #1f1630; }
.sc__poster picture, .sc__poster img { width: 100%; height: 100%; object-fit: cover; object-position: center 20%; display: block; }
.sc__poster .wi__match { top: 0.35rem; left: 0.35rem; font-size: 0.72rem; color: #f0abfc; }
.sc__body { display: grid; align-content: start; gap: 0.3rem; min-width: 0; }
.sc__body h3 { margin: 0; font-size: 0.98rem; font-weight: 800; line-height: 1.25; }
.sc__body h3 button { color: inherit; text-align: left; }
.sc__body h3 button:hover { text-decoration: underline; }
.sc__why { display: flex; gap: 0.35rem; margin: 0.1rem 0 0; font-size: 0.8rem; font-weight: 700; line-height: 1.35; color: #f5d0fe; }
.sc__why .v-icon { flex: none; margin-top: 1px; color: #c084fc; }
.sc__ov { margin: 0; font-size: 0.8rem; line-height: 1.45; opacity: 0.78; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; }
.sc__acts { display: flex; gap: 0.35rem; margin-top: 0.2rem; }
.sc__acts button { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.3rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; color: inherit; border: 1px solid rgb(255 255 255 / 0.15); }
.sc__acts button.on { background: #c084fc; border-color: #c084fc; color: #1e0b33; }
:global(.panel-shell[data-theme="light"] .sc) { color: #24113a; background: radial-gradient(60% 120% at 0% 0%, rgb(192 132 252 / 0.22), transparent 60%), radial-gradient(50% 100% at 100% 100%, rgb(244 114 182 / 0.16), transparent 65%), #fbf8ff; border-color: rgb(147 51 234 / 0.2); }
:global(.panel-shell[data-theme="light"] .sc__head h2) { background: linear-gradient(90deg, #a21caf, #7c3aed 50%, #2563eb); -webkit-background-clip: text; background-clip: text; }
:global(.panel-shell[data-theme="light"] .sc__tag) { color: #7e22ce; background: rgb(192 132 252 / 0.15); }
:global(.panel-shell[data-theme="light"] .sc__box), :global(.panel-shell[data-theme="light"] .sc__card) { background: #fff; border-color: rgb(36 17 58 / 0.12); }
:global(.panel-shell[data-theme="light"] .sc__box textarea::placeholder) { color: rgb(36 17 58 / 0.4); }
:global(.panel-shell[data-theme="light"] .sc__kinds button), :global(.panel-shell[data-theme="light"] .sc__acts button) { border-color: rgb(36 17 58 / 0.15); }
:global(.panel-shell[data-theme="light"] .sc__ex button) { background: #fff; border-color: rgb(36 17 58 / 0.2); }
:global(.panel-shell[data-theme="light"] .sc__why), :global(.panel-shell[data-theme="light"] .sc__stages li.on) { color: #7e22ce; }
:global(.panel-shell[data-theme="light"] .sc__load) { background: linear-gradient(140deg, #f5ecff, #fff); border-color: rgb(126 34 206 / 0.25); }
:global(.panel-shell[data-theme="light"] .sc__stIco) { background: rgb(126 34 206 / 0.08); color: #7e22ce; }
:global(.panel-shell[data-theme="light"] .sc__stages li.done .sc__stIco) { background: #7e22ce; color: #fff; }
:global(.panel-shell[data-theme="light"] .sc__prog) { background: rgb(126 34 206 / 0.1); }
:global(.panel-shell[data-theme="light"] .sc__poster .wi__match) { color: #f5d0fe; }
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
  .wi__heroNav { top: 0.9rem; bottom: auto; right: 0.9rem; }
  .wi__heroPoster { display: none; }
  .wi__arrow { display: none; }
  .wi__row, .wi__toggles { grid-template-columns: minmax(0, 1fr); }
  .wi__moods { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wi__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.7rem; }
  .wi__body { padding: 0.65rem; }
  .wi__body h3 { font-size: 0.9rem; }
  .wi__why li:nth-child(n + 2) { display: none; }
  .wi__go { width: 100%; justify-content: center; }
  .wi__nav { width: 100%; }
  .wi__kinds { grid-template-columns: minmax(0, 1fr); }
  .wi__times { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sc__grid { grid-template-columns: minmax(0, 1fr); }
  .sc__card { flex-direction: column; padding: 0; overflow: hidden; gap: 0; }
  .sc__poster { width: 100%; aspect-ratio: 16 / 9; border-radius: 0; }
  .sc__poster .wi__match { top: 0.6rem; left: 0.6rem; font-size: 0.85rem; }
  .sc__body { padding: 0.8rem 0.9rem 0.9rem; }
  .sc__stripIn img { width: 3.6rem; }
  .sc__stages li { font-size: 0.84rem; }
  .sc__count { display: none; }
  .sc__go { width: 100%; justify-content: center; }
  .wi__mood.wi__pick { min-height: 6.5rem; }
  .wi__mood.wi__kind { min-height: 7.5rem; }
  .wi__back, .wi__next { flex: 1; justify-content: center; }
  .wi__stepT { display: none; }
  .wi__steps li.on { flex: 2.5; }
  .wi__steps li.on .wi__stepT { display: block; min-width: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .sk__line, .sk__pill, .sk__poster, .sk__moods i, .sk__dots i { animation: none; }
  .sc__load::before, .sc__stripIn, .sc__beam { animation: none; }
  .wi-fade-enter-active, .wi-fade-leave-active, .wi-up-enter-active, .wi-up-leave-active { transition: none; }
}
</style>
