/**
 * Liste kartı: görseli yatay çıkan oyunlar için IGDB'nin dikey kapağı (POST /api/games/covers).
 * İstekler kısa süre toplanıp tek seferde gider; sonuç sayfa boyunca (ve oturumda) saklanır.
 */
const covers = reactive(new Map<string, string | null>());
const queued = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
const SESSION_KEY = "portrait-covers:v1";

function restore() {
  if (!import.meta.client || covers.size) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "{}") as Record<string, string | null>;
    for (const [k, v] of Object.entries(saved)) covers.set(k, v);
  } catch {
    /* gizli sekme */
  }
}
function persist() {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(Object.fromEntries([...covers].slice(-400))));
  } catch {
    /* dolu */
  }
}

async function flush() {
  const names = [...queued].slice(0, 60);
  names.forEach((n) => queued.delete(n));
  if (!names.length) return;
  const token = await (useNuxtApp() as any).$auth?.currentUser?.getIdToken?.().catch(() => null);
  if (!token) return names.forEach((n) => covers.set(n, null));
  const r = await $fetch<{ covers: Record<string, string | null> }>("/api/games/covers", {
    method: "POST",
    body: { names },
    headers: { Authorization: `Bearer ${token}` },
    retry: 0,
  }).catch(() => null);
  for (const n of names) covers.set(n, r?.covers?.[n] ?? null);
  persist();
  if (queued.size) timer = setTimeout(flush, 50);
}

export function usePortraitCovers() {
  restore();
  /** Kapak: bulunduysa adres, aranıyor/yoksa null */
  const coverFor = (name: string) => covers.get(String(name || "").trim()) || null;
  /** Yatay görsel görüldü: dikey kapağı iste */
  function want(name: string) {
    const n = String(name || "").trim();
    if (!n || covers.has(n) || queued.has(n)) return;
    queued.add(n);
    clearTimeout(timer);
    timer = setTimeout(flush, 150);
  }
  return { coverFor, want };
}
