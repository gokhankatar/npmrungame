<script setup lang="ts">
/** Zevk anketi: platformu bağlı olmayan oyuncuyu 7 kısa adımda tanır. Saklama ve analiz sayfanın işi. */
import { resolveGameCardImage } from "~/composables/data/handleData";
import {
  emptyTaste,
  TASTE_MAX_FAVS,
  TASTE_MIN_LOVE,
  TASTE_PLATFORMS,
  TASTE_STYLES,
  TASTE_WORLDS,
  type Taste,
  type TasteCard,
} from "~/utils/play-fit/playFitTaste";
import { artUrl, GENDER_ART, TASTE_FACES, tasteArt, type TasteGender } from "~/utils/play-fit/playFitTasteFaces";

const props = defineProps<{ initial?: Taste | null; demo?: boolean }>();
const emit = defineEmits<{ done: [Taste]; close: [] }>();

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (tr: string, e: string) => (en.value ? e : tr);

const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const t = reactive<Taste>({ ...emptyTaste(), ...copy(props.initial || {}) });
const STEPS = computed(() => [
  { key: "who", icon: "mdi-account-heart", title: L("Önce seni tanıyalım", "First, about you"), text: L("Kartlardaki görselleri buna göre seçeriz, önerilerini etkilemez.", "We use this to choose the card images. It doesn't affect your recommendations.") },
  { key: "love", icon: "mdi-heart", title: L("Ne tarz oyunlar seversin?", "What kind of games do you love?"), text: L(`En az ${TASTE_MIN_LOVE} kart seç. Ne kadar çok seçersen o kadar iyi tanırız.`, `Pick at least ${TASTE_MIN_LOVE}. The more you pick, the better we know you.`) },
  { key: "avoid", icon: "mdi-thumb-down-outline", title: L("Hangilerinden hoşlanmazsın?", "What do you stay away from?"), text: L("Bunları sana önermeyiz. Yoksa boş geç.", "We won't recommend these. Skip if there are none.") },
  { key: "worlds", icon: "mdi-earth", title: L("Nasıl dünyalarda geçsin?", "What kind of worlds?"), text: L("Seni içine çeken atmosferleri seç.", "Choose the settings that pull you in.") },
  { key: "favs", icon: "mdi-trophy", title: L("Çok sevdiğin oyunlar var mı?", "Any games you loved?"), text: L(`En fazla ${TASTE_MAX_FAVS} oyun seç. En güçlü ipucu bu: benzerlerini ararız.`, `Pick up to ${TASTE_MAX_FAVS}. It's our strongest clue: we'll look for similar ones.`) },
  { key: "habits", icon: "mdi-controller-classic", title: L("Nasıl oynarsın?", "How do you play?"), text: L("Üç kısa soru.", "Three quick questions.") },
  { key: "platforms", icon: "mdi-desktop-tower-monitor", title: L("Nerede oynuyorsun?", "Where do you play?"), text: L("Yalnızca bu cihazlarda olan oyunları öneririz.", "We'll only suggest games available on these.") },
]);
const step = ref(0);
const cur = computed(() => STEPS.value[step.value]!);
const last = computed(() => step.value === STEPS.value.length - 1);
const canNext = computed(() =>
  cur.value.key === "love" ? t.love.length >= TASTE_MIN_LOVE : cur.value.key === "platforms" ? t.platforms.length > 0 : true
);
const picked = computed(
  () => ({ who: t.gender ? [1] : [], love: t.love, avoid: t.avoid, worlds: t.worlds, favs: t.favs, habits: [], platforms: t.platforms })[cur.value.key]?.length || 0
);

