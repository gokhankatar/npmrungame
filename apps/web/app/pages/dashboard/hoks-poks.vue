<script setup lang="ts">
/** HOKS POKS — Hangi Oyun Kaç Saat · Puan Oynanış Keyif Skor. Oyun adı → süre + tür + kritik puanı + platformlar (IGDB). */
definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (tr: string, e: string) => (en.value ? e : tr);
useSeoMeta({ title: () => "HOKS POKS | npmrungame", robots: "noindex, nofollow" });

const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();

type Ttb = { main: number | null; extra: number | null; full: number | null };
type Game = { igdbId: number; name: string; cover: string | null; year: number | null; score: number | null; genres: string[]; platforms: string[]; kind: "story" | "endless" | "unknown"; ttb: Ttb | null; story?: string };
type Quota = { rounds: number; perToken: number; tokens: number; renewAt: number | null; unlimited?: boolean };
type Resp = { found: boolean; game?: Game; quota: Quota };

/* Yazdıkça IGDB'de oyun arar (kapaklı öneri listesi) */
const { query, hits, searching } = useGameSearch(8);
const open = ref(false);
const inputEl = ref<HTMLInputElement | null>(null);
const onBlur = () => setTimeout(() => (open.value = false), 150);

const game = ref<Game | null>(null);
const quota = ref<Quota | null>(null);
const busy = ref(false);
const notFound = ref(false);
const error = ref("");
const asked = ref("");

/* Son aramalar (tarayıcıda saklanır) */
const recents = ref<Game[]>([]);
function loadRecents() {
  try {
    const raw = JSON.parse(localStorage.getItem("hoksRecent") || "[]");
    recents.value = Array.isArray(raw) ? raw : [];
  } catch {
    recents.value = [];
  }
}
function remember(g: Game) {
  recents.value = [g, ...recents.value.filter((x) => x.igdbId !== g.igdbId)].slice(0, 12);
  try {
    localStorage.setItem("hoksRecent", JSON.stringify(recents.value));
  } catch {
    /* kota dolu olabilir */
  }
}
function showRecent(g: Game) {
  game.value = g;
  notFound.value = false;
  error.value = "";
  storyOpen.value = false;
}

const examples = ["Elden Ring", "Hollow Knight", "The Witcher 3", "Baldur's Gate 3", "Hades"];
function tryExample(name: string) {
  query.value = name;
  open.value = false;
  void ask();
}

function pick(h: { id: number; name: string }) {
  query.value = h.name;
  open.value = false;
  void ask(h.id);
}

async function ask(idOverride?: number) {
  const term = query.value.trim();
  if ((!term && !idOverride) || busy.value) return;
  open.value = false;
  busy.value = true;
  error.value = "";
  notFound.value = false;
  storyOpen.value = false;
  try {
    await waitForAuth();
    const token = await $auth?.currentUser?.getIdToken?.();
    const r = await $fetch<Resp>("/api/hoks-poks/lookup", {
      query: { ...(idOverride ? { id: idOverride } : { q: term }), lang: en.value ? "en" : "tr" },
      headers: { Authorization: `Bearer ${token || ""}` },
      retry: 0,
    });
    quota.value = r.quota;
    asked.value = term;
    if (r.found && r.game) {
      game.value = r.game;
      remember(r.game);
    } else {
      game.value = null;
      notFound.value = true;
    }
  } catch (e: any) {
    const code = e?.data?.statusMessage || e?.statusMessage;
    if (code === "no_rights") error.value = L("Jetonun kalmadı. Rozet kazandıkça ya da 30 günde haklar yenilenir.", "You're out of tokens. They renew as you earn badges or every 30 days.");
    else if (code === "query_required") error.value = L("Bir oyun adı yaz.", "Type a game name.");
    else error.value = L("Bir şey ters gitti, tekrar dene.", "Something went wrong, try again.");
  } finally {
    busy.value = false;
  }
}

