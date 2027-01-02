<script setup lang="ts">
/** "Ne oynasam" analiz sonucu: görselli üst alan + sekmeler. compact: anasayfadaki kısa örnek (sekmesiz). */
import TextSkeleton from "~/components/common/TextSkeleton.vue";
import PlayFitMedia, { type FitMedia } from "~/components/play-fit/PlayFitMedia.vue";
import PlayFitStores from "~/components/play-fit/PlayFitStores.vue";
import { serverTimestamp } from "~/data/docs";
import store from "~/store/store";
import { addListOnce, listHasGame } from "~/utils/games/listDupes";
import { getListDocs } from "~/utils/games/listStore";
import { hoursText } from "~/utils/games/completion";
import type { FitResult } from "~/utils/play-fit/playFit";
import {
  confidenceText,
  fitTone,
  flow,
  inputReasons,
  inputTitle,
  summary,
  traitIcon, traitLabel,
  traitList,
  verdict,
} from "~/utils/play-fit/playFitText";

const props = defineProps<{ r: FitResult; compact?: boolean }>();
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (tr: string, e: string) => (en.value ? e : tr);
const h = (x: number | null | undefined) => hoursText(x, en.value);

/* ---- sekmeler */
const TABS = computed(() => [
  { k: "overview", label: L("Genel bakış", "Overview") },
  { k: "why", label: L("Neden bu oyun?", "Why this game?") },
  { k: "play", label: L("Nasıl oynarsın?", "How to play") },
  { k: "stores", label: L("Mağazalar", "Stores") },
]);
const tab = ref("overview");
const tabBar = ref<HTMLElement | null>(null);
function moveTab(step: number) {
  const i = TABS.value.findIndex((t) => t.k === tab.value);
  const next = (i + step + TABS.value.length) % TABS.value.length;
  tab.value = TABS.value[next]!.k;
  tabBar.value?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
}
function openStores() {
  tab.value = "stores";
  nextTick(() => tabBar.value?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
}
const cheapest = ref("");

/* ---- görsel ve fragman */
const media = ref<FitMedia | null>(null);
const mediaLoading = ref(!props.compact);
onMounted(async () => {
  if (props.compact) return;
  media.value = await $fetch<FitMedia>("/api/games/media", { query: { id: props.r.game.id, v: 2 } }).catch(() => null);
  mediaLoading.value = false;
});

/* ---- radara ekle */
const { $db } = useNuxtApp() as any;
const _store = store();
const radar = ref<"" | "busy" | "in" | "fail">("");
const radarItem = () => ({
  id: props.r.game.id,
  name: props.r.game.name,
  cover_image: props.r.game.cover,
  released: media.value?.released || null,
  genres: media.value?.genres || [],
  steamAppId: props.r.game.steamAppId || null,
});
onMounted(async () => {
  const uid = _store.user?.uid;
  if (props.compact || !uid) return;
  const list = await getListDocs(uid, "upcoming_games").catch(() => null);
  if (list && !radar.value && listHasGame(list.docs.map((d) => d.data()), radarItem())) radar.value = "in";
});
async function addRadar() {
  const uid = _store.user?.uid;
  if (!uid || radar.value === "busy" || radar.value === "in") return;
  radar.value = "busy";
  try {
    const item = radarItem();
    await addListOnce($db, uid, "upcoming_games", item, { ...item, createdAt: serverTimestamp() });
    radar.value = "in";
  } catch {
    radar.value = "fail";
  }
}

const tone = computed(() => fitTone(props.r.score));

/* Oyun hakkında: IGDB özeti, Türkçede bir kez çevrilip saklanan hâli */
const about = ref<{ summary: string; story: string; lang: string } | null>(null);
const aboutOpen = ref(false);
const aboutLoading = ref(false);
watch(
  () => [props.r.game.id, en.value] as const,
  async ([id, isEn]) => {
    about.value = null;
    aboutOpen.value = false;
    aboutLoading.value = false;
    if (props.compact || !id) return;
    aboutLoading.value = true;
    const r = await $fetch<{ summary: string; story: string; lang: string }>("/api/games/text", { query: { id, lang: isEn ? "en" : "tr" } }).catch(() => null);
    if (props.r.game.id !== id) return;
    if (r && (r.summary || r.story)) about.value = r;
    aboutLoading.value = false;
  },
  { immediate: true }
);
const scoreText = computed(() => props.r.score.toLocaleString(en.value ? "en-US" : "tr-TR", { minimumFractionDigits: 1 }));
const RING = 2 * Math.PI * 52;

const times = computed(() => {
  const t = props.r.time;
  return [
    { k: "main", icon: "mdi-book-open-variant", label: L("Ana hikâye", "Main story"), v: t.main },
    { k: "extra", icon: "mdi-map-marker-path", label: L("Yan içeriklerle", "With side content"), v: t.extra },
    { k: "full", icon: "mdi-trophy", label: L("Eksiksiz (%100)", "Completionist"), v: t.full },
  ];
});

/** Günde kaç saat oynarsa kaç günde biter */
const daily = computed(() => props.r.time.daily || 0);
const pace = ref(Math.min(10, Math.max(0.5, Math.round((daily.value || 2) * 2) / 2)));
const nf = (x: number) => x.toLocaleString(en.value ? "en-US" : "tr-TR");
const done = computed(() => !!props.r.played?.done);
/** Yarıda bıraktığı oyunda yalnızca kalan süre sayılır */
const left = computed(() => (props.r.time.you && !done.value ? Math.max(1, props.r.time.you - (props.r.played?.hours || 0)) : null));
const started = computed(() => !done.value && (props.r.played?.hours || 0) >= 1);
const days = computed(() => (left.value ? Math.ceil(left.value / pace.value) : null));
const perDayText = (x: number) => (x < 1 ? L(`${Math.round(x * 60)} dakika`, `${Math.round(x * 60)} min`) : L(`${nf(x)} saat`, `${nf(x)} h`));
/** Bitirdiği sürenin ortalama ana hikâyeye göre yorumu */
const doneNote = computed(() => {
  const { main, extra, full } = props.r.time;
  const own = props.r.played?.hours || 0;
  if (!main) return L("Ortalama bitirme süresi bilinmediği için karşılaştırma yok.", "There's no average to compare it with yet.");
  const x = (own / main).toLocaleString(en.value ? "en-US" : "tr-TR", { maximumFractionDigits: 1 });
  if (full && own >= full) return L(`Eksiksiz bitirenlerin ortalaması ${h(full)}; sen onu da geçtin.`, `Completionists average ${h(full)}; you went past that.`);
  if (own >= (extra || main * 1.4)) return L(`Ana hikâye ortalamasının ${x} katı. Yan içeriklere de iyice dalmışsın.`, `${x} times the main story average. You clearly enjoyed the side content.`);
  if (own >= main * 0.9) return L(`Ana hikâye ortalaması ${h(main)}; sen de o civarda bitirdin.`, `The main story averages ${h(main)}; you finished around that.`);
  return L(`Ana hikâye ortalaması ${h(main)}; sen daha hızlı bitirdin.`, `The main story averages ${h(main)}; you were faster.`);
});
/** Bugünden sayınca finalin denk geldiği gün */
const finishOn = computed(() => {
  if (!days.value) return "";
  const d = new Date(Date.now() + (days.value - 1) * 86_400_000);
  const far = d.getFullYear() !== new Date().getFullYear();
  return d.toLocaleDateString(en.value ? "en-US" : "tr-TR", { day: "numeric", month: "long", ...(far ? { year: "numeric" } : { weekday: "long" }) });
});
const steps = computed(() => flow(props.r, en.value));
const topHours = computed(() => Math.max(1, ...props.r.likes.map((t) => t.hours)));
const reasons = computed(() => inputReasons(props.r, en.value));
const parts = computed(() =>
  [
    { k: "taste", label: L("Tarzına uygunluk", "Fits your taste"), v: props.r.parts.taste },
    { k: "similar", label: props.r.survey ? L("Favorilerine benzerlik", "Similar to your favourites") : L("Benzer oyunlardaki geçmişin", "Your history with similar games"), v: props.r.parts.similar },
    { k: "quality", label: L("Oyuncu ve basın puanı", "Player and critic rating"), v: props.r.parts.quality },
    { k: "length", label: L("Süresi sana uygun mu", "Length suits you"), v: props.r.parts.length },
  ].filter((p) => p.v != null)
);
const PLAT: Record<string, string> = { steam: "Steam", psn: "PlayStation", xbox: "Xbox", epic: "Epic Games", nintendo: "Nintendo" };
</script>

<template>
  <article class="pf" :class="{ 'pf--compact': compact }" :data-tone="tone">
    <header v-if="!compact" class="pf__top k-dark">
      <div class="pf__art" aria-hidden="true"><img v-if="media?.art" :src="media.art" alt="" referrerpolicy="no-referrer" /></div>
      <h2>{{ r.game.name }}</h2>
      <p class="pf__facts">
        <span v-if="r.game.year">{{ r.game.year }}</span>
        <span v-if="r.game.upcoming">{{ L("Henüz çıkmadı", "Not released yet") }}</span>
        <span v-for="t in traitList(r.game.traits, en).slice(0, 3)" :key="t">{{ t }}</span>
      </p>
      <div class="pf__joy">
        <div class="pf__dial" role="img" :aria-label="L(`Keyif alma puanı 10 üzerinden ${scoreText}`, `Enjoyment score ${scoreText} out of 10`)">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" class="pf__ring-bg" />
            <circle cx="60" cy="60" r="52" class="pf__ring" :style="{ '--from': RING }" :stroke-dasharray="RING" :stroke-dashoffset="RING * (1 - r.score / 10)" />
          </svg>
          <strong>{{ scoreText }}</strong>
        </div>
        <div>
          <strong class="pf__joyt">{{ verdict(r.score, en) }}</strong>
          <p>{{ summary(r, en) }}</p>
          <small>
            {{ confidenceText(r.confidence, en) }}<template v-if="r.pick">, {{ L(`${r.pick.from} oyun arasından seçildi`, `picked out of ${r.pick.from} games`) }}</template>
            <template v-if="r.played">. {{ done ? L(`Bu oyunu ${h(r.played.hours)} oynayıp bitirmişsin`, `You finished this in ${h(r.played.hours)}`) : L(`Bu oyunu zaten ${h(r.played.hours)} oynamışsın`, `You've already played this for ${h(r.played.hours)}`) }}</template>
          </small>
        </div>
      </div>
      <div class="pf__acts">
        <button v-if="!done" type="button" class="pf__act pf__act--main" :disabled="radar === 'busy' || radar === 'in'" @click="addRadar">
          <v-icon :icon="radar === 'in' ? 'mdi-check' : 'mdi-plus'" size="20" />{{ radar === "in" ? L("Radarında", "On your radar") : L("Radarıma ekle", "Add to my radar") }}
        </button>
        <button v-if="cheapest" type="button" class="pf__act" :title="L('En ucuz fiyat', 'Lowest price')" @click="openStores">{{ cheapest }}</button>
      </div>
      <p v-if="radar === 'fail'" class="pf__fail" role="alert">{{ L("Eklenemedi, tekrar dener misin?", "Couldn't add it. Try again?") }}</p>
    </header>

    <header v-else class="pf__hero k-dark">
      <div class="pf__bg" aria-hidden="true"><img v-if="r.game.cover" :src="r.game.cover" alt="" loading="lazy" /></div>
      <img v-if="r.game.cover" class="pf__cover" :src="r.game.cover" :alt="r.game.name" width="264" height="352" loading="lazy" />
      <span v-else class="pf__cover pf__cover--none"><v-icon icon="mdi-gamepad-variant" size="34" /></span>
      <div class="pf__head">
        <h2>{{ r.game.name }}</h2>
        <p class="pf__meta">
          <span v-if="r.game.year">{{ r.game.year }}</span>
          <span v-if="r.game.upcoming">{{ L("Henüz çıkmadı", "Not released yet") }}</span>
          <span v-for="t in traitList(r.game.traits, en).slice(0, 4)" :key="t">{{ t }}</span>
        </p>
        <p v-if="r.pick" class="pf__picked">
          <v-icon icon="mdi-auto-fix" size="17" />
          {{ L(`${r.pick.from} oyun arasından sana bunu seçtik`, `We picked this for you out of ${r.pick.from} games`) }}
        </p>
        <strong class="pf__verdict">{{ verdict(r.score, en) }}</strong>
        <p class="pf__sum">{{ summary(r, en) }}</p>
        <p class="pf__conf">
          {{ confidenceText(r.confidence, en) }}
          <template v-if="r.played">
            · {{ done ? L(`Bu oyunu ${h(r.played.hours)} oynayıp bitirmişsin`, `You finished this in ${h(r.played.hours)}`) : L(`Bu oyunu zaten ${h(r.played.hours)} oynamışsın`, `You've already played this for ${h(r.played.hours)}`) }}
          </template>
        </p>
      </div>
      <v-tooltip location="top" open-on-click :text="L(`10 üzerinden ${scoreText}`, `${scoreText} out of 10`)">
        <template #activator="{ props: tip }">
      <div v-bind="tip" class="pf__score" tabindex="0" role="img" :aria-label="L(`Keyif alma puanı 10 üzerinden ${scoreText}`, `Enjoyment score ${scoreText} out of 10`)">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" class="pf__ring-bg" />
          <circle cx="60" cy="60" r="52" class="pf__ring" :style="{ '--from': RING }" :stroke-dasharray="RING" :stroke-dashoffset="RING * (1 - r.score / 10)" />
        </svg>
        <span><strong>{{ scoreText }}</strong></span>
        <em>{{ L("Keyif alma puanın", "Your enjoyment score") }}</em>
      </div>
        </template>
      </v-tooltip>
    </header>

    <p v-if="r.missing.length" class="pf__warn">
      <v-icon icon="mdi-alert-circle-outline" size="18" />
      {{ L("Şu platformlar okunamadığı için hesaba katılmadı: ", "Not included because they couldn't be read: ") }}{{ r.missing.map((m) => PLAT[m] || m).join(", ") }}
    </p>

    <!-- Anasayfadaki kısa örnek -->
    <section v-if="compact && r.time.main" class="pf__sec">
      <h3>{{ L("Kaç saatte bitirirsin?", "How long will it take you?") }}</h3>
      <ul class="pf__times">
        <li v-for="t in times" :key="t.k" :data-k="t.k">
          <v-icon :icon="t.icon" size="22" />
          <small>{{ t.label }}</small>
          <strong>{{ t.v ? h(t.v) : "—" }}</strong>
        </li>
        <li v-if="r.time.you" data-k="you">
          <v-icon icon="mdi-run-fast" size="22" />
          <small>{{ L("Senin temponla", "At your pace") }}</small>
          <strong>~{{ h(r.time.you) }}</strong>
        </li>
      </ul>
    </section>

    <template v-else-if="!compact">
      <div ref="tabBar" class="pf__tabs" role="tablist" :aria-label="L('Analiz bölümleri', 'Analysis sections')">
        <button
          v-for="t in TABS"
          :id="`pf-tab-${t.k}`"
          :key="t.k"
          type="button"
          role="tab"
          :aria-selected="tab === t.k"
          :aria-controls="`pf-panel-${t.k}`"
          :tabindex="tab === t.k ? 0 : -1"
          @click="tab = t.k"
          @keydown.right.prevent="moveTab(1)"
          @keydown.left.prevent="moveTab(-1)"
        >
          {{ t.label }}
        </button>
      </div>

      <div v-show="tab === 'overview'" id="pf-panel-overview" class="pf__panel" role="tabpanel" aria-labelledby="pf-tab-overview">
        <PlayFitMedia :media="media" :loading="mediaLoading" :name="r.game.name">
          <div v-if="aboutLoading" class="pf__about">
            <h3>{{ L("Oyun hakkında", "About the game") }}</h3>
            <TextSkeleton :lines="4" :label="en ? '' : 'Türkçeye çevriliyor…'" />
          </div>
          <div v-else-if="about" class="pf__about">
            <h3>{{ L("Oyun hakkında", "About the game") }}</h3>
            <p :class="{ clamp: !aboutOpen }">{{ about.summary || about.story }}</p>
            <template v-if="aboutOpen && about.summary && about.story">
              <h4>{{ L("Hikâye", "Story") }}</h4>
              <p>{{ about.story }}</p>
            </template>
            <div class="pf__aboutFoot">
              <button v-if="(about.summary || about.story).length > 260 || (about.summary && about.story)" type="button" @click="aboutOpen = !aboutOpen">
                {{ aboutOpen ? L("Daha az", "Show less") : L("Devamını oku", "Read more") }}
                <v-icon :icon="aboutOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
              </button>
              <small v-if="!en && about.lang === 'tr'"><v-icon icon="mdi-translate" size="13" /> {{ L("Otomatik çevrildi", "Auto-translated") }}</small>
            </div>
          </div>

          <div class="pf__tempo">
            <template v-if="done && r.played">
              <h3>{{ L("Bitirme süren", "Your completion time") }}</h3>
              <p class="pf__big"><strong>{{ h(r.played.hours) }}</strong></p>
              <p class="pf__soft">{{ doneNote }}</p>
            </template>
            <template v-else-if="days">
              <h3>{{ L("Senin temponla", "At your pace") }}</h3>
              <p class="pf__big" aria-live="polite">
                <strong>{{ L(`${nf(days)} gün`, `${nf(days)} ${days === 1 ? "day" : "days"}`) }}</strong>
                <span>{{ started ? L(`kalan yaklaşık ${h(left)}`, `about ${h(left)} left`) : L(`yaklaşık ${h(left)}`, `about ${h(left)}`) }}</span>
              </p>
              <label class="pf__slide">
                <span>{{ L("Günlük oyun süren", "Hours you play a day") }}<b>{{ perDayText(pace) }}</b></span>
                <input v-model.number="pace" type="range" min="0.5" max="10" step="0.5" :style="{ '--p': `${((pace - 0.5) / 9.5) * 100}%` }" />
              </label>
              <p class="pf__soft">{{ started ? L(`Bugün devam edersen final ${finishOn}.`, `Continue today and finish on ${finishOn}.`) : L(`Bugün başlarsan final ${finishOn}.`, `Start today and finish on ${finishOn}.`) }}</p>
            </template>
            <template v-else>
              <h3>{{ L("Bitirme süresi", "Completion time") }}</h3>
              <p class="pf__soft">
                {{
                  r.game.kind === "endless"
                    ? L("Bu oyunun tek bir sonu yok, o yüzden bitirme süresi verilmiyor.", "This game has no set ending, so there's no completion time.")
                    : L("Bu oyunun bitirme süresi henüz bilinmiyor.", "Completion time isn't known yet.")
                }}
              </p>
            </template>
            <dl v-if="r.time.main" class="pf__avg">
              <div v-for="t in times.filter((x) => x.v)" :key="t.k"><dt>{{ t.label }}</dt><dd>{{ h(t.v) }}</dd></div>
            </dl>
            <p v-if="r.time.main && r.time.count < 3 && !r.time.manual" class="pf__note">
              {{ L("Ortalamalar az sayıda oyuncunun bildirimine dayanıyor.", "Averages are based on only a few player reports.") }}
            </p>
          </div>
        </PlayFitMedia>
      </div>
    </template>

    <div v-show="compact || tab === 'play'" id="pf-panel-play" :class="{ pf__panel: !compact }" :role="compact ? undefined : 'tabpanel'" :aria-labelledby="compact ? undefined : 'pf-tab-play'">
      <section class="pf__sec pf__input" :data-pick="r.input.pick">
        <div>
          <h3>{{ inputTitle(r, en) }}</h3>
          <ul v-if="reasons.length">
            <li v-for="x in compact ? reasons.slice(0, 2) : reasons" :key="x">{{ x }}</li>
          </ul>
        </div>
        <div class="pf__vs">
          <span :class="{ on: r.input.pick !== 'kbm' }">
            <v-icon icon="mdi-gamepad-variant" size="30" /><b>{{ pctText(r.input.pad) }}</b><small>Gamepad</small>
          </span>
          <i aria-hidden="true"><u :style="{ width: `${r.input.pad}%` }" /></i>
          <span :class="{ on: r.input.pick !== 'pad' }">
            <v-icon icon="mdi-keyboard" size="30" /><b>{{ pctText(100 - r.input.pad) }}</b><small>{{ L("Klavye ve fare", "Mouse & keyboard") }}</small>
          </span>
        </div>
      </section>

      <section class="pf__sec">
        <h3>{{ L("Oyun sana nasıl akacak?", "How will it flow for you?") }}</h3>
        <ol class="pf__flow">
          <li v-for="s in steps" :key="s.title">
            <span class="pf__flow-ic"><v-icon :icon="s.icon" size="20" /></span>
            <div>
              <strong>{{ s.title }} <small>{{ s.when }}</small></strong>
              <p>{{ s.text }}</p>
            </div>
          </li>
        </ol>
      </section>
    </div>

    <template v-if="!compact">
      <div v-show="tab === 'why'" id="pf-panel-why" class="pf__panel pf__why" role="tabpanel" aria-labelledby="pf-tab-why">
      <section v-if="r.likes.length || r.risks.length" class="pf__sec pf__pros">
        <div v-if="r.likes.length">
          <h3>{{ L("Seni çeken yanları", "What will pull you in") }}</h3>
          <ul>
            <li v-for="t in r.likes" :key="t.key">
              <span class="pf__trait" aria-hidden="true"><v-icon :icon="traitIcon(t.key)" size="24" /></span>
              <div>
                <p><strong>{{ traitLabel(t.key, en) }}</strong><b v-if="!r.survey">{{ L(`${t.hours.toLocaleString("tr-TR")} saat`, `${t.hours.toLocaleString("en-US")} hours`) }}</b></p>
                <i v-if="!r.survey" class="pf__love" aria-hidden="true"><u :style="{ width: `${Math.max(4, (t.hours / topHours) * 100)}%` }" /></i>
                <small v-if="r.survey" class="pf__said">{{ t.top ? L(`Sevdiğin ${t.top} oyununda da var`, `Also in ${t.top}, which you love`) : L("Sevdiğini söylemiştin", "You said you like this") }}</small>
                <small v-else><span>{{ L(`${t.games} oyun`, `${t.games} games`) }}</span><span class="pf__fav"><v-icon icon="mdi-heart" size="14" /> {{ t.top }}<span class="sr-only"> ({{ L("favorin", "your favourite") }})</span></span></small>
              </div>
            </li>
          </ul>
        </div>
        <div v-if="r.risks.length" class="pf__cons">
          <h3>{{ L("Dikkat etmen gerekenler", "What to watch out for") }}</h3>
          <ul>
            <li v-for="t in r.risks" :key="t.key">
              <span class="pf__trait" aria-hidden="true"><v-icon :icon="traitIcon(t.key)" size="24" /></span>
              <span><strong>{{ traitLabel(t.key, en) }}</strong>{{ r.survey ? L("Uzak durmak istediğini söylemiştin.", "You said you'd rather avoid this.") : L(`Bu tarzdaki ${t.games} oyununa ortalamadan daha az bağlandın.`, `The ${t.games} games you played in this style held you less than average.`) }}</span>
            </li>
          </ul>
        </div>
      </section>

      <section v-if="r.neighbors.length" class="pf__sec">
        <h3>{{ L("Kütüphanendeki en yakın oyunlar", "Closest games in your library") }}</h3>
        <ul class="pf__near">
          <li v-for="n in r.neighbors" :key="n.id">
            <img v-if="n.cover" :src="n.cover" alt="" width="66" height="88" loading="lazy" />
            <span v-else class="pf__near-none"><v-icon icon="mdi-gamepad-variant" size="20" /></span>
            <div>
              <strong>{{ n.name }}</strong>
              <p>
                <template v-if="r.survey">{{ L("Favori oyunlarından", "One of your favourites") }}</template>
                <template v-else>{{ h(n.hours) }}</template><template v-if="n.got"> · {{ n.total ? `${n.got}/${n.total}` : n.got }} {{ L("başarım", "achievements") }}</template>
              </p>
              <small>{{ traitList(n.shared, en).join(", ") }}</small>
            </div>
            <b>{{ L(`%${n.match} benzer`, `${n.match}% match`) }}</b>
          </li>
        </ul>
      </section>

      <section class="pf__sec">
        <h3>{{ L("Puan nereden geliyor?", "Where does the score come from?") }}</h3>
        <dl class="pf__parts">
          <div v-for="p in parts" :key="p.k">
            <dt>{{ p.label }}</dt>
            <dd><i aria-hidden="true"><u :style="{ width: `${p.v! * 10}%` }" /></i><b>{{ p.v!.toLocaleString(en ? "en-US" : "tr-TR") }}</b></dd>
          </div>
        </dl>
        <p class="pf__note">
          {{ r.survey ? L("Puan bir tahmindir; anket cevaplarına göre hesaplandı. Platformlarını bağlarsan oynama sürelerin ve başarımlarınla çok daha isabetli olur. Süreler IGDB ortalamasıdır.", "The score is an estimate based on your survey answers. Link your platforms for a far more accurate one. Times are IGDB averages.") : L("Puan bir tahmindir; en çok vakit geçirdiğin ve en çok başarım açtığın oyunlara göre hesaplanır. Süreler IGDB ortalamasıdır.", "The score is an estimate based on the games you spent the most time and earned the most achievements in. Times are IGDB averages.") }}
        </p>
      </section>
      </div>
      <div v-show="tab === 'stores'" id="pf-panel-stores" class="pf__panel" role="tabpanel" aria-labelledby="pf-tab-stores">
        <PlayFitStores :game="r.game" @cheapest="cheapest = $event" />
      </div>
    </template>
  </article>
</template>

<style scoped>
.pf {
  --tone: var(--brand-52);
  overflow: hidden;
  border: 1px solid rgb(var(--tone) / 0.3);
  border-radius: 1.4rem;
  background: color-mix(in srgb, #0b1120 var(--dk), #fff);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  text-align: left;
}
.pf[data-tone="good"] { --tone: 56 189 248; }
.pf[data-tone="ok"] { --tone: 251 191 36; }
.pf[data-tone="low"] { --tone: 251 113 133; }
.pf h2, .pf h3, .pf p, .pf ul, .pf ol, .pf dl, .pf dd { margin: 0; padding: 0; }
.pf ul, .pf ol { list-style: none; }

.pf__hero {
  position: relative;
  display: grid;
  grid-template-columns: 10.5rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 1.6rem;
  padding: 1.6rem;
  isolation: isolate;
}
/* Açık temada hero koyu kalır: ana ton koyu zeminde okunan maviye döner */
html:not(.dark) .pf:not([data-tone="good"]):not([data-tone="ok"]):not([data-tone="low"]) .pf__hero { --tone: 96 165 250; }
.pf__bg { position: absolute; inset: 0; z-index: -1; overflow: hidden; }
.pf__bg img { width: 100%; height: 100%; object-fit: cover; filter: blur(36px) saturate(1.4); transform: scale(1.25); opacity: 0.45; }
.pf__bg::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, rgb(11 17 32 / 0.55), rgb(11 17 32 / 0.88)), linear-gradient(0deg, #0b1120, transparent 45%); }
.pf__cover { width: 100%; height: auto; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 0.9rem; box-shadow: 0 18px 40px rgb(0 0 0 / calc(0.5 * var(--sh))); }
.pf__cover--none { display: grid; place-items: center; background: rgb(var(--ink) / 0.06); }
.pf__head h2 { font-size: clamp(1.4rem, 1.1rem + 1.3vw, 2.1rem); font-weight: 800; line-height: 1.15; color: color-mix(in oklab, #fff var(--tn), #0f172a); text-wrap: balance; }
.pf__meta { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.6rem !important; }
.pf__meta span { padding: 0.2rem 0.6rem; border-radius: 99px; background: rgb(var(--ink) / 0.1); font-size: 0.76rem; font-weight: 600; }
.pf__verdict { display: block; margin-top: 1rem; color: rgb(var(--tone)); font-size: 1.25rem; font-weight: 800; }
.pf__sum { max-width: 58ch; margin-top: 0.3rem !important; color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); line-height: 1.55; }
.pf__conf { margin-top: 0.5rem !important; color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220); font-size: 0.84rem; }

.pf__picked { display: flex; align-items: center; gap: 0.4rem; margin-top: 0.7rem; color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt)); font-size: 0.92rem; font-weight: 700; }
.pf__score { position: relative; display: grid; justify-items: center; width: 10rem; }
.pf__score svg { width: 9.5rem; transform: rotate(-90deg); }
.pf__ring-bg, .pf__ring { fill: none; stroke-width: 9; }
.pf__ring-bg { stroke: rgb(var(--ink) / calc(0.1 + var(--ia))); }
.pf__ring { stroke: rgb(var(--tone)); stroke-linecap: round; filter: drop-shadow(0 0 6px rgb(var(--tone) / 0.55)); animation: pf-ring 1.1s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes pf-ring { from { stroke-dashoffset: var(--from); } }
.pf__score span { position: absolute; top: 4.75rem; display: grid; justify-items: center; line-height: 1; transform: translateY(-50%); }
.pf__score span strong { font-size: 2.7rem; font-weight: 900; color: color-mix(in oklab, #fff var(--tn), #0f172a); font-variant-numeric: tabular-nums; }
.pf__score:focus-visible { border-radius: 1rem; outline: 2px solid rgb(var(--tone)); }
.pf__score em { margin-top: 0.5rem; font-size: 0.84rem; font-style: normal; font-weight: 700; color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); }

.pf__warn { display: flex; gap: 0.5rem; align-items: center; margin: 0 1.6rem 0.4rem !important; padding: 0.6rem 0.8rem !important; border-radius: 0.7rem; background: rgb(251 191 36 / 0.12); color: color-mix(in oklab, #fde68a var(--ck), #715f09); font-size: 0.86rem; }
.pf__sec { padding: 1.4rem 1.6rem; border-top: 1px solid rgb(var(--ink) / 0.07); }
.pf__about p { margin: 0; line-height: 1.65; font-size: 0.95rem; color: color-mix(in oklab, #cbd5e1 var(--tk), #1e293b); white-space: pre-line; }
.pf__about p.clamp { display: -webkit-box; -webkit-line-clamp: 9; -webkit-box-orient: vertical; overflow: hidden; }
.pf__about h4 { margin: 0.9rem 0 0.35rem; font-size: 0.9rem; font-weight: 800; }
.pf__aboutFoot { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; margin-top: 0.6rem; }
.pf__aboutFoot button { display: inline-flex; align-items: center; gap: 0.2rem; font-size: 0.82rem; font-weight: 700; color: inherit; opacity: 0.85; }
.pf__aboutFoot small { display: inline-flex; align-items: center; gap: 0.25rem; margin-left: auto; font-size: 0.72rem; opacity: 0.55; }
.pf__sec h3, .pf__about h3 { margin-bottom: 0.9rem; font-size: 1.08rem; font-weight: 800; color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.pf__note { margin-top: 0.75rem !important; color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220); font-size: 0.84rem; line-height: 1.5; }

.pf__times { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: 0.7rem; }
.pf__times li { --c: var(--brand-52); padding: 0.9rem 1rem; border-radius: 0.9rem; background: rgb(var(--c) / 0.1); }
.pf__times li[data-k="extra"] { --c: 96 165 250; }
.pf__times li[data-k="full"] { --c: 192 132 252; }
.pf__times li[data-k="you"] { --c: 251 191 36; }
.pf__times small { display: block; color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.82rem; font-weight: 600; }
.pf__times strong { display: block; margin-top: 0.2rem; color: color-mix(in oklab, rgb(var(--c)) var(--tk), #0b1220); font-size: 1.65rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.pf__times li > .v-icon { float: right; color: color-mix(in oklab, rgb(var(--c)) var(--tk), #0b1220); }
/* Üst alan: solda metin, sağda oyunun görseli */
.pf__top { position: relative; isolation: isolate; display: grid; justify-items: start; gap: 0.9rem; min-height: 27rem; align-content: center; padding: 2.4rem 2.2rem 2.6rem; background: #0b1120; }
.pf__art { position: absolute; inset: 0 0 0 30%; z-index: -1; overflow: hidden; }
.pf__art img { width: 100%; height: 100%; object-fit: cover; object-position: center 25%; animation: pf-in 0.6s ease-out; }
.pf__art::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, #0b1120 0%, rgb(11 17 32 / 0.72) 28%, rgb(11 17 32 / 0.1) 65%), linear-gradient(0deg, #0b1120 0%, transparent 28%); }
html:not(.dark) .pf:not([data-tone="good"]):not([data-tone="ok"]):not([data-tone="low"]) .pf__top { --tone: 96 165 250; }
@keyframes pf-in { from { opacity: 0; } }
.pf__top h2 { max-width: 18ch; color: #fff; font-size: clamp(2rem, 1.3rem + 2.6vw, 3.7rem); font-weight: 900; line-height: 1.04; letter-spacing: -0.025em; text-wrap: balance; }
.pf__facts { display: flex; flex-wrap: wrap; gap: 0.2rem 1.3rem; color: #cbd5e1; font-size: 0.95rem; font-weight: 600; }
.pf__joy { display: flex; align-items: center; gap: 1.2rem; max-width: 40rem; margin-top: 0.5rem; }
.pf__dial { position: relative; flex: none; width: 6rem; height: 6rem; }
.pf__dial svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.pf__dial strong { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; font-size: 1.85rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.pf__joyt { color: #fff; font-size: 1.15rem; font-weight: 800; }
.pf__joy p { margin-top: 0.2rem; color: #dbe4f0; line-height: 1.5; }
.pf__joy small { display: block; margin-top: 0.3rem; color: #a9b7ca; font-size: 0.82rem; line-height: 1.45; }
.pf__acts { display: flex; flex-wrap: wrap; gap: 0.7rem; margin-top: 0.5rem; }
.pf__act { display: inline-flex; align-items: center; gap: 0.45rem; min-height: 3rem; padding: 0 1.3rem; border: 1px solid rgb(255 255 255 / 0.22); border-radius: 0.8rem; background: rgb(15 23 42 / 0.75); color: #fff; font-weight: 800; transition: background 0.18s ease; }
.pf__act:hover { background: rgb(30 41 59 / 0.95); }
.pf__act--main { border-color: transparent; background: rgb(var(--tone)); color: #06110c; }
.pf__act--main:hover { background: color-mix(in srgb, rgb(var(--tone)) 86%, #fff); }
.pf__act:disabled { cursor: default; opacity: 0.8; }
.pf__fail { color: #fda4af; font-size: 0.88rem; }

.pf__tabs { display: flex; gap: 2rem; margin: 0 2.2rem; overflow-x: auto; border-bottom: 1px solid rgb(var(--ink) / 0.12); scrollbar-width: none; scroll-margin-top: 5rem; }
.pf__tabs button { flex: none; min-height: 3.2rem; border-bottom: 3px solid transparent; color: color-mix(in oklab, #a9b7ca var(--tk), #0b1220); font-weight: 700; transition: color 0.18s ease; }
.pf__tabs button:hover { color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.pf__tabs button[aria-selected="true"] { border-color: rgb(var(--tone)); color: color-mix(in oklab, rgb(var(--tone)) var(--tk), #0b1220); }
.pf :is(.pf__act, .pf__tabs button):focus-visible { outline: 2px solid rgb(var(--tone)); outline-offset: -2px; }
.pf__panel { padding: 1.8rem 2.2rem 2.2rem; }
.pf__panel .pf__sec { padding: 0; border: 0; }
.pf__panel .pf__sec + .pf__sec { margin-top: 2.4rem; }

.pf__tempo { margin-top: 1.6rem; padding: 1.4rem 1.5rem; border-radius: 1.1rem; background: rgb(var(--ink) / 0.055); }
.pf__tempo h3 { font-size: 1.02rem; font-weight: 800; }
.pf__big { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 0.7rem; margin-top: 0.4rem !important; }
.pf__big strong { color: color-mix(in oklab, rgb(var(--tone)) var(--tk), #0b1220); font-size: 2.3rem; font-weight: 900; line-height: 1.15; font-variant-numeric: tabular-nums; }
.pf__big span, .pf__soft { color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.92rem; line-height: 1.5; }
.pf__slide { display: block; margin: 0.9rem 0 0.5rem; }
.pf__slide span { display: flex; justify-content: space-between; gap: 1rem; font-size: 0.9rem; }
.pf__slide input { width: 100%; height: 2.2rem; appearance: none; background: none; cursor: pointer; }
.pf__slide input::-webkit-slider-runnable-track { height: 6px; border-radius: 99px; background: linear-gradient(90deg, rgb(var(--tone)) var(--p), rgb(var(--ink) / 0.18) var(--p)); }
.pf__slide input::-moz-range-track { height: 6px; border-radius: 99px; background: linear-gradient(90deg, rgb(var(--tone)) var(--p), rgb(var(--ink) / 0.18) var(--p)); }
.pf__slide input::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; margin-top: -7px; border: 4px solid rgb(var(--tone)); border-radius: 50%; background: #fff; }
.pf__slide input::-moz-range-thumb { width: 12px; height: 12px; border: 4px solid rgb(var(--tone)); border-radius: 50%; background: #fff; }
.pf__slide input:focus-visible { border-radius: 0.5rem; outline: 2px solid rgb(var(--tone)); }
.pf__avg { display: grid; gap: 0.5rem; margin-top: 1rem !important; padding-top: 1rem !important; border-top: 1px solid rgb(var(--ink) / 0.12); font-size: 0.9rem; }
.pf__avg > div { display: flex; justify-content: space-between; gap: 1rem; }
.pf__avg dt { color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); }
.pf__avg dd { font-weight: 800; font-variant-numeric: tabular-nums; }

.pf__input { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 1.5rem; }
.pf__input h3 { margin-bottom: 0.5rem; }
.pf__input ul { display: grid; gap: 0.35rem; color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.92rem; line-height: 1.5; }
.pf__vs { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 1rem; }
.pf__vs span { display: grid; justify-items: center; gap: 0.1rem; min-width: 5.5rem; color: color-mix(in oklab, #64748b var(--tk), #0b1220); }
.pf__vs span b { font-size: 1.15rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.pf__vs span small { font-size: 0.76rem; font-weight: 600; color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220); text-align: center; }
.pf__vs span.on { color: color-mix(in oklab, #a78bfa var(--ck), #6845b5); }
.pf__vs span.on ~ span.on { color: color-mix(in oklab, #38bdf8 var(--ck), #03698f); }
.pf__input[data-pick="kbm"] .pf__vs span.on { color: color-mix(in oklab, #38bdf8 var(--ck), #03698f); }
.pf__vs > i { height: 0.55rem; overflow: hidden; border-radius: 99px; background: #38bdf8; }
.pf__vs u { display: block; height: 100%; background: #a78bfa; border-right: 2px solid #0b1120; }

.pf__flow { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.4rem; }
.pf__flow li { position: relative; }
/* Çizgi uçtan uca: başlangıç solda, orta ortada, final en sağda */
.pf__flow li::before { content: ""; position: absolute; top: 1.2rem; height: 2px; background: rgb(var(--tone) / 0.3); }
.pf__flow li:first-child::before { left: 3rem; right: -0.7rem; }
.pf__flow li:nth-child(2)::before { left: -0.7rem; right: -0.7rem; background: linear-gradient(90deg, rgb(var(--tone) / 0.3) calc(50% - 1.8rem), transparent 0 calc(50% + 1.8rem), rgb(var(--tone) / 0.3) 0); }
.pf__flow li:last-child::before { left: -0.7rem; right: 3rem; }
.pf__flow li:nth-child(2) { text-align: center; }
.pf__flow li:nth-child(2) .pf__flow-ic { margin-inline: auto; }
.pf__flow li:last-child { text-align: right; }
.pf__flow li:last-child .pf__flow-ic { margin-left: auto; }
.pf__flow-ic { display: grid; place-items: center; width: 2.4rem; height: 2.4rem; border-radius: 50%; background: rgb(var(--tone) / 0.16); color: rgb(var(--tone)); }
.pf__flow strong { display: block; margin-top: 0.7rem; color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.pf__flow strong small { margin-left: 0.3rem; color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220); font-size: 0.82rem; font-weight: 600; }
.pf__flow p { margin-top: 0.3rem; color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.92rem; line-height: 1.55; }

.pf__near { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.7rem; }
.pf__near li { display: grid; grid-template-columns: 3.6rem minmax(0, 1fr) auto; align-items: center; gap: 0.85rem; padding: 0.6rem; border-radius: 0.9rem; background: rgb(var(--ink) / 0.045); }
.pf__near img, .pf__near-none { width: 100%; height: auto; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 0.55rem; }
.pf__near-none { display: grid; place-items: center; background: rgb(var(--ink) / 0.08); }
.pf__near strong { color: color-mix(in oklab, #f8fafc var(--tn), #0f172a); line-height: 1.3; }
.pf__near p { color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.86rem; }
.pf__near small { color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220); font-size: 0.78rem; }
.pf__near b { padding-right: 0.3rem; color: rgb(var(--tone)); font-size: 0.82rem; white-space: nowrap; }

.pf__pros { display: grid; gap: 1.5rem; }
.pf__pros ul { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.7rem; }
.pf__pros li:last-child:nth-child(odd) { grid-column: 1 / -1; }
.pf__pros li { --c: var(--brand-52); display: flex; align-items: center; gap: 0.9rem; min-width: 0; padding: 0.85rem 1rem; border-radius: 0.9rem; background: rgb(var(--c) / 0.09); }
.pf__pros li:nth-child(4n + 2) { --c: 96 165 250; }
.pf__pros li:nth-child(4n + 3) { --c: 192 132 252; }
.pf__pros li:nth-child(4n) { --c: 34 211 238; }
.pf__pros .pf__cons li { --c: 251 191 36; }
.pf__trait { display: grid; flex: none; place-items: center; width: 3rem; height: 3rem; border-radius: 0.8rem; background: rgb(var(--c) / 0.18); color: color-mix(in oklab, rgb(var(--c)) var(--tk), #0b1220); }
.pf__pros li > div { flex: 1; min-width: 0; }
.pf__pros li p { display: flex; align-items: baseline; justify-content: space-between; gap: 0.75rem; margin: 0; }
.pf__pros li strong { color: color-mix(in oklab, #f8fafc var(--tn), #0f172a); }
.pf__pros li p b { color: color-mix(in oklab, rgb(var(--c)) var(--tk), #0b1220); font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pf__pros li small { display: flex; justify-content: space-between; gap: 0.75rem; color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.84rem; white-space: nowrap; }
.pf__fav { overflow: hidden; text-overflow: ellipsis; }
.pf__fav .v-icon { color: color-mix(in oklab, rgb(var(--c)) var(--tk), #0b1220); }
.pf__pros li small.pf__said { white-space: normal; line-height: 1.4; }
.pf__love { display: block; height: 0.35rem; margin: 0.45rem 0 0.5rem; overflow: hidden; border-radius: 99px; background: rgb(var(--ink) / 0.1); }
.pf__love u { display: block; height: 100%; border-radius: inherit; background: rgb(var(--c)); transform-origin: left; animation: pf-love 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) backwards; }
.pf__cons li > span:last-child { color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.9rem; line-height: 1.45; }
.pf__cons li strong { display: block; }
@keyframes pf-love { from { transform: scaleX(0); } }
@media (prefers-reduced-motion: reduce) { .pf__love u { animation: none; } }

.pf__parts { display: grid; gap: 0.6rem; }
.pf__parts > div { display: grid; grid-template-columns: minmax(0, 15rem) minmax(0, 1fr); align-items: center; gap: 1rem; }
.pf__parts dt { color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.9rem; }
.pf__parts dd { display: flex; align-items: center; gap: 0.8rem; }
.pf__parts i { flex: 1; height: 0.5rem; overflow: hidden; border-radius: 99px; background: rgb(var(--ink) / 0.1); }
.pf__parts u { display: block; height: 100%; border-radius: inherit; background: rgb(var(--tone)); }
.pf__parts b { min-width: 2rem; text-align: right; font-variant-numeric: tabular-nums; }

@media (max-width: 860px) {
  .pf__hero { grid-template-columns: 7rem minmax(0, 1fr); align-items: start; gap: 1rem; padding: 1.1rem; }
  .pf__score { grid-column: 1 / -1; justify-self: center; }
  .pf__input, .pf__near { grid-template-columns: minmax(0, 1fr); }
  .pf__flow { grid-template-columns: minmax(0, 1fr); gap: 1.1rem; }
  .pf__flow li:nth-child(n) { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.85rem; text-align: left; }
  .pf__flow li:nth-child(n) .pf__flow-ic { margin: 0; }
  .pf__flow li:nth-child(n)::before { top: 2.6rem; bottom: -0.9rem; left: 1.15rem; right: auto; width: 2px; height: auto; background: rgb(var(--tone) / 0.3); }
  .pf__flow li:last-child::before { display: none; }
  .pf__flow strong { margin-top: 0.4rem; }
  .pf__sec { padding: 1.2rem 1.1rem; }
  .pf__warn { margin-inline: 1.1rem !important; }
  .pf__tabs { gap: 1.4rem; margin-inline: 1.1rem; }
  .pf__panel { padding: 1.4rem 1.1rem 1.6rem; }
}
/* Telefon: kapak üstte, yazılar altında ortalı */
@media (max-width: 600px) {
  .pf__top { min-height: 0; padding: 12.5rem 1.1rem 1.6rem; }
  .pf__art { inset: 0 0 auto; height: 17rem; }
  .pf__art::after { background: linear-gradient(0deg, #0b1120 2%, rgb(11 17 32 / 0.15) 75%); }
  .pf__joy { align-items: flex-start; gap: 0.9rem; }
  .pf__dial { width: 4.8rem; height: 4.8rem; }
  .pf__dial strong { font-size: 1.45rem; }
  .pf__hero { grid-template-columns: minmax(0, 1fr); justify-items: center; padding: 1.5rem 1.1rem; text-align: center; }
  .pf__cover { width: 9.5rem; }
  .pf__meta, .pf__picked { justify-content: center; }
}
@media (max-width: 480px) {
  .pf__times { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pf__pros ul { grid-template-columns: minmax(0, 1fr); }
  .pf__parts > div { grid-template-columns: minmax(0, 1fr); gap: 0.3rem; }
  .pf__vs { gap: 0.6rem; }
  .pf__vs span { min-width: 4.4rem; }
}
@media (prefers-reduced-motion: reduce) {
  .pf__ring, .pf__art img { animation: none; }
}
</style>
