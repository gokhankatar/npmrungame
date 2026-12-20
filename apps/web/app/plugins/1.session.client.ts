import { db, setupDocs } from "~/data/docs";
import { AuthClient } from "~/data/session";
import { resetLive, setupLive } from "~/utils/live/liveSocket";
import { setupListStore } from "~/utils/games/listStore";
import { setupChatStore } from "~/utils/social/chatStore";

/** Oturum, belge deposu, listeler, mesajlar ve canlı bağlantı aynı jetonla çalışır. Sunucu çiziminde $auth ve $db yoktur */
export default defineNuxtPlugin(() => {
  const auth = new AuthClient();
  const token = auth.idToken;
  setupDocs({ token });
  setupListStore({ token, uid: () => auth.currentUser?.uid ?? null });
  setupChatStore({ token });
  setupLive({
    url: String(useRuntimeConfig().public.wsUrl || `${location.origin.replace(/^http/, "ws")}/ws`),
    token,
    // Bu cihaz uzaktan kapatılmış olabilir: jeton beklenmeden sorulur
    onRejected: () => void auth.refresh().catch(() => {}),
  });

  let uid: string | null | undefined;
  auth.onAuthStateChanged((u) => {
    const now = u?.uid ?? null;
    if (uid !== undefined && uid !== now) resetLive();
    uid = now;
  });
  void auth.start();
  return { provide: { auth, db } };
});
