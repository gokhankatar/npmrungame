<script setup lang="ts">
/** Ne oynasam: aklındaki oyunu ara, profiline göre analiz et. Haklar sunucuda sayılır. */
import PlayFitIntro from "~/components/play-fit/PlayFitIntro.vue";
import PlayFitResult from "~/components/play-fit/PlayFitResult.vue";
import PanelSkeleton from "~/components/panel/PanelSkeleton.vue";
import TasteSurvey from "~/components/play-fit/TasteSurvey.vue";
import PlayedCheck from "~/components/play-fit/PlayedCheck.vue";
import type { GameHit } from "~/composables/games/useGameSearch";
import { addPlayedBefore } from "~/utils/games/playedBefore";
import { FIT_RENEW_DAYS, FIT_TIERS, type FitMe, type FitPickItem, type FitResult } from "~/utils/play-fit/playFit";
import { igdbSize } from "~/utils/social/finishProgress";
import { fitTone } from "~/utils/play-fit/playFitText";
import type { Taste } from "~/utils/play-fit/playFitTaste";
import store from "~/store/store";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (tr: string, e: string) => (en.value ? e : tr);
useSeoMeta({ title: () => L("Ne oynasam | npmrungame", "What to play | npmrungame"), robots: "noindex, nofollow" });

const { $auth, $db } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();
const route = useRoute();
const router = useRouter();

async function api<T>(url: string, body?: Record<string, unknown>): Promise<T> {
  await waitForAuth();
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch(url, {
    method: body ? "POST" : "GET",
    body,
    headers: { Authorization: `Bearer ${token || ""}` },
    retry: 0,
  })) as T;
}

/* ---- haklar ---- */
const me = ref<FitMe | null>(null);
const meFailed = ref(false);
async function loadMe() {
  meFailed.value = false;
  try {
    me.value = await api<FitMe>("/api/play-fit/me");
  } catch {
    meFailed.value = true;
  }
}
const tiers = [...FIT_TIERS].reverse();
/** Kullanılan hakkın geri geleceği gün */
const renewDay = computed(() => (me.value?.renewAt ? new Date(me.value.renewAt).toLocaleDateString(en.value ? "en-US" : "tr-TR", { day: "numeric", month: "long" }) : ""));
const locked = computed(() => !!me.value && me.value.allowance === 0);
const outOf = computed(() => !!me.value && me.value.allowance > 0 && me.value.left === 0);

