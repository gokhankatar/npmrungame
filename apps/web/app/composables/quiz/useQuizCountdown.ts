import { QUIZ_COUNTDOWN_MS, weekEndsAt } from "~/utils/quiz/quiz";

/** Haftalık hakkın bitmesine kalan süre (ms); son 10 dakikadan önce 0. Hafta dönünce onEnd çağrılır. */
export function useQuizCountdown(onEnd: () => void) {
  const left = ref(0);
  let endsAt = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  function tick() {
    const now = Date.now();
    if (now >= endsAt) {
      if (endsAt) onEnd();
      endsAt = weekEndsAt(now);
    }
    left.value = endsAt - now <= QUIZ_COUNTDOWN_MS ? endsAt - now : 0;
  }

  onMounted(() => {
    tick();
    timer = setInterval(tick, 1000);
  });
  onBeforeUnmount(() => clearInterval(timer));

  return { left };
}
