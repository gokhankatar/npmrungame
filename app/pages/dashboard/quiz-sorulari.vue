<script setup lang="ts">
/** Site sahibi: quiz üretir, soruları onaylar, kartları gizler ya da siler, puanları görür. */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import { isChannelOwner } from "~/utils/channelOwnerGames";
import {
  openLevels,
  QUIZ_LENGTH,
  QUIZ_LEVEL_NAMES,
  quizMax,
  type QuizLevel,
  type QuizScoreRow,
  type QuizSource,
} from "~/utils/quiz";
import store from "~/store/store";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });
useSeoMeta({ title: "Quiz yönetimi | npmrungame", robots: "noindex, nofollow" });

type Status = "pending" | "approved" | "rejected";
type Question = {
  id: string;
  text: string;
  options: string[];
  answer: number;
  level: QuizLevel;
  source: QuizSource;
  quote: string;
  status: Status;
};
type Pick = { appId: number; name: string; header: string; poster?: string };
type Game = Pick & { approved: number[]; pending: number; generatedAtMs: number; lastError: string; hidden: boolean };

const _store = store();
const { quizFetch } = useQuiz();
const games = ref<Game[]>([]);
const suggested = ref<Pick[]>([]);
const configured = ref(true);
const loading = ref(true);
const busy = ref(false);
const message = ref("");
const current = ref<Game | null>(null);
const questions = ref<Question[]>([]);
const status = ref<Status>("pending");
const TABS: { id: Status; label: string }[] = [
  { id: "pending", label: "Onay bekleyen" },
  { id: "approved", label: "Yayında" },
  { id: "rejected", label: "Reddedilen" },
];
const shown = computed(() => questions.value.filter((q) => q.status === status.value));
const countOf = (s: Status) => questions.value.filter((q) => q.status === s).length;
const playable = (g: Game) => openLevels(g.approved).length > 0;
const levelsOf = (g: Game) => openLevels(g.approved).map((l) => QUIZ_LEVEL_NAMES[l].toLocaleLowerCase("tr")).join(", ");

/** Hangi düğme çalışıyor: yalnızca onda yükleniyor işareti döner ("hide:1145360" gibi) */
const working = ref("");

async function run(key: string, fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  working.value = key;
  message.value = "";
  try {
    await fn();
  } catch {
    message.value = "İşlem tamamlanamadı, tekrar dene.";
  } finally {
    busy.value = false;
    working.value = "";
  }
}

async function loadGames() {
  const r = await quizFetch<{ configured: boolean; games: Game[]; suggested: Pick[] }>("/api/admin/quiz");
  configured.value = r.configured;
  games.value = r.games;
  suggested.value = r.suggested;
  if (current.value) current.value = r.games.find((g) => g.appId === current.value!.appId) || null;
}

/* ---- Sonuçlar: kim hangi quizden kaç puan aldı ---- */
const view = ref<"questions" | "add" | "results">("questions");
const results = ref<QuizScoreRow[] | null>(null);
const resultsFailed = ref(false);
const gameFilter = ref(0);
const resultGames = computed(() => [...new Map((results.value || []).map((r) => [r.appId, r.game])).entries()]);
const shownResults = computed(() => (results.value || []).filter((r) => !gameFilter.value || r.appId === gameFilter.value));
const when = (ms: number) => new Date(ms).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

async function openResults() {
  view.value = "results";
  resultsFailed.value = false;
  try {
    results.value = (await quizFetch<{ rows: QuizScoreRow[] }>("/api/admin/quiz-results")).rows;
  } catch {
    resultsFailed.value = true;
  }
}

async function loadQuestions(g: Game) {
  current.value = g;
  questions.value = (await quizFetch<{ questions: Question[] }>(`/api/admin/quiz?appId=${g.appId}`)).questions;
}
const openGame = (g: Game) =>
  run(`open:${g.appId}`, async () => {
    await loadQuestions(g);
    status.value = g.pending ? "pending" : "approved";
  });

const setStatus = (key: string, action: "approve" | "reject", ids: string[]) =>
  run(key, async () => {
    if (!current.value || !ids.length) return;
    const r = await quizFetch<{ questions: Question[] }>("/api/admin/quiz", { action, appId: current.value.appId, ids });
    questions.value = r.questions;
    await loadGames();
  });

