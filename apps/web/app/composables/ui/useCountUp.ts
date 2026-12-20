/**
 * Sayı değiştikçe (örn. veri yüklenince 0 → 2053) yumuşakça sayan animasyon.
 * - Mevcut değerden yeni hedefe gider (tekrar yüklemede baştan saymaz)
 * - "Hareketi azalt" tercihinde ve SSR'da animasyonsuz anında gösterir
 */
export function useCountUp(
  target: Readonly<Ref<number>> | ComputedRef<number>,
  options: { duration?: number } = {}
) {
  const duration = options.duration ?? 900;
  const display = ref(0);
  let raf = 0;

  const stop = () => {
    if (raf && import.meta.client) cancelAnimationFrame(raf);
    raf = 0;
  };

  const run = (to: number) => {
    stop();
    const value = Number.isFinite(to) ? to : 0;
    const reduce =
      import.meta.client &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!import.meta.client || reduce || duration <= 0) {
      display.value = value;
      return;
    }
    const from = display.value;
    if (from === value) return;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      display.value = from + (value - from) * eased;
      if (t < 1) raf = requestAnimationFrame(tick);
      else {
        display.value = value;
        raf = 0;
      }
    };
    raf = requestAnimationFrame(tick);
  };

  watch(target, (v) => run(v), { immediate: true });
  onBeforeUnmount(stop);

  return display;
}