const hours = (h: number | null) => (h == null ? "—" : L(`${h} sa`, `${h}h`));
const scoreTone = (s: number | null) => (s == null ? "na" : s >= 75 ? "hi" : s >= 50 ? "mid" : "lo");
const left = computed(() => {
  const qt = quota.value;
  if (!qt) return null;
  if (qt.unlimited) return -1;
  return qt.rounds + qt.tokens * qt.perToken;
});

/** IGDB platform adlarını aile ikonlarına indirger (tekilleştirilmiş) */
function platformFamilies(names: string[]) {
  const seen = new Set<string>();
  const out: { key: string; icon: string; label: string }[] = [];
  const add = (key: string, icon: string, label: string) => {
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ key, icon, label });
    }
  };
  for (const n of names) {
    const s = String(n).toLowerCase();
    if (s.includes("playstation")) add("ps", "mdi-sony-playstation", "PlayStation");
    else if (s.includes("xbox")) add("xbox", "mdi-microsoft-xbox", "Xbox");
    else if (s.includes("switch") || s.includes("nintendo") || s.includes("wii")) add("nin", "mdi-nintendo-switch", "Nintendo");
    else if (s.includes("windows") || s === "pc" || s.includes("pc (")) add("pc", "mdi-microsoft-windows", "PC");
    else if (s.includes("mac")) add("mac", "mdi-apple", "Mac");
    else if (s.includes("linux")) add("linux", "mdi-linux", "Linux");
    else if (s.includes("ios") || s.includes("iphone") || s.includes("ipad")) add("ios", "mdi-apple", "iOS");
    else if (s.includes("android")) add("android", "mdi-android", "Android");
  }
  return out;
}
const plats = computed(() => (game.value ? platformFamilies(game.value.platforms || []) : []));

/* Konu metni: uzunsa katla */
const storyOpen = ref(false);
const storyLong = computed(() => (game.value?.story?.length || 0) > 320);

onMounted(() => {
  loadRecents();
  setTimeout(() => inputEl.value?.focus(), 50);
});
</script>

