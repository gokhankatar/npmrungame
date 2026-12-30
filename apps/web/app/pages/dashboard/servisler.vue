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
  translate: { pending: number; votes: number } | null;
  ytQueue: { pending: number } | null;
  claims: { pending: number } | null;
  forum: { topics: number; waiting: number } | null;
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
  "/dashboard/oyun-rehberleri": { desc: tx("panel.services.guidesDesc"), tone: "#66c0f4", stat: null },
  "/dashboard/traffic": { desc: tx("panel.services.trafficDesc"), tone: "#34d399", stat: null },
  "/dashboard/sunucu": { desc: tx("panel.services.serverDesc"), tone: "#69f0ae", stat: null },
  "/dashboard/yapay-zeka": { desc: tx("panel.services.aiDesc"), tone: "#a78bfa", stat: null },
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
  "/dashboard/oyun-cevirisi": {
    desc: tx("panel.services.translateDesc"),
    tone: "#fb923c",
    stat: () => {
      const v = stats.value?.translate;
      return v ? { text: fill("panel.services.translateStat", { n: v.pending, v: v.votes }), hot: v.pending > 0 } : null;
    },
  },
  "/dashboard/youtube-kuyrugu": {
    desc: tx("panel.services.ytQueueDesc"),
    tone: "#ef4444",
    stat: () => {
      const y = stats.value?.ytQueue;
      return y ? { text: fill("panel.services.ytQueueStat", { n: y.pending }), hot: y.pending > 0 } : null;
    },
  },
  "/dashboard/jeton-talepleri": {
    desc: tx("panel.services.claimsDesc"),
    tone: "#facc15",
    stat: () => {
      const c = stats.value?.claims;
      return c ? { text: fill("panel.services.claimsStat", { n: c.pending }), hot: c.pending > 0 } : null;
    },
  },
  "/dashboard/forum-yonetimi": {
    desc: tx("panel.services.forumDesc"),
    tone: "#a78bfa",
    stat: () => {
      const f = stats.value?.forum;
      return f ? { text: fill("panel.services.forumStat", { n: f.waiting, t: f.topics }), hot: f.waiting > 0 } : null;
    },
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

/** Kartların grubu (menü sırası grubun içinde korunur) */
const GROUPS: { key: string; icon: string; to: string[] }[] = [
  { key: "panel.services.groupMembers", icon: "mdi-account-group-outline", to: ["/dashboard/suggestions", "/dashboard/support", "/dashboard/roller", "/dashboard/jeton-talepleri", "/dashboard/hesap-silme", "/dashboard/masaustu-kullanicilari"] },
  { key: "panel.services.groupContent", icon: "mdi-layers-outline", to: ["/dashboard/forum-yonetimi", "/dashboard/quiz-sorulari", "/dashboard/oyun-cevirisi", "/dashboard/youtube-kuyrugu", "/dashboard/oyun-rehberleri", "/dashboard/katalog", "/dashboard/sonu-olmayan-oyunlar", "/dashboard/roadmap", "/dashboard/announcements"] },
  { key: "panel.services.groupInsight", icon: "mdi-chart-box-outline", to: ["/dashboard/traffic", "/dashboard/analiz-kayitlari", "/dashboard/sunucu", "/dashboard/yapay-zeka"] },
  { key: "panel.services.groupGrowth", icon: "mdi-bullhorn-outline", to: ["/dashboard/kampanya-yonetimi", "/dashboard/mail-deneme"] },
];

const q = ref("");
const norm = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");
/** Aramada düz liste; yoksa sık kullanılanlar + gruplar */
const sections = computed(() => {
  const all = cards.value;
  const term = norm(q.value.trim());
  if (term) {
    const hit = all.filter((c) => norm(`${c.title} ${c.desc}`).includes(term)).map((c) => ({ ...c, featured: false }));
    return hit.length ? [{ key: "search", title: "", icon: "", cards: hit }] : [];
  }
  const fav = all.filter((c) => c.featured);
  const rest = all.filter((c) => !c.featured);
  const out = fav.length ? [{ key: "fav", title: tx("panel.services.groupFav"), icon: "mdi-star-shooting-outline", cards: fav }] : [];
  const used = new Set<string>();
  for (const g of GROUPS) {
    const list = rest.filter((c) => g.to.includes(c.to));
    list.forEach((c) => used.add(c.to));
    if (list.length) out.push({ key: g.key, title: tx(g.key), icon: g.icon, cards: list });
  }
  const other = rest.filter((c) => !used.has(c.to));
  if (other.length) out.push({ key: "other", title: "", icon: "", cards: other });
  return out;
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
      <div>
        <PanelPageTitle :text="tx('panel.nav.services')" />
        <p class="svc__lead">{{ tx("panel.services.lead") }}</p>
      </div>
      <label class="svc__search">
        <v-icon icon="mdi-magnify" size="20" />
        <input v-model="q" type="search" :placeholder="tx('panel.services.search')" :aria-label="tx('panel.services.search')" />
        <button v-if="q" type="button" class="svc__clear" :aria-label="tt('Temizle')" @click="q = ''"><v-icon icon="mdi-close" size="16" /></button>
      </label>
    </header>

    <p v-if="!sections.length && q" class="svc__empty"><v-icon icon="mdi-magnify-close" size="20" />{{ tx("panel.services.noResult") }}</p>

    <section v-for="s in sections" :key="s.key" class="svc__group">
      <h2 v-if="s.title" class="svc__gtitle"><v-icon :icon="s.icon" size="18" />{{ s.title }}<small>{{ s.cards.length }}</small></h2>
    <div class="svc__grid">
      <NuxtLink
        v-for="(c, i) in s.cards"
        :key="c.key"
        :to="c.to"
        class="svc__card"
        :class="{ 'svc__card--wide': c.featured }"
        :style="{ '--tone': c.tone, '--i': i }"
        @click="countVisit(c.to)"
      >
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
    </section>
  </div>
</template>

<style scoped>
.svc {
  max-width: 1180px;
  margin: 0 auto;
  padding: 1.5rem 1rem 3rem;
}
.svc__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  margin-bottom: 1.4rem;
}
.svc__lead {
  margin-top: 0.35rem;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 0.92rem;
}
.svc__search {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex: 0 1 340px;
  padding: 0 0.85rem;
  height: 44px;
  border-radius: 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.24);
  background: rgb(var(--v-theme-surface));
  color: rgba(var(--v-theme-on-surface), 0.6);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.svc__search:focus-within {
  border-color: rgba(var(--v-theme-primary), 0.6);
  box-shadow: 0 0 0 3px rgba(var(--v-theme-primary), 0.15);
}
.svc__search input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.92rem;
}
.svc__search input::-webkit-search-cancel-button {
  display: none;
}
.svc__clear {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  color: inherit;
}
.svc__clear:hover {
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.svc__empty {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.svc__group + .svc__group {
  margin-top: 1.8rem;
}
.svc__gtitle {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.8rem;
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.svc__gtitle small {
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  font-size: 0.72rem;
  letter-spacing: 0;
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
  color: rgba(var(--v-theme-on-surface), 0.62);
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
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.8);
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
    rgba(var(--v-theme-on-surface), 0.06) 0%,
    rgba(var(--v-theme-on-surface), 0.14) 50%,
    rgba(var(--v-theme-on-surface), 0.06) 100%
  );
  background-size: 200% 100%;
  animation: svc-shimmer 1.2s linear infinite;
}
.svc__go {
  position: absolute;
  top: 1.15rem;
  right: 1.1rem;
  color: rgba(var(--v-theme-on-surface), 0.35);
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
  .svc__head {
    flex-direction: column;
    align-items: stretch;
  }
  .svc__search {
    flex-basis: auto;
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
