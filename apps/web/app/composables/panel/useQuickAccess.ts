import { doc, getDoc, updateDoc } from "~/data/docs";
import store from "~/store/store";
import { panelNavItems, type PanelNavItem } from "~/utils/panel/panelNav";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { canViewSiteTraffic, isAppManager } from "~/utils/admin/userRoles";

/** Hiç tıklama yokken (veya boşluk kalınca) gösterilen varsayılan sıra */
export const QUICK_ACCESS_DEFAULTS = [
  "/dashboard/playing",
  "/dashboard/completed",
  "/dashboard/radar",
  "/dashboard/target-2026",
  "/kesfet",
];

const QUICK_ACCESS_LIMIT = 6;
const LS_PREFIX = "npmrungame.quickAccess.v1.";

type Visits = Record<string, number>;

export type QuickAccessItem = PanelNavItem & {
  to: string;
  /** Üst grup başlık anahtarı (Platformlar, Oyunlarım…) */
  groupKey?: string;
  visits: number;
};

/** Firestore alan adlarında "/" sorun çıkarmasın */
const enc = (p: string) => p.replace(/\//g, "~");
const dec = (k: string) => k.replace(/~/g, "/");

// Modül düzeyinde durum: layout (sayaç) ve özet sayfası (liste) aynı veriyi görür
const visits = ref<Visits>({});
const loadedFor = ref<string | null>(null);
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let remotePulled: string | null = null;

function readLocal(uid: string): Visits {
  if (!import.meta.client) return {};
  try {
    const raw = JSON.parse(localStorage.getItem(LS_PREFIX + uid) || "{}");
    const out: Visits = {};
    for (const [k, v] of Object.entries(raw || {})) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) out[k] = Math.floor(n);
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocal(uid: string, v: Visits) {
  if (!import.meta.client) return;
  try {
    localStorage.setItem(LS_PREFIX + uid, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

/**
 * En çok ziyaret edilen panel sayfaları → "Hızlı erişim".
 * Sayaç yerelde (anlık) tutulur ve hesaba (Db) yedeklenir; böylece
 * telefon / PWA / başka tarayıcıda da aynı sıra gelir.
 * Alan: registered_users/{uid}.quickAccess = { "dashboard~radar": 12, … }
 */
export function useQuickAccess() {
  const { $db } = useNuxtApp();
  const _store = store();

  const uid = computed(() => _store.user?.uid || "");

  const candidates = computed<Array<PanelNavItem & { to: string; groupKey?: string }>>(
    () => {
      const owner = isChannelOwner(uid.value);
      const manager = isAppManager(uid.value, _store.user?.role);
      const admin = owner || manager;
      const senior = canViewSiteTraffic(uid.value, _store.user?.role);
      const seen = new Set<string>();
      const out: Array<PanelNavItem & { to: string; groupKey?: string }> = [];

      const visit = (item: PanelNavItem, parent?: PanelNavItem) => {
        if (item.ownerOnly && !owner) return;
        if (item.seniorAccess && !senior) return;
        if (item.memberOnly && owner) return;
        if (item.adminAccess && !admin) return;
        // Yetkiye bağlı yönetim sayfaları hızlı erişimde yok
        if (item.cap || item.staffAccess) return;
        // Bağlantıya bağlı sayfa: hızlı erişimde gösterme (menüde koşullu)
        if (item.connectorOnly) return;
        // Yönetim grubu hızlı erişimde gösterilmez
        if (parent?.adminAccess || item.adminAccess) return;
        if (parent?.noQuickAccess || item.noQuickAccess) return;
        if (item.children?.length) {
          item.children.forEach((c) => visit(c, item));
          return;
        }
        if (!item.to || item.to === "/dashboard" || seen.has(item.to)) return;
        seen.add(item.to);
        out.push({ ...item, to: item.to, groupKey: parent?.titleKey });
      };
      panelNavItems.forEach((i) => visit(i));
      return out;
    }
  );

  async function hydrate() {
    const id = uid.value;
    if (!id) return;
    if (loadedFor.value !== id) {
      visits.value = readLocal(id);
      loadedFor.value = id;
    }
    if (remotePulled === id || !$db) return;
    remotePulled = id;
    try {
      const snap = await getDoc(doc($db, "registered_users", id));
      const remote = (snap.data() as any)?.quickAccess;
      if (remote && typeof remote === "object") {
        const merged: Visits = { ...visits.value };
        for (const [k, v] of Object.entries(remote)) {
          const n = Number(v);
          if (!Number.isFinite(n) || n <= 0) continue;
          const path = dec(k);
          merged[path] = Math.max(merged[path] || 0, Math.floor(n));
        }
        visits.value = merged;
        writeLocal(id, merged);
      }
    } catch {
      /* yerel sayaç yine çalışır */
    }
  }

  function scheduleSync() {
    if (!import.meta.client) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(async () => {
      const id = uid.value;
      if (!id || !$db) return;
      const payload: Record<string, number> = {};
      for (const [p, n] of Object.entries(visits.value)) payload[enc(p)] = n;
      try {
        await updateDoc(doc($db, "registered_users", id), {
          quickAccess: payload,
        });
      } catch {
        /* izin / ağ hatası: yerelde kalır */
      }
    }, 4000);
  }

  /** Bir panel rotasına girildiğinde çağrılır (yalnızca hızlı erişim adayları sayılır) */
  function track(path: string) {
    const id = uid.value;
    if (!id) return;
    const clean = path.split("?")[0]!.replace(/\/+$/, "") || "/";
    // /dashboard/playing/123/notes → /dashboard/playing
    const hit = candidates.value
      .filter((c) => clean === c.to || clean.startsWith(`${c.to}/`))
      .sort((a, b) => b.to.length - a.to.length)[0];
    if (!hit) return;
    if (loadedFor.value !== id) {
      visits.value = readLocal(id);
      loadedFor.value = id;
    }
    // Alt sayfada (detay) sadece listeye ilk girişte say: tam eşleşme
    if (clean !== hit.to) return;
    visits.value = { ...visits.value, [hit.to]: (visits.value[hit.to] || 0) + 1 };
    writeLocal(id, visits.value);
    scheduleSync();
  }

  /** Sıralı hızlı erişim listesi: çok ziyaret edilen önce, boşluk varsayılanlarla dolar */
  const items = computed<QuickAccessItem[]>(() => {
    const rank = (to: string) => {
      const i = QUICK_ACCESS_DEFAULTS.indexOf(to);
      return i === -1 ? 999 : i;
    };
    return [...candidates.value]
      .map((c) => ({ ...c, visits: visits.value[c.to] || 0 }))
      .sort((a, b) => b.visits - a.visits || rank(a.to) - rank(b.to))
      .slice(0, QUICK_ACCESS_LIMIT);
  });

  return { items, track, hydrate, visits };
}
