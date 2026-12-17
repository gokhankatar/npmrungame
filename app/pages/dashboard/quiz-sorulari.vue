<script setup lang="ts">
/** Site sahibi: hazırlanan quiz sorularını kaynağıyla görüp onaylar / reddeder. */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import { isChannelOwner } from "~/utils/channelOwnerGames";
import {
  QUIZ_LENGTH,
  QUIZ_LEVEL_NAMES,
  QUIZ_LEVELS,
  QUIZ_MAX_POINTS,
  QUIZ_MIX,
  type QuizLevel,
  type QuizScoreRow,
  type QuizSource,
} from "~/utils/quiz";
import store from "~/store/store";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });
useSeoMeta({ title: "Quiz soruları | npmrungame", robots: "noindex, nofollow" });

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
type Game = { appId: number; name: string; approved: number[]; pending: number; generatedAtMs: number; lastError: string; target: boolean };

const _store = store();
const { quizFetch } = useQuiz();
const games = ref<Game[]>([]);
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
const playable = (g: Game) => QUIZ_LEVELS.every((l, i) => (g.approved[i] || 0) >= QUIZ_MIX[l]);

async function run(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  message.value = "";
  try {
    await fn();
  } catch {
    message.value = "İşlem tamamlanamadı, tekrar dene.";
  } finally {
    busy.value = false;
  }
}

async function loadGames() {
  const r = await quizFetch<{ configured: boolean; games: Game[] }>("/api/admin/quiz");
  configured.value = r.configured;
  games.value = r.games;
  if (current.value) current.value = r.games.find((g) => g.appId === current.value!.appId) || null;
}

/* ---- Sonuçlar: kim hangi quizden kaç puan aldı ---- */
const view = ref<"questions" | "results">("questions");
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
const openGame = (g: Game) => run(() => loadQuestions(g));

const setStatus = (action: "approve" | "reject", ids: string[]) =>
  run(async () => {
    if (!current.value || !ids.length) return;
    const r = await quizFetch<{ questions: Question[] }>("/api/admin/quiz", { action, appId: current.value.appId, ids });
    questions.value = r.questions;
    await loadGames();
  });

const generate = (g: Game) =>
  run(async () => {
    const r = await quizFetch<{ added?: number; skipped?: string; error?: string }>("/api/admin/quiz", { action: "generate", appId: g.appId });
    await loadGames();
    if (r.added) {
      status.value = "pending";
      await loadQuestions(g);
      message.value = `${g.name} için ${r.added} soru hazır, onayını bekliyor.`;
    } else if (r.skipped === "locked") message.value = "Şu an başka bir üretim sürüyor, bir dakika sonra dene.";
    else message.value = `Soru üretilemedi (${r.error || r.skipped || "bilinmeyen hata"}).`;
  });

onMounted(async () => {
  if (!isChannelOwner(_store.user?.uid)) return void navigateTo("/dashboard", { replace: true });
  await run(loadGames);
  loading.value = false;
});
</script>