const GENDERS = computed(() => [
  { v: "f" as TasteGender, art: GENDER_ART.f, icon: "mdi-gender-female", name: L("Kadın", "Woman") },
  { v: "m" as TasteGender, art: GENDER_ART.m, icon: "mdi-gender-male", name: L("Erkek", "Man") },
  { v: "" as TasteGender, art: GENDER_ART.x, icon: "mdi-controller-classic", name: L("Belirtmek istemiyorum", "Prefer not to say") },
]);
function setGender(v: TasteGender) {
  t.gender = v;
  void go(1);
}
/** "Uzak dur" adımında birinci ağızdan övgü cümlesi ters düşer: orada kısa ad yazılır */
const faceOf = (c: TasteCard) => {
  const f = TASTE_FACES[c.key];
  if (!f || cur.value.key === "avoid") return { title: en.value ? c.nameEn : c.name, text: en.value ? c.hintEn : c.hint, tag: "" };
  return { title: en.value ? f.sayEn : f.say, text: en.value ? f.moreEn : f.more, tag: en.value ? c.nameEn : c.name };
};

const root = ref<HTMLElement | null>(null);
const back = ref(false);
async function go(to: number) {
  back.value = to < step.value;
  step.value = to;
  page.value = 1;
  await nextTick();
  root.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}
function next() {
  if (!canNext.value) return;
  if (last.value) emit("done", copy(t));
  else void go(step.value + 1);
}

const cards = computed<TasteCard[]>(() =>
  cur.value.key === "love"
    ? TASTE_STYLES
    : cur.value.key === "avoid"
      ? TASTE_STYLES.filter((c) => !t.love.includes(c.key))
      : cur.value.key === "worlds"
        ? TASTE_WORLDS
        : []
);
/** Kart çok olunca sayfalanır; seçimler sayfa değişince kalır */
const PER_PAGE = 12;
const page = ref(1);
const pageCount = computed(() => Math.ceil(cards.value.length / PER_PAGE));
const pageCards = computed(() => cards.value.slice((page.value - 1) * PER_PAGE, page.value * PER_PAGE));
function setPage(n: number) {
  page.value = n;
  root.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}
const listOf = () => (cur.value.key === "avoid" ? t.avoid : cur.value.key === "worlds" ? t.worlds : t.love);
const isOn = (key: string) => listOf().includes(key);
function flip(list: string[], key: string) {
  const i = list.indexOf(key);
  if (i >= 0) list.splice(i, 1);
  else list.push(key);
}
function toggle(key: string) {
  flip(listOf(), key);
  // Sevdiği tarz aynı anda "uzak dur" listesinde kalmasın
  if (cur.value.key === "love") t.avoid = t.avoid.filter((x) => !t.love.includes(x));
}

