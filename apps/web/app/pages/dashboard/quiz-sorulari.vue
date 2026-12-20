<script setup lang="ts">
/** Site sahibi: quiz üretir, soruları onaylar, kartları gizler ya da siler, puanları görür. */
import PanelListPagination from "~/components/panel/PanelListPagination.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import QuizApproveAll from "~/components/quiz/QuizApproveAll.vue";
import { useQuizApproveAll } from "~/composables/quiz/useQuizApproveAll";
import { usePanelListPagination } from "~/composables/panel/usePanelListPagination";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import {
  openLevels,
  QUIZ_LENGTH,
  QUIZ_LEVEL_NAMES,
  quizMax,
  type QuizLevel,
  type QuizScoreRow,
  type QuizSource,
} from "~/utils/quiz/quiz";
import { QUIZ_CATEGORIES, QUIZ_MEDIA, quizKind, type QuizKind } from "~/utils/quiz/quizMedia";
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
const TABS: { id: Status; label: string; icon: string }[] = [
  { id: "pending", label: "Onay bekleyen", icon: "mdi-clock-outline" },
  { id: "approved", label: "Yayında", icon: "mdi-check-circle-outline" },
  { id: "rejected", label: "Reddedilen", icon: "mdi-close-circle-outline" },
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

/** Liste hiç yüklenemedi: "quiz yok" yerine tekrar dene gösterilir */
const listFailed = ref(false);
async function loadList() {
  loading.value = true;
  listFailed.value = false;
  await loadGames().catch(() => (listFailed.value = true));
  loading.value = false;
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
/** Oyuncu başına tek satır: toplam puan ve quiz sayısı; tıklayınca hangi quizden kaç aldığı */
type ScorePlayer = { uid: string; name: string; photo: string | null; points: number; games: number; lastMs: number; rows: QuizScoreRow[] };
const scorePlayers = computed<ScorePlayer[]>(() => {
  const by = new Map<string, ScorePlayer>();
  for (const r of results.value || []) {
    const p = by.get(r.uid) || { uid: r.uid, name: r.name, photo: r.photo, points: 0, games: 0, lastMs: 0, rows: [] };
    p.points += r.points;
    p.lastMs = Math.max(p.lastMs, r.atMs);
    p.rows.push(r);
    by.set(r.uid, p);
  }
  for (const p of by.values()) {
    p.rows.sort((a, b) => b.atMs - a.atMs);
    p.games = new Set(p.rows.map((r) => r.appId)).size;
  }
  return [...by.values()].sort((a, b) => b.points - a.points || b.lastMs - a.lastMs);
});
const openPlayer = ref("");
const posterOf = (appId: number) => {
  const g = games.value.find((x) => x.appId === appId);
  return g?.poster || g?.header || "";
};
const LEVEL_TONE: Record<number, string> = { 1: "green", 2: "amber", 3: "red" };
/** Açık quizin güncel hali (onay/gizleme sonrası liste yenilenince sayılar da değişsin) */
const liveCurrent = computed(() => games.value.find((g) => g.appId === current.value?.appId) || current.value!);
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

/* ---- Toplu onay: her quiz bitince listedeki sayıları yerinde güncelle, sonunda tazele ---- */
const { state: bulk } = useQuizApproveAll();
const waiting = computed(() => games.value.filter((g) => g.pending > 0 && !g.hidden));
watch(
  () => bulk.done.length,
  () => {
    const d = bulk.done[0];
    const g = d && games.value.find((x) => x.appId === d.appId);
    if (g) Object.assign(g, { pending: 0, approved: d.approved });
  }
);
watch(
  () => bulk.running,
  (on) => {
    if (!on) void loadGames().catch(() => {});
  }
);

/* ---- Kart görünürlüğü ve silme ---- */
const asking = ref(0);
const stateOf = (g: Game) => (g.hidden ? "Gizli" : playable(g) ? "Yayında" : g.pending ? "Onayını bekliyor" : "Soru yetersiz");
const STATE_LOOK: Record<string, { icon: string; tone: string }> = {
  Gizli: { icon: "mdi-eye-off-outline", tone: "slate" },
  Yayında: { icon: "mdi-broadcast", tone: "green" },
  "Onayını bekliyor": { icon: "mdi-clock-outline", tone: "amber" },
  "Soru yetersiz": { icon: "mdi-alert-circle-outline", tone: "red" },
};
const lookOf = (g: Game) => STATE_LOOK[stateOf(g)]!;

/** Liste filtresi: onay bekleyen sorusu olan, yayında, yetersiz, gizli */
type GameFilter = "all" | "pending" | "live" | "short" | "hidden";
const GAME_FILTERS: { id: GameFilter; label: string; icon: string; tone?: string; test: (g: Game) => boolean }[] = [
  { id: "all", label: "Tümü", icon: "mdi-cards-outline", test: () => true },
  { id: "pending", label: "Onay bekleyen", icon: "mdi-clock-outline", tone: "amber", test: (g) => g.pending > 0 },
  { id: "live", label: "Yayında", icon: "mdi-broadcast", tone: "green", test: (g) => !g.hidden && playable(g) },
  { id: "short", label: "Soru yetersiz", icon: "mdi-alert-circle-outline", tone: "red", test: (g) => !g.hidden && !playable(g) },
  { id: "hidden", label: "Gizli", icon: "mdi-eye-off-outline", tone: "slate", test: (g) => g.hidden },
];
const gameFilter = ref<GameFilter>("all");
/** Oyun / film / dizi: hem listede hem üretimde geçerli */
const kind = ref<QuizKind>("game");
const KINDS: { id: QuizKind; label: string; icon: string }[] = [
  { id: "game", label: "Oyunlar", icon: "mdi-controller-classic" },
  { id: "film", label: "Filmler", icon: "mdi-movie-open" },
  { id: "series", label: "Diziler", icon: "mdi-television-classic" },
];
const kindGames = computed(() => games.value.filter((g) => quizKind(g.appId) === kind.value));
const filterCount = (id: GameFilter) => kindGames.value.filter(GAME_FILTERS.find((x) => x.id === id)!.test).length;
const filters = computed(() => GAME_FILTERS.filter((x) => x.id === "all" || x.id === gameFilter.value || filterCount(x.id) > 0));
const gameTerm = ref("");
/** En son üretilen önce (onay bekleyenler için filtre var) */
const shownGames = computed(() =>
  kindGames.value
    .filter(GAME_FILTERS.find((x) => x.id === gameFilter.value)!.test)
    .filter((g) => g.name.toLocaleLowerCase("tr").includes(gameTerm.value.trim().toLocaleLowerCase("tr")))
    .sort((a, b) => b.generatedAtMs - a.generatedAtMs)
);
const kindWaiting = (k: QuizKind) => waiting.value.filter((g) => quizKind(g.appId) === k).length;

const { page: gPage, pageSize: gSize, pageCount: gPages, paginatedItems: gItems, totalCount: gTotal } = usePanelListPagination(shownGames, 12);
const gamesTop = ref<HTMLElement | null>(null);
watch([kind, gameFilter, gameTerm], () => (gPage.value = 1));
watch(kind, () => (gameTerm.value = ""));
watch(gPage, async () => {
  await nextTick();
  gamesTop.value?.scrollIntoView({ behavior: "smooth", block: "start" });
});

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
type Job = Pick & {
  state: "wait" | "run" | "ok" | "fail";
  note: string;
  added: number;
  startedAt: number;
  approving?: boolean;
  approved?: boolean;
};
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
    if (r.added) return { added: r.added, note: `${r.added} soru hazır, onayını bekliyor` };
    return { added: 0, note: explain(r.error || r.skipped || "no_valid_question") };
  }
}

