<script setup lang="ts">
/**
 * Quiz oynama. Doğru cevap ve puan sunucudan gelir; süre ilk gösterimde sunucuda başlar,
 * buradaki sayaç yalnızca göstergedir.
 */
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import QuizLevelPicker from "~/components/quiz/QuizLevelPicker.vue";
import { BADGE_BY_ID } from "~/utils/badges/badges";
import { quizKind, quizMediaById, quizName } from "~/utils/quiz/quizMedia";
import {
  QUIZ_LENGTH,
  QUIZ_LEVEL_NAMES,
  QUIZ_LEVEL_NAMES_EN,
  QUIZ_POINTS,
  QUIZ_SECONDS,
  quizMax,
  cardLevel,
  type QuizAnswerReply,
  type QuizProgress,
  type QuizQuestionView,
} from "~/utils/quiz/quiz";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const route = useRoute();
const appId = computed(() => Number(route.params.appId));
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const { me, loadMe, quizFetch } = useQuiz();

const phase = ref<"loading" | "intro" | "question" | "result" | "error">("loading");
const busy = ref(false);
const errorText = ref("");
const progress = ref<QuizProgress | null>(null);
const question = ref<QuizQuestionView | null>(null);
const reply = ref<QuizAnswerReply | null>(null);
const picked = ref<number | null>(null);
const leftMs = ref(0);
let deadline = 0;
let timer: ReturnType<typeof setInterval> | null = null;

const game = computed(() => me.value?.games.find((g) => g.appId === appId.value) || null);
const kind = computed(() => quizKind(appId.value));
/** Cümlelerdeki "bu oyun / bu film / bu dizi" */
const it = computed(() => ({ game: ["oyun", "game"], film: ["film", "film"], series: ["dizi", "series"] })[kind.value][en.value ? 1 : 0]!);
const backTo = computed(() =>
  kind.value === "game" ? "/dashboard/quiz" : { path: "/dashboard/quiz", query: { tur: kind.value === "film" ? "film" : "dizi", kategori: quizMediaById(appId.value)?.cat } }
);
const name = computed(() => quizName({ appId: appId.value, name: progress.value?.name || game.value?.name || "Quiz" }, en.value));
const header = computed(() => progress.value?.header || game.value?.header || "");
const poster = computed(() => game.value?.poster || "");
const { level, setLevel } = useQuizLevel();
/** Başlamış quizin zorluğu değişmez */
const chosen = computed(() => (game.value ? cardLevel(game.value, level.value) : level.value));
const max = computed(() => quizMax(progress.value?.level || chosen.value));
const result = computed(() => progress.value?.result || null);
const levelName = computed(() =>
  question.value ? (en.value ? QUIZ_LEVEL_NAMES_EN : QUIZ_LEVEL_NAMES)[question.value.level] : ""
);
useSeoMeta({ title: () => `${name.value} quiz | npmrungame`, robots: "noindex, nofollow" });

