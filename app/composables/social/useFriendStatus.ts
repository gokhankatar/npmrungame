import type { FriendStatus } from "~/utils/social/friendStatus";

/** Arkadaşların anlık durumu; sayfa açık ve görünürken dakikada bir tazelenir */
export function useFriendStatus() {
  const { quizFetch: authFetch } = useQuiz();
  const status = ref<Record<string, FriendStatus>>({});
  const nowMs = ref(Date.now());
  let timer: ReturnType<typeof setInterval> | undefined;
  async function load() {
    const r = await authFetch<{ friends: Record<string, FriendStatus> }>("/api/friends/status").catch(() => null);
    if (r) status.value = r.friends;
    nowMs.value = Date.now();
  }
  onMounted(() => {
    void load();
    timer = setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
  });
  onBeforeUnmount(() => clearInterval(timer));
  return { status, nowMs, loadStatus: load };
}