/* ---- favori oyunlar ---- */
type Game = { id: number; name: string; cover: string };
const POPULAR: Game[] = (
  [
    [1942, "The Witcher 3", "coaarl"],
    [121, "Minecraft", "coa77e"],
    [1020, "GTA V", "co2lbd"],
    [3212, "The Sims 4", "co3h3l"],
    [119133, "Elden Ring", "co4jni"],
    [17000, "Stardew Valley", "coa93h"],
    [25076, "Red Dead Redemption 2", "co1q1f"],
    [242408, "Counter-Strike 2", "coaczd"],
    [204350, "The Last of Us", "coa1gq"],
    [109462, "Animal Crossing", "co3wls"],
    [141503, "Forza Horizon 5", "co3ofx"],
    [19560, "God of War", "cobkt6"],
    [136625, "Hogwarts Legacy", "coaav6"],
    [135243, "It Takes Two", "cob22v"],
    [308698, "EA Sports FC 25", "coa755"],
    [228349, "Infinity Nikki", "codgun"],
    [119171, "Baldur's Gate 3", "co670h"],
    [974, "Resident Evil 4", "co2wk8"],
    [7599, "Life is Strange", "co1r8e"],
    [14593, "Hollow Knight", "cobfzp"],
  ] as [number, string, string][]
).map(([id, name, c]) => ({ id, name, cover: `https://images.igdb.com/igdb/image/upload/t_cover_big/${c}.jpg` }));
/** Aramadan seçilenlerin adı ve kapağı (popüler listede olmayabilir) */
const known = ref<Game[]>([]);
const query = ref("");
const hits = ref<Game[] | null>(null);
const searching = ref(false);
const searchFailed = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;
watch(query, (v) => {
  clearTimeout(timer);
  const my = ++seq;
  const q = v.trim();
  searchFailed.value = false;
  if (q.length < 2) {
    hits.value = null;
    searching.value = false;
    return;
  }
  searching.value = true;
  timer = setTimeout(async () => {
    let found: Game[] = [];
    let failed = false;
    try {
      const r = await $fetch<{ results?: any[]; source?: string }>("/api/search-games", { query: { search: q, page: 1 } });
      // Yedek kaynağın kimlikleri IGDB değil
      if (r?.source === "rawg") failed = true;
      else
        found = (r?.results || [])
          .filter((g) => Number(g?.id) > 0 && g?.name)
          .slice(0, 10)
          .map((g) => ({ id: Number(g.id), name: g.name, cover: resolveGameCardImage(g) }));
    } catch {
      failed = true;
    }
    if (my !== seq) return;
    hits.value = found;
    searchFailed.value = failed;
    searching.value = false;
  }, 350);
});
onUnmounted(() => clearTimeout(timer));
const shown = computed(() => {
  if (hits.value) return hits.value;
  const extra = known.value.filter((g) => t.favs.includes(g.id) && !POPULAR.some((p) => p.id === g.id));
  return [...extra, ...POPULAR];
});
function toggleFav(g: Game) {
  if (t.favs.includes(g.id)) t.favs = t.favs.filter((x) => x !== g.id);
  else if (t.favs.length < TASTE_MAX_FAVS) {
    t.favs.push(g.id);
    if (!known.value.some((x) => x.id === g.id)) known.value.push(g);
    query.value = "";
  }
}

/* ---- alışkanlıklar ---- */
const HABITS = computed(() => [
  {
    key: "play" as const,
    title: L("Kiminle oynarsın?", "Who do you play with?"),
    opts: [
      { v: "solo", icon: "mdi-account", name: L("Tek başıma", "Solo") },
      { v: "friends", icon: "mdi-account-group", name: L("Arkadaşlarımla", "With friends") },
      { v: "online", icon: "mdi-earth", name: L("Online rakiplerle", "Online") },
      { v: "any", icon: "mdi-infinity", name: L("Fark etmez", "Any") },
    ],
  },
  {
    key: "length" as const,
    title: L("Ne kadar uzun olsun?", "How long should it be?"),
    opts: [
      { v: "short", icon: "mdi-flash", name: L("Kısa, 10 saate kadar", "Short, up to 10 h") },
      { v: "mid", icon: "mdi-timer-sand", name: L("Orta, 10-35 saat", "Medium, 10-35 h") },
      { v: "long", icon: "mdi-map-marker-path", name: L("Uzun, dolu dolu", "Long and packed") },
      { v: "any", icon: "mdi-infinity", name: L("Fark etmez", "Any") },
    ],
  },
  {
    key: "challenge" as const,
    title: L("Zorluk nasıl olsun?", "How challenging?"),
    opts: [
      { v: "easy", icon: "mdi-coffee-outline", name: L("Rahatlatsın", "Relaxing") },
      { v: "mid", icon: "mdi-scale-balance", name: L("Dengeli olsun", "Balanced") },
      { v: "hard", icon: "mdi-skull", name: L("Beni zorlasın", "Push me") },
    ],
  },
]);
const setHabit = (key: "play" | "length" | "challenge", v: string) => Object.assign(t, { [key]: v });
</script>

