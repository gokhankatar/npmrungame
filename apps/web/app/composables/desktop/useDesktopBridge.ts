import { collection, doc, getDoc, getDocs, limit, orderBy, query, where, type Firestore } from "firebase/firestore";
import { useChatInbox, useChatLive } from "~/composables/social/useChatInbox";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { desktopApp } from "~/utils/desktop/desktopApp";
import { mergeToasts, notifyOff, toastFor } from "~/utils/desktop/desktopNotify";
import { onLive } from "~/utils/live/liveSocket";
import { friendProfileLabel } from "~/utils/social/friendSocial";

/** Zil kayıtları henüz Firestore'da, anlık haber gelmiyor: yalnızca yeniler sorulur (boşken 1 okuma) */
const POLL_MS = 60_000;
/** Kaydı yazan bilgisayarın saati geride olabilir; bu kadar geriye de bakılır, görülenler elenir */
const SKEW_MS = 5 * 60_000;
/** Uygulama kapalıyken gelenlerden en çok bu kadar eskisi gösterilir */
const CATCH_UP_MS = 30 * 60_000;
const SEEN_KEY = "npmrungame.desktop.notify-seen";
const SEEN_MAX = 100;

type Seen = { uid: string; atMs: number; keys: string[] };

/** Masaüstü uygulamasında app.vue bir kez çağırır: hangi sayfa açık olursa olsun bildirim gelir. Tarayıcıda iş yapmaz */
export function useDesktopBridge() {
  const app = desktopApp();
  if (!app) return;
  const { $auth, $firestore } = useNuxtApp() as any;
  const router = useRouter();
  const { tx } = useAppLocale();
  const { unreadCount } = useChatInbox();
  const uid = () => ($auth?.currentUser?.uid as string | undefined) ?? null;

  useChatLive(uid);
  watch(unreadCount, (n) => app.setUnread(n), { immediate: true });

  const names = new Map<string, string>();
  async function nameOf(other: string) {
    if (!names.has(other)) {
      const snap = await getDoc(doc($firestore as Firestore, "registered_users", other)).catch(() => null);
      if (snap?.exists()) names.set(other, friendProfileLabel(snap.data() as Record<string, any>, ""));
    }
    return names.get(other) || tt("Yeni mesaj");
  }

  function loadSeen(me: string, now: number): Seen {
    try {
      const s = JSON.parse(localStorage.getItem(SEEN_KEY) || "null") as Seen | null;
      if (s?.uid === me && Array.isArray(s.keys)) return { ...s, atMs: Math.max(s.atMs, now - CATCH_UP_MS) };
    } catch {
      /* bozuk kayıt: baştan başla */
    }
    return { uid: me, atMs: now, keys: [] };
  }

  let polling = false;
  async function poll() {
    const me = uid();
    if (!me || polling) return;
    polling = true;
    await check(me).finally(() => (polling = false));
  }

  async function check(me: string) {
    const now = Date.now();
    const first = !localStorage.getItem(SEEN_KEY);
    const seen = loadSeen(me, now);
    const snap = await getDocs(
      query(collection($firestore as Firestore, "registered_users", me, "notifications"), where("createdAtMs", ">", seen.atMs - SKEW_MS), orderBy("createdAtMs", "desc"), limit(20))
    );
    const off = notifyOff();
    const toasts = [];
    for (const d of snap.docs) {
      const n = d.data();
      // Aynı belge yeniden kullanılabilir (arkadaş başka oyuna geçti), saati de anahtara girer
      const key = `${d.id}:${n.createdAtMs}`;
      if (seen.keys.includes(key)) continue;
      seen.keys.push(key);
      const t = toastFor(n, tx);
      if (t && !n.read && !first && !off.includes(t.group)) toasts.push(t);
    }
    localStorage.setItem(SEEN_KEY, JSON.stringify({ uid: me, atMs: now, keys: seen.keys.slice(-SEEN_MAX) }));
    const card = mergeToasts(toasts, (n) => tt("{0} yeni bildirim", [n]));
    if (card) app!.notify({ title: card.title, body: card.body, path: card.path });
  }

  let timer: ReturnType<typeof setInterval> | undefined;
  let offs: (() => void)[] = [];
  onMounted(() => {
    const run = () => void poll().catch(() => {});
    offs = [
      onLive("chat.message", async ({ other, message }) => {
        if (message.from === uid() || notifyOff().includes("message")) return;
        app.notify({ title: await nameOf(other), body: message.text, path: `/dashboard/messages?with=${other}` });
      }),
      app.onOpenPath((path) => void router.push(path)),
      $auth?.onAuthStateChanged?.(run) ?? (() => {}),
    ];
    timer = setInterval(run, POLL_MS);
  });
  onUnmounted(() => {
    clearInterval(timer);
    offs.forEach((off) => off());
  });
}
