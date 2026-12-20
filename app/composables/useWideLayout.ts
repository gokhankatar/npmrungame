const KEY = "npmrungame-wide";

/**
 * Geniş görünüm: sayfaların azami genişliğini ekrana göre büyütür (büyük monitörler için).
 * Ekrana bağlı bir tercih olduğundan hesapta değil cihazda saklanır. Açılışta
 * `html.wide` sınıfını nuxt.config'teki head script'i koyar; sayfalar `--wide-k` okur (main.css).
 */
export function useWideLayout() {
  const wide = useState<boolean>("wide-layout", () => false);

  onMounted(() => {
    wide.value = document.documentElement.classList.contains("wide");
  });

  function setWide(on: boolean) {
    wide.value = on;
    document.documentElement.classList.toggle("wide", on);
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {
      /* depolama kapalı: bu oturumda geçerli */
    }
  }

  return { wide, setWide };
}