/** Cevaptan sonraki espri: [emoji, Türkçe, İngilizce] */
const QUIPS: Record<"right" | "wrong" | "late", [string, string, string][]> = {
  right: [
    ["🎯", "Tam isabet!", "Bullseye!"],
    ["🔥", tt("Alev aldın, dokunamıyoruz!"), "You're on fire!"],
    ["🧠", tt("Bu oyunu sen mi yazdın?"), "Did you write this game?"],
    ["🏆", tt("Kupa dolabına yer aç!"), "Make room in the trophy case!"],
    ["😎", tt("Çok rahattı, itiraf et."), "Too easy, admit it."],
    ["⚡", tt("Tek atış, tek cevap!"), "One shot, one answer!"],
    ["👑", tt("Saygılar ustam!"), "Respect, master!"],
    ["🕹️", tt("Kumanda doğru ellerde!"), "The controller is in good hands!"],
  ],
  wrong: [
    ["💀", tt("Öldün! Neyse ki kayıt noktası yakın."), "You died! Luckily there's a checkpoint."],
    ["🙈", tt("Bunu görmemiş olalım."), "Let's pretend we didn't see that."],
    ["🎮", tt("Kumandanın pili bitmiştir kesin."), "Must be the controller's battery."],
    ["🐌", tt("Lag vardı, değil mi?"), "It was lag, right?"],
    ["🤡", tt("Boss bu turu aldı."), "The boss takes this round."],
    ["📼", tt("Ara sahneleri geçmeyecektin!"), "You shouldn't have skipped the cutscenes!"],
    ["🫠", tt("Yakındı. Şaka, değildi."), "So close. Kidding, it wasn't."],
    ["🧪", tt("Canın az kaldı, iksir iç!"), "Low health, drink a potion!"],
  ],
  late: [
    ["⏰", tt("AFK mı kaldın?"), "Were you AFK?"],
    ["😴", tt("Yükleme ekranında uyuyakaldın galiba."), "Fell asleep on the loading screen?"],
    ["🐢", tt("Kaplumbağa bile bitirdi!"), "Even the turtle finished!"],
  ],
};
const SCREEN_QUIPS: typeof QUIPS = {
  right: [
    ["🎬", tt("Tek çekimde oldu!"), "Nailed it in one take!"],
    ["🍿", tt("Patlamış mısırın hakkını vermişsin!"), "You earned that popcorn!"],
    ["🧠", tt("Senaryoyu sen mi yazdın?"), "Did you write the script?"],
    ["🏆", tt("En iyi izleyici ödülü senin!"), "Best viewer award goes to you!"],
    ["😎", tt("Çok rahattı, itiraf et."), "Too easy, admit it."],
    ["🎯", "Tam isabet!", "Bullseye!"],
    ["👑", tt("Saygılar ustam!"), "Respect, master!"],
    ["🔥", tt("Alev aldın, dokunamıyoruz!"), "You're on fire!"],
  ],
  wrong: [
    ["🎬", tt("Kestik! Bu sahneyi baştan alalım."), "Cut! Let's take that again."],
    ["🍿", tt("Mısıra dalıp sahneyi kaçırmışsın."), "Popcorn distracted you there."],
    ["🤡", tt("Kötü karakter bu turu aldı."), "The villain takes this round."],
    ["📼", tt("İleri sarmayacaktın!"), "You shouldn't have fast-forwarded!"],
    ["📺", tt("Yayın koptu, değil mi?"), "The stream dropped, right?"],
    ["🙈", tt("Bunu görmemiş olalım."), "Let's pretend we didn't see that."],
    ["🫠", tt("Yakındı. Şaka, değildi."), "So close. Kidding, it wasn't."],
    ["😴", tt("Tam o sahnede uyuyakaldın galiba."), "Dozed off in that scene?"],
  ],
  late: [
    ["⏰", tt("Film bitti, salon boşaldı!"), "Show's over, the room is empty!"],
    ["😴", tt("Jeneriğe kadar uyudun galiba."), "Slept until the credits?"],
    ["🐢", tt("Kaplumbağa bile bitirdi!"), "Even the turtle finished!"],
  ],
};
/** Aynı quizde espriler tekrar etmesin diye soru sırasına göre seçilir */
const quip = computed<[string, string]>(() => {
  const r = reply.value;
  if (!r) return ["", ""];
  const list = (kind.value === "game" ? QUIPS : SCREEN_QUIPS)[r.correct ? "right" : picked.value === null || r.timedOut ? "late" : "wrong"];
  const [emoji, tr, eng] = list[((question.value?.index || 0) + (appId.value % 7)) % list.length]!;
  return [emoji, en.value ? eng : tr];
});

const verdict = computed(() => {
  const c = result.value?.correct ?? 0;
  if (c === QUIZ_LENGTH) return en.value ? "Flawless!" : "Kusursuz!";
  if (c >= 7) return en.value ? `You really know this ${it.value}` : "Bu işi gerçekten biliyorsun";
  if (c >= 4) return en.value ? "Not bad at all" : "Hiç fena değil";
  return en.value ? "This one was tough" : "Bu seferki zorladı";
});

