<script setup lang="ts">
/**
 * Servisler: yönetim araçları tek sayfada, kart kart. Menüde Yönetim altında tek satır.
 * Kartlar kişinin yetkisine göre süzülür; sayılar yalnızca site sahibine gelir (/api/admin/services).
 */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { adminServiceItems, type PanelNavItem } from "~/utils/panel/panelNav";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type Stats = {
  suggestions: { total: number; fresh: number } | null;
  support: { total: number; open: number } | null;
  quiz: { games: number; pending: number } | null;
  desktop: { users: number } | null;
  endless: { active: number } | null;
  catalog: { total: number } | null;
  deletions: { pending: number } | null;
  gift: { players: number; pending: number; removed: number } | null;
};
type Card = {
  key: string;
  to: string;
  icon: string;
  title: string;
  desc: string;
  /** En çok girilen ilk iki servis: geniş kart */
  featured?: boolean;
  /** Kart rengi (arka plan ışığı + ikon) */
  tone: string;
  /** Sayı satırı; null → bu kartta sayı yok */
  stat: null | (() => { text: string; hot?: boolean } | null);
};

const { tx } = useAppLocale();
const _store = store();
const router = useRouter();
const { $auth } = useNuxtApp() as any;

useSeoMeta({ title: () => `${tx("panel.nav.services")} | npmrungame`, robots: "noindex, nofollow" });

const uid = computed(() => _store.user?.uid);
const roleCaps = useRoleCaps();
const owner = roleCaps.owner;

function canSee(i: PanelNavItem) {
  if (i.ownerOnly && !owner.value) return false;
  if (i.cap && !roleCaps.can(i.cap)) return false;
  return true;
}

const stats = ref<Stats | null>(null);
const loading = ref(false);
const fmt = (n: number) => n.toLocaleString("tr-TR");
const fill = (key: string, vars: Record<string, number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, fmt(v)), tx(key));

/** Menü sırasıyla; her kartın rengi, açıklaması ve sayısı */
const META: Record<string, Omit<Card, "key" | "to" | "icon" | "title">> = {
  "/dashboard/suggestions": {
    desc: tx("panel.services.suggestionsDesc"),
    tone: "#38bdf8",
    stat: () => {
      const s = stats.value?.suggestions;
      return s ? { text: fill("panel.services.suggestionsStat", { n: s.fresh, t: s.total }), hot: s.fresh > 0 } : null;
    },
  },
  "/dashboard/support": {
    desc: tx("panel.services.supportDesc"),
    tone: "#f472b6",
    stat: () => {
      const s = stats.value?.support;
      return s ? { text: fill("panel.services.supportStat", { n: s.open, t: s.total }), hot: s.open > 0 } : null;
    },
  },
  "/dashboard/roadmap": { desc: tx("panel.services.roadmapDesc"), tone: "#a78bfa", stat: null },
  "/dashboard/announcements": { desc: tx("panel.services.announcementsDesc"), tone: "#fbbf24", stat: null },
  "/dashboard/quiz-sorulari": {
    desc: tx("panel.services.quizDesc"),
    tone: "#e879f9",
    stat: () => {
      const q = stats.value?.quiz;
      return q ? { text: fill("panel.services.quizStat", { n: q.pending, g: q.games }), hot: q.pending > 0 } : null;
    },
  },
  "/dashboard/traffic": { desc: tx("panel.services.trafficDesc"), tone: "#34d399", stat: null },
  "/dashboard/roller": { desc: tx("panel.services.rolesDesc"), tone: "#f87171", stat: null },
  "/dashboard/masaustu-kullanicilari": {
    desc: tx("panel.services.desktopDesc"),
    tone: "#60a5fa",
    stat: () => {
      const d = stats.value?.desktop;
      return d ? { text: fill("panel.services.desktopStat", { n: d.users }) } : null;
    },
  },
  "/dashboard/sonu-olmayan-oyunlar": {
    desc: tx("panel.services.endlessDesc"),
    tone: "#f59e0b",
    stat: () => {
      const e = stats.value?.endless;
      return e ? { text: fill("panel.services.endlessStat", { n: e.active }) } : null;
    },
  },
  "/dashboard/katalog": {
    desc: tx("panel.services.catalogDesc"),
    tone: "#2dd4bf",
    stat: () => {
      const c = stats.value?.catalog;
      return c ? { text: fill("panel.services.catalogStat", { n: c.total }) } : null;
    },
  },
  "/dashboard/hesap-silme": {
    desc: tx("panel.services.deletionsDesc"),
    tone: "#fb7185",
    stat: () => {
      const d = stats.value?.deletions;
      return d ? { text: fill("panel.services.deletionsStat", { n: d.pending }), hot: d.pending > 0 } : null;
    },
  },
  "/dashboard/analiz-kayitlari": {
    desc: tx("panel.services.analysesDesc"),
    tone: "#fbbf24",
    stat: null,
  },
  "/dashboard/mail-deneme": {
    desc: tx("panel.services.mailDemoDesc"),
    tone: "#38bdf8",
    stat: null,
  },
  "/dashboard/kampanya-yonetimi": {
    desc: tx("panel.services.giftDesc"),
    tone: "#4ade80",
    stat: () => {
      const g = stats.value?.gift;
      if (!g) return null;
      return g.pending
        ? { text: fill("panel.services.giftPending", { n: g.pending }), hot: true }
        : { text: fill("panel.services.giftStat", { n: g.players, r: g.removed }) };
    },
  },
};