<template>
  <div class="hp">
    <header class="hp__head">
      <div class="hp__brand">
        <span class="hp__spark"><v-icon icon="mdi-auto-fix" size="26" /></span>
        <div>
          <h1>HOKS POKS</h1>
          <p>{{ L("Hangi Oyun Kaç Saat · Puan Oynanış Keyif Skor", "Which game, how many hours · score, play, fun, rating") }}</p>
        </div>
      </div>
      <p class="hp__sub">{{ L("Bir oyun adı yaz; bitirme süresini, türünü ve kritik puanını getireyim.", "Type a game; I'll bring its completion time, genre and critic score.") }}</p>
    </header>

    <form class="hp__search" @submit.prevent="ask()">
      <div class="hp__field-wrap">
        <div class="hp__field">
          <v-icon icon="mdi-magnify" size="20" />
          <input
            ref="inputEl"
            v-model="query"
            type="text"
            autocomplete="off"
            :placeholder="L('Örn. Elden Ring, Hollow Knight…', 'e.g. Elden Ring, Hollow Knight…')"
            :disabled="busy"
            maxlength="120"
            enterkeyhint="search"
            @focus="open = true"
            @blur="onBlur"
            @keydown.escape="open = false"
          />
          <span v-if="searching" class="hp__isearch" aria-hidden="true" />
        </div>
        <ul v-if="open && hits.length" class="hp__drop">
          <li v-for="h in hits" :key="h.id" class="hp__ditem" @mousedown.prevent="pick(h)">
            <img v-if="h.cover" :src="h.cover" :alt="h.name" loading="lazy" class="hp__dcover" />
            <span v-else class="hp__dcover hp__dcover--none"><v-icon icon="mdi-controller-classic-outline" size="16" /></span>
            <span class="hp__dname">{{ h.name }}</span>
            <span v-if="h.year" class="hp__dyear">{{ h.year }}</span>
          </li>
        </ul>
      </div>
      <button type="submit" class="hp__go" :disabled="busy || !query.trim()">
        <span v-if="!busy">{{ L("Sorgula", "Look up") }}</span>
        <span v-else class="hp__spin" aria-hidden="true" />
      </button>
    </form>

    <p v-if="quota" class="hp__quota">
      <template v-if="left === -1"><v-icon icon="mdi-infinity" size="15" /> {{ L("Sınırsız hak", "Unlimited") }}</template>
      <template v-else><v-icon icon="mdi-cards-playing-outline" size="15" /> {{ L(`${left} sorgu hakkın var`, `${left} lookups left`) }}</template>
    </p>

    <p v-if="error" class="hp__error" role="alert"><v-icon icon="mdi-alert-circle-outline" size="18" /> {{ error }}</p>

    <p v-else-if="notFound" class="hp__empty">
      <v-icon icon="mdi-progress-question" size="22" />
      {{ L(`"${asked}" bulunamadı. Adı İngilizcesiyle ya da tam yazmayı dene.`, `"${asked}" not found. Try the full or English title.`) }}
    </p>

    <article v-else-if="game" class="hp__card">
      <div class="hp__cover">
        <img v-if="game.cover" :src="game.cover" :alt="game.name" loading="lazy" />
        <span v-else class="hp__nocover"><v-icon icon="mdi-controller-classic-outline" size="34" /></span>
      </div>

      <div class="hp__body">
        <h2 class="hp__name">{{ game.name }}<span v-if="game.year" class="hp__year"> ({{ game.year }})</span></h2>

        <div class="hp__meta">
          <span v-if="game.score != null" class="hp__chip hp__chip--score" :data-t="scoreTone(game.score)"><v-icon icon="mdi-star" size="13" />{{ game.score }} <small>{{ L("kritik", "critic") }}</small></span>
          <span v-if="game.kind === 'endless'" class="hp__chip hp__chip--kind"><v-icon icon="mdi-infinity" size="14" />{{ L("Sonu olmayan", "Endless") }}</span>
          <span v-for="g in game.genres.slice(0, 4)" :key="g" class="hp__chip">{{ g }}</span>
        </div>

        <div v-if="plats.length" class="hp__plats">
          <span v-for="p in plats" :key="p.key" class="hp__plat" :title="p.label"><v-icon :icon="p.icon" size="18" /></span>
        </div>

        <div v-if="game.ttb && (game.ttb.main != null || game.ttb.extra != null || game.ttb.full != null)" class="hp__times">
          <div class="hp__time">
            <span class="hp__tico"><v-icon icon="mdi-flag-outline" size="18" /></span>
            <div><strong>{{ hours(game.ttb.main) }}</strong><small>{{ L("Ana hikâye", "Main story") }}</small></div>
          </div>
          <div class="hp__time">
            <span class="hp__tico"><v-icon icon="mdi-plus-circle-outline" size="18" /></span>
            <div><strong>{{ hours(game.ttb.extra) }}</strong><small>{{ L("Ana + ekstralar", "Main + extras") }}</small></div>
          </div>
          <div class="hp__time">
            <span class="hp__tico"><v-icon icon="mdi-trophy-outline" size="18" /></span>
            <div><strong>{{ hours(game.ttb.full) }}</strong><small>{{ L("%100", "Completionist") }}</small></div>
          </div>
        </div>
        <p v-else class="hp__notime">
          <v-icon icon="mdi-clock-alert-outline" size="16" />
          {{ L("Bu oyun için bitirme süresi verisi yok (genelde sonu olmayan oyunlar).", "No completion time for this game (usually endless games).") }}
        </p>

        <div v-if="game.story" class="hp__story">
          <h3 class="hp__stitle"><v-icon icon="mdi-book-open-page-variant-outline" size="15" />{{ L("Konu", "Story") }}</h3>
          <p class="hp__stext" :class="{ 'hp__stext--clamp': !storyOpen }">{{ game.story }}</p>
          <button v-if="storyLong" type="button" class="hp__smore" @click="storyOpen = !storyOpen">
            {{ storyOpen ? L("Daha az", "Less") : L("Devamını oku", "Read more") }}
          </button>
        </div>
      </div>
    </article>

    <div v-else class="hp__intro">
      <span class="hp__introico"><v-icon icon="mdi-auto-fix" size="40" /></span>
      <p class="hp__introtxt">{{ L("Bir oyun ara; kaç saatte bittiğini, nasıl bir oyun olduğunu, kritik puanını ve platformlarını anında göstereyim.", "Search a game; I'll instantly show how long it takes, what kind of game it is, its critic score and platforms.") }}</p>
      <div class="hp__examples">
        <span class="hp__exlabel">{{ L("Dene", "Try") }}:</span>
        <button v-for="ex in examples" :key="ex" type="button" class="hp__ex" @click="tryExample(ex)">{{ ex }}</button>
      </div>
    </div>

    <section v-if="recents.length" class="hp__recent">
      <h3 class="hp__rtitle"><v-icon icon="mdi-history" size="16" />{{ L("Son aramalar", "Recent searches") }}</h3>
      <div class="hp__rgrid">
        <button v-for="g in recents" :key="g.igdbId" type="button" class="hp__rcard" @click="showRecent(g)">
          <span class="hp__rcover">
            <img v-if="g.cover" :src="g.cover" :alt="g.name" loading="lazy" />
            <span v-else class="hp__rnoc"><v-icon icon="mdi-controller-classic-outline" size="20" /></span>
            <span v-if="g.score != null" class="hp__rscore" :data-t="scoreTone(g.score)">{{ g.score }}</span>
          </span>
          <span class="hp__rname">{{ g.name }}</span>
          <span class="hp__rmeta">{{ g.ttb && g.ttb.main != null ? hours(g.ttb.main) : "—" }}</span>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hp { max-width: 720px; margin: 0 auto; display: grid; gap: 1rem; padding: 0.5rem 0 2rem; }