/** Bu hafta bir zorluğu bitirdiyse: sonucu ve açık kalan üst zorluklar */
const clearedText = computed(() => {
  const g = game.value;
  if (!g?.cleared) return "";
  const names = en.value ? QUIZ_LEVEL_NAMES_EN : QUIZ_LEVEL_NAMES;
  const up = g.open.map((l) => names[l]).join(en.value ? " or " : " ya da ");
  return en.value
    ? `You scored ${g.points}/${quizMax(g.cleared)} on ${names[g.cleared]}. Ready for ${up}?`
    : `${names[g.cleared]}'da ${g.points}/${quizMax(g.cleared)} yaptın. ${up} için hazır mısın?`;
});

/** Soru ekranındaki ilerleme halkası: cevaplanan / toplam */
const GAUGE_C = 2 * Math.PI * 15.5;
const answered = computed(() => progress.value?.marks.length || 0);
const gaugeLen = computed(() => (answered.value / (progress.value?.total || QUIZ_LENGTH)) * GAUGE_C);

function showError(e: unknown) {
  const code = quizErrorCode(e);
  const t: Record<string, [string, string]> = {
    no_new_questions: ["Burada çözmediğin yeterli soru kalmadı. Yeni sorular eklenince tekrar gel.", "You've answered everything we have here. Come back when new questions arrive."],
    no_quiz: [`Bu ${kind.value === "game" ? "oyunun" : kind.value === "film" ? "filmin" : "dizinin"} quizi henüz hazır değil.`, `The quiz for this ${it.value} isn't ready yet.`],
    level_locked: ["Bu hafta burada yalnızca daha zor bir seviye çözebilirsin.", "This week you can only take a harder level here."],
  };
  errorText.value = (t[code] || ["Bağlantıda bir sorun oldu. Quizin kayıtlı, kaldığın yerden devam edebilirsin.", "Something went wrong. Your quiz is saved and you can pick up where you left off."])[en.value ? 1 : 0];
  phase.value = "error";
}

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

function tick() {
  leftMs.value = Math.max(0, deadline - Date.now());
  if (!leftMs.value) void answer(null);
}

async function showNext() {
  const p = progress.value;
  if (!p) return;
  if (p.result) {
    phase.value = "result";
    void loadMe().catch(() => {});
    return;
  }
  // Son cevap kaydedildi ama sonuç yazılamadıysa başlat ucu tamamlar
  if (p.index >= p.total) return begin();
  const q = await quizFetch<QuizQuestionView>("/api/quiz/next", { attemptId: p.attemptId });
  reply.value = null;
  picked.value = null;
  question.value = q;
  phase.value = "question";
  deadline = Date.now() + q.remainingMs;
  leftMs.value = q.remainingMs;
  stopTimer();
  timer = setInterval(tick, 100);
}

async function guarded(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  try {
    await fn();
  } catch (e) {
    stopTimer();
    showError(e);
  } finally {
    busy.value = false;
  }
}

async function begin() {
  progress.value = await quizFetch<QuizProgress>("/api/quiz/start", { appId: appId.value, level: chosen.value });
  if (progress.value.index >= progress.value.total && !progress.value.result) throw new Error("result_missing");
  await showNext();
}
const start = () => guarded(begin);
const next = () => guarded(showNext);

const answer = (choice: number | null) =>
  guarded(async () => {
    const p = progress.value;
    const q = question.value;
    if (!p || !q || reply.value) return;
    stopTimer();
    picked.value = choice;
    const r = await quizFetch<QuizAnswerReply>("/api/quiz/answer", { attemptId: p.attemptId, index: q.index, choice });
    reply.value = r;
    progress.value = r.progress;
  });

onMounted(async () => {
  try {
    await loadMe();
  } catch (e) {
    return showError(e);
  }
  if (!game.value) return showError({ statusMessage: "no_quiz" });
  if (game.value.state === "soon") return showError({ statusMessage: "no_new_questions" });
  if (game.value.state === "done") return start();
  phase.value = "intro";
});
onBeforeUnmount(stopTimer);
</script>