const cards = computed<Card[]>(() => {
  const list: Card[] = adminServiceItems.filter(canSee).map((i) => ({
    key: i.titleKey,
    to: i.to!,
    icon: i.icon,
    title: tx(i.titleKey),
    ...(META[i.to!] ?? { desc: "", tone: "#69f0ae", stat: null }),
  }));
  // En çok girilen iki servis başa, geniş (col-6); kalanlar sıradaki yerinde
  const hits = visits.value;
  const top = list
    .filter((c) => (hits[c.to] || 0) > 0)
    .sort((a, b) => (hits[b.to] || 0) - (hits[a.to] || 0))
    .slice(0, 2);
  return [...top.map((c) => ({ ...c, featured: true })), ...list.filter((c) => !top.includes(c))];
});

/** Servis ziyaretleri bu tarayıcıda sayılır (kişisel sıralama, sunucuya gitmez) */
const VISITS_KEY = "npmrungame:svc-visits:v1";
const visits = ref<Record<string, number>>({});
onMounted(() => {
  try {
    visits.value = JSON.parse(localStorage.getItem(VISITS_KEY) || "{}") || {};
  } catch {
    visits.value = {};
  }
});
function countVisit(to: string) {
  try {
    const next = { ...visits.value, [to]: (visits.value[to] || 0) + 1 };
    localStorage.setItem(VISITS_KEY, JSON.stringify(next));
  } catch {
    /* gizli sekme vb. */
  }
}

async function load() {
  loading.value = true;
  try {
    const token = await $auth?.currentUser?.getIdToken?.();
    stats.value = await $fetch<Stats>("/api/admin/services", { headers: { Authorization: `Bearer ${token || ""}` }, retry: 0 });
  } catch {
    stats.value = null;
  } finally {
    loading.value = false;
  }
}

watch(
  uid,
  async (u) => {
    if (!u) return;
    await roleCaps.load();
    if (!cards.value.length) void router.replace("/dashboard");
    else void load();
  },
  { immediate: true }
);
</script>

<template>
  <div class="svc">
    <header class="svc__head">
      <PanelPageTitle :text="tx('panel.nav.services')" />
      <p class="svc__lead">{{ tx("panel.services.lead") }}</p>
    </header>

    <div class="svc__grid">
      <NuxtLink
        v-for="(c, i) in cards"
        :key="c.key"
        :to="c.to"
        class="svc__card"
        :class="{ 'svc__card--wide': c.featured }"
        :style="{ '--tone': c.tone, '--i': i }"
        @click="countVisit(c.to)"
      >
        <span v-if="c.featured" class="svc__fav">
          <v-icon icon="mdi-star-shooting-outline" size="13" />
          {{ tt("Sık kullandığın") }}
        </span>
        <v-icon :icon="c.icon" class="svc__ghost" size="120" aria-hidden="true" />
        <span class="svc__icon"><v-icon :icon="c.icon" size="22" /></span>
        <span class="svc__title">{{ c.title }}</span>
        <span class="svc__desc">{{ c.desc }}</span>
        <span v-if="c.stat" class="svc__stat-row">
          <span v-if="loading && !stats" class="svc__skel" aria-hidden="true" />
          <template v-else-if="c.stat()">
            <span class="svc__stat" :class="{ 'svc__stat--hot': c.stat()!.hot }">
              <span v-if="c.stat()!.hot" class="svc__dot" />
              {{ c.stat()!.text }}
            </span>
          </template>
        </span>
        <v-icon icon="mdi-arrow-right" class="svc__go" size="18" />
      </NuxtLink>
    </div>
  </div>