async function startJobs(list: Pick[]) {
  if (running.value || !list.length) return;
  running.value = true;
  jobs.value = list.map((g) => ({ ...g, state: "wait", note: "Sırada", added: 0, startedAt: 0 }));
  picks.value = [];
  const timer = setInterval(() => (tick.value = Date.now()), 1000);
  try {
    for (const j of jobs.value) {
      if (left) return;
      j.state = "run";
      j.startedAt = tick.value = Date.now();
      const r = await generateOne(j);
      j.state = r.added ? "ok" : "fail";
      j.added = r.added;
      j.note = r.note;
      await loadGames().catch(() => {});
    }
  } finally {
    clearInterval(timer);
    running.value = false;
  }
}

/* Üretim tek seferde döner (soru soru akmaz): aşama ve çubuk geçen süreden tahmin edilir */
const tick = ref(Date.now());
const EST_SEC = 45;
function stageOf(j: Job) {
  const sec = Math.max(0, Math.floor((tick.value - j.startedAt) / 1000));
  const text = sec < 6 ? "Kaynaklar okunuyor" : sec < 38 ? "Yapay zekâ soruları yazıyor" : "Sorular kontrol ediliyor";
  return { sec, text, pct: Math.min(95, Math.round((sec / EST_SEC) * 100)) };
}
const jobsDone = computed(() => jobs.value.filter((j) => j.state === "ok" || j.state === "fail").length);
const jobsAdded = computed(() => jobs.value.reduce((n, j) => n + j.added, 0));

