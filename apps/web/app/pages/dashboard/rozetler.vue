<script setup lang="ts">
/**
 * Rozetlerim: seviye + XP, kategorilere göre premium rozet kartları, kademe ilerlemesi.
 * Açılışta sunucudan taze hesap ister (POST /api/badges/me, 10 dk sınırlı), sonra belgeyi okur.
 */
import { doc, getDoc, type Firestore } from "firebase/firestore";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import BadgeCard from "~/components/badges/BadgeCard.vue";
import BadgeDetailDialog from "~/components/badges/BadgeDetailDialog.vue";
import {
  BADGE_CATEGORIES,
  BADGES,
  badgesFor,
  badgeXpFor,
  levelFromXp,
  parseBadgeMap,
  rarityPct,
  type BadgeMap,
} from "~/utils/badges/badges";
import store from "~/store/store";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
useSeoMeta({
  title: () => (en.value ? "My badges | npmrungame" : "Rozetlerim | npmrungame"),
  robots: "noindex, nofollow",
});

const { $firestore, $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();
const _store = store();
const { board, load: loadBoard } = useBadgeBoard();

const badges = ref<BadgeMap>({});
const xp = ref(0);
const loading = ref(true);
const refreshing = ref(false);
const filter = ref<"all" | "earned" | "progress">("all");
const openId = ref<string | null>(null);
const FILTER_ICON = { all: "mdi-view-grid-outline", earned: "mdi-check-decagram-outline", progress: "mdi-progress-clock" } as const;

const lv = computed(() => levelFromXp(xp.value));
/** Kişiye özel rozetler yalnızca sahibinin listesinde */
const myBadges = computed(() => badgesFor(_store.user?.uid));
const earnedCount = computed(() => myBadges.value.filter((d) => (badges.value[d.id]?.t || 0) > 0).length);
const tierCount = computed(() => myBadges.value.reduce((s, d) => s + Math.min(d.tiers.length, badges.value[d.id]?.t || 0), 0));
const tierTotal = computed(() => myBadges.value.reduce((s, d) => s + d.tiers.length, 0));
const maxXp = computed(() => myBadges.value.reduce((s, d) => s + badgeXpFor(d, d.tiers.length), 0));

const rarest = computed(() => {
  let best: { id: string; pct: number } | null = null;
  for (const d of myBadges.value) {
    const t = badges.value[d.id]?.t || 0;
    const p = rarityPct(board.value, d.id, t);
    if (t > 0 && p != null && (!best || p < best.pct)) best = { id: d.id, pct: p };
  }
  return best;
});
const rarestName = computed(() => {
  const d = rarest.value ? BADGES.find((b) => b.id === rarest.value!.id) : null;
  return d ? (en.value ? d.nameEn : d.name) : "";
});

const sections = computed(() =>
  BADGE_CATEGORIES.map((c) => ({
    ...c,
    list: myBadges.value.filter((d) => d.category === c.id).filter((d) => {
      const t = badges.value[d.id]?.t || 0;
      if (filter.value === "earned") return t > 0;
      if (filter.value === "progress") return t < d.tiers.length;
      return true;
    }),
  })).filter((s) => s.list.length)
);

/* seviye halkası */
const R = 54;
const CIRC = 2 * Math.PI * R;
const ringOffset = computed(() => CIRC * (1 - lv.value.pct / 100));

async function readDoc(uid: string) {
  const fs = $firestore as Firestore | undefined;
  if (!fs) return;
  const snap = await getDoc(doc(fs, "registered_users", uid));
  const d = (snap.data() || {}) as Record<string, any>;
  badges.value = parseBadgeMap(d.badges);
  xp.value = Number(d.badgeXp || 0);
  if (_store.user) _store.setUser({ ..._store.user, badges: d.badges || {}, badgeXp: xp.value, badgeLevel: d.badgeLevel, badgesUpdatedAtMs: d.badgesUpdatedAtMs });
}

async function recompute() {
  const token = await $auth?.currentUser?.getIdToken?.().catch(() => null);
  if (!token) return false;
  try {
    await $fetch("/api/badges/me", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    return true;
  } catch {
    return false;
  }
}

onMounted(async () => {
  const uid = String(_store.user?.uid || "").trim() || (await waitForAuth()) || "";
  void loadBoard();
  if (!uid) {
    loading.value = false;
    return;
  }
  try {
    await readDoc(uid);
  } catch {
    /* sessiz */
  }
  loading.value = false;
  // Arka planda taze hesap: değiştiyse kartlar güncellenir
  refreshing.value = true;
  if (await recompute()) {
    await readDoc(uid).catch(() => {});
    void loadBoard(true);
  }
  refreshing.value = false;
});

const statRows = computed(() => [
  { key: "badges", icon: "mdi-medal-outline", label: en.value ? "Badges" : "Rozet", value: String(earnedCount.value), max: String(myBadges.value.length), pct: (earnedCount.value / myBadges.value.length) * 100 },
  { key: "tiers", icon: "mdi-stairs-up", label: en.value ? "Tiers" : "Kademe", value: String(tierCount.value), max: String(tierTotal.value), pct: (tierCount.value / tierTotal.value) * 100 },
  { key: "xp", icon: "mdi-lightning-bolt", label: "XP", value: fmt(xp.value), max: fmt(maxXp.value), pct: (xp.value / maxXp.value) * 100 },
]);

const fmt = (n: number) => new Intl.NumberFormat(en.value ? "en-US" : "tr-TR").format(n);
</script>

<template>
  <div class="rz">
    <header class="rz__head">
      <PanelPageTitle :text="en ? 'Badges' : 'Rozetler'" />
      <span v-if="refreshing" class="rz__sync">
        <v-progress-circular indeterminate size="14" width="2" />
        {{ en ? "Updating…" : "Güncelleniyor…" }}
      </span>
    </header>

    <!-- seviye kahramanı -->
    <section class="rz__hero" :class="{ 'rz__hero--sk': loading }">
      <div class="rz__ring" aria-hidden="true">
        <svg viewBox="0 0 128 128">
          <defs>
            <linearGradient id="rzRing" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#6ee7b7" />
              <stop offset="50%" stop-color="#38bdf8" />
              <stop offset="100%" stop-color="#a78bfa" />
            </linearGradient>
          </defs>
          <circle cx="64" cy="64" :r="R" class="rz__ring-bg" />
          <circle
            cx="64"
            cy="64"
            :r="R"
            class="rz__ring-fg"
            :stroke-dasharray="CIRC"
            :stroke-dashoffset="loading ? CIRC : ringOffset"
          />
        </svg>
        <span class="rz__ring-in">
          <small>{{ en ? "LEVEL" : "SEVİYE" }}</small>
          <strong>{{ loading ? "–" : lv.level }}</strong>
        </span>
      </div>

      <div class="rz__hero-main">
        <p class="rz__eyebrow">
          <v-icon icon="mdi-star-four-points" size="15" />
          {{ en ? "Badge level" : "Rozet seviyen" }}
        </p>
        <h2 class="rz__title">
          {{ en ? `Level ${lv.level}` : `Seviye ${lv.level}` }}
        </h2>
        <div class="rz__xp">
          <span class="rz__xp-bar"><span class="rz__xp-fill" :style="{ width: `${loading ? 0 : lv.pct}%` }" /></span>
          <small>{{ fmt(xp) }} / {{ fmt(lv.next) }} {{ tt("XP ·") }} {{ en ? "next level" : "sonraki seviye" }}</small>
        </div>
      </div>

      <div class="rz__stats">
        <div v-for="st in statRows" :key="st.key" class="rz__stat" :data-k="st.key">
          <span class="rz__stat-top">
            <v-icon :icon="st.icon" size="15" class="rz__stat-ico" />
            <small>{{ st.label }}</small>
            <strong>{{ st.value }}<em>/{{ st.max }}</em></strong>
          </span>
          <span class="rz__stat-bar"><span class="rz__stat-fill" :style="{ width: `${loading ? 0 : st.pct}%` }" /></span>
        </div>
        <p v-if="rarest" class="rz__rare">
          <v-icon icon="mdi-diamond-stone" size="14" />
          {{ en ? "Rarest" : "En nadir" }}: <b>{{ rarestName }}</b>
          · {{ pctText(rarest.pct < 1 ? rarest.pct.toFixed(1) : Math.round(rarest.pct)) }}
        </p>
      </div>
    </section>

    <div class="rz__bar">
      <div class="rz__filters" role="tablist">
        <button
          v-for="f in (['all', 'earned', 'progress'] as const)"
          :key="f"
          type="button"
          role="tab"
          class="rz__chip"
          :class="{ 'rz__chip--on': filter === f }"
          :aria-selected="filter === f"
          @click="filter = f"
        >
          <v-icon :icon="FILTER_ICON[f]" size="16" />
          {{
            f === "all"
              ? en ? "All" : "Tümü"
              : f === "earned"
                ? en ? "Earned" : "Kazanılanlar"
                : en ? "In progress" : "Devam edenler"
          }}
        </button>
      </div>
      <p class="rz__note">
        <v-icon icon="mdi-information-outline" size="14" />
        {{ en ? "Updated automatically · tiers never go down" : "Otomatik güncellenir · kademeler hiç düşmez" }}
      </p>
    </div>

    <div v-if="loading" class="rz__grid">
      <span v-for="i in 8" :key="i" class="rz__sk" />
    </div>

    <template v-else>
      <section v-for="s in sections" :key="s.id" class="rz__sec">
        <h3 class="rz__sec-h">
          <v-icon :icon="s.icon" size="18" />
          {{ en ? s.nameEn : s.name }}
        </h3>
        <div class="rz__grid">
          <BadgeCard
            v-for="d in s.list"
            :key="d.id"
            :def="d"
            :entry="badges[d.id] || null"
            :rarity="rarityPct(board, d.id, badges[d.id]?.t || 0)"
            @open="openId = d.id"
          />
        </div>
      </section>
      <p v-if="!sections.length" class="rz__empty">
        {{ en ? "Nothing here yet." : "Burada henüz bir şey yok." }}
      </p>
    </template>

    <BadgeDetailDialog :id="openId" :entry="openId ? badges[openId] || null : null" @close="openId = null" />
  </div>
</template>

<style scoped>
.rz {
  max-width: max(72rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.35rem 0.25rem 2rem;
}

.rz__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

.rz__sync {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.78rem;
  color: var(--panel-muted, #94a3b8);
}

.rz__hero {
  position: relative;
  display: flex;
  align-items: center;
  gap: clamp(1rem, 3vw, 2.2rem);
  padding: clamp(1.1rem, 3vw, 1.8rem);
  border-radius: 1.5rem;
  border: 1px solid color-mix(in srgb, rgb(110 231 183 / 0.2) var(--gk), rgb(37 99 235 / 0.2));
  background:
    radial-gradient(70% 120% at 0% 0%, color-mix(in srgb, rgb(52 211 153 / 0.16) var(--gk), rgb(37 99 235 / 0.16)), transparent 60%),
    radial-gradient(60% 100% at 100% 100%, rgb(167 139 250 / 0.14), transparent 60%),
    linear-gradient(135deg, color-mix(in srgb, #0e1726 var(--dk), #fff), color-mix(in srgb, #0a0f1a var(--dk), #fff));
  box-shadow: 0 20px 50px rgb(0 0 0 / calc(0.35 * var(--sh))), inset 0 1px 0 rgb(var(--ink) / 0.05);
  overflow: hidden;
}

.rz__ring {
  position: relative;
  flex: 0 0 auto;
  width: clamp(110px, 16vw, 140px);
  aspect-ratio: 1;
}

.rz__ring svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}

.rz__ring-bg {
  fill: none;
  stroke: rgb(var(--ink) / calc(0.08 + var(--ia)));
  stroke-width: 10;
}

.rz__ring-fg {
  fill: none;
  stroke: url(#rzRing);
  stroke-width: 10;
  stroke-linecap: round;
  filter: drop-shadow(0 0 6px rgb(56 189 248 / 0.5));
  transition: stroke-dashoffset 1.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.rz__ring-in {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  text-align: center;
}

.rz__ring-in small {
  font-size: 0.62rem;
  font-weight: 900;
  letter-spacing: 0.14em;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.rz__ring-in strong {
  font-size: clamp(2.2rem, 5vw, 2.9rem);
  font-weight: 950;
  line-height: 1;
  background: linear-gradient(135deg, color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)), color-mix(in oklab, #38bdf8 var(--ck), #03698f), color-mix(in oklab, #a78bfa var(--ck), #6845b5));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.rz__hero-main {
  flex: 1;
  min-width: 0;
}

.rz__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  font-size: 0.72rem;
  font-weight: 900;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}

.rz__title {
  margin: 0.15rem 0 0.7rem;
  font-size: clamp(1.6rem, 4vw, 2.3rem);
  font-weight: 950;
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
}

.rz__xp {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-width: 32rem;
}

.rz__xp-bar {
  height: 10px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}

.rz__xp-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #34d399, #38bdf8, #a78bfa);
  box-shadow: 0 0 14px rgb(56 189 248 / 0.55);
  transition: width 1.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.rz__xp small {
  font-size: 0.75rem;
  font-weight: 700;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.rz__stats {
  flex: 0 0 auto;
  align-self: flex-end;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  width: min(300px, 34%);
  padding: 0.9rem 1rem;
  border-radius: 1.1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: color-mix(in srgb, rgb(6 10 18 / 0.55) var(--dk), rgb(255 255 255 / 0.55));
  backdrop-filter: blur(10px);
}

.rz__stat {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  --sc1: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  --sc2: color-mix(in srgb, #6ee7b7 var(--gk), var(--gb));
}

.rz__stat[data-k="tiers"] { --sc1: #0ea5e9; --sc2: #7dd3fc; }
.rz__stat[data-k="xp"] { --sc1: #8b5cf6; --sc2: #c4b5fd; }

.rz__stat-top {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.rz__stat-ico {
  color: color-mix(in oklab, var(--sc2) var(--tk), #0b1220);
}

.rz__stat-top small {
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.rz__stat-top strong {
  margin-left: auto;
  font-size: 0.95rem;
  font-weight: 900;
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
}

.rz__stat-top em {
  font-style: normal;
  font-size: 0.75rem;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.rz__stat-bar {
  height: 6px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.07);
  overflow: hidden;
}

.rz__stat-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--sc1), var(--sc2));
  box-shadow: 0 0 10px color-mix(in srgb, var(--sc1) 60%, transparent);
  transition: width 1.1s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.rz__rare {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0.1rem 0 0;
  font-size: 0.74rem;
  color: color-mix(in oklab, #f0abfc var(--ck), #863c93);
}

.rz__rare b {
  font-weight: 850;
}

.rz__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin: 1.3rem 0 0.4rem;
}

.rz__filters {
  display: flex;
  gap: 0.4rem;
}

.rz__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.95rem 0.4rem 0.75rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.03);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;
  transition: all 0.2s ease;
}

.rz__chip--on {
  border-color: color-mix(in srgb, rgb(110 231 183 / 0.5) var(--gk), rgb(37 99 235 / 0.5));
  background: color-mix(in srgb, rgb(52 211 153 / 0.14) var(--gk), rgb(37 99 235 / 0.14));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}

.rz__note {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0;
  font-size: 0.74rem;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.rz__sec {
  margin-top: 1.4rem;
}

.rz__sec-h {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0 0 0.75rem;
  font-size: 0.85rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.rz__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 0.9rem;
}

.rz__sk {
  display: block;
  height: 300px;
  border-radius: 1.25rem;
  background: linear-gradient(100deg, rgb(var(--ink) / 0.04) 30%, rgb(var(--ink) / 0.09) 50%, rgb(var(--ink) / 0.04) 70%);
  background-size: 200% 100%;
  animation: rz-sk 1.3s linear infinite;
}

.rz__empty {
  margin-top: 1.5rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

@keyframes rz-sk {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

@media (max-width: 600px) {
  .rz__hero {
    flex-direction: column;
    text-align: center;
  }
  .rz__xp {
    margin: 0 auto;
  }
  .rz__stats {
    width: 100%;
    align-self: stretch;
  }
  .rz__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .rz__sk {
    animation: none;
  }
}
</style>