</template>

<style scoped>
.svc {
  max-width: 1180px;
  margin: 0 auto;
  padding: 1.5rem 1rem 3rem;
}
.svc__head {
  margin-bottom: 1.4rem;
}
.svc__lead {
  margin-top: 0.35rem;
  color: rgb(var(--v-theme-on-surface) / 0.62);
  font-size: 0.92rem;
}
.svc__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 1rem;
}
@media (min-width: 1100px) {
  .svc__grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .svc__card--wide {
    grid-column: span 2;
  }
}
.svc__fav {
  position: absolute;
  top: 1.2rem;
  right: 3rem;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--tone) 40%, transparent);
  background: color-mix(in srgb, var(--tone) 14%, transparent);
  color: var(--tone);
  font-size: 0.7rem;
  font-weight: 750;
  z-index: 1;
}
.svc__card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-height: 168px;
  padding: 1.15rem 1.15rem 1rem;
  overflow: hidden;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, var(--tone) 28%, transparent);
  background:
    radial-gradient(120% 90% at 100% 0%, color-mix(in srgb, var(--tone) 26%, transparent), transparent 60%),
    radial-gradient(90% 80% at 0% 100%, color-mix(in srgb, var(--tone) 10%, transparent), transparent 70%),
    rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  text-decoration: none;
  transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
  animation: svc-in 0.4s ease both;
  animation-delay: calc(var(--i) * 45ms);
}
.svc__card:hover,
.svc__card:focus-visible {
  transform: translateY(-3px);
  border-color: color-mix(in srgb, var(--tone) 60%, transparent);
  box-shadow: 0 14px 34px -18px color-mix(in srgb, var(--tone) 70%, transparent);
}
.svc__ghost {
  position: absolute;
  right: -18px;
  bottom: -26px;
  color: var(--tone);
  opacity: 0.08;
  pointer-events: none;
  transition: transform 0.3s ease, opacity 0.3s ease;
}
.svc__card:hover .svc__ghost {
  transform: rotate(-8deg) scale(1.06);
  opacity: 0.14;
}
.svc__icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--tone) 18%, transparent);
  color: var(--tone);
}
.svc__title {
  margin-top: 0.3rem;
  font-size: 1.02rem;
  font-weight: 800;
}
.svc__desc {
  font-size: 0.84rem;
  line-height: 1.4;
  color: rgb(var(--v-theme-on-surface) / 0.62);
  padding-right: 1.6rem;
}
.svc__stat-row {
  margin-top: auto;
  padding-top: 0.5rem;
  min-height: 1.9rem;
  display: flex;
  align-items: center;
}
.svc__stat {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 700;
  background: rgb(var(--v-theme-on-surface) / 0.07);
  color: rgb(var(--v-theme-on-surface) / 0.8);
}
.svc__stat--hot {
  background: color-mix(in srgb, var(--tone) 18%, transparent);
  color: var(--tone);
}
.svc__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--tone);
  box-shadow: 0 0 0 0 color-mix(in srgb, var(--tone) 60%, transparent);
  animation: svc-pulse 1.8s infinite;
}
.svc__skel {
  width: 128px;
  height: 22px;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    rgb(var(--v-theme-on-surface) / 0.06) 0%,
    rgb(var(--v-theme-on-surface) / 0.14) 50%,
    rgb(var(--v-theme-on-surface) / 0.06) 100%
  );
  background-size: 200% 100%;
  animation: svc-shimmer 1.2s linear infinite;
}
.svc__go {
  position: absolute;
  top: 1.15rem;
  right: 1.1rem;
  color: rgb(var(--v-theme-on-surface) / 0.35);
  transition: transform 0.18s ease, color 0.18s ease;
}
.svc__card:hover .svc__go {
  transform: translateX(3px);
  color: var(--tone);
}
@keyframes svc-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}
@keyframes svc-shimmer {
  to {
    background-position: -200% 0;
  }
}
@keyframes svc-pulse {
  70% {
    box-shadow: 0 0 0 7px transparent;
  }
}
@media (max-width: 600px) {
  .svc {
    padding: 1rem 0.75rem 2rem;
  }
  .svc__grid {
    grid-template-columns: 1fr;
    gap: 0.75rem;
  }
  .svc__card {
    min-height: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .svc__card,
  .svc__dot,
  .svc__skel {
    animation: none;
  }
}
</style>
