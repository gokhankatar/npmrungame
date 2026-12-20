import { resetLive, setupLive } from "~/utils/live/liveSocket";
import { setupChatStore } from "~/utils/social/chatStore";

/** Mesajların nereden okunduğu ve canlı bağlantı (app/utils/social/chatStore.ts, app/utils/live/liveSocket.ts) */
export default defineNuxtPlugin(() => {
  const { $auth, $firestore } = useNuxtApp() as any;
  const { chatBackend, wsUrl } = useRuntimeConfig().public;
  const mode = String(chatBackend || "firestore");
  const token = async () => (await $auth?.currentUser?.getIdToken?.()) || null;
  setupChatStore({ mode, token, firestore: () => $firestore });
  setupLive({ url: mode === "api" ? String(wsUrl || `${location.origin.replace(/^http/, "ws")}/ws`) : "", token });
  let uid: string | null | undefined;
  $auth?.onAuthStateChanged?.((u: { uid: string } | null) => {
    const now = u?.uid ?? null;
    if (uid !== undefined && uid !== now) resetLive();
    uid = now;
  });
});