/* ---- Kart görünürlüğü ve silme ---- */
const asking = ref(0);
const stateOf = (g: Game) => (g.hidden ? "Gizli" : playable(g) ? "Yayında" : g.pending ? "Onayını bekliyor" : "Soru yetersiz");

const setVisible = (g: Game) =>
  run(`hide:${g.appId}`, async () => {
    await quizFetch("/api/admin/quiz", { action: g.hidden ? "show" : "hide", appId: g.appId });
    await loadGames();
  });

const remove = (g: Game) =>
  run(`delete:${g.appId}`, async () => {
    await quizFetch("/api/admin/quiz", { action: "delete", appId: g.appId });
    asking.value = 0;
    await loadGames();
    message.value = `${g.name} quizi silindi.`;
  });

/* ---- Üretim: oyunlar sırayla, her biri ayrı istek (sunucu sınırı 60 sn) ---- */
const PICK_MAX = 5;
type Job = Pick & { state: "wait" | "run" | "ok" | "fail"; note: string };
const picks = ref<Pick[]>([]);
const jobs = ref<Job[]>([]);
const running = ref(false);
let left = false;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ERRORS: [RegExp, string][] = [
  [/no_source/, "Wikipedia'da yeterli bilgi bulunamadı"],
  [/no_valid_question/, "İşe yarar soru çıkmadı"],
  [/429/, "Günlük yapay zekâ kotası doldu, yarın dene"],
  [/timeout|no_time|5\d\d/, "Yapay zekâ şu an yoğun, biraz sonra dene"],
  [/bank_full/, "Soru havuzu dolu"],
  [/not_configured/, "GEMINI_API_KEY tanımlı değil"],
  [/locked/, "Başka bir üretim sürüyor, bir dakika sonra dene"],
];
const explain = (code: string) => ERRORS.find(([re]) => re.test(code))?.[1] || "Soru üretilemedi, tekrar dene";

async function generateOne(g: Pick): Promise<{ added: number; note: string }> {
  for (let attempt = 0; ; attempt++) {
    const r = await quizFetch<{ added?: number; skipped?: string; error?: string }>("/api/admin/quiz", {
      action: "generate",
      appId: g.appId,
      name: g.name,
    }).catch((e) => ({ added: 0, skipped: "", error: String(e?.statusCode || "timeout") }));
    if (r.skipped === "locked" && attempt < 5 && !left) {
      await pause(12_000);
      continue;
    }
    if (r.added) return { added: r.added, note: `${r.added} soru onayını bekliyor` };
    return { added: 0, note: explain(r.error || r.skipped || "no_valid_question") };
  }
}

async function startJobs(list: Pick[]) {
  if (running.value || !list.length) return;
  running.value = true;
  jobs.value = list.map((g) => ({ ...g, state: "wait", note: "Sırada" }));
  picks.value = [];
  for (const j of jobs.value) {
    if (left) return;
    j.state = "run";
    j.note = "Sorular hazırlanıyor";
    const r = await generateOne(j);
    j.state = r.added ? "ok" : "fail";
    j.note = r.note;
    await loadGames().catch(() => {});
  }
  running.value = false;
}
const moreQuestions = (g: Game) => {
  view.value = "add";
  void startJobs([g]);
};
function openJob(j: Job) {
  const g = games.value.find((x) => x.appId === j.appId);
  if (!g) return;
  view.value = "questions";
  void openGame(g);
}

const isPicked = (id: number) => picks.value.some((p) => p.appId === id);
const hasQuiz = (id: number) => games.value.some((g) => g.appId === id);
function toggle(g: Pick) {
  if (isPicked(g.appId)) picks.value = picks.value.filter((p) => p.appId !== g.appId);
  else if (picks.value.length < PICK_MAX && !hasQuiz(g.appId)) picks.value.push(g);
}

/* ---- Steam'de oyun arama ---- */
const term = ref("");
const found = ref<Pick[] | null>(null);
const searching = ref(false);
const searchFailed = ref(false);
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let searchNo = 0;
watch(term, (v) => {
  clearTimeout(searchTimer);
  const no = ++searchNo;
  const q = v.trim();
  searchFailed.value = false;
  if (q.length < 2) {
    found.value = null;
    searching.value = false;
    return;
  }
  searching.value = true;
  searchTimer = setTimeout(async () => {
    try {
      const r = await quizFetch<{ found: Pick[] }>(`/api/admin/quiz?q=${encodeURIComponent(q)}`);
      if (no === searchNo) found.value = r.found;
    } catch {
      if (no === searchNo) searchFailed.value = true;
    } finally {
      if (no === searchNo) searching.value = false;
    }
  }, 350);
});
const options = computed(() => found.value || suggested.value);