/* ---- zevk anketi: oynama verisi olmayan oyuncu için ---- */
const _store = store();
const survey = ref<"" | "real" | "demo">("");
/** Platform bağlı ama yeterli oyun çıkmadı */
const noData = ref(false);
const needTaste = computed(() => !!me.value && !me.value.taste && (!me.value.linked || noData.value));
/** Analiz kütüphaneden değil anketten yapılıyor (yükleme yazıları) */
const bySurvey = ref(false);
const MEET_ICONS = ["mdi-sword-cross", "mdi-home-heart", "mdi-ghost", "mdi-flag-checkered", "mdi-hanger", "mdi-rocket-launch"];
function openSurvey(kind: "real" | "demo") {
  if (busy.value) return;
  result.value = null;
  picked.value = null;
  error.value = "";
  survey.value = kind;
}
async function finishSurvey(taste: Taste) {
  const demo = survey.value === "demo";
  mode.value = "suggest";
  error.value = "";
  bySurvey.value = true;
  busy.value = true;
  startClock();
  try {
    const r = await api<{ me?: FitMe; result?: FitResult }>("/api/play-fit/taste", { taste, demo });
    if (r.me) me.value = r.me;
    if (r.result) {
      result.value = r.result;
      await nextTick();
      resultEl.value?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch (e) {
    // Anket açık kalır: cevaplar kaybolmasın
    error.value = errorText(e);
    return;
  } finally {
    clearInterval(ticker);
    busy.value = false;
  }
  survey.value = "";
  noData.value = false;
  if (!demo && me.value!.left > 0) await startCheck();
}

/* ---- arama ---- */
type Hit = GameHit;
const { query, hits, searching, searchFailed, searched } = useGameSearch();

/* ---- iki yol: aklındaki oyunu sor ya da biz önerelim ---- */
type Mode = "ask" | "suggest";
const mode = ref<Mode>(route.query.mod === "oner" ? "suggest" : "ask");
const MODES = computed(() => [
  {
    key: "ask" as Mode,
    icon: "mdi-magnify",
    title: L("Merak ettiğim bir oyun var", "I have a game in mind"),
    text: L("Seç, keyif alır mısın söyleyelim", "Pick it and we'll tell you if you'd enjoy it"),
  },
  {
    key: "suggest" as Mode,
    icon: "mdi-auto-fix",
    title: L("Bana oyun öner", "Suggest me a game"),
    text: L("Profiline en uygun oyunu biz bulalım", "We'll find the best match for your profile"),
  },
]);
function setMode(m: Mode) {
  if (busy.value || m === mode.value) return;
  mode.value = m;
  checking.value = false;
  picked.value = null;
  result.value = null;
  error.value = "";
  missing.value = [];
  query.value = "";
}

const showModes = computed(() => !!me.value && me.value.left > 0 && !survey.value && !needTaste.value);

/* ---- öneriden önce: listelerde görünmeyen, oynanmış oyun var mı? ---- */
const checking = ref(false);
const checkGames = ref<FitPickItem[]>([]);
const checkLoading = ref(false);
const checkSaving = ref(false);
async function startCheck() {
  if (busy.value || checking.value) return;
  error.value = "";
  result.value = null;
  checkGames.value = [];
  checking.value = checkLoading.value = true;
  try {
    checkGames.value = (await api<{ games: FitPickItem[] }>("/api/play-fit/check")).games;
  } catch (e: any) {
    // Yeterli oyun yoksa anket gerekir; başka bir aksaklıkta soru yine sorulur (aramayla eklenebilir)
    if (e?.data?.statusMessage === "not_enough_games") {
      checking.value = false;
      noData.value = true;
    }
  } finally {
    checkLoading.value = false;
  }
}
async function finishCheck(played: number[]) {
  error.value = "";
  if (played.length) {
    checkSaving.value = true;
    try {
      await addPlayedBefore($db, _store.user!.uid, played);
    } catch {
      error.value = L("Cevapların kaydedilemedi, tekrar dene. Jetonun duruyor.", "Couldn't save your answers, try again. Nothing was used.");
      return;
    } finally {
      checkSaving.value = false;
    }
  }
  checking.value = false;
  await analyze();
}

/* ---- analiz ---- */
const picked = ref<Hit | null>(null);
const result = ref<FitResult | null>(null);
const busy = ref(false);
const error = ref("");
const missing = ref<string[]>([]);
const resultEl = ref<HTMLElement | null>(null);

/** Yakın oyunların geniş görselleri; gelmezse kapak kalır */
const alsoArt = ref<Record<number, string>>({});
watch(
  () => result.value?.pick?.also || [],
  (list) => {
    for (const x of list) {
      if (alsoArt.value[x.id]) continue;
      $fetch<{ art: string | null }>("/api/games/media", { query: { id: x.id, v: 2 } })
        .then((m) => m.art && (alsoArt.value = { ...alsoArt.value, [x.id]: igdbSize(m.art, "720p") }))
        .catch(() => {});
    }
  }
);

/** Son analizler: önce 3 tanesi */
const RECENT = 3;
const allRecent = ref(false);
const recent = computed(() => (allRecent.value ? me.value?.list : me.value?.list.slice(0, RECENT)) || []);

const STAGES = computed(() => [
  bySurvey.value ? L("Cevapların okunuyor", "Reading your answers") : L("Kütüphanen okunuyor", "Reading your library"),
  bySurvey.value ? L("Sevdiğin tarzlar ve dünyalar eşleştiriliyor", "Matching the styles and worlds you love") : L("Oynama süreleri ve başarımların inceleniyor", "Looking at your playtime and achievements"),
  picked.value
    ? L("Oyun, sevdiğin oyunlarla karşılaştırılıyor", "Comparing it with games you enjoyed")
    : L("Yüzlerce aday oyun zevkinle karşılaştırılıyor", "Matching hundreds of games to your taste"),
  picked.value ? L("Puan hesaplanıyor", "Working out the score") : L("Sana en uygun oyun seçiliyor", "Choosing your best match"),
]);

/* ---- tahmini bekleme: bu tarayıcıdaki son analizin süresi, yoksa kütüphane boyuna göre tipik süre ---- */
const ETA_KEY = "playfit:eta";
/** Sunucu kütüphaneyi 30 dk saklar; bu sürede ikinci analiz çok daha kısa sürer */
const WARM_MS = 25 * 60_000;
const etaSec = ref(40);
const elapsed = ref(0);
let startedAt = 0;
let ticker: ReturnType<typeof setInterval> | undefined;
onUnmounted(() => clearInterval(ticker));

const isWarm = () => !!me.value?.list.some((g) => Date.now() - g.at < WARM_MS);
function guessEta() {
  if (isWarm()) return 8;
  let last = 0;
  try {
    last = Number(localStorage.getItem(ETA_KEY)) || 0;
  } catch {
    /* depolama kapalı */
  }
  return last ? Math.min(60, Math.max(8, last)) : me.value?.list.length ? 20 : 40;
}
function startClock() {
  clearInterval(ticker);
  // Öneride aday oyunlar da okunur
  etaSec.value = bySurvey.value ? (picked.value ? 5 : 14) : guessEta() + (picked.value ? 0 : 8);
  elapsed.value = 0;
  startedAt = Date.now();
  ticker = setInterval(() => (elapsed.value = (Date.now() - startedAt) / 1000), 250);
}
/** Kalan pay 1 → 0. Tahmin aşılırsa çubuk durmaz ya da sıfırlanmaz, gittikçe yavaşlayarak azalır */
const remain = computed(() => {
  const x = elapsed.value / etaSec.value;
  return x < 0.85 ? 1 - x : 0.15 * Math.exp(-(x - 0.85) / 0.15);
});
const STAGE_ICONS = computed(() => [bySurvey.value ? "mdi-clipboard-text-outline" : "mdi-bookshelf", bySurvey.value ? "mdi-heart" : "mdi-trophy-variant-outline", "mdi-compare", "mdi-star-shooting"]);
const leftText = computed(() => {
  const s = Math.ceil(etaSec.value - elapsed.value);
  if (s > 3) return L(`Yaklaşık ${s} saniye kaldı`, `About ${s} seconds left`);
  return s > -6 ? L("Birkaç saniye daha", "Just a few more seconds") : L("Beklenenden biraz uzun sürdü, hâlâ çalışıyoruz", "Taking a little longer than expected, still working");
});
const stage = computed(() => Math.min(STAGES.value.length - 1, Math.floor((1 - remain.value) * STAGES.value.length)));

const isSaved = (id: number) => !!me.value?.list.some((g) => g.igdbId === id);

function pick(h: Hit) {
  error.value = "";
  missing.value = [];
  query.value = "";
  if (isSaved(h.id)) {
    picked.value = null;
    void openSaved(h.id);
    return;
  }
  result.value = null;
  picked.value = h;
}

function pickAlso(x: FitPickItem) {
  if (!isSaved(x.id) && !me.value?.left) {
    error.value = L("Jetonun kalmadı.", "You have no tokens left.");
    return;
  }
  mode.value = "ask";
  pick({ id: x.id, name: x.name, cover: x.cover || "", year: String(x.year || "") });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

const PLAT: Record<string, string> = { steam: "Steam", psn: "PlayStation", xbox: "Xbox", epic: "Epic Games", nintendo: "Nintendo" };
function errorText(e: any) {
  if (!e?.response) {
    return L(
      "Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene; analiz tamamlanmadan jetonun harcanmaz.",
      "Couldn't reach the server. Check your connection and try again; nothing is used until the analysis finishes."
    );
  }
  const code = String(e?.data?.statusMessage || e?.statusMessage || "");
  const t: Record<string, [string, string]> = {
    no_rights: ["Jetonun kalmadı.", "You have no tokens left."],
    busy: ["Bir analizin zaten sürüyor, birkaç saniye sonra tekrar dene.", "An analysis is already running, try again in a few seconds."],
    not_enough_games: [
      "Seni tanımamız için en az 5 oyunluk oynama geçmişi gerekiyor. Platform hesaplarını bağlayıp tekrar dene; jetonun duruyor.",
      "We need at least 5 played games to know your taste. Link your platforms and try again; your token wasn't used.",
    ],
    nothing_to_suggest: ["Şu an önerecek uygun oyun bulamadık. Jetonun duruyor.", "We couldn't find a good match right now. Your token wasn't used."],
    game_not_found: ["Bu oyunun bilgileri bulunamadı. Jetonun duruyor.", "We couldn't find data for this game. Your token wasn't used."],
    rate_limited: ["Çok hızlı gidiyorsun, bir dakika sonra tekrar dene.", "Too many requests, try again in a minute."],
  };
  const m = t[code] || ["Analiz tamamlanamadı. Jetonun harcanmadıysa tekrar dene.", "The analysis didn't finish. If your token wasn't used, please try again."];
  return m[en.value ? 1 : 0];
}

async function show(r: FitResult) {
  result.value = r;
  if (String(route.query.oyun || "") !== String(r.game.id)) await router.replace({ query: { oyun: r.game.id } });
  await nextTick();
  resultEl.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function analyze(partial = false) {
  if ((!picked.value && mode.value !== "suggest") || busy.value) return;
  const before = new Set(me.value?.list.map((g) => g.igdbId));
  busy.value = true;
  error.value = "";
  missing.value = [];
  const warm = isWarm();
  bySurvey.value = !me.value?.linked && !!me.value?.taste;
  startClock();
  try {
    const r = await api<{ result: FitResult; me: FitMe }>("/api/play-fit/analyze", { ...(picked.value ? { igdbId: picked.value.id } : { suggest: true }), partial });
    if (!warm && picked.value && !r.result.survey) {
      try {
        localStorage.setItem(ETA_KEY, String(Math.round((Date.now() - startedAt) / 1000)));
      } catch {
        /* depolama kapalı */
      }
    }
    me.value = r.me;
    picked.value = null;
    await show(r.result);
  } catch (e: any) {
    if (e?.data?.statusMessage === "platform_unavailable") missing.value = e.data?.data?.platforms || [];
    noData.value = !me.value?.taste && e?.data?.statusMessage === "not_enough_games";
    if (noData.value) picked.value = null;
    else if (!missing.value.length) error.value = errorText(e);
    await loadMe();
    // Analiz sunucuda bitti ama cevabı yolda kayboldu: hak boşa gitmesin, sonucu aç
    const done = me.value?.list.find((g) => !before.has(g.igdbId));
    if (done && !missing.value.length) await openSaved(done.igdbId);
  } finally {
    clearInterval(ticker);
    busy.value = false;
  }
}

const opening = ref(0);
async function openSaved(id: number) {
  if (opening.value) return;
  checking.value = false;
  opening.value = id;
  error.value = "";
  picked.value = null;
  try {
    await show(await api<FitResult>(`/api/play-fit/${id}`));
  } catch {
    error.value = L("Kayıtlı analiz açılamadı, tekrar dene.", "Couldn't open the saved analysis, try again.");
  } finally {
    opening.value = 0;
  }
}

/** Çubuk ve "/ toplam" yalnızca az jetonda okunur; hesap bağlayan üyede yüzlerce olabilir */
const fewTokens = computed(() => (me.value?.allowance ?? 0) <= 10);

onMounted(async () => {
  await loadMe();
  const id = Number(route.query.oyun);
  if (id > 0 && isSaved(id)) void openSaved(id);
});
</script>

<template>
  <div class="no">
    <header v-if="me && me.allowance" class="no__top">
      <div class="no__left" :class="{ 'no__left--empty': !me.left }">
        <span class="no__coin" aria-hidden="true"><v-icon icon="mdi-star-four-points" size="22" /></span>
        <div class="no__count">
          <template v-if="me.unlimited">
            <strong>∞</strong>
            <span>{{ L("Sınırsız jeton · site sahibi", "Unlimited tokens · site owner") }}</span>
          </template>
          <template v-else>
            <strong>{{ me.left }}<small v-if="fewTokens">/ {{ me.allowance }}</small></strong>
            <span>{{ L(`jetonun kaldı · ${FIT_RENEW_DAYS} günde ${me.base} jeton yenilenir`, `${me.left === 1 ? "token" : "tokens"} left · ${me.base} renew every ${FIT_RENEW_DAYS} days`) }}</span>
          </template>
        </div>
        <i v-if="!me.unlimited && fewTokens" aria-hidden="true"><u v-for="n in me.allowance" :key="n" :class="{ on: n <= me.left }" :style="{ '--i': n }" /></i>
        <small v-if="renewDay" class="no__renew"><v-icon icon="mdi-timer-sand" size="14" />{{ L(`Sıradaki jetonun ${renewDay} günü gelir`, `Next one returns on ${renewDay}`) }}</small>
      </div>
    </header>

    <PanelSkeleton v-if="!me && !meFailed" variant="fit" />
    <div v-else-if="!me" class="no__state">
      <p>{{ L("Jetonların yüklenemedi.", "Couldn't load your tokens.") }}</p>
      <button type="button" class="no__btn" @click="loadMe">{{ L("Tekrar dene", "Try again") }}</button>
    </div>

    <template v-else>

      <TasteSurvey v-if="survey" v-show="!busy" :key="survey" :initial="survey === 'real' ? me.taste : null" :demo="survey === 'demo'" @done="finishSurvey" @close="survey = ''" />

      <section v-else-if="needTaste && !busy && !result" class="no__meet">
        <span class="no__meet-art" aria-hidden="true">
          <i v-for="(ic, i) in MEET_ICONS" :key="ic" :style="{ '--i': i }"><v-icon :icon="ic" size="30" /></i>
        </span>
        <div>
          <h2>{{ L("Seni tanıyalım, oyununu bulalım", "Let's get to know you and find your game") }}</h2>
          <p v-if="noData">{{ L("Bağlı platformlarında yeterli oynama geçmişi bulamadık. Kısa anketimiz bu boşluğu doldurur; jetonun henüz harcanmadı.", "We couldn't find enough play history on your linked platforms. Our short survey fills the gap; nothing was used yet.") }}</p>
          <p v-else>{{ L("Henüz platform bağlamadın, yani oynama verin yok. Sorun değil: ne sevdiğini anlat, algoritmamız yüzlerce oyun arasından sana uyanı bulsun.", "You haven't linked a platform, so there's no play data yet. No problem: tell us what you enjoy and our algorithm will find your match among hundreds of games.") }}</p>
          <ul>
            <li><v-icon icon="mdi-timer-sand" size="18" /> {{ L("7 kısa adım, yaklaşık 1 dakika", "7 short steps, about a minute") }}</li>
            <li v-if="!noData && !me.allowance"><v-icon icon="mdi-gift-outline" size="18" /> {{ L("1 ücretsiz jeton", "1 free token") }}</li>
          </ul>
          <div class="no__actions">
            <button type="button" class="no__btn no__btn--main" @click="openSurvey('real')">{{ L("Ankete başla", "Start the survey") }}</button>
            <NuxtLink to="/dashboard/account?tab=platforms" class="no__btn">{{ L("Platform bağla", "Link a platform") }}</NuxtLink>
          </div>
        </div>
      </section>

      <section v-else-if="(locked || outOf) && !busy" class="no__gate">
        <div>
          <h2>
            {{
              locked
                ? L(`Analiz için en az ${tiers[0]!.badges} rozet gerekiyor`, `You need at least ${tiers[0]!.badges} badges`)
                : renewDay ? L(`Sıradaki jetonun ${renewDay} günü gelecek`, `Your next token returns on ${renewDay}`) : L("Jetonların bitti", "You've used all your tokens")
            }}
          </h2>
          <p v-if="me.next">
            {{
              L(
                `Şu an ${me.badges} rozetin var. ${me.next.badges} rozete ulaşınca ${FIT_RENEW_DAYS} günde ${me.next.analyses} jetonun olur.`,
                `You have ${me.badges} badges. At ${me.next.badges} you'll have ${me.next.analyses} tokens every ${FIT_RENEW_DAYS} days.`
              )
            }}
          </p>
          <p v-else>
            {{ L("En yüksek hakka ulaştın. Daha fazlası için bizimle iletişime geç.", "You've reached the highest tier. Contact us if you'd like more.") }}
          </p>
          <div class="no__actions">
            <NuxtLink v-if="me.next" to="/dashboard/rozetler" class="no__btn no__btn--main">{{ L("Rozetlere bak", "See badges") }}</NuxtLink>
            <NuxtLink v-if="!locked" to="/iletisim" class="no__btn" :class="{ 'no__btn--main': !me.next }">{{ L("İletişime geç", "Contact us") }}</NuxtLink>
          </div>
        </div>
        <ul class="no__tiers">
          <li v-for="t in tiers" :key="t.badges" :class="{ on: me.badges >= t.badges }">
            <v-icon :icon="me.badges >= t.badges ? 'mdi-check-circle' : 'mdi-lock-outline'" size="20" />
            <span>{{ t.badges ? L(`${t.badges} rozet`, `${t.badges} badges`) : L("Herkese", "Everyone") }}</span>
            <b>{{ L(`${t.analyses} jeton`, `${t.analyses} tokens`) }}</b>
          </li>
        </ul>
      </section>

      <div v-if="showModes" class="no__modes" role="group" :aria-label="L('Nasıl başlayalım?', 'How should we start?')">
        <button v-for="m in MODES" :key="m.key" type="button" :aria-pressed="mode === m.key" :disabled="busy" @click="setMode(m.key)">
          <v-icon :icon="m.icon" size="26" />
          <span><strong>{{ m.title }}</strong><small>{{ m.text }}</small></span>
        </button>
      </div>

      <button v-if="showModes && me.taste && !me.linked && !busy" type="button" class="no__btn no__demo" @click="openSurvey('real')">
        <v-icon icon="mdi-pencil-outline" size="18" /> {{ L("Anket cevaplarını değiştir", "Edit your survey answers") }}
      </button>

      <section v-if="showModes && mode === 'ask'" class="no__search">
        <label class="no__field">
          <v-icon icon="mdi-magnify" size="24" />
          <input
            v-model="query"
            type="search"
            autocomplete="off"
            :disabled="busy"
            :placeholder="L('Hangi oyunu düşünüyorsun?', 'Which game are you thinking of?')"
            :aria-label="L('Oyun ara', 'Search for a game')"
          />
          <v-progress-circular v-if="searching" indeterminate size="20" width="2" />
        </label>
        <ul v-if="hits.length" class="no__hits">
          <li v-for="x in hits" :key="x.id">
            <button type="button" @click="pick(x)">
              <img :src="x.cover" alt="" width="90" height="120" loading="lazy" />
              <span><strong>{{ x.name }}</strong><small>{{ isSaved(x.id) ? L("Analizin hazır", "Already analysed") : x.year }}</small></span>
            </button>
          </li>
        </ul>
        <p v-else-if="searchFailed" class="no__hint">{{ L("Oyun araması şu an çalışmıyor, biraz sonra tekrar dene.", "Game search isn't working right now, try again shortly.") }}</p>
        <p v-else-if="searched && !searching" class="no__hint">{{ L("Bu isimde oyun bulamadık. Orijinal adıyla dene.", "No game found. Try its original name.") }}</p>
      </section>

      <PlayedCheck v-if="checking && !busy" :games="checkGames" :loading="checkLoading" :saving="checkSaving" @go="finishCheck" @close="checking = false" />

      <section v-else-if="picked || busy || (mode === 'suggest' && showModes && !result)" class="no__pick" :class="{ 'no__pick--suggest': !picked }" aria-live="polite">
        <img v-if="picked" :src="picked.cover" alt="" width="132" height="176" />
        <span v-else class="no__wand" :class="{ 'no__wand--busy': busy }" aria-hidden="true">
          <Transition name="no-ico" mode="out-in">
            <v-icon :key="busy ? stage : -1" :icon="busy ? STAGE_ICONS[stage] : 'mdi-auto-fix'" size="46" />
          </Transition>
        </span>
        <div>
          <h2>{{ picked ? picked.name : L("Sana en uygun oyunu bulalım", "Let's find your best match") }}</h2>
          <template v-if="busy">
            <p class="no__stage"><v-icon v-if="picked" :key="stage" :icon="STAGE_ICONS[stage]" size="24" /><span>{{ STAGES[stage] }}…</span></p>
            <div class="no__wait" role="progressbar" :aria-label="L('Analiz sürüyor', 'Analysis in progress')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round((1 - remain) * 100)">
              <i :style="{ transform: `scaleX(${remain})` }" />
            </div>
            <ol class="no__steps" aria-hidden="true">
              <li v-for="(ic, i) in STAGE_ICONS" :key="ic" :class="{ done: i < stage, on: i === stage }"><v-icon :icon="i < stage ? 'mdi-check' : ic" size="18" /></li>
            </ol>
            <p class="no__eta" aria-live="off">{{ leftText }}</p>
          </template>
          <template v-else-if="missing.length">
            <p>
              {{
                L(
                  `Şu an okunamayan platform: ${missing.map((m) => PLAT[m] || m).join(", ")}. Onsuz devam edersen sonuç daha az isabetli olur. Jetonun henüz harcanmadı.`,
                  `Couldn't read: ${missing.map((m) => PLAT[m] || m).join(", ")}. The result will be less accurate without it. Nothing was used yet.`
                )
              }}
            </p>
            <div class="no__actions">
              <button type="button" class="no__btn no__btn--main" @click="analyze(false)">{{ L("Tekrar dene", "Try again") }}</button>
              <button type="button" class="no__btn" @click="analyze(true)">{{ L("Yine de analiz et", "Analyse anyway") }}</button>
            </div>
          </template>
          <template v-else>
            <p v-if="!picked">
              {{
                L(
                  `Yüzlerce oyunu profilinle karşılaştırıp en uygun olanı tüm analiziyle getiririz. Oynadığın ve bitirdiğin oyunları önermeyiz. ${me.unlimited ? "Jetonun sınırsız." : `1 jeton harcar, geriye ${me.left - 1} jetonun kalır.`}`,
                  `We match hundreds of games to your profile and bring back the best one with its full analysis. Games you've played or finished are skipped. ${me.unlimited ? "Your tokens are unlimited." : `Uses 1 token and leaves you with ${me.left - 1}.`}`
                )
              }}
            </p>
            <p v-else>
              {{
                L(
                  `${me.unlimited ? "Jetonun sınırsız." : `Bu analiz 1 jeton harcar, geriye ${me.left - 1} jetonun kalır.`} Sonuç kaydedilir, istediğin zaman tekrar açabilirsin.`,
                  `${me.unlimited ? "Your tokens are unlimited." : `This uses 1 token and leaves you with ${me.left - 1}.`} The result is saved so you can reopen it any time.`
                )
              }}
            </p>
            <div v-if="picked" class="no__actions">
              <button type="button" class="no__btn no__btn--main" :disabled="me.left <= 0" @click="analyze()">{{ L("Analiz et", "Analyse") }}</button>
              <button type="button" class="no__btn" @click="picked = null">{{ L("Vazgeç", "Cancel") }}</button>
            </div>
          </template>
        </div>
        <button v-if="!picked && !busy && !missing.length" type="button" class="no__wow" :disabled="me.left <= 0" @click="startCheck()">
          <span>
            <v-icon icon="mdi-gift-open" size="26" class="no__wow-ico" />
            {{ L("Şaşırt beni", "Surprise me") }}
            <v-icon v-for="i in 3" :key="i" icon="mdi-star-four-points" size="12" class="no__wow-star" :style="{ '--i': i }" aria-hidden="true" />
          </span>
        </button>
      </section>
      <p v-if="error" class="no__error" role="alert">{{ error }}</p>

      <div ref="resultEl" class="no__result"><PlayFitResult v-if="result" :key="result.game.id" :r="result" /></div>

      <section v-if="result?.pick?.also.length" class="no__also">
        <h2>{{ L("Bunlara da bakmak isteyebilirsin", "You might also like these") }}</h2>
        <ul>
          <li v-for="x in result.pick.also" :key="x.id">
            <button type="button" class="k-dark" :disabled="busy" @click="pickAlso(x)">
              <img v-if="alsoArt[x.id] || x.cover" :key="alsoArt[x.id] || 'cover'" :src="alsoArt[x.id] || x.cover || ''" alt="" loading="lazy" referrerpolicy="no-referrer" />
              <span><strong>{{ x.name }}</strong><small>{{ isSaved(x.id) ? L("Analizin hazır", "Already analysed") : x.year }}</small></span>
            </button>
          </li>
        </ul>
      </section>

      <PlayFitIntro v-if="!survey && !busy && !checking && !picked && !result && !opening && !query.trim()" />

      <section v-if="me.list.length" class="no__old">
        <div class="no__oldhead">
          <h2>{{ L("Son analizlerin", "Your recent analyses") }} ({{ me.list.length }})</h2>
          <button v-if="me.list.length > RECENT" type="button" class="no__all" :aria-expanded="allRecent" @click="allRecent = !allRecent">
            {{ allRecent ? L("Daha az göster", "Show less") : L("Tümünü göster", "Show all") }}<v-icon :icon="allRecent ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="20" />
          </button>
        </div>
        <ul>
          <li v-for="g in recent" :key="g.igdbId">
            <button type="button" :class="{ on: result?.game.id === g.igdbId }" :data-tone="fitTone(g.score)" @click="openSaved(g.igdbId)">
              <img v-if="g.cover" :src="g.cover" alt="" width="60" height="80" loading="lazy" />
              <span>
                <strong>{{ g.name }}</strong>
                <small>{{ new Date(g.at).toLocaleDateString(en ? "en-US" : "tr-TR", { day: "numeric", month: "long" }) }}</small>
              </span>
              <v-progress-circular v-if="opening === g.igdbId" indeterminate size="20" width="2" />
              <b v-else>{{ g.score.toLocaleString(en ? "en-US" : "tr-TR", { minimumFractionDigits: 1 }) }}</b>
            </button>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.no { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; max-width: max(72rem * var(--wide-k, 1), var(--wide-min, 0px)); margin: 0 auto; padding: 0.35rem 0.25rem 2rem; }
.no h2, .no p, .no ul { margin: 0; padding: 0; }
.no ul { list-style: none; }
.no__top { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: flex-start; gap: 1rem 2rem; }
/* Jeton kartı: dönen parlak jeton, sayı ve sırayla dolan çubuk */
.no__left {
  position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 0.2rem 0.85rem;
  width: min(100%, 26rem); padding: 0.95rem 1.1rem; border-radius: 18px; overflow: hidden;
  border: 1px solid color-mix(in srgb, #fbbf24 28%, transparent);
  background: linear-gradient(120deg, rgb(251 191 36 / 0.12), rgb(52 211 153 / 0.06) 55%, transparent);
}
.no__left::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(105deg, transparent 35%, rgb(255 255 255 / 0.08) 50%, transparent 65%); transform: translateX(-100%); animation: no-sweep 4.5s ease-in-out 0.6s infinite; }
.no__left--empty { border-color: rgb(148 163 184 / 0.25); background: rgb(148 163 184 / 0.06); }
.no__coin { display: grid; place-items: center; width: 3rem; height: 3rem; border-radius: 50%; color: #78350f; background: radial-gradient(circle at 32% 28%, #fef3c7, #fbbf24 45%, #d97706); box-shadow: 0 0 0 3px rgb(251 191 36 / 0.2), 0 10px 24px -8px rgb(251 191 36 / 0.7); animation: no-coin 3.2s ease-in-out infinite; }
.no__left--empty .no__coin { filter: grayscale(1); opacity: 0.6; animation: none; }
.no__count { display: grid; gap: 0.15rem; min-width: 0; }
.no__count strong { display: flex; align-items: baseline; gap: 0.3rem; font-size: 2.2rem; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; animation: no-pop 0.5s cubic-bezier(0.3, 1.6, 0.5, 1); }
.no__count strong small { font-size: 0.95rem; font-weight: 800; color: var(--panel-muted, #94a3b8); }
.no__count span { color: var(--panel-muted, #94a3b8); font-size: 0.82rem; line-height: 1.3; }
.no__left i { display: flex; grid-column: 1 / -1; gap: 0.25rem; margin-top: 0.6rem; }
.no__left u { flex: 1; height: 0.45rem; border-radius: 99px; background: rgb(148 163 184 / 0.22); }
.no__left u.on { background: linear-gradient(90deg, #fbbf24, #34d399); box-shadow: 0 0 10px -2px rgb(52 211 153 / 0.6); transform-origin: left; animation: no-fill 0.45s ease-out both; animation-delay: calc(var(--i) * 45ms); }
.no__renew { display: inline-flex; align-items: center; gap: 0.3rem; grid-column: 1 / -1; margin-top: 0.45rem; color: var(--panel-muted, #94a3b8); font-size: 0.78rem; line-height: 1; }
.no__renew .v-icon { display: block; height: 14px; line-height: 14px; margin: 0; }
@keyframes no-coin { 0%, 100% { transform: rotateY(0) translateY(0); } 25% { transform: rotateY(180deg) translateY(-2px); } 50% { transform: rotateY(360deg) translateY(0); } }
@keyframes no-fill { from { transform: scaleX(0); opacity: 0.3; } }
@keyframes no-pop { from { transform: scale(0.7); opacity: 0; } }
@keyframes no-sweep { 0% { transform: translateX(-100%); } 40%, 100% { transform: translateX(100%); } }
@media (prefers-reduced-motion: reduce) { .no__coin, .no__left u.on, .no__count strong, .no__left::after { animation: none; } }
.no__state { display: grid; justify-items: center; gap: 0.8rem; padding: 3.5rem 1rem; }

.no__btn { display: inline-flex; align-items: center; justify-content: center; min-height: 2.75rem; padding: 0 1.3rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.35)); border-radius: 99px; color: inherit; font-weight: 700; text-decoration: none; transition: background 0.15s ease; }
.no__btn:hover { background: rgb(148 163 184 / 0.14); }
.no__btn--main { border-color: transparent; background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); }
.no__btn--main:hover { background: color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)); }
.no__btn:disabled { opacity: 0.5; }
.no__btn:focus-visible, .no button:focus-visible { outline: 2px solid color-mix(in srgb, #34d399 var(--gk), var(--gb)); outline-offset: 2px; }
.no__actions { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-top: 1rem; }

.no__gate { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); align-items: center; gap: 2rem; padding: 1.6rem 1.75rem; border: 1px solid var(--panel-card-border); border-radius: 1.4rem; background: var(--panel-card); }
.no__gate h2 { font-size: 1.3rem; font-weight: 800; }
.no__gate p { margin-top: 0.5rem; color: var(--panel-muted, #94a3b8); line-height: 1.55; }
.no__tiers { display: grid; gap: 0.5rem; }
.no__tiers li { display: flex; align-items: center; gap: 0.7rem; padding: 0.7rem 0.95rem; border-radius: 0.8rem; background: rgb(148 163 184 / 0.1); color: var(--panel-muted, #94a3b8); }
.no__tiers li.on { background: color-mix(in srgb, rgb(52 211 153 / 0.14) var(--gk), rgb(37 99 235 / 0.14)); color: inherit; }
.no__tiers li.on .v-icon { color: color-mix(in oklab, #10b981 var(--gk), var(--gt)); }
.no__tiers b { margin-left: auto; }

.no__field { display: flex; align-items: center; gap: 0.8rem; min-height: 3.75rem; padding: 0 1.25rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.3)); border-radius: 1.1rem; background: var(--panel-card); transition: border-color 0.15s ease; }
.no__field:focus-within { border-color: color-mix(in srgb, #34d399 var(--gk), var(--gb)); }
.no__field input { flex: 1; min-width: 0; min-height: 3.5rem; border: 0; outline: none; background: transparent; color: inherit; font-size: 1.1rem; font-weight: 600; }
.no__field input::placeholder { color: var(--panel-muted, #94a3b8); opacity: 1; }
.no__hits { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr)); gap: 0.6rem; margin-top: 0.8rem !important; }
.no__hits button, .no__old li button { display: flex; align-items: center; gap: 0.85rem; width: 100%; padding: 0.55rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.2)); border-radius: 0.95rem; background: var(--panel-card); color: inherit; text-align: left; transition: border-color 0.15s ease; }
.no__hits button:hover, .no__old li button:hover, .no__old li button.on { border-color: color-mix(in srgb, #34d399 var(--gk), var(--gb)); }
.no__hits img { flex: none; width: 3.9rem; height: auto; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 0.55rem; }
.no__hits span, .no__old span { display: grid; flex: 1; min-width: 0; line-height: 1.35; }
.no__hits small, .no__old small { color: var(--panel-muted, #94a3b8); }
.no__hint { margin-top: 0.7rem !important; color: var(--panel-muted, #94a3b8); font-size: 0.9rem; }
.no__error { padding: 0.8rem 1rem !important; border-radius: 0.8rem; background: rgb(248 113 113 / 0.14); font-weight: 600; }

.no__pick { display: grid; grid-template-columns: 8.25rem minmax(0, 1fr); align-items: center; gap: 1.4rem; padding: 1.1rem; border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.4) var(--gk), rgb(37 99 235 / 0.4)); border-radius: 1.4rem; background: var(--panel-card); }
.no__pick--suggest:has(.no__wow) { grid-template-columns: 8.25rem minmax(0, 1fr) auto; padding-right: 1.6rem; }
/* Çerçevesinde ışık dönen buton */
@property --wow { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
.no__wow { position: relative; padding: 3px; border-radius: 99px; background: conic-gradient(from var(--wow), color-mix(in srgb, #34d399 var(--gk), var(--gb)), #22d3ee, #a78bfa, #fbbf24, color-mix(in srgb, #34d399 var(--gk), var(--gb))); box-shadow: 0 8px 28px rgb(34 211 238 / 0.22); transition: transform 0.2s ease, box-shadow 0.2s ease; animation: no-wow 4s linear infinite; }
.no__wow > span { position: relative; display: flex; align-items: center; justify-content: center; gap: 0.7rem; min-height: 3.7rem; padding: 0 1.9rem 0 1.6rem; overflow: hidden; border-radius: inherit; background: color-mix(in srgb, #0b1424 var(--dk), #fff); color: color-mix(in oklab, #fff var(--tn), #0f172a); font-size: 1.12rem; font-weight: 800; white-space: nowrap; }
.no__wow > span::after { content: ""; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 35%, rgb(var(--ink) / 0.22) 50%, transparent 65%); transform: translateX(-100%); animation: no-wow-shine 3.4s ease-in-out infinite; }
.no__wow-ico { color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01); transform-origin: 50% 80%; animation: no-wow-gift 3.4s ease-in-out infinite; }
.no__wow-star { position: absolute !important; color: color-mix(in oklab, #fde68a var(--ck), #715f09); opacity: 0; animation: no-wow-star 2.4s ease-in-out infinite; animation-delay: calc(var(--i) * 0.7s); }
.no__wow-star:nth-of-type(2) { top: 0.5rem; left: 3.3rem; }
.no__wow-star:nth-of-type(3) { bottom: 0.55rem; right: 1.1rem; }
.no__wow-star:nth-of-type(4) { top: 0.6rem; right: 2.6rem; }
.no__wow:not(:disabled):hover { transform: translateY(-2px) scale(1.03); box-shadow: 0 12px 36px rgb(34 211 238 / 0.38); }
.no__wow:not(:disabled):active { transform: scale(0.98); }
.no__wow:disabled { opacity: 0.5; animation: none; }
@keyframes no-wow { to { --wow: 360deg; } }
@keyframes no-wow-shine { 55%, 100% { transform: translateX(100%); } }
@keyframes no-wow-gift { 0%, 70%, 100% { transform: none; } 76% { transform: rotate(-12deg) scale(1.12); } 84% { transform: rotate(10deg) scale(1.12); } 92% { transform: rotate(-5deg); } }
@keyframes no-wow-star { 0%, 100% { opacity: 0; transform: scale(0.3) rotate(0); } 50% { opacity: 1; transform: scale(1) rotate(90deg); } }
@media (max-width: 1000px) { .no__pick--suggest:has(.no__wow) { grid-template-columns: 5.5rem minmax(0, 1fr); padding-right: 1.1rem; } .no__wow { grid-column: 1 / -1; } }
@media (prefers-reduced-motion: reduce) { .no__wow, .no__wow * { animation: none; } .no__wow > span::after { display: none; } }
.no__pick img { width: 100%; height: auto; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 0.85rem; }
.no__pick h2 { font-size: 1.45rem; font-weight: 800; }
.no__pick p { max-width: 60ch; margin-top: 0.5rem; color: var(--panel-muted, #94a3b8); line-height: 1.55; }
.no__stage { display: flex; align-items: center; gap: 0.6rem; color: inherit !important; font-weight: 700; }
.no__wait { max-width: 34rem; height: 0.6rem; margin-top: 0.9rem; overflow: hidden; border-radius: 99px; background: rgb(148 163 184 / 0.22); }
.no__wait i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), color-mix(in srgb, #6ee7b7 var(--gk), var(--gb))); transform-origin: left; transition: transform 0.3s linear; }
.no__wait i { position: relative; overflow: hidden; }
.no__stage .v-icon { color: color-mix(in oklab, #10b981 var(--gk), var(--gt)); animation: no-pop 0.4s ease-out; }
/* Işıltı yazının üstünden geçer; desteklenmeyen yerde düz yazı kalır */
.no__stage span { background: linear-gradient(100deg, var(--sh-a) 38%, var(--sh-b) 50%, var(--sh-a) 62%) 100% 0 / 260% 100%; -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; animation: no-shimmer 2.2s linear infinite; --sh-a: color-mix(in srgb, #34d399 var(--gk), var(--gb)); --sh-b: color-mix(in oklab, #f0fdf4 var(--tn), #0f172a); }
:global(.panel-shell[data-theme="light"] .no__stage span) { --sh-a: #2563eb; --sh-b: #60a5fa; }
.no__steps { display: flex; gap: 0.5rem; margin: 0.9rem 0 0; padding: 0; list-style: none; }
.no__steps li { display: grid; place-items: center; width: 2.1rem; height: 2.1rem; border-radius: 50%; background: rgb(148 163 184 / 0.16); color: var(--panel-muted, #94a3b8); transition: background 0.3s ease, color 0.3s ease; }
.no__steps li.done { background: rgb(52 211 153 / 0.2); color: color-mix(in oklab, #10b981 var(--ck), #06724e); }
.no__steps li.on { background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); animation: no-pulse 1.5s ease-out infinite; }
.no__wand--busy { position: relative; overflow: hidden; }
.no__wand--busy::after { content: ""; position: absolute; inset: 0; background: linear-gradient(110deg, transparent 35%, rgb(255 255 255 / 0.55) 50%, transparent 65%); animation: no-sweep 1.9s ease-in-out infinite; }
.no__wand--busy .v-icon { animation: no-float 1.6s ease-in-out infinite; }
.no-ico-enter-active, .no-ico-leave-active { transition: opacity 0.2s ease, scale 0.2s ease; }
.no-ico-enter-from, .no-ico-leave-to { opacity: 0; scale: 0.5; }
@keyframes no-shimmer { to { background-position: -60% 0; } }
@keyframes no-sweep { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
@keyframes no-float { 50% { transform: translateY(-0.3rem) rotate(-5deg); } }
@keyframes no-pop { from { opacity: 0; transform: scale(0.4); } }
@keyframes no-pulse { from { box-shadow: 0 0 0 0 rgb(52 211 153 / 0.5); } to { box-shadow: 0 0 0 0.7rem rgb(52 211 153 / 0); } }
@media (prefers-reduced-motion: reduce) {
  .no__stage span { animation: none; background-position: 100% 0; }
  .no__stage .v-icon, .no__steps li.on, .no__wand--busy .v-icon { animation: none; }
  .no__wand--busy::after { display: none; }
}
.no__eta { font-size: 0.9rem; font-variant-numeric: tabular-nums; }
.no__modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4rem; padding: 0.4rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.3)); border-radius: 1.2rem; background: var(--panel-card); }
.no__modes button { display: flex; align-items: center; gap: 0.9rem; padding: 0.85rem 1.1rem; border-radius: 0.9rem; color: var(--panel-muted, #94a3b8); text-align: left; transition: background 0.2s ease, color 0.2s ease; }
.no__modes button[aria-pressed="false"]:hover:not(:disabled) { background: rgb(148 163 184 / 0.1); }
.no__modes button[aria-pressed="true"] { background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); }
.no__modes span { display: grid; min-width: 0; line-height: 1.35; }
.no__modes strong { font-size: 1.02rem; font-weight: 800; }
.no__modes small { font-size: 0.84rem; font-weight: 600; }
.no__wand { display: grid; place-items: center; aspect-ratio: 1; border-radius: 1.1rem; background: linear-gradient(140deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), #22d3ee); color: color-mix(in srgb, #04150e var(--gk), #fff); }
.no__demo { justify-self: start; gap: 0.5rem; min-height: 2.5rem; font-size: 0.88rem; }
.no__meet { display: grid; grid-template-columns: 15rem minmax(0, 1fr); align-items: center; gap: 2rem; padding: 1.75rem; border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.4) var(--gk), rgb(37 99 235 / 0.4)); border-radius: 1.4rem; background: radial-gradient(36rem 18rem at 0% 0%, color-mix(in srgb, rgb(52 211 153 / 0.16) var(--gk), rgb(37 99 235 / 0.16)), transparent 70%), var(--panel-card); }
.no__meet h2 { font-size: clamp(1.3rem, 1rem + 1.3vw, 1.8rem); font-weight: 800; line-height: 1.2; text-wrap: balance; }
.no__meet p { max-width: 58ch; margin-top: 0.6rem; color: var(--panel-muted, #94a3b8); line-height: 1.55; }
.no__meet ul { display: flex; flex-wrap: wrap; gap: 0.4rem 1.2rem; margin-top: 0.9rem; font-weight: 700; }
.no__meet li .v-icon { margin-right: 0.3rem; color: color-mix(in oklab, #10b981 var(--gk), var(--gt)); }
.no__meet-art { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.6rem; }
.no__meet-art i { display: grid; place-items: center; aspect-ratio: 1; border-radius: 1rem; background: color-mix(in srgb, rgb(52 211 153 / 0.14) var(--gk), rgb(37 99 235 / 0.14)); color: color-mix(in oklab, #10b981 var(--gk), var(--gt)); animation: no-tile 3.6s ease-in-out infinite; animation-delay: calc(var(--i) * 0.6s); }
@keyframes no-tile { 0%, 30%, 100% { background: rgb(52 211 153 / 0.14); color: #10b981; transform: none; } 12% { background: #34d399; color: #04150e; transform: translateY(-4px); } }
@media (prefers-reduced-motion: reduce) { .no__meet-art i { animation: none; } }
.no__also { margin-top: 1rem; }
.no__also h2 { font-size: 1.3rem; font-weight: 800; }
.no__also ul { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.9rem; margin-top: 0.9rem; }
.no__also button { position: relative; display: flex; align-items: flex-end; width: 100%; aspect-ratio: 16 / 10; overflow: hidden; border-radius: 1.1rem; background: #0b1120; color: #fff; text-align: left; }
.no__also img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: transform 0.35s ease; }
.no__also button:hover img { transform: scale(1.04); }
.no__also button::after { content: ""; position: absolute; inset: 0; background: linear-gradient(0deg, rgb(5 8 15 / 0.92), rgb(5 8 15 / 0.35) 45%, transparent 75%); }
.no__also span { position: relative; z-index: 1; display: grid; gap: 0.15rem; padding: 1.1rem 1.2rem; }
.no__also strong { font-size: 1.15rem; line-height: 1.25; }
.no__also small { color: #cbd5e1; font-size: 0.88rem; font-weight: 600; }
@media (max-width: 1100px) { .no__also ul { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) { .no__also ul { gap: 0.6rem; } .no__also button { aspect-ratio: 4 / 5; } .no__also span { padding: 0.8rem; } .no__also strong { font-size: 0.98rem; } }
@media (prefers-reduced-motion: reduce) { .no__also img { transition: none; } }
.no__result { scroll-margin-top: 5.5rem; }
.no__result:empty { display: none; }

.no__old { margin-top: 1rem; }
.no__oldhead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.2rem 1rem; margin-bottom: 0.7rem; }
.no__old h2 { font-size: 1.3rem; font-weight: 800; }
.no__all { display: inline-flex; align-items: center; gap: 0.25rem; min-height: 2.75rem; color: color-mix(in oklab, #34d399 var(--gk), var(--gt)); font-weight: 700; }
.no__old ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, max(18rem, 33.33% - 0.6rem)), 1fr)); gap: 0.6rem; }
/* Satırdaki kartlar eşit yükseklik olsun (uzun başlık diğerlerini kısa bırakmasın) */
.no__old li { display: flex; }
.no__old li button { height: 100%; }
.no__old img { flex: none; width: 3.9rem; height: auto; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 0.45rem; }
.no__old b { padding-right: 0.5rem; color: color-mix(in oklab, #10b981 var(--gk), var(--gt)); font-size: 1.3rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.no__old [data-tone="good"] b { color: color-mix(in oklab, #0ea5e9 var(--ck), #086894); }
.no__old [data-tone="ok"] b { color: color-mix(in oklab, #d97706 var(--ck), #8f4d04); }
.no__old [data-tone="low"] b { color: color-mix(in oklab, #f43f5e var(--ck), #ab243d); }

@media (max-width: 700px) {
  .no__gate { grid-template-columns: minmax(0, 1fr); gap: 1.2rem; padding: 1.25rem; }
  .no__pick { grid-template-columns: 5.5rem minmax(0, 1fr); align-items: start; gap: 1rem; }
  .no__pick h2 { font-size: 1.15rem; }
  .no__meet { grid-template-columns: minmax(0, 1fr); gap: 1.2rem; padding: 1.25rem; }
  .no__meet-art { grid-template-columns: repeat(6, 1fr); gap: 0.35rem; }
  .no__meet-art i { border-radius: 0.6rem; }
  .no__meet-art .v-icon { font-size: 1.3rem !important; }
  .no__modes button { flex-direction: column; align-items: flex-start; gap: 0.4rem; padding: 0.75rem 0.85rem; }
  .no__modes strong { font-size: 0.92rem; }
  .no__modes small { font-size: 0.78rem; }
  .no__left { width: 100%; grid-template-columns: auto 1fr; }
  .no__left span { max-width: none; }
}
</style>