<template>
  <section ref="root" class="ts" :data-step="cur.key" aria-labelledby="ts-title">
    <header class="ts__top">
      <div class="ts__bar">
        <button
          v-for="(s, i) in STEPS"
          :key="s.key"
          type="button"
          :class="{ done: i < step, on: i === step }"
          :disabled="i > step"
          :aria-label="s.title"
          :aria-current="i === step ? 'step' : undefined"
          @click="go(i)"
        >
          <i />
        </button>
      </div>
      <span>{{ step + 1 }}/{{ STEPS.length }}</span>
      <button type="button" class="ts__x" :aria-label="L('Anketi kapat', 'Close survey')" @click="emit('close')"><v-icon icon="mdi-close" size="20" /></button>
    </header>

    <Transition :name="back ? 'ts-back' : 'ts-next'" mode="out-in">
      <div :key="cur.key">
        <div class="ts__head">
          <span class="ts__ico" aria-hidden="true"><v-icon :icon="cur.icon" size="28" /></span>
          <div>
            <h2 id="ts-title">{{ cur.title }}</h2>
            <p>{{ cur.text }}</p>
          </div>
        </div>

        <ul v-if="cur.key === 'who'" class="ts__who">
          <li v-for="(g, i) in GENDERS" :key="g.icon" :style="{ '--i': i }">
            <button type="button" :aria-pressed="!!t.gender && t.gender === g.v" @click="setGender(g.v)">
              <img :src="artUrl(g.art)" alt="" width="569" height="320" />
              <strong><v-icon :icon="g.icon" size="24" /> {{ g.name }}</strong>
            </button>
          </li>
        </ul>

        <ul v-else-if="cards.length" class="ts__cards ts__cards--art">
          <li v-for="(c, i) in pageCards" :key="c.key" :style="{ '--i': i }">
            <button type="button" :aria-pressed="isOn(c.key)" @click="toggle(c.key)">
              <span class="ts__art">
                <img :src="tasteArt(c.key, t.gender)" alt="" width="569" height="320" loading="lazy" />
                <em v-if="faceOf(c).tag">{{ faceOf(c).tag }}</em>
              </span>
              <span class="ts__cico"><v-icon :icon="c.icon" size="22" /></span>
              <strong>{{ faceOf(c).title }}</strong>
              <small>{{ faceOf(c).text }}</small>
              <v-icon v-if="isOn(c.key)" :icon="cur.key === 'avoid' ? 'mdi-close-circle' : 'mdi-check-circle'" size="22" class="ts__tick" />
            </button>
          </li>
        </ul>

        <div v-if="pageCount > 1" class="ts__pager">
          <p>{{ L(`${cards.length} karttan ${(page - 1) * PER_PAGE + 1}-${Math.min(page * PER_PAGE, cards.length)} arası`, `${(page - 1) * PER_PAGE + 1}-${Math.min(page * PER_PAGE, cards.length)} of ${cards.length} cards`) }}</p>
          <v-pagination :model-value="page" :length="pageCount" :total-visible="5" density="comfortable" active-color="success" rounded="circle" @update:model-value="setPage" />
        </div>

        <template v-if="cur.key === 'favs'">
          <label class="ts__search">
            <v-icon icon="mdi-magnify" size="22" />
            <input v-model="query" type="search" autocomplete="off" :placeholder="L('Listede yoksa ara', 'Not listed? Search')" :aria-label="L('Oyun ara', 'Search for a game')" />
            <v-progress-circular v-if="searching" indeterminate size="18" width="2" />
          </label>
          <p v-if="searchFailed" class="ts__hint">{{ L("Arama şu an çalışmıyor, listeden seçebilirsin.", "Search isn't working right now; pick from the list.") }}</p>
          <p v-else-if="hits && !hits.length && !searching" class="ts__hint">{{ L("Bu isimde oyun bulamadık. Orijinal adıyla dene.", "No game found. Try its original name.") }}</p>
          <ul class="ts__games">
            <li v-for="g in shown" :key="g.id">
              <button type="button" :aria-pressed="t.favs.includes(g.id)" :disabled="!t.favs.includes(g.id) && t.favs.length >= TASTE_MAX_FAVS" @click="toggleFav(g)">
                <img :src="g.cover" alt="" width="264" height="352" loading="lazy" />
                <span>{{ g.name }}</span>
                <v-icon v-if="t.favs.includes(g.id)" icon="mdi-check-circle" size="26" class="ts__tick" />
              </button>
            </li>
          </ul>
        </template>

        <div v-else-if="cur.key === 'habits'" class="ts__habits">
          <fieldset v-for="h in HABITS" :key="h.key">
            <legend>{{ h.title }}</legend>
            <div>
              <button v-for="o in h.opts" :key="o.v" type="button" :aria-pressed="t[h.key] === o.v" @click="setHabit(h.key, o.v)">
                <v-icon :icon="o.icon" size="22" /> {{ o.name }}
              </button>
            </div>
          </fieldset>
        </div>

        <ul v-else-if="cur.key === 'platforms'" class="ts__cards ts__cards--big">
          <li v-for="(p, i) in TASTE_PLATFORMS" :key="p.key" :style="{ '--i': i }">
            <button type="button" :aria-pressed="t.platforms.includes(p.key)" @click="flip(t.platforms, p.key)">
              <span class="ts__cico"><v-icon :icon="p.icon" size="30" /></span>
              <strong>{{ en && "nameEn" in p ? p.nameEn : p.name }}</strong>
              <v-icon v-if="t.platforms.includes(p.key)" icon="mdi-check-circle" size="22" class="ts__tick" />
            </button>
          </li>
        </ul>
      </div>
    </Transition>

    <footer v-if="cur.key !== 'who'" class="ts__foot">
      <button v-if="step" type="button" class="ts__btn" @click="go(step - 1)"><v-icon icon="mdi-arrow-left" size="18" /> {{ L("Geri", "Back") }}</button>
      <span class="ts__count" aria-live="polite">
        <template v-if="cur.key === 'love' && !canNext">{{ L(`${TASTE_MIN_LOVE - t.love.length} kart daha seç`, `Pick ${TASTE_MIN_LOVE - t.love.length} more`) }}</template>
        <template v-else-if="cur.key === 'platforms' && !canNext">{{ L("En az bir cihaz seç", "Pick at least one device") }}</template>
        <template v-else-if="picked">{{ L(`${picked} seçildi`, `${picked} selected`) }}</template>
      </span>
      <button type="button" class="ts__btn ts__btn--main" :disabled="!canNext" @click="next">
        {{ last ? L("Oyunumu bul", "Find my game") : picked || cur.key === "habits" || cur.key === "love" || cur.key === "who" ? L("Devam", "Next") : L("Boş geç", "Skip") }}
        <v-icon :icon="last ? 'mdi-auto-fix' : 'mdi-arrow-right'" size="18" />
      </button>
    </footer>
    <p v-if="demo" class="ts__hint">{{ L("Demo: cevapların kaydedilmez, jeton harcanmaz.", "Demo: nothing is saved or used.") }}</p>
  </section>