.hp__head { display: grid; gap: 0.5rem; }
.hp__brand { display: flex; align-items: center; gap: 0.8rem; }
.hp__spark { display: grid; place-items: center; width: 3rem; height: 3rem; border-radius: 1rem; color: #c084fc; background: linear-gradient(135deg, rgb(192 132 252 / 0.22), rgb(96 165 250 / 0.1)); border: 1px solid rgb(192 132 252 / 0.35); }
.hp__brand h1 { margin: 0; font-size: 1.5rem; font-weight: 950; letter-spacing: 0.06em; background: linear-gradient(90deg, #c084fc, #60a5fa); -webkit-background-clip: text; background-clip: text; color: transparent; }
.hp__brand p { margin: 0.1rem 0 0; font-size: 0.74rem; font-weight: 700; letter-spacing: 0.02em; opacity: 0.6; }
.hp__sub { margin: 0; font-size: 0.9rem; opacity: 0.75; }

.hp__search { display: flex; gap: 0.5rem; align-items: flex-start; }
.hp__field-wrap { position: relative; flex: 1; min-width: 0; }
.hp__field { display: flex; align-items: center; gap: 0.5rem; padding: 0 0.85rem; border-radius: 0.9rem; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.12); }
.hp__field .v-icon { opacity: 0.5; }
.hp__field input { flex: 1; min-width: 0; height: 3rem; border: 0; background: none; color: inherit; font-size: 1rem; outline: none; }
.hp__isearch { width: 1rem; height: 1rem; flex-shrink: 0; border-radius: 50%; border: 2px solid currentColor; border-top-color: transparent; opacity: 0.4; animation: hp-spin 0.7s linear infinite; }

.hp__drop { position: absolute; z-index: 20; top: calc(100% + 0.35rem); left: 0; right: 0; max-height: 21rem; overflow-y: auto; margin: 0; padding: 0.3rem; list-style: none; border-radius: 0.9rem; background: #141a2e; border: 1px solid rgb(255 255 255 / 0.14); box-shadow: 0 14px 34px rgb(0 0 0 / 0.45); }
.hp__ditem { display: flex; align-items: center; gap: 0.6rem; padding: 0.4rem 0.5rem; border-radius: 0.6rem; cursor: pointer; }
.hp__ditem:hover { background: rgb(255 255 255 / 0.08); }
.hp__dcover { width: 2rem; height: 2.6rem; flex-shrink: 0; object-fit: cover; border-radius: 0.35rem; background: rgb(255 255 255 / 0.06); }
.hp__dcover--none { display: grid; place-items: center; opacity: 0.4; }
.hp__dname { flex: 1; min-width: 0; font-weight: 650; font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hp__dyear { flex-shrink: 0; font-size: 0.78rem; opacity: 0.5; }

.hp__go { min-width: 7rem; height: 3rem; padding: 0 1.2rem; border: 0; border-radius: 0.9rem; cursor: pointer; font-weight: 850; color: #0b1020; background: linear-gradient(90deg, #c084fc, #60a5fa); display: grid; place-items: center; transition: filter 0.15s, opacity 0.15s; }
.hp__go:hover:not(:disabled) { filter: brightness(1.08); }
.hp__go:disabled { opacity: 0.5; cursor: default; }
.hp__spin { width: 1.1rem; height: 1.1rem; border-radius: 50%; border: 2px solid rgb(11 16 32 / 0.4); border-top-color: #0b1020; animation: hp-spin 0.7s linear infinite; }
@keyframes hp-spin { to { transform: rotate(360deg); } }

.hp__quota { display: inline-flex; align-items: center; gap: 0.35rem; margin: 0; font-size: 0.82rem; font-weight: 700; opacity: 0.7; }
.hp__error { display: flex; align-items: center; gap: 0.45rem; margin: 0; padding: 0.7rem 0.9rem; border-radius: 0.8rem; font-weight: 650; color: #fca5a5; background: rgb(244 63 94 / 0.12); border: 1px solid rgb(244 63 94 / 0.3); }
.hp__empty { display: flex; align-items: center; gap: 0.5rem; margin: 0.5rem 0; padding: 1.4rem 1rem; border-radius: 1rem; justify-content: center; text-align: center; opacity: 0.7; background: rgb(255 255 255 / 0.035); border: 1px dashed rgb(255 255 255 / 0.15); }

/* Boş durum */
.hp__intro { display: grid; justify-items: center; gap: 0.8rem; padding: 2.4rem 1.5rem; border-radius: 1.3rem; text-align: center; background: radial-gradient(130% 100% at 50% 0%, rgb(192 132 252 / 0.1), transparent 70%); border: 1px dashed rgb(192 132 252 / 0.28); }
.hp__introico { display: grid; place-items: center; width: 4.2rem; height: 4.2rem; border-radius: 1.3rem; color: #c084fc; background: linear-gradient(135deg, rgb(192 132 252 / 0.2), rgb(96 165 250 / 0.08)); border: 1px solid rgb(192 132 252 / 0.3); animation: hp-float 3.5s ease-in-out infinite; }
@keyframes hp-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
.hp__introtxt { margin: 0; max-width: 30rem; font-size: 0.95rem; opacity: 0.8; line-height: 1.5; }
.hp__examples { display: flex; flex-wrap: wrap; gap: 0.4rem; justify-content: center; align-items: center; }
.hp__exlabel { font-size: 0.8rem; font-weight: 700; opacity: 0.5; }
.hp__ex { padding: 0.3rem 0.75rem; border-radius: 999px; cursor: pointer; font-size: 0.82rem; font-weight: 700; color: inherit; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.14); transition: background 0.15s, border-color 0.15s; }
.hp__ex:hover { background: rgb(192 132 252 / 0.16); border-color: rgb(192 132 252 / 0.45); }

.hp__card { display: grid; grid-template-columns: 8.5rem minmax(0, 1fr); gap: 1.1rem; padding: 1rem; border-radius: 1.25rem; background: linear-gradient(135deg, rgb(192 132 252 / 0.08), rgb(96 165 250 / 0.04)); border: 1px solid rgb(255 255 255 / 0.1); }
.hp__cover { position: relative; aspect-ratio: 3 / 4; border-radius: 0.9rem; overflow: hidden; background: rgb(255 255 255 / 0.05); }
.hp__cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.hp__nocover { display: grid; place-items: center; width: 100%; height: 100%; opacity: 0.4; }

.hp__body { display: grid; gap: 0.7rem; align-content: start; min-width: 0; }
.hp__name { margin: 0; font-size: 1.3rem; font-weight: 900; line-height: 1.2; }
.hp__year { font-weight: 600; opacity: 0.5; }
.hp__meta { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.hp__chip { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700; background: rgb(255 255 255 / 0.07); border: 1px solid rgb(255 255 255 / 0.1); }
.hp__chip--kind { color: #c4b5fd; background: rgb(167 139 250 / 0.14); border-color: rgb(167 139 250 / 0.3); }
.hp__chip--score { font-weight: 850; }
.hp__chip--score small { font-size: 0.64rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; opacity: 0.7; }
.hp__chip--score[data-t="hi"] { color: #4ade80; background: rgb(74 222 128 / 0.14); border-color: rgb(74 222 128 / 0.32); }
.hp__chip--score[data-t="mid"] { color: #fbbf24; background: rgb(251 191 36 / 0.14); border-color: rgb(251 191 36 / 0.32); }
.hp__chip--score[data-t="lo"] { color: #f87171; background: rgb(248 113 113 / 0.14); border-color: rgb(248 113 113 / 0.32); }
.hp__chip--score[data-t="na"] { color: #94a3b8; background: rgb(148 163 184 / 0.14); border-color: rgb(148 163 184 / 0.3); }

.hp__plats { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.hp__plat { display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 0.55rem; color: rgb(255 255 255 / 0.85); background: rgb(255 255 255 / 0.07); border: 1px solid rgb(255 255 255 / 0.1); }

.hp__times { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; margin-top: 0.2rem; }
.hp__time { display: flex; align-items: center; gap: 0.5rem; padding: 0.6rem 0.65rem; border-radius: 0.8rem; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.08); }
.hp__tico { display: grid; place-items: center; width: 2rem; height: 2rem; flex-shrink: 0; border-radius: 0.6rem; color: #60a5fa; background: rgb(96 165 250 / 0.14); }
.hp__time strong { display: block; font-size: 1.05rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.hp__time small { font-size: 0.66rem; opacity: 0.6; }
.hp__notime { display: flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 0.82rem; opacity: 0.65; }

/* Konu */
.hp__story { display: grid; gap: 0.35rem; margin-top: 0.2rem; padding-top: 0.75rem; border-top: 1px solid rgb(255 255 255 / 0.08); }
.hp__stitle { display: flex; align-items: center; gap: 0.35rem; margin: 0; font-size: 0.72rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.55; }
.hp__stext { margin: 0; font-size: 0.9rem; line-height: 1.6; opacity: 0.85; }
.hp__stext--clamp { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.hp__smore { justify-self: start; padding: 0; border: 0; background: none; cursor: pointer; font-size: 0.8rem; font-weight: 800; color: #c084fc; }
.hp__smore:hover { text-decoration: underline; }

/* Son aramalar */
.hp__recent { display: grid; gap: 0.7rem; margin-top: 0.4rem; }
.hp__rtitle { display: flex; align-items: center; gap: 0.35rem; margin: 0; font-size: 0.78rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; opacity: 0.55; }
.hp__rgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr)); gap: 0.7rem; }
.hp__rcard { display: grid; gap: 0.3rem; padding: 0; border: 0; background: none; cursor: pointer; text-align: left; color: inherit; }
.hp__rcover { position: relative; display: block; aspect-ratio: 3 / 4; border-radius: 0.65rem; overflow: hidden; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.08); }
.hp__rcover img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.18s; }
.hp__rcard:hover .hp__rcover img { transform: scale(1.06); }
.hp__rnoc { display: grid; place-items: center; width: 100%; height: 100%; opacity: 0.4; }
.hp__rscore { position: absolute; top: 0.25rem; left: 0.25rem; padding: 0.05rem 0.32rem; border-radius: 0.35rem; font-size: 0.72rem; font-weight: 900; color: #0b1020; }
.hp__rscore[data-t="hi"] { background: #4ade80; }
.hp__rscore[data-t="mid"] { background: #fbbf24; }
.hp__rscore[data-t="lo"] { background: #f87171; }
.hp__rscore[data-t="na"] { background: #cbd5e1; }
.hp__rname { font-size: 0.78rem; font-weight: 650; line-height: 1.2; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.hp__rmeta { font-size: 0.7rem; opacity: 0.55; }

@media (max-width: 560px) {
  .hp__card { grid-template-columns: minmax(0, 1fr); }
  .hp__cover { width: 8.5rem; margin: 0 auto; }
  .hp__times { grid-template-columns: minmax(0, 1fr); }
}

/* ---- Light tema ---- */
:global(.panel-shell[data-theme="light"] .hp__field),
:global(.panel-shell[data-theme="light"] .hp__chip),
:global(.panel-shell[data-theme="light"] .hp__plat),
:global(.panel-shell[data-theme="light"] .hp__time),
:global(.panel-shell[data-theme="light"] .hp__cover),
:global(.panel-shell[data-theme="light"] .hp__rcover),
:global(.panel-shell[data-theme="light"] .hp__ex) { background: rgb(15 23 42 / 0.04); border-color: rgb(15 23 42 / 0.12); }
:global(.panel-shell[data-theme="light"] .hp__plat) { color: rgb(15 23 42 / 0.75); }
:global(.panel-shell[data-theme="light"] .hp__card) { border-color: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .hp__chip--kind) { color: #7c3aed; background: rgb(124 58 237 / 0.1); border-color: rgb(124 58 237 / 0.3); }
:global(.panel-shell[data-theme="light"] .hp__chip--score[data-t="hi"]) { color: #16a34a; background: rgb(22 163 74 / 0.12); border-color: rgb(22 163 74 / 0.3); }
:global(.panel-shell[data-theme="light"] .hp__chip--score[data-t="mid"]) { color: #b45309; background: rgb(217 119 6 / 0.12); border-color: rgb(217 119 6 / 0.3); }
:global(.panel-shell[data-theme="light"] .hp__chip--score[data-t="lo"]) { color: #dc2626; background: rgb(220 38 38 / 0.12); border-color: rgb(220 38 38 / 0.3); }
:global(.panel-shell[data-theme="light"] .hp__empty) { background: rgb(15 23 42 / 0.03); border-color: rgb(15 23 42 / 0.15); }
:global(.panel-shell[data-theme="light"] .hp__drop) { background: #fff; border-color: rgb(15 23 42 / 0.12); box-shadow: 0 14px 34px rgb(15 23 42 / 0.16); }
:global(.panel-shell[data-theme="light"] .hp__ditem:hover) { background: rgb(15 23 42 / 0.06); }
:global(.panel-shell[data-theme="light"] .hp__story) { border-top-color: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .hp__smore) { color: #7c3aed; }
</style>
