import { deleteField, doc, updateDoc } from "firebase/firestore";
import { usePsnAuth } from "~/composables/platforms/usePsnAuth";
import { useXboxAuth } from "~/composables/platforms/useXboxAuth";
import { resolveDiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import {
  LIVE_PRESENCE_POLL_MS,
  type LivePresence,
} from "~/utils/social/livePresence";

/**
 * Siteye girili iken PSN / Xbox'ta oynanan oyunu yoklar, Firestore'a yazar.
 * Keşfet "Şu an canlıda" bunu okur. Sekme kapanınca kayıt süresi dolup düşer.
 * Steam burada yok — Steam herkese açık API'den zaten okunuyor.
 */
export function useLivePresenceReporter() {
  const { $firestore } = useNuxtApp();
  const psn = usePsnAuth();
  const xbox = useXboxAuth();

  let timer: ReturnType<typeof setInterval> | null = null;
  let busy = false;
  let wroteBefore = false;

  async function readPsn(): Promise<Omit<LivePresence, "atMs"> | null> {
    if (!psn.linked.value || !psn.authBody().accessToken) return null;
    try {
      const res = await $fetch<{
        data?: { game?: { name?: string; iconUrl?: string | null } | null };
        refreshedToken?: any;
        soft?: boolean;
        success?: boolean;
      }>("/api/psn/presence", { method: "POST", body: psn.authBody() });
      await psn.persistRefreshed(res.refreshedToken);
      if (res?.soft || res?.success === false) return null;
      const name = String(res?.data?.game?.name || "").trim();
      if (!name) return null;
      return {
        platform: "psn",
        game: name,
        iconUrl: String(res?.data?.game?.iconUrl || "").trim() || null,
      };
    } catch {
      return null;
    }
  }

  async function readXbox(): Promise<Omit<LivePresence, "atMs"> | null> {
    if (!xbox.linked.value || !xbox.accessToken.value) return null;
    try {
      const res = await $fetch<{
        data?: {
          game?: { name?: string; iconUrl?: string | null } | null;
        };
        refreshed?: any;
        soft?: boolean;
        success?: boolean;
      }>("/api/xbox/presence", { method: "POST", body: xbox.authBody() });
      await xbox.persistRefreshed(res.refreshed);
      if (res?.soft || res?.success === false) return null;
      const name = String(res?.data?.game?.name || "").trim();
      if (!name) return null;
      return {
        platform: "xbox",
        game: name,
        iconUrl: String(res?.data?.game?.iconUrl || "").trim() || null,
      };
    } catch {
      return null;
    }
  }

  async function tick() {
    if (busy || !$firestore) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }
    const u = psn.user.value;
    const uid = String(u?.uid || "").trim();
    if (!uid) return;
    if (!psn.linked.value && !xbox.linked.value) return;
    // Gizlilik: canlı kapalıysa hiç yazma
    if (!resolveDiscoverPrivacy(u as any).showLive) {
      if (wroteBefore) {
        wroteBefore = false;
        try {
          await updateDoc(doc($firestore, "registered_users", uid), {
            livePresence: deleteField(),
          });
        } catch {
          /* yoksay */
        }
      }
      return;
    }

    busy = true;
    try {
      const found = (await readPsn()) || (await readXbox());
      const ref = doc($firestore, "registered_users", uid);
      if (found) {
        await updateDoc(ref, {
          livePresence: { ...found, atMs: Date.now() },
        });
        wroteBefore = true;
      } else if (wroteBefore) {
        await updateDoc(ref, { livePresence: deleteField() });
        wroteBefore = false;
      }
    } catch {
      /* ağ / izin hatası — sonraki turda tekrar */
    } finally {
      busy = false;
    }
  }

  function start() {
    if (timer || import.meta.server) return;
    setTimeout(() => void tick(), 4000);
    timer = setInterval(() => void tick(), LIVE_PRESENCE_POLL_MS);
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  onMounted(start);
  onBeforeUnmount(stop);
}
