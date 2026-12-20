import type { QuizMe } from "~/utils/quiz/quiz";

const me = ref<QuizMe | null>(null);
/** me hangi kullanıcıya ait (hesap değişince eskisi gösterilmesin) */
let meUid = "";

/** Quiz API'si: oturum anahtarını ekler, oyuncunun listesini sayfalar arası paylaşır */
export function useQuiz() {
  const { $auth } = useNuxtApp() as any;
  const { waitForAuth } = useAuthReady();

  async function quizFetch<T>(url: string, body?: Record<string, unknown>): Promise<T> {
    await waitForAuth();
    const token = await $auth?.currentUser?.getIdToken?.();
    return (await $fetch(url, {
      method: body ? "POST" : "GET",
      body,
      headers: { Authorization: `Bearer ${token || ""}` },
      retry: 0,
    })) as T;
  }

  /** Okuma isteği: geçici sunucu / ağ hatasında bir kez daha dener */
  async function authGet<T>(url: string): Promise<T> {
    try {
      return await quizFetch<T>(url);
    } catch (e: any) {
      const status = Number(e?.statusCode || e?.response?.status || 0);
      if (status >= 400 && status < 500) throw e;
      await new Promise((r) => setTimeout(r, 1200));
      return quizFetch<T>(url);
    }
  }

  async function loadMe() {
    const uid = (await waitForAuth()) || "";
    if (uid !== meUid) {
      me.value = null;
      meUid = uid;
    }
    if (!uid) return null;
    me.value = await quizFetch<QuizMe>("/api/quiz/me");
    return me.value;
  }

  return { me: readonly(me), loadMe, quizFetch, authGet };
}

export const quizErrorCode = (e: any) => String(e?.data?.statusMessage || e?.statusMessage || "");
