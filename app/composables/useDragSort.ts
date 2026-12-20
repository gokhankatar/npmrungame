/**
 * Dikey listede tutamaçla sürükleyerek sıralama (fare, dokunmatik, kalem).
 * Sürüklerken DOM sırası değişmez, satırlar transform ile kayar; bırakınca onSort(eski, yeni) çağrılır.
 * Tutamaçta `touch-action: none` olmalı.
 */
export function useDragSort(list: Ref<HTMLElement | null>, onSort: (from: number, to: number) => void) {
  const dragging = ref(-1);
  let stop: (() => void) | null = null;

  function start(e: PointerEvent, from: number) {
    const root = list.value;
    if (!root || stop || e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    const rows = [...root.children] as HTMLElement[];
    const gap = Number.parseFloat(getComputedStyle(root).rowGap) || 0;
    const box = rows.map((r) => ({ top: r.offsetTop, h: r.offsetHeight }));
    const me = box[from];
    if (!me) return;
    const startY = e.clientY + window.scrollY;
    let y = e.clientY;
    let to = from;
    let raf = 0;
    dragging.value = from;

    const frame = () => {
      // Ekranın kenarına gelince sayfa kayar
      const edge = 80;
      if (y < edge) window.scrollBy(0, -Math.ceil((edge - y) / 6));
      else if (y > window.innerHeight - edge) window.scrollBy(0, Math.ceil((y - window.innerHeight + edge) / 6));

      const last = box[box.length - 1]!;
      const dy = Math.min(Math.max(y + window.scrollY - startY, box[0]!.top - me.top), last.top + last.h - me.top - me.h);
      const top = me.top + dy;
      to = from;
      while (to > 0 && top < box[to - 1]!.top + box[to - 1]!.h / 2) to--;
      while (to < box.length - 1 && top + me.h > box[to + 1]!.top + box[to + 1]!.h / 2) to++;
      rows.forEach((r, i) => {
        const shift = i === from ? dy : i > from && i <= to ? -(me.h + gap) : i < from && i >= to ? me.h + gap : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : "";
      });
      raf = requestAnimationFrame(frame);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId === e.pointerId) y = ev.clientY;
    };
    const end = (ev?: PointerEvent) => {
      if (ev && ev.pointerId !== e.pointerId) return;
      stop = null;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", esc);
      rows.forEach((r) => (r.style.transform = ""));
      dragging.value = -1;
      if (to !== from) onSort(from, to);
    };
    const cancel = (ev?: PointerEvent) => {
      if (ev && ev.pointerId !== e.pointerId) return;
      to = from;
      end();
    };
    const esc = (ev: KeyboardEvent) => ev.key === "Escape" && cancel();
    stop = () => cancel();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", esc);
    raf = requestAnimationFrame(frame);
  }
  onBeforeUnmount(() => stop?.());

  return { dragging, start };
}
