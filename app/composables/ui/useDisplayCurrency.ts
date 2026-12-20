/**
 * Panel genelinde tek para birimi seçimi (TRY / USD / EUR).
 * Tutarlar TRY kuruş olarak tutulur; gösterimde `convertTry` ile seçili birime çevrilir.
 *
 * Cookie kullanırız ki SSR + client aynı değeri görsün (localStorage hydration mismatch olmasın).
 */
export type DisplayCurrency = "TRY" | "USD" | "EUR";

export const DISPLAY_CURRENCIES: DisplayCurrency[] = ["TRY", "USD", "EUR"];

const STORAGE_KEY = "npmrungame.currency";

let migratedLs = false;
let ratesPromise: Promise<void> | null = null;

function isCurrency(v: unknown): v is DisplayCurrency {
  return v === "TRY" || v === "USD" || v === "EUR";
}

export function useDisplayCurrency() {
  const currencyCookie = useCookie<DisplayCurrency>(STORAGE_KEY, {
    default: () => "TRY",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });

  const currency = useState<DisplayCurrency>("display-currency", () =>
    isCurrency(currencyCookie.value) ? currencyCookie.value : "TRY"
  );
  const rates = useState<{
    usdTry: number | null;
    eurTry: number | null;
    loaded: boolean;
  }>("display-fx", () => ({ usdTry: null, eurTry: null, loaded: false }));

  // Eski localStorage tercihi → cookie (bir kez, mount sonrası — hydrate bozmasın)
  if (import.meta.client) {
    onMounted(() => {
      if (migratedLs) return;
      migratedLs = true;
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (isCurrency(saved) && saved !== currency.value) {
          currency.value = saved;
          currencyCookie.value = saved;
        }
        if (isCurrency(saved)) localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
    });
  }

  async function loadRates() {
    if (!import.meta.client || rates.value.loaded) return;
    if (!ratesPromise) {
      ratesPromise = $fetch<{
        success?: boolean;
        data?: { usdTry?: number; eurTry?: number | null } | null;
      }>("/api/fx/rates")
        .then((res) => {
          if (res?.success && res.data?.usdTry) {
            rates.value = {
              usdTry: Number(res.data.usdTry) || null,
              eurTry: res.data.eurTry ? Number(res.data.eurTry) : null,
              loaded: true,
            };
          } else {
            ratesPromise = null;
          }
        })
        .catch(() => {
          ratesPromise = null;
        });
    }
    await ratesPromise;
  }

  if (import.meta.client) void loadRates();

  function setCurrency(next: DisplayCurrency) {
    if (!DISPLAY_CURRENCIES.includes(next)) return;
    currency.value = next;
    currencyCookie.value = next;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }

  /** Seçili birimde kur hazır mı? (TRY her zaman hazır) */
  const ready = computed(() => {
    if (currency.value === "USD") return !!rates.value.usdTry;
    if (currency.value === "EUR") return !!rates.value.eurTry;
    return true;
  });

  /** TRY kuruş → seçili para biriminde kuruş/cent */
  function convertTry(tryCents: number | null | undefined) {
    const cur = currency.value;
    if (tryCents == null || !Number.isFinite(tryCents)) {
      return { cents: null as number | null, currency: cur };
    }
    if (cur === "USD") {
      const r = rates.value.usdTry;
      if (!r || r <= 0) return { cents: null as number | null, currency: cur };
      return { cents: Math.round(tryCents / r), currency: cur };
    }
    if (cur === "EUR") {
      const r = rates.value.eurTry;
      if (!r || r <= 0) return { cents: null as number | null, currency: cur };
      return { cents: Math.round(tryCents / r), currency: cur };
    }
    return { cents: Math.round(tryCents), currency: cur };
  }

  return { currency, rates, ready, setCurrency, convertTry, loadRates };
}
