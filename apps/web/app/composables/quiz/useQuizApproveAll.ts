/**
 * Onay bekleyen tüm quizleri sırayla yayına alır (yalnızca site sahibi).
 * Durum modül düzeyindedir: panelde başka sayfaya geçince iş sürer. Sekme kapanırsa durur, kalanlar bekler.
 */
export type ApproveItem = { appId: number; name: string; pending: number };
export type ApprovedQuiz = ApproveItem & { approved: number[] };
type Question = { level: number; status: string };

const state = reactive({
  running: false,
  stopping: false,
  total: 0,
  /** Biten quizler, en yenisi başta */
  done: [] as ApprovedQuiz[],
  failed: [] as ApproveItem[],
  current: null as ApproveItem | null,
  startedAt: 0,
  now: 0,
  questions: 0,
});

export function useQuizApproveAll() {
  const { quizFetch } = useQuiz();

  async function approve(item: ApproveItem) {
    const send = () => quizFetch<{ questions: Question[] }>("/api/admin/quiz", { action: "approve", appId: item.appId, all: true });
    const { questions } = await send().catch(async () => {
      await new Promise((r) => setTimeout(r, 2000));
      return send();
    });
    return [1, 2, 3].map((l) => questions.filter((q) => q.status === "approved" && q.level === l).length);
  }

  async function start(list: ApproveItem[]) {
    if (state.running || !list.length) return;
    Object.assign(state, { running: true, stopping: false, total: list.length, done: [], failed: [], questions: 0, startedAt: Date.now(), now: Date.now() });
    const timer = setInterval(() => (state.now = Date.now()), 500);
    try {
      for (const item of list) {
        if (state.stopping) break;
        state.current = item;
        try {
          const approved = await approve(item);
          state.done.unshift({ ...item, approved });
          state.questions += item.pending;
        } catch {
          state.failed.push(item);
        }
      }
    } finally {
      clearInterval(timer);
      state.now = Date.now();
      state.current = null;
      state.running = false;
    }
  }

  /** Geçen ortalamaya göre kalan saniye; ilk quiz bitmeden bilinmez */
  const leftSec = computed(() => {
    const n = state.done.length + state.failed.length;
    if (!state.running || !n) return null;
    return Math.max(1, Math.round(((state.now - state.startedAt) / 1000 / n) * (state.total - n)));
  });

  return { state, leftSec, start, stop: () => (state.stopping = true), clear: () => (state.total = 0) };
}