<template>
  <div class="qp" :class="{ 'qp--wide': phase === 'intro' }">
    <NuxtLink :to="backTo" class="qp__back">
      <v-icon icon="mdi-arrow-left" size="18" /> {{ en ? "All quizzes" : "Tüm quizler" }}
    </NuxtLink>

    <div class="qp__card">
      <div v-if="phase !== 'intro'" class="qp__banner" :class="{ 'qp__banner--slim': phase === 'question' }">
        <img v-if="header" :src="header" alt="" referrerpolicy="no-referrer" />
        <h1>{{ name }}</h1>
      </div>

      <div v-if="phase === 'loading'" class="qp__center"><v-progress-circular indeterminate size="30" width="3" /></div>

      <div v-else-if="phase === 'error'" class="qp__center">
        <p role="alert">{{ errorText }}</p>
        <button v-if="progress" type="button" class="qp__btn" :disabled="busy" :aria-busy="busy" @click="start">
          <v-progress-circular v-if="busy" indeterminate size="18" width="2" />
          {{ busy ? (en ? "Loading" : "Yükleniyor") : en ? "Continue" : "Devam et" }}
        </button>
        <NuxtLink v-else :to="backTo" class="qp__btn">{{ en ? "Other quizzes" : "Diğer quizlere bak" }}</NuxtLink>
      </div>

      <div v-else-if="phase === 'intro'" class="qi">
        <img v-if="header" :src="header" alt="" class="qi__bg" referrerpolicy="no-referrer" />
        <img v-if="poster" :src="poster" alt="" class="qi__poster" referrerpolicy="no-referrer" />
        <div class="qi__head">
          <h1>{{ name }}</h1>
          <p>
            <template v-if="game?.state === 'resume'">{{ en ? "Your quiz is waiting where you left off." : "Quizin kaldığın yerde seni bekliyor." }}</template>
            <template v-else-if="game?.cleared">{{ clearedText }}</template>
            <template v-else-if="game?.hours">{{ en ? `You have ${game.hours} hours in this game. Let's see what stuck.` : `Bu oyunda ${game.hours} saatin var. Bakalım aklında ne kalmış.` }}</template>
            <template v-else>{{ en ? `How well do you know this ${it}?` : kind === "game" ? "Bu oyunu ne kadar iyi biliyorsun?" : `Bu ${it}yi ne kadar iyi hatırlıyorsun?`.replace("filmyi", "filmi") }}</template>
          </p>
        </div>
        <div class="qi__main">
          <QuizLevelPicker
            :model-value="chosen"
            :open="game?.state === 'resume' ? [chosen] : game?.open"
            :disabled="busy"
            @update:model-value="setLevel"
          />
          <dl class="qi__facts">
            <div><dt>{{ en ? "Questions" : "Soru" }}</dt><dd>{{ QUIZ_LENGTH }}</dd></div>
            <div><dt>{{ en ? "Per question" : "Soru başına" }}</dt><dd>{{ QUIZ_SECONDS }} <small>{{ en ? "sec" : "sn" }}</small></dd></div>
            <div><dt>{{ en ? "Per correct" : "Her doğru" }}</dt><dd>{{ QUIZ_POINTS[chosen] }} <small>{{ en ? "pts" : "puan" }}</small></dd></div>
          </dl>
          <p class="qi__note">
            {{
              en
                ? "Each level once a week, from easy to hard; after Hard the quiz closes until next week. Leaving the page doesn't stop the clock. May contain spoilers."
                : "Her zorluğu haftada bir kez, kolaydan zora çözebilirsin; Zor'dan sonra quiz haftaya kadar kapanır. Sayfadan çıkmak süreyi durdurmaz. Hikâyeden spoiler içerebilir."
            }}
          </p>
          <button type="button" class="qp__btn qi__go" :disabled="busy" :aria-busy="busy" @click="start">
              <v-progress-circular v-if="busy" indeterminate size="18" width="2" />
              <template v-if="busy">{{ en ? "Preparing your quiz" : "Quizin hazırlanıyor" }}</template>
              <template v-else>{{ game?.state === "resume" ? (en ? "Continue" : "Devam et") : en ? "I'm ready" : "Hazırım, başla" }}</template>
            </button>
        </div>
      </div>

      <div v-else-if="phase === 'question' && question" class="qp__pad">
        <div class="qp__meta">
          <span
            class="qp__step"
            role="progressbar"
            :aria-valuenow="answered"
            aria-valuemin="0"
            :aria-valuemax="progress?.total || QUIZ_LENGTH"
            :aria-label="en ? 'Quiz progress' : 'Quiz ilerlemesi'"
          >
            <svg viewBox="0 0 36 36" class="qp__gauge" aria-hidden="true">
              <circle cx="18" cy="18" r="15.5" class="qp__gauge-bg" />
              <circle cx="18" cy="18" r="15.5" class="qp__gauge-fg" :stroke-dasharray="`${gaugeLen} ${GAUGE_C}`" />
            </svg>
            {{ en ? "Question" : "Soru" }} {{ question.index + 1 }}/{{ progress?.total }}
          </span>
          <span>{{ levelName }} · {{ question.points }} {{ en ? "points" : "puan" }}</span>
          <strong :class="{ 'qp__time--low': leftMs < 5000 && !reply }">{{ Math.ceil(leftMs / 1000) }} {{ en ? "s" : "sn" }}</strong>
        </div>
        <div class="qp__bar" aria-hidden="true">
          <span :class="{ 'qp__bar--low': leftMs < 5000 }" :style="{ transform: `scaleX(${leftMs / (QUIZ_SECONDS * 1000)})` }" />
        </div>

        <h2 class="qp__q">{{ question.text }}</h2>
        <div class="qp__opts">
          <button
            v-for="(o, i) in question.options"
            :key="`${question.index}-${i}`"
            type="button"
            class="qp__opt"
            :class="{
              'qp__opt--ok': reply && i === reply.correctIndex,
              'qp__opt--bad': reply && i === picked && !reply.correct,
              'qp__opt--wait': busy && !reply && i === picked,
              'qp__opt--dim': busy && !reply && i !== picked,
            }"
            :disabled="busy || !!reply"
            @click="answer(i)"
          >
            <span class="qp__letter">
              <v-progress-circular v-if="busy && !reply && i === picked" indeterminate size="18" width="2" />
              <template v-else>{{ "ABCD"[i] }}</template>
            </span>
            <span>{{ o }}</span>
            <v-icon v-if="reply && i === reply.correctIndex" icon="mdi-check-circle" size="20" class="qp__mark" />
            <v-icon v-else-if="reply && i === picked" icon="mdi-close-circle" size="20" class="qp__mark" />
          </button>
        </div>

        <div class="qp__foot" aria-live="polite">
          <template v-if="reply">
            <p class="qp__say">
              <span aria-hidden="true">{{ quip[0] }}</span>
              <span>
                <strong>{{ quip[1] }}</strong>
                <small v-if="reply.correct">{{ en ? `Correct, +${reply.gained} points` : `Doğru cevap, +${reply.gained} puan` }}</small>
                <small v-else-if="picked === null || reply.timedOut">{{ en ? "Time's up" : "Süre doldu" }}</small>
                <small v-else>{{ en ? "Wrong answer" : "Yanlış cevap" }}</small>
              </span>
            </p>
            <button type="button" class="qp__btn" :disabled="busy" :aria-busy="busy" @click="next">
              <v-progress-circular v-if="busy" indeterminate size="18" width="2" />
              <template v-if="busy">{{ en ? "Loading" : "Yükleniyor" }}</template>
              <v-icon v-else :icon="progress && progress.index >= progress.total ? 'mdi-flag-checkered' : 'mdi-arrow-right-circle'" size="20" />
              <template v-if="!busy">{{ progress && progress.index >= progress.total ? (en ? "See result" : "Sonucu gör") : en ? "Next question" : "Sonraki soru" }}</template>
            </button>
          </template>
          <p v-else-if="busy" class="qp__checking">
            <v-progress-circular v-if="picked === null" indeterminate size="18" width="2" />
            {{ picked === null ? (en ? "Time's up, checking" : "Süre doldu, kontrol ediliyor") : en ? "Checking your answer" : "Cevabın kontrol ediliyor" }}
          </p>
        </div>
      </div>

      <div v-else-if="phase === 'result' && result" class="qp__pad qp__result">
        <p class="qp__score"><strong>{{ result.points }}</strong> / {{ max }} {{ en ? "points" : "puan" }}</p>
        <h2>{{ verdict }}</h2>
        <p class="qp__sub">{{ en ? `${result.correct} of ${result.total} correct` : `${result.total} sorudan ${result.correct} doğru` }}</p>
        <ol class="qp__marks">
          <li v-for="(ok, i) in result.marks" :key="i" :class="{ 'qp__marks--ok': ok }">
            <v-icon :icon="ok ? 'mdi-check' : 'mdi-close'" size="16" />
            <span class="sr-only">{{ i + 1 }}: {{ ok ? (en ? "correct" : "doğru") : en ? "wrong" : "yanlış" }}</span>
          </li>
        </ol>
        <div v-if="result.gained.length" class="qp__badges">
          <NuxtLink v-for="b in result.gained" :key="b.id" to="/dashboard/rozetler">
            <BadgeMedal :id="b.id" :t="b.t" :size="34" />
            {{ en ? "New badge" : "Yeni rozet" }}: {{ en ? BADGE_BY_ID[b.id]?.nameEn : BADGE_BY_ID[b.id]?.name }}
          </NuxtLink>
        </div>
        <NuxtLink :to="backTo" class="qp__btn">{{ en ? "Other quizzes" : "Diğer quizlere bak" }}</NuxtLink>
        <p class="qp__src">
          {{ en ? "Questions were prepared from:" : "Soruların kaynağı:" }}
          <template v-for="(s, i) in result.sources" :key="s.url"><template v-if="i">, </template><a :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.title }}</a></template>.
          {{ en ? "Wikipedia text is licensed under" : "Wikipedia metinlerinin lisansı:" }}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.tr" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>.
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.qp {
  max-width: 44rem;
  margin: 0 auto;
  padding: 0.35rem 0 2rem;
}
.qp__back {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.75rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
  text-decoration: none;
}
.qp__card {
  overflow: hidden;
  border-radius: 1.1rem;
  border: 1px solid rgb(var(--ink) / 0.09);
  background: color-mix(in srgb, #0f1626 var(--dk), #fff);
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
}
.qp__banner {
  position: relative;
  display: flex;
  align-items: flex-end;
  min-height: 11rem;
  padding: 1rem 1.4rem;
  background: color-mix(in srgb, #1a2338 var(--dk), #fff);
  transition: min-height 0.25s ease;
}
.qp__banner--slim {
  min-height: 4.5rem;
}
.qp__banner img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.qp__banner::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgb(15 22 38 / 0.35), #0f1626);
}
.qp__banner h1 {
  position: relative;
  z-index: 1;
  margin: 0;
  font-size: 1.4rem;
  font-weight: 800;
}
.qp__center {
  display: grid;
  justify-items: center;
  gap: 1rem;
  padding: 3rem 1.4rem;
  text-align: center;
}
.qp__center p {
  max-width: 46ch;
  margin: 0;
}
.qp__pad {
  padding: 1.2rem 1.4rem 1.5rem;
}
/* ---- Giriş: poster + zorluk seçimi ---- */
.qp--wide {
  max-width: 56rem;
}
.qi {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: 17rem minmax(0, 1fr);
  grid-template-rows: auto 1fr;
  gap: 0 2rem;
  padding: 1.6rem;
}
.qi__bg {
  position: absolute;
  inset: 0;
  z-index: -2;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(28px);
  transform: scale(1.15);
}
.qi::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  background: color-mix(in srgb, rgb(11 16 30 / 0.84) var(--dk), rgb(255 255 255 / 0.94));
}
.qi__poster {
  grid-row: 1 / -1;
  width: 100%;
  aspect-ratio: 2 / 3;
  border-radius: 1rem;
  object-fit: cover;
  box-shadow: 0 18px 40px rgb(0 0 0 / calc(0.45 * var(--sh)));
}
.qi__head {
  align-self: end;
}
.qi__head h1 {
  margin: 0;
  font-size: clamp(1.5rem, 1.1rem + 1.8vw, 2.3rem);
  font-weight: 800;
  line-height: 1.12;
  text-wrap: balance;
}
.qi__head p {
  margin: 0.5rem 0 0;
  color: color-mix(in oklab, #dbe3ee var(--tn), #0f172a);
  line-height: 1.5;
}
.qi__main {
  display: flex;
  flex-direction: column;
  padding-top: 1.3rem;
}
.qi__facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 1.2rem 0 0;
}
.qi__facts > div + div {
  padding-left: 1rem;
  border-left: 1px solid rgb(var(--ink) / 0.14);
}
.qi__facts dt {
  color: color-mix(in oklab, #b6c2d3 var(--tk), #0b1220);
  font-size: 0.8rem;
}
.qi__facts dd {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.qi__facts small {
  font-size: 0.85rem;
  font-weight: 600;
}
.qi__note {
  margin: 1.1rem 0 1.2rem;
  color: color-mix(in oklab, #b6c2d3 var(--tk), #0b1220);
  font-size: 0.88rem;
  line-height: 1.5;
}
.qi__go {
  width: 100%;
  min-height: 3.2rem;
  margin-top: auto;
  font-size: 1.02rem;
}
.qp__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  min-height: 2.85rem;
  padding: 0.5rem 1.4rem;
  border-radius: 999px;
  background: #a78bfa;
  color: #140c2e;
  font-weight: 800;
  text-decoration: none;
}
.qp__btn:hover:not(:disabled) {
  background: #bba6fb;
}
.qp__btn:disabled {
  cursor: progress;
  opacity: 0.85;
}
.qp__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  font-size: 0.85rem;
  color: color-mix(in oklab, #a3b0c4 var(--tk), #0b1220);
}
.qp__step {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
.qp__gauge {
  width: 1.15rem;
  height: 1.15rem;
  transform: rotate(-90deg);
}
.qp__gauge circle {
  fill: none;
  stroke-width: 4.5;
}
.qp__gauge-bg {
  stroke: rgb(var(--ink) / calc(0.14 + var(--ia)));
}
.qp__gauge-fg {
  stroke: color-mix(in oklab, #34d399 var(--gk), var(--gt));
  stroke-linecap: round;
  transition: stroke-dasharray 0.5s ease;
}
@media (prefers-reduced-motion: reduce) {
  .qp__gauge-fg {
    transition: none;
  }
}
.qp__meta strong {
  margin-left: auto;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  font-variant-numeric: tabular-nums;
}
.qp__meta .qp__time--low {
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}
.qp__bar {
  height: 4px;
  margin: 0.6rem 0 1.3rem;
  overflow: hidden;
  border-radius: 4px;
  background: rgb(var(--ink) / 0.1);
}
.qp__bar span {
  display: block;
  height: 100%;
  background: #a78bfa;
  transform-origin: left;
}
.qp__bar .qp__bar--low {
  background: #f87171;
}
.qp__q {
  margin: 0 0 1.2rem;
  font-size: 1.2rem;
  font-weight: 700;
  line-height: 1.4;
  text-wrap: pretty;
}
.qp__opts {
  display: grid;
  gap: 0.6rem;
}
.qp__opt {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  min-height: 3.1rem;
  padding: 0.6rem 0.85rem;
  border-radius: 0.8rem;
  border: 1px solid rgb(var(--ink) / 0.14);
  background: rgb(var(--ink) / 0.03);
  color: inherit;
  text-align: left;
  overflow-wrap: anywhere;
}
.qp__opt:hover:not(:disabled) {
  border-color: #a78bfa;
  background: rgb(167 139 250 / 0.1);
}
.qp__opt:focus-visible,
.qp__btn:focus-visible {
  outline: 2px solid #c4b5fd;
  outline-offset: 2px;
}
.qp__opt--wait {
  border-color: #a78bfa;
  background: rgb(167 139 250 / 0.16);
}
.qp__opt--wait .qp__letter {
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}
.qp__opt--dim {
  opacity: 0.5;
}
.qp__opt--ok {
  border-color: #34d399;
  background: rgb(52 211 153 / 0.14);
}
.qp__opt--bad {
  border-color: #f87171;
  background: rgb(248 113 113 / 0.12);
}
.qp__letter {
  flex: 0 0 auto;
  width: 1.2rem;
  font-weight: 800;
  color: color-mix(in oklab, #a3b0c4 var(--tk), #0b1220);
}
.qp__mark {
  margin-left: auto;
}
.qp__opt--ok .qp__mark {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}
.qp__opt--bad .qp__mark {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
}
.qp__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-height: 4.6rem;
  padding-top: 1rem;
}
.qp__foot p {
  display: grid;
  gap: 0.15rem;
  margin: 0;
}
.qp__foot .qp__say {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.qp__say > span:first-child {
  font-size: 2rem;
  line-height: 1;
}
.qp__say strong,
.qp__say small {
  display: block;
  line-height: 1.35;
}
.qp__say small {
  color: color-mix(in oklab, #b6c2d3 var(--tk), #0b1220);
  font-size: 0.85rem;
}
.qp__foot .qp__checking {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  font-weight: 600;
}
.qp__src a {
  color: color-mix(in oklab, #a3b0c4 var(--tk), #0b1220);
  font-size: 0.8rem;
}
.qp__result {
  display: grid;
  justify-items: center;
  text-align: center;
}
.qp__score {
  margin: 0;
  color: color-mix(in oklab, #a3b0c4 var(--tk), #0b1220);
}
.qp__score strong {
  font-size: 3.2rem;
  font-weight: 900;
  line-height: 1;
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  font-variant-numeric: tabular-nums;
}
.qp__result h2 {
  margin: 0.6rem 0 0.1rem;
  font-size: 1.3rem;
  font-weight: 800;
}
.qp__sub {
  margin: 0;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}
.qp__marks {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem;
  margin: 1.1rem 0 1.4rem;
  padding: 0;
  list-style: none;
}
.qp__marks li {
  display: grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 0.5rem;
  background: rgb(248 113 113 / 0.18);
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}
.qp__marks .qp__marks--ok {
  background: rgb(52 211 153 / 0.18);
  color: color-mix(in oklab, #6ee7b7 var(--ck), #0d7252);
}
.qp__badges {
  display: grid;
  gap: 0.5rem;
  margin-bottom: 1.4rem;
}
.qp__badges a {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  font-weight: 700;
}
.qp__src {
  max-width: 52ch;
  margin: 1.4rem 0 0;
  font-size: 0.8rem;
  line-height: 1.5;
  color: color-mix(in oklab, #a3b0c4 var(--tk), #0b1220);
}
@media (max-width: 700px) {
  .qi {
    grid-template-columns: 6.5rem minmax(0, 1fr);
    grid-template-rows: auto;
    gap: 0 1rem;
    padding: 1rem;
  }
  .qi__poster {
    grid-row: auto;
  }
  .qi__head {
    align-self: center;
  }
  .qi__main {
    grid-column: 1 / -1;
  }
}
@media (max-width: 600px) {
  .qp__pad {
    padding: 1rem 1rem 1.25rem;
  }
  .qp__banner {
    padding-inline: 1rem;
  }
  .qp__marks {
    gap: 0.2rem;
  }
  .qp__marks li {
    width: 1.5rem;
    height: 1.5rem;
  }
  .qp__q {
    font-size: 1.1rem;
  }
  .qp__foot {
    flex-direction: column;
    align-items: stretch;
    min-height: 7.5rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .qp__banner {
    transition: none;
  }
}
</style>