/** Üretim ekranından ayrılmadan: o oyunun onay bekleyen tüm sorularını yayına al */
async function approveJob(j: Job) {
  if (j.approving) return;
  j.approving = true;
  try {
    const all = (await quizFetch<{ questions: Question[] }>(`/api/admin/quiz?appId=${j.appId}`)).questions;
    const ids = all.filter((q) => q.status === "pending").map((q) => q.id);
    if (ids.length) await quizFetch("/api/admin/quiz", { action: "approve", appId: j.appId, ids });
    j.approved = true;
    j.note = `${ids.length} soru onaylandı, yayında`;
    await loadGames().catch(() => {});
  } catch {
    j.note = "Onaylanamadı, tekrar dene";
  } finally {
    j.approving = false;
  }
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
  if (q.length < 2 || kind.value !== "game") {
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
/** Film ve dizi hazır listeden seçilir, kategoriye göre süzülür; Steam araması yalnızca oyun içindir */
const cat = ref("");
watch(kind, () => {
  cat.value = "";
  term.value = "";
  gameFilter.value = "all";
});
const cats = computed(() => (kind.value === "game" ? [] : QUIZ_CATEGORIES[kind.value]));
const options = computed<Pick[]>(() =>
  kind.value === "game"
    ? found.value || suggested.value
    : QUIZ_MEDIA.filter((m) => quizKind(m.id) === kind.value && (!cat.value || m.cat === cat.value) && m.name.toLocaleLowerCase("tr").includes(term.value.trim().toLocaleLowerCase("tr")))
        .map((m) => ({ appId: m.id, name: m.name, header: "", poster: m.poster }))
        .sort((a, b) => Number(hasQuiz(a.appId)) - Number(hasQuiz(b.appId)))
);

const { page: oPage, pageSize: oSize, pageCount: oPages, paginatedItems: oItems, totalCount: oTotal } = usePanelListPagination(options, 24);
watch([kind, cat, term], () => (oPage.value = 1));

onBeforeUnmount(() => {
  left = true;
  clearTimeout(searchTimer);
});

onMounted(async () => {
  if (!isChannelOwner(_store.user?.uid)) return void navigateTo("/dashboard", { replace: true });
  await loadList();
});
</script>

<template>
  <div class="qa">
    <PanelPageTitle text="Quiz yönetimi" />
    <div class="qa__views qa__nav">
      <button type="button" class="qa__tab" :aria-pressed="view === 'questions'" @click="view = 'questions'"><v-icon icon="mdi-cards-outline" size="17" /> Quizler</button>
      <button type="button" class="qa__tab" :aria-pressed="view === 'add'" @click="view = 'add'"><v-icon icon="mdi-creation" size="17" /> Yeni quiz üret</button>
      <button type="button" class="qa__tab" :aria-pressed="view === 'results'" @click="openResults"><v-icon icon="mdi-podium" size="17" /> Kim kaç puan aldı</button>
    </div>

    <QuizApproveAll v-if="view === 'questions' && !current && !loading" :items="waiting" />

    <div v-if="view !== 'results' && !(view === 'questions' && current)" class="qa__views qa__kinds" role="group" aria-label="Quiz türü">
      <button v-for="k in KINDS" :key="k.id" type="button" class="qa__tab" :aria-pressed="kind === k.id" @click="kind = k.id"><v-icon :icon="k.icon" size="17" /> {{ k.label }}<b v-if="kindWaiting(k.id)" class="qa__wait" :title="`${kindWaiting(k.id)} quiz onayını bekliyor`">{{ kindWaiting(k.id) }}</b></button>
    </div>

    <section v-if="view === 'results'">
      <div v-if="resultsFailed" class="qa__empty">
        <p>Sonuçlar yüklenemedi.</p>
        <button type="button" class="qa__btn" data-tone="amber" @click="openResults"><v-icon icon="mdi-refresh" size="17" /> Tekrar dene</button>
      </div>
      <div v-else-if="!results" class="qa__empty"><v-progress-circular indeterminate size="28" width="3" /></div>
      <p v-else-if="!results.length" class="qa__empty">Henüz quiz çözen olmadı. Biri bitirince puanı burada görünür.</p>
      <template v-else>
        <p class="qa__lead">{{ scorePlayers.length }} oyuncu, {{ results.length }} quiz çözdü. Ayrıntı için oyuncuya tıkla.</p>
        <ul class="qa__scores">
          <li v-for="(p, i) in scorePlayers" :key="p.uid" :class="{ 'qa__pl--open': openPlayer === p.uid }">
            <button type="button" class="qa__pl" :aria-expanded="openPlayer === p.uid" @click="openPlayer = openPlayer === p.uid ? '' : p.uid">
              <span class="qa__rank">{{ i + 1 }}</span>
              <PanelUserAvatar :src="p.photo" :name="p.name" :size="40" />
              <span class="qa__who">
                {{ p.name }}
                <small>{{ p.rows.length }} quiz · {{ p.games }} farklı konu · son {{ when(p.lastMs) }}</small>
              </span>
              <span class="qa__pts"><strong>{{ p.points }}</strong><small>toplam puan</small></span>
              <v-icon icon="mdi-chevron-down" size="22" class="qa__chev" />
            </button>
            <div v-if="openPlayer === p.uid" class="qa__plays">
              <div v-for="r in p.rows" :key="`${r.appId}-${r.atMs}`" class="qa__play">
                <img v-if="posterOf(r.appId)" :src="posterOf(r.appId)" alt="" loading="lazy" referrerpolicy="no-referrer" />
                <span v-else class="qa__play-img"><v-icon icon="mdi-gamepad-variant-outline" size="18" /></span>
                <span class="qa__who">
                  {{ r.game }}
                  <small>{{ when(r.atMs) }} · {{ r.correct }}/{{ QUIZ_LENGTH }} doğru</small>
                </span>
                <span class="qa__state" :data-tone="LEVEL_TONE[r.level]">{{ QUIZ_LEVEL_NAMES[r.level] }}</span>
                <span class="qa__pts"><strong>{{ r.points }}</strong> / {{ quizMax(r.level) }}</span>
              </div>
              <NuxtLink :to="`/oyuncu/${p.uid}`" class="qa__btn qa__profile" data-tone="blue">
                <v-icon icon="mdi-account-outline" size="17" /> Profili aç
              </NuxtLink>
            </div>
          </li>
        </ul>
      </template>
    </section>

    <section v-else-if="view === 'add'">
      <p v-if="!configured" class="qa__note" role="alert">GEMINI_API_KEY tanımlı değil, soru üretilemez.</p>

      <div v-if="jobs.length" class="qa__jobs" aria-live="polite">
        <div class="qa__jobsum">
          <span><strong>{{ jobsDone }}/{{ jobs.length }}</strong> quiz bitti</span>
          <span><strong>{{ jobsAdded }}</strong> soru hazır</span>
          <small v-if="running">Her quiz yaklaşık {{ EST_SEC }} saniye sürüyor. Bitene kadar bu sayfada kal.</small>
        </div>
        <ul>
          <li v-for="j in jobs" :key="j.appId" :class="`qa__job--${j.state}`">
            <img v-if="j.poster" :src="j.poster" alt="" referrerpolicy="no-referrer" />
            <span class="qa__who">
              {{ j.name }}
              <template v-if="j.state === 'run'">
                <small>{{ stageOf(j).text }} · {{ stageOf(j).sec }} sn</small>
                <span class="qa__jobbar" aria-hidden="true"><span :style="{ width: `${stageOf(j).pct}%` }" /></span>
              </template>
              <small v-else :class="{ qa__err: j.state === 'fail', qa__ok: j.approved }">
                <v-icon v-if="j.state === 'ok'" :icon="j.approved ? 'mdi-check-circle-outline' : 'mdi-clock-outline'" size="14" />
                {{ j.note }}
              </small>
            </span>
            <v-progress-circular v-if="j.state === 'run'" indeterminate size="22" width="2" />
            <span v-else-if="j.state === 'ok'" class="qa__jobacts">
              <button v-if="!j.approved" type="button" class="qa__btn qa__btn--ok" :disabled="j.approving" @click="approveJob(j)">
                <v-progress-circular v-if="j.approving" indeterminate size="16" width="2" />
                <v-icon v-else icon="mdi-check-all" size="17" /> Hepsini onayla
              </button>
              <button type="button" class="qa__btn" data-tone="blue" :disabled="j.approving" @click="openJob(j)"><v-icon icon="mdi-eye-outline" size="17" /> İncele</button>
            </span>
            <button v-else-if="j.state === 'fail'" type="button" class="qa__btn" data-tone="amber" :disabled="running" @click="startJobs([j])"><v-icon icon="mdi-refresh" size="17" /> Tekrar dene</button>
          </li>
        </ul>
      </div>

      <template v-if="!running">
        <p class="qa__lead">En fazla {{ PICK_MAX }} {{ kind === "game" ? "oyun" : kind === "film" ? "film" : "dizi" }} seç. Hazırlanan sorular sen onaylayınca yayına çıkar.</p>
        <label class="qa__search">
          <v-icon icon="mdi-magnify" size="20" />
          <input v-model="term" type="search" :placeholder="kind === 'game' ? 'Steam\'de oyun ara' : 'Listede ara'" :aria-label="kind === 'game' ? 'Steam\'de oyun ara' : 'Listede ara'" autocomplete="off" />
          <v-progress-circular v-if="searching" indeterminate size="18" width="2" />
        </label>
        <div v-if="cats.length" class="qa__bar" role="group" aria-label="Kategori">
          <button type="button" class="qa__tab" :aria-pressed="!cat" @click="cat = ''">Tümü</button>
          <button v-for="c in cats" :key="c.key" type="button" class="qa__tab" :aria-pressed="cat === c.key" @click="cat = c.key"><v-icon :icon="c.icon" size="16" /> {{ c.name }}</button>
        </div>
        <h2 v-else class="qa__h">{{ found ? "Arama sonuçları" : "Sitede en çok oynananlardan öneriler" }}</h2>
        <p v-if="searchFailed" class="qa__empty">Arama yapılamadı, tekrar dene.</p>
        <p v-else-if="found && !found.length && !searching" class="qa__empty">Bu adla oyun bulunamadı. Oyunun İngilizce adını dene.</p>
        <p v-else-if="!options.length && !searching && !loading" class="qa__empty">Yeni öneri yok. Yukarıdan oyun arayabilirsin.</p>
        <ul v-else class="qa__picks">
          <li v-for="g in oItems" :key="g.appId">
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
        <PanelListPagination v-if="options.length > 24" v-model="oPage" v-model:page-size="oSize" :page-count="oPages" :total-count="oTotal" :unit="kind === 'film' ? 'film' : kind === 'series' ? 'dizi' : 'oyun'" />
        <div v-if="picks.length" class="qa__tray">
          <span class="qa__tray-names">
            <button v-for="p in picks" :key="p.appId" type="button" class="qa__chip" :aria-label="`${p.name} seçimini kaldır`" @click="toggle(p)">
              {{ p.name }} <v-icon icon="mdi-close" size="15" />
            </button>
          </span>
          <button type="button" class="qa__btn qa__btn--ok" :disabled="!configured" @click="startJobs(picks)"><v-icon icon="mdi-creation" size="17" /> {{ picks.length }} quiz üret</button>
        </div>
      </template>
    </section>

    <section v-else-if="!current">
      <p class="qa__lead">
        Sorular sen onaylamadan yayına çıkmaz. Bir quiz {{ QUIZ_LENGTH }} soru onaylanınca açılır; bir zorluğun
        seçilebilmesi için o seviyeden en az 2 soru gerekir.
      </p>
      <p v-if="message" class="qa__note" role="status">{{ message }}</p>
      <div v-if="!loading && kindGames.length" class="qa__bar" role="group" aria-label="Quiz filtresi">
        <button
          v-for="x in filters"
          :key="x.id"
          type="button"
          class="qa__tab qa__filter"
          :data-tone="x.tone"
          :aria-pressed="gameFilter === x.id"
          @click="gameFilter = x.id"
        >
          <v-icon :icon="x.icon" size="16" /> {{ x.label }} <span class="qa__fcount">{{ filterCount(x.id) }}</span>
        </button>
      </div>
      <label v-if="!loading && kindGames.length > 12" class="qa__search qa__search--list">
        <v-icon icon="mdi-magnify" size="20" />
        <input v-model="gameTerm" type="search" placeholder="Quizlerde ara" aria-label="Quizlerde ara" autocomplete="off" />
      </label>
      <p v-if="!loading && kindGames.length && !shownGames.length" class="qa__empty">{{ gameTerm.trim() ? `"${gameTerm.trim()}" için quiz bulunamadı.` : "Bu filtrede quiz yok." }}</p>
      <div v-if="loading" class="qa__empty"><v-progress-circular indeterminate size="28" width="3" /></div>
      <div v-else-if="listFailed" class="qa__empty" role="alert">
        <p>Quizler yüklenemedi, bağlantı bir an kopmuş olabilir.</p>
        <button type="button" class="qa__btn" data-tone="amber" @click="loadList"><v-icon icon="mdi-refresh" size="17" /> Tekrar dene</button>
      </div>
      <div v-else-if="!kindGames.length" class="qa__empty">
        <p>Bu türde henüz quiz yok.</p>
        <button type="button" class="qa__btn qa__btn--ok" @click="view = 'add'"><v-icon icon="mdi-creation" size="17" /> Yeni quiz üret</button>
      </div>
      <ul v-else ref="gamesTop" class="qa__games">
        <li v-for="g in gItems" :key="g.appId" :class="{ 'qa__game--off': g.hidden }">
          <img v-if="g.poster || g.header" :src="g.poster || g.header" alt="" loading="lazy" referrerpolicy="no-referrer" />
          <div class="qa__game">
            <strong>{{ g.name }}</strong>
            <small>
              <span class="qa__state" :data-tone="lookOf(g).tone"><v-icon :icon="lookOf(g).icon" size="14" /> {{ stateOf(g) }}</span>
              {{ g.approved.reduce((x, y) => x + y, 0) }} onaylı · {{ g.pending }} bekliyor
              <template v-if="playable(g)"> · açık zorluklar: {{ levelsOf(g) }}</template>
            </small>
            <small v-if="g.lastError" class="qa__err">{{ explain(g.lastError) }}</small>
            <small v-else-if="g.generatedAtMs" class="qa__made"><v-icon icon="mdi-calendar-clock" size="13" /> {{ when(g.generatedAtMs) }} üretildi</small>
            <div v-if="asking === g.appId" class="qa__acts">
              <span class="qa__ask">Tüm soruları kalıcı silinsin mi? Oyuncuların puanları kalır.</span>
              <button type="button" class="qa__btn" :disabled="busy" @click="asking = 0"><v-icon icon="mdi-close" size="17" /> Vazgeç</button>
              <button type="button" class="qa__btn qa__btn--bad" :disabled="busy" @click="remove(g)">
                <v-progress-circular v-if="working === `delete:${g.appId}`" indeterminate size="16" width="2" />
                <v-icon v-else icon="mdi-delete-outline" size="17" /> Evet, sil
              </button>
            </div>
            <div v-else class="qa__acts">
              <button type="button" class="qa__btn" :class="{ 'qa__btn--ok': g.pending }" :data-tone="g.pending ? undefined : 'blue'" :disabled="busy" @click="openGame(g)">
                <v-progress-circular v-if="working === `open:${g.appId}`" indeterminate size="16" width="2" />
                <v-icon v-else :icon="g.pending ? 'mdi-check-all' : 'mdi-format-list-checks'" size="17" />
                {{ g.pending ? "Soruları onayla" : "Sorular" }}
              </button>
              <button type="button" class="qa__btn" data-tone="violet" :disabled="busy || running || !configured" @click="moreQuestions(g)"><v-icon icon="mdi-plus-circle-outline" size="17" /> Ek soru üret</button>
              <button type="button" class="qa__btn" :data-tone="g.hidden ? 'green' : 'amber'" :disabled="busy" @click="setVisible(g)">
                <v-progress-circular v-if="working === `hide:${g.appId}`" indeterminate size="16" width="2" />
                <v-icon v-else :icon="g.hidden ? 'mdi-eye-outline' : 'mdi-eye-off-outline'" size="17" />
                {{ g.hidden ? "Göster" : "Gizle" }}
              </button>
              <button type="button" class="qa__btn" data-tone="red" :disabled="busy" @click="asking = g.appId">
                <v-icon icon="mdi-delete-outline" size="17" /> Sil
              </button>
            </div>
          </div>
        </li>
      </ul>
      <PanelListPagination v-if="shownGames.length > 12" v-model="gPage" v-model:page-size="gSize" :page-count="gPages" :total-count="gTotal" unit="quiz" />
    </section>

    <section v-else>
      <button type="button" class="qa__btn" @click="current = null"><v-icon icon="mdi-arrow-left" size="17" /> Tüm quizler</button>
      <div class="qa__rhead">
        <img v-if="liveCurrent.poster || liveCurrent.header" :src="liveCurrent.poster || liveCurrent.header" alt="" referrerpolicy="no-referrer" />
        <div>
          <h2 class="qa__h">{{ liveCurrent.name }}</h2>
          <span class="qa__state" :data-tone="lookOf(liveCurrent).tone"><v-icon :icon="lookOf(liveCurrent).icon" size="14" /> {{ stateOf(liveCurrent) }}</span>
          <p class="qa__lvls">
            Yayındaki sorular:
            <span v-for="l in [1, 2, 3] as const" :key="l" class="qa__state" :data-tone="LEVEL_TONE[l]">{{ QUIZ_LEVEL_NAMES[l] }} {{ liveCurrent.approved[l - 1] || 0 }}</span>
          </p>
        </div>
      </div>
      <p v-if="message" class="qa__note" role="status">{{ message }}</p>
      <div class="qa__bar">
        <button v-for="t in TABS" :key="t.id" type="button" class="qa__tab" :aria-pressed="status === t.id" @click="status = t.id">
          <v-icon :icon="t.icon" size="17" /> {{ t.label }} ({{ countOf(t.id) }})
        </button>
        <button
          v-if="status === 'pending' && shown.length"
          type="button"
          class="qa__btn qa__btn--ok qa__all"
          :disabled="busy"
          @click="setStatus('all', 'approve', shown.map((q) => q.id))"
        >
          <v-progress-circular v-if="working === 'all'" indeterminate size="16" width="2" />
          <v-icon v-else icon="mdi-check-all" size="17" /> Hepsini onayla
        </button>
      </div>
      <p v-if="!shown.length" class="qa__empty">Bu bölümde soru yok.</p>
      <article v-for="(q, n) in shown" :key="q.id" class="qa__q">
        <header class="qa__qhead">
          <span class="qa__qno">{{ n + 1 }}</span>
          <span class="qa__state" :data-tone="LEVEL_TONE[q.level]">{{ QUIZ_LEVEL_NAMES[q.level] }}</span>
        </header>
        <h3>{{ q.text }}</h3>
        <ol class="qa__opts">
          <li v-for="(o, i) in q.options" :key="i" :class="{ qa__right: i === q.answer }">
            <b>{{ "ABCD"[i] }}</b>
            <span>{{ o }}</span>
            <v-icon v-if="i === q.answer" icon="mdi-check-circle" size="18" :aria-label="'doğru cevap'" />
          </li>
        </ol>
        <figure class="qa__quote">
          <figcaption><v-icon icon="mdi-format-quote-open" size="16" /> Kaynaktaki cümle</figcaption>
          <blockquote lang="en">{{ q.quote }}</blockquote>
          <a :href="q.source.url" target="_blank" rel="noopener noreferrer"><v-icon icon="mdi-open-in-new" size="14" /> {{ q.source.title }}</a>
        </figure>
        <div class="qa__foot">
          <button v-if="q.status !== 'rejected'" type="button" class="qa__btn" data-tone="red" :disabled="busy" @click="setStatus(`no:${q.id}`, 'reject', [q.id])">
            <v-progress-circular v-if="working === `no:${q.id}`" indeterminate size="16" width="2" />
            <v-icon v-else icon="mdi-close" size="17" /> Reddet
          </button>
          <button v-if="q.status !== 'approved'" type="button" class="qa__btn qa__btn--ok" :disabled="busy" @click="setStatus(`ok:${q.id}`, 'approve', [q.id])">
            <v-progress-circular v-if="working === `ok:${q.id}`" indeterminate size="16" width="2" />
            <v-icon v-else icon="mdi-check" size="17" /> Onayla
          </button>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.qa .qa__made { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.74rem; opacity: 0.8; }
.qa {
  max-width: max(60rem * var(--wide-k, 1), var(--wide-min, 0px));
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
.qa__games { scroll-margin-top: 6rem; }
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
.qa__scores {
  display: grid;
  gap: 0.5rem;
}
.qa__scores > li {
  border-radius: 0.9rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  overflow: hidden;
}
.qa__pl--open {
  border-color: rgb(167 139 250 / 0.45) !important;
}
.qa__pl {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  width: 100%;
  padding: 0.7rem 0.9rem;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;
}
.qa__pl:hover {
  background: rgb(167 139 250 / 0.07);
}
.qa__rank {
  flex: 0 0 1.6rem;
  color: var(--panel-muted, #94a3b8);
  font-weight: 800;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.qa__chev {
  flex-shrink: 0;
  color: var(--panel-muted, #94a3b8);
  transition: transform 0.2s ease;
}
.qa__pl[aria-expanded="true"] .qa__chev {
  transform: rotate(180deg);
}
.qa__plays {
  display: grid;
  gap: 0.35rem;
  padding: 0.2rem 0.9rem 0.9rem;
}
.qa__play {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.45rem 0.6rem;
  border-radius: 0.7rem;
  background: rgb(var(--ink) / 0.035);
}
.qa__play img,
.qa__play-img {
  flex: 0 0 auto;
  width: 2.2rem;
  aspect-ratio: 2 / 3;
  border-radius: 0.4rem;
  object-fit: cover;
}
.qa__play-img {
  display: grid;
  place-items: center;
  background: rgb(var(--ink) / 0.06);
}
.qa__play .qa__pts strong {
  font-size: 1.05rem;
}
.qa__play .qa__state {
  flex-shrink: 0;
  margin: 0;
  padding-left: 0.55rem;
}
.qa__profile {
  justify-self: start;
  margin-top: 0.35rem;
  text-decoration: none;
}
@media (max-width: 520px) {
  .qa__rank {
    display: none;
  }
  .qa__pl,
  .qa__play {
    gap: 0.55rem;
  }
  .qa__plays {
    padding: 0.2rem 0.5rem 0.7rem;
  }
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
.qa__jobsum {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.4rem 1.2rem;
  margin-top: 0.8rem;
}
.qa__jobsum strong {
  font-size: 1.15rem;
  font-variant-numeric: tabular-nums;
}
.qa__jobsum small {
  flex-basis: 100%;
  color: var(--panel-muted, #94a3b8);
}
.qa__job--run {
  border-color: rgb(167 139 250 / 0.45) !important;
}
.qa__job--ok {
  border-color: rgb(52 211 153 / 0.35) !important;
}
.qa__jobs small {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}
.qa .qa__ok {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}
.qa__jobbar {
  display: block;
  height: 5px;
  margin-top: 0.45rem;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}
.qa__jobbar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #a78bfa, color-mix(in srgb, #34d399 var(--gk), var(--gb)));
  transition: width 1s linear;
}
.qa__jobacts {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem;
}
@media (max-width: 600px) {
  .qa__jobs li {
    flex-wrap: wrap;
  }
  .qa__jobacts {
    width: 100%;
    justify-content: stretch;
  }
  .qa__jobacts .qa__btn {
    flex: 1;
  }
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
.qa__state {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-right: 0.35rem;
  padding: 0.1rem 0.55rem 0.1rem 0.45rem;
  border-radius: 999px;
  background: rgb(var(--t) / 0.14);
  color: rgb(var(--t));
  font-size: 0.78rem;
  font-weight: 800;
  vertical-align: 1px;
}
.qa .qa__err {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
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
.qa__search--list { margin: 0 0 1rem; }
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
  background: color-mix(in srgb, #1a2338 var(--dk), #fff);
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
  background: color-mix(in srgb, #140c2e var(--dk), #fff);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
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
  background: rgb(167 139 250 / 0.16);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}
/* Üst satır sayfa sekmesi (altı çizili), alt satır içerik türü (birleşik düğme) */
.qa__nav { gap: 0 0.4rem; border-bottom: 1px solid var(--panel-border, rgb(255 255 255 / 0.14)); }
.qa__nav .qa__tab { min-height: 3rem; margin-bottom: -1px; border: 0; border-bottom: 3px solid transparent; border-radius: 0; font-size: 0.95rem; }
.qa__nav .qa__tab[aria-pressed="true"] { border-bottom-color: #a78bfa; background: none; }
.qa__kinds { display: inline-flex; gap: 0.25rem; padding: 0.3rem; border: 1px solid var(--panel-border, rgb(255 255 255 / 0.14)); border-radius: 1rem; background: var(--panel-card); }
.qa__kinds .qa__tab { border: 0; border-radius: 0.75rem; }
.qa__wait { min-width: 1.35rem; padding: 0.1rem 0.4rem; border-radius: 99px; background: #fbbf24; color: #1c1300; font-size: 0.72rem; font-weight: 800; line-height: 1.3; text-align: center; }
.qa__kinds .qa__tab[aria-pressed="true"], :global(.panel-shell[data-theme="light"] .qa .qa__kinds .qa__tab[aria-pressed="true"]) { background: #60a5fa; color: #04150e; }
.qa__kinds .qa__tab[aria-pressed="false"]:hover { background: rgb(148 163 184 / 0.14); }
@media (max-width: 600px) { .qa__nav { flex-wrap: nowrap; justify-content: space-between; gap: 0; } .qa__nav .qa__tab { padding: 0 0.35rem; font-size: 0.82rem; } .qa__nav .qa__tab .v-icon { display: none; } .qa__kinds { display: flex; flex-wrap: nowrap; } .qa__kinds .qa__tab { flex: 1; min-width: 0; gap: 0.3rem; padding: 0 0.3rem; font-size: 0.85rem; } .qa__kinds .qa__tab .v-icon { display: none; } }
.qa__btn[data-tone] {
  border-color: rgb(var(--t) / 0.4);
  background: rgb(var(--t) / 0.1);
  color: rgb(var(--t));
  transition: background 0.15s ease;
}
.qa__btn[data-tone]:not(:disabled):hover {
  background: rgb(var(--t) / 0.2);
}
[data-tone="green"] { --t: var(--brand-52); }
[data-tone="blue"] { --t: 96 165 250; }
[data-tone="violet"] { --t: 167 139 250; }
[data-tone="amber"] { --t: 251 191 36; }
[data-tone="red"] { --t: 248 113 113; }
[data-tone="slate"] { --t: 148 163 184; }
:global(.panel-shell[data-theme="light"] .qa [data-tone="green"]) { --t: 4 120 87; }
:global(.panel-shell[data-theme="light"] .qa [data-tone="blue"]) { --t: 29 78 216; }
:global(.panel-shell[data-theme="light"] .qa [data-tone="violet"]) { --t: 109 40 217; }
:global(.panel-shell[data-theme="light"] .qa [data-tone="amber"]) { --t: 180 83 9; }
:global(.panel-shell[data-theme="light"] .qa [data-tone="red"]) { --t: 185 28 28; }
:global(.panel-shell[data-theme="light"] .qa [data-tone="slate"]) { --t: 71 85 105; }
:global(.panel-shell[data-theme="light"] .qa .qa__tab[aria-pressed="true"]) { color: #5b21b6; }
.qa__filter[data-tone] .v-icon {
  color: rgb(var(--t));
}
.qa__filter[data-tone][aria-pressed="true"] {
  border-color: rgb(var(--t) / 0.6);
  background: rgb(var(--t) / 0.14);
  color: inherit;
}
.qa__fcount {
  min-width: 1.4rem;
  padding: 0 0.4rem;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.08);
  font-size: 0.75rem;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
:global(.panel-shell[data-theme="light"] .qa .qa__fcount) { background: rgb(15 23 42 / 0.08); }
.qa__all {
  margin-left: auto;
}
.qa__rhead {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin: 1rem 0 0.4rem;
}
.qa__rhead img {
  flex: 0 0 auto;
  width: 4.2rem;
  aspect-ratio: 2 / 3;
  border-radius: 0.6rem;
  object-fit: cover;
}
.qa__rhead .qa__h {
  margin: 0 0 0.35rem;
  font-size: 1.3rem;
}
.qa__lvls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin: 0.5rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.82rem;
}
.qa__lvls .qa__state {
  margin: 0;
  padding-left: 0.55rem;
}
.qa__q {
  margin-bottom: 0.8rem;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  background: rgb(var(--ink) / 0.02);
}
.qa__qhead {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.qa__qhead .qa__state {
  margin: 0;
  padding-left: 0.55rem;
}
.qa__qno {
  display: grid;
  place-items: center;
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 999px;
  background: rgb(167 139 250 / 0.16);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  font-size: 0.8rem;
  font-weight: 800;
}
.qa__q h3 {
  margin: 0.6rem 0 0.75rem;
  font-size: 1.06rem;
  font-weight: 700;
  line-height: 1.45;
}
.qa__opts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.qa__opts li {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.55rem 0.7rem;
  border-radius: 0.7rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  font-size: 0.92rem;
}
.qa__opts li span {
  flex: 1;
  min-width: 0;
}
.qa__opts b {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 1.6rem;
  height: 1.6rem;
  border-radius: 0.45rem;
  background: rgb(var(--ink) / 0.07);
  font-size: 0.78rem;
}
.qa__opts .qa__right {
  border-color: rgb(52 211 153 / 0.55);
  background: rgb(52 211 153 / 0.1);
  font-weight: 700;
}
.qa__opts .qa__right b {
  background: #34d399;
  color: #052e1c;
}
.qa__opts .qa__right .v-icon {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}
.qa__quote {
  margin: 0.8rem 0 0;
  padding: 0.6rem 0.8rem;
  border-left: 3px solid #a78bfa;
  border-radius: 0 0.6rem 0.6rem 0;
  background: rgb(167 139 250 / 0.07);
}
.qa__quote figcaption {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}
.qa__quote blockquote {
  margin: 0.3rem 0 0.4rem;
  font-size: 0.88rem;
  font-style: italic;
}
.qa__quote a {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.8rem;
  color: color-mix(in oklab, #a78bfa var(--ck), #6845b5);
}
.qa__foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.8rem;
}
:global(.panel-shell[data-theme="light"] .qa .qa__opts .qa__right .v-icon) { color: #047857; }
:global(.panel-shell[data-theme="light"] .qa .qa__quote a) { color: #6d28d9; }
:global(.panel-shell[data-theme="light"] .qa .qa__qno) { color: #5b21b6; }
:global(.panel-shell[data-theme="light"] .qa .qa__jobbar) { background: rgb(15 23 42 / 0.1); }
@media (max-width: 600px) {
  .qa__opts {
    grid-template-columns: minmax(0, 1fr);
  }
  .qa__q {
    padding: 0.85rem;
  }
  .qa__foot .qa__btn {
    flex: 1;
  }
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