onBeforeUnmount(() => {
  left = true;
  clearTimeout(searchTimer);
});

onMounted(async () => {
  if (!isChannelOwner(_store.user?.uid)) return void navigateTo("/dashboard", { replace: true });
  await run("load", loadGames);
  loading.value = false;
});
</script>

<template>
  <div class="qa">
    <PanelPageTitle text="Quiz yönetimi" />
    <div class="qa__views">
      <button type="button" class="qa__tab" :aria-pressed="view === 'questions'" @click="view = 'questions'">Quizler</button>
      <button type="button" class="qa__tab" :aria-pressed="view === 'add'" @click="view = 'add'">Yeni quiz üret</button>
      <button type="button" class="qa__tab" :aria-pressed="view === 'results'" @click="openResults">Kim kaç puan aldı</button>
    </div>

    <section v-if="view === 'results'">
      <div v-if="resultsFailed" class="qa__empty">
        <p>Sonuçlar yüklenemedi.</p>
        <button type="button" class="qa__btn" @click="openResults">Tekrar dene</button>
      </div>
      <div v-else-if="!results" class="qa__empty"><v-progress-circular indeterminate size="28" width="3" /></div>
      <p v-else-if="!results.length" class="qa__empty">Henüz quiz çözen olmadı. Biri bitirince puanı burada görünür.</p>
      <template v-else>
        <div v-if="resultGames.length > 1" class="qa__bar">
          <button type="button" class="qa__tab" :aria-pressed="!gameFilter" @click="gameFilter = 0">Tüm oyunlar</button>
          <button v-for="[id, name] in resultGames" :key="id" type="button" class="qa__tab" :aria-pressed="gameFilter === id" @click="gameFilter = id">{{ name }}</button>
        </div>
        <ul class="qa__scores">
          <li v-for="r in shownResults" :key="`${r.uid}-${r.appId}-${r.atMs}`">
            <PanelUserAvatar :src="r.photo" :name="r.name" :size="38" />
            <span class="qa__who">
              <NuxtLink :to="`/oyuncu/${r.uid}`">{{ r.name }}</NuxtLink>
              <small>{{ r.game }} · {{ when(r.atMs) }}</small>
            </span>
            <span class="qa__pts"><strong>{{ r.points }}</strong> / {{ quizMax(r.level) }}<small>{{ QUIZ_LEVEL_NAMES[r.level] }} · {{ r.correct }}/{{ QUIZ_LENGTH }} doğru</small></span>
          </li>
        </ul>
      </template>
    </section>

    <section v-else-if="view === 'add'">
      <p v-if="!configured" class="qa__note" role="alert">GEMINI_API_KEY tanımlı değil, soru üretilemez.</p>

      <div v-if="jobs.length" class="qa__jobs" aria-live="polite">
        <p v-if="running" class="qa__lead">Her oyun yaklaşık 45 saniye sürüyor. Bitene kadar bu sayfada kal.</p>
        <ul>
          <li v-for="j in jobs" :key="j.appId">
            <img v-if="j.poster" :src="j.poster" alt="" referrerpolicy="no-referrer" />
            <span class="qa__who">{{ j.name }}<small :class="{ qa__err: j.state === 'fail' }">{{ j.note }}</small></span>
            <v-progress-circular v-if="j.state === 'run'" indeterminate size="22" width="2" />
            <button v-else-if="j.state === 'ok'" type="button" class="qa__btn qa__btn--ok" @click="openJob(j)">Soruları incele</button>
            <button v-else-if="j.state === 'fail'" type="button" class="qa__btn" :disabled="running" @click="startJobs([j])">Tekrar dene</button>
          </li>
        </ul>
      </div>

      <template v-if="!running">
        <p class="qa__lead">En fazla {{ PICK_MAX }} oyun seç. Hazırlanan sorular sen onaylayınca yayına çıkar.</p>
        <label class="qa__search">
          <v-icon icon="mdi-magnify" size="20" />
          <input v-model="term" type="search" placeholder="Steam'de oyun ara" aria-label="Steam'de oyun ara" autocomplete="off" />
          <v-progress-circular v-if="searching" indeterminate size="18" width="2" />
        </label>
        <h2 class="qa__h">{{ found ? "Arama sonuçları" : "Sitede en çok oynananlardan öneriler" }}</h2>
        <p v-if="searchFailed" class="qa__empty">Arama yapılamadı, tekrar dene.</p>
        <p v-else-if="found && !found.length && !searching" class="qa__empty">Bu adla oyun bulunamadı. Oyunun İngilizce adını dene.</p>
        <p v-else-if="!options.length && !searching && !loading" class="qa__empty">Yeni öneri yok. Yukarıdan oyun arayabilirsin.</p>
        <ul v-else class="qa__picks">
          <li v-for="g in options" :key="g.appId">
            <button
              type="button"
              class="qa__pick"
              :aria-pressed="isPicked(g.appId)"
              :disabled="hasQuiz(g.appId) || (picks.length >= PICK_MAX && !isPicked(g.appId))"
              @click="toggle(g)"
            >
              <img v-if="g.poster || g.header" :src="g.poster || g.header" alt="" loading="lazy" referrerpolicy="no-referrer" />
              <v-icon v-if="isPicked(g.appId)" icon="mdi-check-circle" size="26" class="qa__check" />
              <span>{{ g.name }}<small v-if="hasQuiz(g.appId)">Quizi var</small></span>
            </button>
          </li>
        </ul>
        <div v-if="picks.length" class="qa__tray">
          <span class="qa__tray-names">
            <button v-for="p in picks" :key="p.appId" type="button" class="qa__chip" :aria-label="`${p.name} seçimini kaldır`" @click="toggle(p)">
              {{ p.name }} <v-icon icon="mdi-close" size="15" />
            </button>
          </span>
          <button type="button" class="qa__btn qa__btn--ok" :disabled="!configured" @click="startJobs(picks)">{{ picks.length }} quiz üret</button>
        </div>
      </template>
    </section>

    <section v-else-if="!current">
      <p class="qa__lead">
        Sorular sen onaylamadan yayına çıkmaz. Bir quiz {{ QUIZ_LENGTH }} soru onaylanınca açılır; bir zorluğun
        seçilebilmesi için o seviyeden en az 2 soru gerekir.
      </p>
      <p v-if="message" class="qa__note" role="status">{{ message }}</p>
      <div v-if="loading" class="qa__empty"><v-progress-circular indeterminate size="28" width="3" /></div>
      <div v-else-if="!games.length" class="qa__empty">
        <p>Henüz quiz yok.</p>
        <button type="button" class="qa__btn qa__btn--ok" @click="view = 'add'">Yeni quiz üret</button>
      </div>
      <ul v-else class="qa__games">
        <li v-for="g in games" :key="g.appId" :class="{ 'qa__game--off': g.hidden }">
          <img v-if="g.poster || g.header" :src="g.poster || g.header" alt="" loading="lazy" referrerpolicy="no-referrer" />
          <div class="qa__game">
            <strong>{{ g.name }}</strong>
            <small>
              <b :class="{ qa__live: stateOf(g) === 'Yayında' }">{{ stateOf(g) }}</b>
              · {{ g.approved.reduce((x, y) => x + y, 0) }} onaylı · {{ g.pending }} bekliyor
              <template v-if="playable(g)"> · açık zorluklar: {{ levelsOf(g) }}</template>
            </small>
            <small v-if="g.lastError" class="qa__err">{{ explain(g.lastError) }}</small>
            <div v-if="asking === g.appId" class="qa__acts">
              <span class="qa__ask">Tüm soruları kalıcı silinsin mi? Oyuncuların puanları kalır.</span>
              <button type="button" class="qa__btn" :disabled="busy" @click="asking = 0">Vazgeç</button>
              <button type="button" class="qa__btn qa__btn--bad" :disabled="busy" @click="remove(g)">
                <v-progress-circular v-if="working === `delete:${g.appId}`" indeterminate size="16" width="2" /> Evet, sil
              </button>
            </div>
            <div v-else class="qa__acts">
              <button type="button" class="qa__btn" :class="{ 'qa__btn--ok': g.pending }" :disabled="busy" @click="openGame(g)">
                <v-progress-circular v-if="working === `open:${g.appId}`" indeterminate size="16" width="2" />
                {{ g.pending ? "Soruları onayla" : "Sorular" }}
              </button>
              <button type="button" class="qa__btn" :disabled="busy || running || !configured" @click="moreQuestions(g)">Ek soru üret</button>
              <button type="button" class="qa__btn" :disabled="busy" @click="setVisible(g)">
                <v-progress-circular v-if="working === `hide:${g.appId}`" indeterminate size="16" width="2" />
                <v-icon v-else :icon="g.hidden ? 'mdi-eye-outline' : 'mdi-eye-off-outline'" size="17" />
                {{ g.hidden ? "Göster" : "Gizle" }}
              </button>
              <button type="button" class="qa__btn" :disabled="busy" @click="asking = g.appId">
                <v-icon icon="mdi-delete-outline" size="17" /> Sil
              </button>
            </div>
          </div>
        </li>
      </ul>
    </section>

    <section v-else>
      <button type="button" class="qa__btn" @click="current = null"><v-icon icon="mdi-arrow-left" size="17" /> Tüm quizler</button>
      <h2 class="qa__h">{{ current.name }}</h2>
      <p v-if="message" class="qa__note" role="status">{{ message }}</p>
      <div class="qa__bar">
        <button v-for="t in TABS" :key="t.id" type="button" class="qa__tab" :aria-pressed="status === t.id" @click="status = t.id">
          {{ t.label }} ({{ countOf(t.id) }})
        </button>
        <button
          v-if="status === 'pending' && shown.length"
          type="button"
          class="qa__btn qa__btn--ok qa__all"
          :disabled="busy"
          @click="setStatus('all', 'approve', shown.map((q) => q.id))"
        >
          <v-progress-circular v-if="working === 'all'" indeterminate size="16" width="2" /> Hepsini onayla
        </button>
      </div>
      <p v-if="!shown.length" class="qa__empty">Bu bölümde soru yok.</p>
      <article v-for="q in shown" :key="q.id" class="qa__q">
        <small>{{ QUIZ_LEVEL_NAMES[q.level] }}</small>
        <h3>{{ q.text }}</h3>
        <ol>
          <li v-for="(o, i) in q.options" :key="i" :class="{ 'qa__right': i === q.answer }">{{ o }}<span v-if="i === q.answer"> (doğru)</span></li>
        </ol>
        <blockquote lang="en">{{ q.quote }}</blockquote>
        <div class="qa__foot">
          <a :href="q.source.url" target="_blank" rel="noopener noreferrer">{{ q.source.title }}</a>
          <button v-if="q.status !== 'rejected'" type="button" class="qa__btn" :disabled="busy" @click="setStatus(`no:${q.id}`, 'reject', [q.id])">
            <v-progress-circular v-if="working === `no:${q.id}`" indeterminate size="16" width="2" /> Reddet
          </button>
          <button v-if="q.status !== 'approved'" type="button" class="qa__btn qa__btn--ok" :disabled="busy" @click="setStatus(`ok:${q.id}`, 'approve', [q.id])">
            <v-progress-circular v-if="working === `ok:${q.id}`" indeterminate size="16" width="2" /> Onayla
          </button>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.qa {
  max-width: 60rem;
  margin: 0 auto;
  padding: 0.35rem 0.25rem 2rem;
}
.qa__lead,
.qa__empty {
  color: var(--panel-muted, #94a3b8);
}
.qa__empty {
  padding: 2rem 0;
  text-align: center;
}
.qa__note {
  padding: 0.7rem 0.9rem;
  border-radius: 0.7rem;
  border: 1px solid rgb(167 139 250 / 0.4);
  background: rgb(167 139 250 / 0.1);
}
.qa__views {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.9rem 0 1rem;
}
.qa__scores {
  margin: 0;
  padding: 0;
  list-style: none;
}
.qa__scores li {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.75rem 0.2rem;
  border-bottom: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
}
.qa__who {
  flex: 1;
  min-width: 0;
  font-weight: 700;
}
.qa__who a {
  color: inherit;
  text-decoration: none;
}
.qa__who a:hover {
  text-decoration: underline;
}
.qa__who small,
.qa__pts small {
  display: block;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.8rem;
  font-weight: 500;
}
.qa__pts {
  flex-shrink: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.qa__pts strong {
  font-size: 1.2rem;
}
.qa__games,
.qa__jobs ul {
  display: grid;
  gap: 0.6rem;
  margin: 1rem 0;
  padding: 0;
  list-style: none;
}
.qa__games li,
.qa__jobs li {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem;
  border-radius: 0.9rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
}
.qa__games img,
.qa__jobs img {
  flex: 0 0 auto;
  width: 4.6rem;
  aspect-ratio: 2 / 3;
  border-radius: 0.55rem;
  object-fit: cover;
}
.qa__jobs img {
  width: 2.6rem;
}
.qa__game--off img {
  filter: grayscale(1) brightness(0.6);
}
.qa__game {
  display: grid;
  flex: 1;
  min-width: 0;
}
.qa__game > strong {
  font-size: 1.05rem;
}
.qa__game small {
  color: var(--panel-muted, #94a3b8);
}
.qa__game .qa__live {
  color: #34d399;
}
.qa .qa__err {
  color: #f87171;
}
.qa__acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.6rem;
}
.qa__ask {
  flex: 1 1 14rem;
  font-size: 0.88rem;
  font-weight: 600;
}
.qa__h {
  margin: 1.2rem 0 0.6rem;
  font-size: 1.05rem;
  font-weight: 700;
}
.qa__search {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-height: 3rem;
  margin-top: 0.8rem;
  padding: 0 1rem;
  border-radius: 0.9rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.18));
}
.qa__search:focus-within {
  border-color: #a78bfa;
}
.qa__search input {
  flex: 1;
  min-width: 0;
  min-height: 2.8rem;
  border: 0;
  outline: 0;
  background: none;
  color: inherit;
  font-size: 1rem;
}
.qa__picks {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(8.2rem, 1fr));
  gap: 0.8rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.qa__pick {
  position: relative;
  display: grid;
  align-content: start;
  gap: 0.45rem;
  width: 100%;
  text-align: left;
  font-size: 0.86rem;
  font-weight: 600;
  line-height: 1.3;
}
.qa__pick img {
  width: 100%;
  aspect-ratio: 2 / 3;
  border-radius: 0.7rem;
  object-fit: cover;
  background: #1a2338;
  outline: 3px solid transparent;
  outline-offset: -3px;
}
.qa__pick:hover:not(:disabled) img,
.qa__pick[aria-pressed="true"] img {
  outline-color: #a78bfa;
}
.qa__pick:disabled {
  opacity: 0.45;
}
.qa__pick small {
  display: block;
  color: var(--panel-muted, #94a3b8);
}
.qa__check {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  border-radius: 50%;
  background: #140c2e;
  color: #c4b5fd;
}
/* Seçilenler altta sabit durur; panel zemini iki temada da gelir */
.qa__tray {
  position: sticky;
  bottom: 1rem;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 0.8rem;
  margin-top: 1rem;
  padding: 0.7rem;
  border-radius: 1rem;
  border: 1px solid rgb(167 139 250 / 0.5);
  background: var(--panel-bg, #0b1120);
}
.qa__tray-names {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 0.4rem;
  min-width: 0;
}
.qa__chip {
  min-height: 2.2rem;
  padding: 0.2rem 0.7rem;
  border-radius: 99px;
  background: rgb(167 139 250 / 0.16);
  font-size: 0.82rem;
  font-weight: 600;
}
.qa__btn,
.qa__tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 2.6rem;
  padding: 0 1rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.18));
  font-size: 0.86rem;
  font-weight: 700;
  white-space: nowrap;
}
.qa__btn:disabled {
  opacity: 0.55;
}
.qa__btn--bad {
  border-color: transparent;
  background: #dc2626;
  color: #fff;
}
.qa__btn--ok {
  border-color: transparent;
  background: #a78bfa;
  color: #140c2e;
}
.qa__bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.8rem 0 0.75rem;
}
.qa__tab[aria-pressed="true"] {
  border-color: #a78bfa;
}
.qa__all {
  margin-left: auto;
}
.qa__q {
  padding: 1rem 0;
  border-top: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
}
.qa__q small {
  color: var(--panel-muted, #94a3b8);
}
.qa__q h3 {
  margin: 0.15rem 0 0.5rem;
  font-size: 1.02rem;
  font-weight: 700;
}
.qa__q ol {
  margin: 0;
  padding-left: 1.4rem;
  list-style: upper-alpha;
}
.qa__right {
  font-weight: 800;
}
.qa__q blockquote {
  margin: 0.7rem 0;
  font-size: 0.86rem;
  font-style: italic;
  color: var(--panel-muted, #94a3b8);
}
.qa__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.qa__foot a {
  margin-right: auto;
  font-size: 0.82rem;
}
@media (max-width: 600px) {
  .qa__games li {
    align-items: flex-start;
    gap: 0.8rem;
  }
  .qa__picks {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.6rem;
  }
  .qa__tray {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