<template>
  <div class="qa">
    <PanelPageTitle text="Quiz soruları" />
    <div class="qa__views">
      <button type="button" class="qa__tab" :aria-pressed="view === 'questions'" @click="view = 'questions'">Sorular</button>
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
            <span class="qa__pts"><strong>{{ r.points }}</strong> / {{ QUIZ_MAX_POINTS }}<small>{{ r.correct }}/{{ QUIZ_LENGTH }} doğru</small></span>
          </li>
        </ul>
      </template>
    </section>

    <template v-else>
    <p class="qa__lead">
      Sorular sen onaylamadan yayına çıkmaz. Bir oyunun quizi, en az
      {{ QUIZ_LEVELS.map((l) => `${QUIZ_MIX[l]} ${QUIZ_LEVEL_NAMES[l].toLocaleLowerCase("tr")}`).join(", ") }} soru onaylanınca açılır.
    </p>
    <p v-if="!configured" class="qa__note" role="alert">GEMINI_API_KEY tanımlı değil, soru üretilemez.</p>
    <p v-if="message" class="qa__note" role="status">{{ message }}</p>

    <div v-if="loading" class="qa__empty"><v-progress-circular indeterminate size="28" width="3" /></div>
    <ul v-else class="qa__games">
      <li v-for="g in games" :key="g.appId" :class="{ 'qa__game--on': current?.appId === g.appId }">
        <button type="button" class="qa__game" :disabled="busy" @click="openGame(g)">
          <strong>{{ g.name }}</strong>
          <small>
            {{ playable(g) ? "Yayında" : "Henüz açılmadı" }} · {{ g.approved.reduce((a, b) => a + b, 0) }} onaylı · {{ g.pending }} bekliyor
          </small>
          <small v-if="g.lastError" class="qa__err">Son hata: {{ g.lastError }}</small>
        </button>
        <button v-if="g.target" type="button" class="qa__btn" :disabled="busy || !configured" @click="generate(g)">Soru üret</button>
      </li>
    </ul>
    <p v-if="busy && !loading" class="qa__busy"><v-progress-circular indeterminate size="14" width="2" /> Çalışıyor, soru üretmek 45 saniyeyi bulabilir.</p>

    <template v-if="current">
      <div class="qa__bar">
        <button v-for="t in TABS" :key="t.id" type="button" class="qa__tab" :aria-pressed="status === t.id" @click="status = t.id">
          {{ t.label }} ({{ countOf(t.id) }})
        </button>
        <button
          v-if="status === 'pending' && shown.length"
          type="button"
          class="qa__btn qa__btn--ok qa__all"
          :disabled="busy"
          @click="setStatus('approve', shown.map((q) => q.id))"
        >
          Hepsini onayla
        </button>
      </div>
      <p v-if="!shown.length" class="qa__empty">Bu bölümde soru yok.</p>
      <article v-for="q in shown" :key="q.id" class="qa__q">
        <small>{{ QUIZ_LEVEL_NAMES[q.level] }}</small>
        <h2>{{ q.text }}</h2>
        <ol>
          <li v-for="(o, i) in q.options" :key="i" :class="{ 'qa__right': i === q.answer }">{{ o }}<span v-if="i === q.answer"> (doğru)</span></li>
        </ol>
        <blockquote lang="en">{{ q.quote }}</blockquote>
        <div class="qa__foot">
          <a :href="q.source.url" target="_blank" rel="noopener noreferrer">{{ q.source.title }}</a>
          <button v-if="q.status !== 'rejected'" type="button" class="qa__btn" :disabled="busy" @click="setStatus('reject', [q.id])">Reddet</button>
          <button v-if="q.status !== 'approved'" type="button" class="qa__btn qa__btn--ok" :disabled="busy" @click="setStatus('approve', [q.id])">Onayla</button>
        </div>
      </article>
    </template>
    </template>
  </div>
</template>

<style scoped>
.qa {
  max-width: 60rem;
  margin: 0 auto;
  padding: 0.35rem 0.25rem 2rem;
}
.qa__lead,
.qa__busy,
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
.qa__games {
  display: grid;
  gap: 0.5rem;
  margin: 1rem 0;
  padding: 0;
  list-style: none;
}
.qa__games li {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.6rem 0.9rem;
  border-radius: 0.8rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
}
.qa__games .qa__game--on {
  border-color: #a78bfa;
}
.qa__game {
  display: grid;
  flex: 1;
  min-width: 0;
  min-height: 2.75rem;
  text-align: left;
}
.qa__game small {
  color: var(--panel-muted, #94a3b8);
}
.qa__game .qa__err {
  color: #f87171;
}
.qa__btn,
.qa__tab {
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
.qa__btn--ok {
  border-color: transparent;
  background: #a78bfa;
  color: #140c2e;
}
.qa__bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 1.5rem 0 0.75rem;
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
.qa__q h2 {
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
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