</template>

<style scoped>
.ts { --c: var(--brand-16); display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; padding: 1.5rem; border: 1px solid rgb(var(--c) / 0.4); border-radius: 1.4rem; background: radial-gradient(40rem 18rem at 100% 0%, rgb(var(--c) / 0.14), transparent 70%), var(--panel-card); scroll-margin-top: 5.5rem; transition: border-color 0.3s ease; }
.ts[data-step="avoid"] { --c: 244 63 94; }
.ts[data-step="worlds"] { --c: 139 92 246; }
.ts[data-step="favs"] { --c: 245 158 11; }
.ts[data-step="habits"] { --c: 14 165 233; }
.ts ul { margin: 0; padding: 0; list-style: none; }
.ts button:focus-visible { outline: 2px solid rgb(var(--c)); outline-offset: 2px; }
.ts__top { display: flex; align-items: center; gap: 0.9rem; color: var(--panel-muted, #94a3b8); font-size: 0.88rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.ts__bar { display: flex; flex: 1; gap: 0.35rem; }
.ts__bar button { flex: 1; padding: 0.6rem 0; }
.ts__bar i { display: block; height: 0.4rem; border-radius: 99px; background: rgb(148 163 184 / 0.25); transition: background 0.3s ease; }
.ts__bar .done i { background: rgb(var(--c) / 0.5); }
.ts__bar .on i { background: rgb(var(--c)); }
.ts__x { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 50%; }
.ts__x:hover { background: rgb(148 163 184 / 0.15); }
.ts__head { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.2rem; }
.ts__head h2 { margin: 0; font-size: clamp(1.25rem, 1rem + 1.1vw, 1.7rem); font-weight: 800; line-height: 1.2; text-wrap: balance; }
.ts__head p { margin: 0.25rem 0 0; color: var(--panel-muted, #94a3b8); line-height: 1.5; }
.ts__ico { display: grid; flex: none; place-items: center; width: 3.5rem; height: 3.5rem; border-radius: 1.1rem; background: rgb(var(--c)); color: #07120d; }
.ts__cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr)); gap: 0.7rem; }
.ts__cards li { animation: ts-in 0.35s ease-out backwards; animation-delay: calc(min(var(--i), 16) * 18ms); }
.ts__cards button { position: relative; display: grid; align-content: start; gap: 0.15rem; width: 100%; height: 100%; min-height: 8rem; padding: 0.9rem; border: 1.5px solid var(--panel-card-border, rgb(148 163 184 / 0.25)); border-radius: 1.05rem; background: rgb(148 163 184 / 0.06); text-align: left; transition: border-color 0.18s ease, background 0.18s ease, transform 0.18s ease; }
.ts__cards button:hover { border-color: rgb(var(--c) / 0.7); transform: translateY(-2px); }
.ts__cards button[aria-pressed="true"] { border-color: rgb(var(--c)); background: rgb(var(--c) / 0.16); }
.ts__cico { display: grid; place-items: center; width: 2.8rem; height: 2.8rem; margin-bottom: 0.45rem; border-radius: 0.8rem; background: rgb(var(--c) / 0.16); color: rgb(var(--c)); transition: background 0.18s ease, color 0.18s ease; }
button[aria-pressed="true"] .ts__cico { background: rgb(var(--c)); color: #07120d; }
.ts__cards strong { font-weight: 800; line-height: 1.25; }
.ts__cards small { color: var(--panel-muted, #94a3b8); font-size: 0.82rem; line-height: 1.35; }
.ts__tick { position: absolute !important; top: 0.7rem; right: 0.7rem; color: rgb(var(--c)); animation: ts-pop 0.25s ease-out; }
/* Görselli kartlar */
.ts__cards--art { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
.ts__pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.6rem 1rem; margin-top: 1.1rem; }
.ts__pager p { margin: 0; color: var(--panel-muted, #94a3b8); font-size: 0.9rem; }
.ts__cards--art button { gap: 0.3rem; min-height: 0; padding: 0 0 1rem; overflow: hidden; border-width: 2px; }
.ts__art { position: relative; display: block; overflow: hidden; aspect-ratio: 16 / 9; background: rgb(148 163 184 / 0.15); }
.ts__art img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.5s cubic-bezier(0.16, 1, 0.3, 1), filter 0.2s ease; }
.ts__cards--art button:hover img { transform: scale(1.06); }
.ts__art em { position: absolute; top: 0.6rem; left: 0.6rem; max-width: calc(100% - 3.4rem); padding: 0.15rem 0.65rem; border-radius: 99px; background: color-mix(in srgb, rgb(8 13 24 / 0.82) var(--dk), rgb(255 255 255 / 0.82)); color: color-mix(in oklab, #fff var(--tn), #0f172a); font-size: 0.74rem; font-style: normal; font-weight: 700; }
.ts__cards--art .ts__cico { position: relative; width: 2.6rem; height: 2.6rem; margin: -1.6rem 0 0.15rem 0.9rem; border: 3px solid #0f1626; background: color-mix(in srgb, #1b263b var(--dk), #fff); box-sizing: content-box; }
.ts__cards--art button[aria-pressed="true"] .ts__cico { background: rgb(var(--c)); }
.ts__cards--art strong { padding: 0 0.95rem; font-size: 1.02rem; }
.ts__cards--art small { padding: 0 0.95rem; font-size: 0.85rem; line-height: 1.45; }
.ts__cards--art .ts__tick { padding: 1px; border-radius: 50%; background: color-mix(in srgb, #0b1020 var(--dk), #fff); }
.ts[data-step="avoid"] button[aria-pressed="true"] .ts__art img { filter: grayscale(1) brightness(0.6); }
.ts__who { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.9rem; }
.ts__who li { animation: ts-in 0.4s ease-out backwards; animation-delay: calc(var(--i) * 70ms); }
.ts__who button { position: relative; display: block; width: 100%; height: 17rem; overflow: hidden; border: 2px solid transparent; border-radius: 1.2rem; text-align: left; transition: border-color 0.2s ease; }
.ts__who img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.5s cubic-bezier(0.16, 1, 0.3, 1); }
.ts__who button:hover img { transform: scale(1.05); }
.ts__who button:hover, .ts__who button[aria-pressed="true"] { border-color: rgb(var(--c)); }
.ts__who strong { position: absolute; inset: auto 0 0; display: flex; align-items: center; gap: 0.6rem; padding: 3.5rem 1.1rem 1.1rem; background: linear-gradient(transparent, rgb(5 9 18 / 0.92)); color: color-mix(in oklab, #fff var(--tn), #0f172a); font-size: 1.15rem; font-weight: 800; line-height: 1.25; }
.ts__cards--big { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.ts__cards--big button { align-content: center; justify-items: center; text-align: center; }
.ts__cards--big .ts__cico { width: 3.4rem; height: 3.4rem; }
.ts__search { display: flex; align-items: center; gap: 0.7rem; min-height: 3.2rem; padding: 0 1rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.3)); border-radius: 0.95rem; }
.ts__search:focus-within { border-color: rgb(var(--c)); }
.ts__search input { flex: 1; min-width: 0; min-height: 3rem; border: 0; outline: none; background: transparent; color: inherit; font-weight: 600; }
.ts__search input::placeholder { color: var(--panel-muted, #94a3b8); opacity: 1; }
.ts__hint { margin: 0.6rem 0 0; color: var(--panel-muted, #94a3b8); font-size: 0.88rem; }
.ts__games { display: grid; grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr)); gap: 0.8rem; margin-top: 1rem !important; }
.ts__games button { position: relative; display: grid; gap: 0.4rem; width: 100%; text-align: left; transition: opacity 0.2s ease; }
.ts__games button:disabled { opacity: 0.4; }
.ts__games img { width: 100%; height: auto; aspect-ratio: 3 / 4; object-fit: cover; border: 3px solid transparent; border-radius: 0.8rem; background: rgb(148 163 184 / 0.15); transition: border-color 0.18s ease; }
.ts__games button:not(:disabled):hover img { border-color: rgb(var(--c) / 0.6); }
.ts__games button[aria-pressed="true"] img { border-color: rgb(var(--c)); }
.ts__games span { font-size: 0.84rem; font-weight: 700; line-height: 1.3; }
.ts__games .ts__tick { border-radius: 50%; background: color-mix(in srgb, #0b1020 var(--dk), #fff); }
.ts__habits { display: grid; gap: 1.3rem; }
.ts__habits fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
.ts__habits legend { margin-bottom: 0.6rem; font-size: 1.02rem; font-weight: 800; }
.ts__habits div { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: 0.6rem; }
.ts__habits button { display: flex; align-items: center; gap: 0.65rem; min-height: 3.3rem; padding: 0.5rem 1rem; border: 1.5px solid var(--panel-card-border, rgb(148 163 184 / 0.25)); border-radius: 0.95rem; font-weight: 700; text-align: left; transition: border-color 0.18s ease, background 0.18s ease; }
.ts__habits button:hover { border-color: rgb(var(--c) / 0.7); }
.ts__habits button[aria-pressed="true"] { border-color: rgb(var(--c)); background: rgb(var(--c) / 0.16); }
.ts__habits .v-icon { color: rgb(var(--c)); }
.ts__foot { display: flex; align-items: center; gap: 0.9rem; }
.ts__count { flex: 1; color: var(--panel-muted, #94a3b8); font-size: 0.9rem; font-weight: 600; text-align: right; }
.ts__btn { display: inline-flex; flex: none; white-space: nowrap; align-items: center; justify-content: center; gap: 0.5rem; min-height: 2.9rem; padding: 0 1.3rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.35)); border-radius: 99px; font-weight: 800; }
.ts__btn--main { border-color: transparent; background: rgb(var(--c)); color: #07120d; }
.ts__btn--main:not(:disabled):hover { filter: brightness(1.12); }
.ts__btn:disabled { opacity: 0.45; }
.ts-next-enter-active, .ts-next-leave-active, .ts-back-enter-active, .ts-back-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.ts-next-enter-from, .ts-back-leave-to { opacity: 0; transform: translateX(1rem); }
.ts-next-leave-to, .ts-back-enter-from { opacity: 0; transform: translateX(-1rem); }
@keyframes ts-in { from { opacity: 0; transform: translateY(0.6rem); } }
@keyframes ts-pop { from { transform: scale(0); } }
@media (max-width: 600px) {
  .ts { padding: 1.1rem 0.9rem; }
  .ts__cards { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.55rem; }
  .ts__cards button { min-height: 7.4rem; padding: 0.75rem; }
  .ts__cards--art { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; }
  .ts__pager { justify-content: center; }
  .ts__cards--art button { min-height: 0; padding: 0 0 0.8rem; }
  .ts__cards--art strong { padding: 0 0.7rem; font-size: 0.92rem; }
  .ts__cards--art small { padding: 0 0.7rem; font-size: 0.78rem; }
  .ts__cards--art .ts__cico { width: 2.1rem; height: 2.1rem; margin-left: 0.6rem; }
  .ts__art { aspect-ratio: 4 / 3; }
  .ts__art em { top: 0.45rem; left: 0.45rem; font-size: 0.68rem; }
  .ts__who { grid-template-columns: minmax(0, 1fr); }
  .ts__who button { height: 9.5rem; }
  .ts__cards--big li:last-child:nth-child(odd) { grid-column: 1 / -1; }
  .ts__games { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; }
  .ts__habits div { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ts__habits button { gap: 0.45rem; padding: 0.5rem 0.55rem; font-size: 0.82rem; }
  .ts__head { align-items: flex-start; }
  .ts__ico { width: 2.8rem; height: 2.8rem; }
  .ts__btn { padding: 0 1rem; }
  .ts__foot .ts__count { color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a) !important; }
  .ts__foot { gap: 0.5rem; position: sticky; bottom: 0.5rem; z-index: 2; margin: 0 -0.3rem; padding: 0.5rem; border-radius: 99px; background: color-mix(in srgb, #0f1626 var(--dk), #fff); color: color-mix(in oklab, #f8fafc var(--tn), #0f172a); box-shadow: 0 6px 24px rgb(0 0 0 / calc(0.35 * var(--sh))); }
}
@media (prefers-reduced-motion: reduce) {
  .ts__cards li, .ts__tick { animation: none; }
  .ts__cards button { transition: none; }
}
</style>
