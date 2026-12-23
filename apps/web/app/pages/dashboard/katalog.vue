<script setup lang="ts">
/**
 * Oyun kataloğu (yalnızca site sahibi): IGDB'den bir kez alınıp kendi veritabanımıza yazılan veriler.
 * Bitirme süreleri, ad → IGDB ve Steam → IGDB eşleşmeleri; arama, süzme, sayfalama sunucuda (/api/admin/catalog).
 */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type Type = "ttb" | "name" | "steam" | "ours" | "media";
type Filter = "all" | "hit" | "miss";
type Sum = { total: number; hit: number; week: number };
type Item = {
  id: string;
  name: string;
  igdbId: number | null;
  appId: number | null;
  main: number | null;
  extra: number | null;
  full: number | null;
  count: number | null;
  fullN: number | null;
  fromParent: boolean;
  hit: boolean;
  fetchedAt: number | null;
  /** Yalnızca film / dizi */
  poster?: string | null;
  kind?: "film" | "series";
  rating?: number;
  votes?: number;
  prov?: number;
};
type Res = { type: Type; page: number; pages: number; found: number; summary: Record<Type, Sum>; items: Item[] };

const { tx } = useAppLocale();
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const { $auth } = useNuxtApp() as any;

useSeoMeta({ title: () => `${tx("panel.services.catalog")} | npmrungame`, robots: "noindex, nofollow" });

const TYPES: { key: Type; icon: string; tone: string }[] = [
  { key: "ttb", icon: "mdi-timer-sand", tone: "#2dd4bf" },
  { key: "name", icon: "mdi-form-textbox", tone: "#a78bfa" },
  { key: "steam", icon: "mdi-steam", tone: "#60a5fa" },
  { key: "ours", icon: "mdi-account-clock-outline", tone: "#f59e0b" },
  { key: "media", icon: "mdi-movie-open-outline", tone: "#f87171" },
];

const type = ref<Type>("ttb");
const filter = ref<Filter>("all");
const q = ref("");
const page = ref(1);
const res = ref<Res | null>(null);
const loading = ref(false);
const failed = ref(false);
const ready = ref(false);

const fmt = (n: number) => n.toLocaleString(isEnglish() ? "en-US" : "tr-TR");
const fill = (key: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, typeof v === "number" ? fmt(v) : v), tx(key));
const h = (n: number | null) => (n ? (n >= 10 ? `${Math.round(n)} ${isEnglish() ? "h" : "sa"}` : `${n.toFixed(1)} ${isEnglish() ? "h" : "sa"}`) : "—");
const when = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString(isEnglish() ? "en-US" : "tr-TR", { day: "numeric", month: "short", year: "numeric" }) : "—");
const steamImg = (id: number) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/capsule_184x69.jpg`;

/** Dikey kapaklar (IGDB kimliğiyle, mevcut /api/games/portraits) */
const covers = reactive(new Map<number, string>());
const coverBroken = reactive(new Set<number>());
async function loadCovers(items: Item[], token: string) {
  const ids = [...new Set(items.flatMap((i) => (i.igdbId && !i.appId && !covers.has(i.igdbId) ? [i.igdbId] : [])))].slice(0, 40);
  if (!ids.length) return;
  const r = await $fetch<{ igdb: Record<string, string> }>(`/api/games/portraits?igdb=${ids.join(",")}`, {
    headers: { Authorization: `Bearer ${token}` },
    retry: 0,
  }).catch(() => null);
  for (const [id, url] of Object.entries(r?.igdb || {})) covers.set(Number(id), url);
}
const coverOf = (it: Item) => (it.igdbId && !coverBroken.has(it.igdbId) ? covers.get(it.igdbId) || null : null);

let seq = 0;
async function load() {
  const my = ++seq;
  loading.value = true;
  failed.value = false;
  try {
    const token = await $auth?.currentUser?.getIdToken?.();
    const r = (await $fetch("/api/admin/catalog", {
      query: { type: type.value, filter: filter.value, q: q.value.trim() || undefined, page: page.value },
      headers: { Authorization: `Bearer ${token || ""}` },
      retry: 0,
    })) as Res;
    if (my !== seq) return;
    res.value = r;
    page.value = r.page;
    void loadCovers(r.items, token || "");
  } catch {
    if (my === seq) failed.value = true;
  } finally {
    if (my === seq) loading.value = false;
  }
}

watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (!roleCaps.owner.value) return void router.replace("/dashboard");
    ready.value = true;
    void load();
  },
  { immediate: true }
);

function pickType(t: Type) {
  if (t === type.value) return;
  type.value = t;
  filter.value = "all";
  page.value = 1;
  void load();
}
function pickFilter(f: Filter) {
  filter.value = f;
  page.value = 1;
  void load();
}
let typing: ReturnType<typeof setTimeout> | undefined;
watch(q, () => {
  clearTimeout(typing);
  typing = setTimeout(() => {
    page.value = 1;
    void load();
  }, 300);
});
onBeforeUnmount(() => clearTimeout(typing));
function go(p: number) {
  if (!res.value || p < 1 || p > res.value.pages || p === page.value) return;
  page.value = p;
  void load();
  document.querySelector(".kat__list")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** 1 … 4 5 [6] 7 8 … 22 (0 = boşluk); dar ekranda komşu sayısı azalır */
const pageList = computed(() => {
  const r = res.value;
  if (!r) return [];
  const t = r.pages, c = r.page, near = 2;
  const out: number[] = [];
  for (let p = 1; p <= t; p++) {
    if (p === 1 || p === t || Math.abs(p - c) <= near) out.push(p);
    else if (out[out.length - 1] !== 0) out.push(0);
  }
  return out;
});

const hitKeyOf = (k: string) => (k === "media" ? "panel.catalog.hitMedia" : k === "ours" ? "panel.catalog.hitOurs" : k === "ttb" ? "panel.catalog.hitTtb" : "panel.catalog.hitMap");
const missKey = computed(() => (type.value === "media" ? "panel.catalog.missMedia" : type.value === "ours" ? "panel.catalog.missOurs" : type.value === "ttb" ? "panel.catalog.missTtb" : "panel.catalog.missMap"));
const hitKey = computed(() => hitKeyOf(type.value));
const weekKeyOf = (k: string) => (k === "ours" ? "panel.catalog.samples" : "panel.catalog.week");
const pct = (x: Sum) => (x.total ? Math.round((x.hit / x.total) * 100) : 0);
/** Bütün türlerin toplamı; "Bizim süreler"in haftalık sayısı örnek sayısı olduğundan haftalığa katılmaz */
const grand = computed(() => {
  const s = res.value?.summary;
  if (!s) return null;
  return {
    total: TYPES.reduce((a, t) => a + (s[t.key]?.total || 0), 0),
    week: TYPES.filter((t) => t.key !== "ours").reduce((a, t) => a + (s[t.key]?.week || 0), 0),
  };
});
/** İlk yüklemede ve tür değişince iskelet; sayfa / arama değişince eldeki soluklaşır */
const skeleton = computed(() => loading.value && (!res.value || res.value.type !== type.value));
</script>

<template>
  <div class="kat">
    <header class="kat__head">
      <PanelPageTitle :text="tx('panel.services.catalog')" />
    </header>

    <template v-if="ready">
      <!-- Türler -->
      <div class="kat__types" role="tablist">
        <button
          v-for="t in TYPES"
          :key="t.key"
          type="button"
          role="tab"
          class="kat__type"
          :class="{ 'kat__type--on': type === t.key }"
          :style="{ '--tone': t.tone }"
          :aria-selected="type === t.key"
          @click="pickType(t.key)"
        >
          <span class="kat__type-top">
            <span class="kat__type-ico"><v-icon :icon="t.icon" size="20" /></span>
            <strong>{{ tx(`panel.catalog.${t.key}`) }}</strong>
          </span>
          <template v-if="res">
            <span class="kat__type-n">{{ fmt(res.summary[t.key].total) }}<small>{{ tx("panel.catalog.total") }}</small></span>
            <span class="kat__type-foot">
              <span><v-icon icon="mdi-calendar-week" size="13" />{{ tx(weekKeyOf(t.key)) }} <b>{{ fmt(res.summary[t.key].week) }}</b></span>
              <span v-if="t.key !== 'ttb'"><v-icon icon="mdi-check-circle-outline" size="13" />{{ tx(hitKeyOf(t.key)) }} <b>{{ fmt(res.summary[t.key].hit) }}</b> · %{{ pct(res.summary[t.key]) }}</span>
            </span>
          </template>
          <template v-else>
            <span class="kat__skel kat__skel--n" />
            <span class="kat__skel kat__skel--line" />
          </template>
        </button>
        <div class="kat__type kat__type--sum" :style="{ '--tone': '#34d399' }">
          <span class="kat__type-top">
            <span class="kat__type-ico"><v-icon icon="mdi-database-outline" size="20" /></span>
            <strong>{{ tx("panel.catalog.grand") }}</strong>
          </span>
          <template v-if="grand">
            <span class="kat__type-n">{{ fmt(grand.total) }}<small>{{ tx("panel.catalog.grandUnit") }}</small></span>
            <span class="kat__type-foot">
              <span><v-icon icon="mdi-calendar-week" size="13" />{{ tx("panel.catalog.week") }} <b>+{{ fmt(grand.week) }}</b></span>
              <span><v-icon icon="mdi-shape-outline" size="13" />{{ fill("panel.catalog.grandKinds", { n: TYPES.length }) }}</span>
            </span>
          </template>
          <template v-else>
            <span class="kat__skel kat__skel--n" />
            <span class="kat__skel kat__skel--line" />
          </template>
        </div>
      </div>

      <!-- Araçlar -->
      <div class="kat__tools">
        <label class="kat__search">
          <v-icon icon="mdi-magnify" size="18" />
          <input v-model="q" type="search" :placeholder="tx('panel.catalog.search')" maxlength="80" />
        </label>
        <div v-if="type !== 'ttb'" class="kat__chips">
          <button v-for="f in (['all', 'hit', 'miss'] as const)" :key="f" type="button" class="kat__chip" :class="{ 'kat__chip--on': filter === f }" @click="pickFilter(f)">
            {{ tx(f === "all" ? "panel.catalog.all" : f === "hit" ? hitKey : missKey) }}
          </button>
        </div>
        <span v-if="res && !skeleton" class="kat__found">{{ fill("panel.catalog.found", { n: res.found }) }}</span>
      </div>

      <!-- Liste -->
      <div class="kat__list" :class="{ 'kat__list--busy': loading && !skeleton }">
        <template v-if="skeleton">
          <div v-for="n in 12" :key="n" class="kat__row kat__row--skel">
            <i class="kat__skel kat__skel--thumb" />
            <span class="kat__row-main"><i class="kat__skel kat__skel--title" /><i class="kat__skel kat__skel--line" /><i class="kat__skel kat__skel--short" /></span>
          </div>
        </template>
        <p v-else-if="failed" class="kat__empty">{{ tx("panel.catalog.error") }}</p>
        <p v-else-if="res && !res.items.length" class="kat__empty">{{ tx("panel.catalog.empty") }}</p>
        <template v-else-if="res">
          <div
            v-for="(it, n) in res.items"
            :key="it.id"
            class="kat__row"
            :class="{ 'kat__row--miss': !it.hit }"
            :style="{ '--tone': TYPES.find((t) => t.key === res!.type)!.tone, '--n': n }"
          >
            <span class="kat__thumb" :class="{ 'kat__thumb--wide': it.appId }">
              <img v-if="it.poster" :src="it.poster" alt="" loading="lazy" />
              <img v-else-if="it.appId" :src="steamImg(it.appId)" alt="" loading="lazy" referrerpolicy="no-referrer" @error="($event.target as HTMLImageElement).style.display = 'none'" />
              <img v-else-if="coverOf(it)" :src="coverOf(it)!" alt="" loading="lazy" referrerpolicy="no-referrer" @error="coverBroken.add(it.igdbId!)" />
              <v-icon v-else icon="mdi-gamepad-variant-outline" size="20" />
            </span>
            <span class="kat__row-main">
              <span class="kat__top">
                <strong class="kat__name">{{ it.name || (it.appId ? `Steam ${it.appId}` : it.id) }}</strong>
                <span v-if="res.type !== 'ours'" class="kat__date"><v-icon icon="mdi-cloud-download-outline" size="12" /> {{ when(it.fetchedAt) }}</span>
              </span>
              <span class="kat__meta">
                <template v-if="res.type === 'ttb'">
                  <span class="kat__pill" :class="{ 'kat__pill--off': !it.main }"><v-icon icon="mdi-flag-checkered" size="12" /> {{ h(it.main) }}</span>
                  <span class="kat__pill" :class="{ 'kat__pill--off': !it.extra }"><v-icon icon="mdi-map-marker-path" size="12" /> {{ h(it.extra) }}</span>
                  <span class="kat__pill" :class="{ 'kat__pill--off': !it.full }"><v-icon icon="mdi-trophy-outline" size="12" /> {{ h(it.full) }}</span>
                  <span v-if="it.count" class="kat__who"><v-icon icon="mdi-account-multiple-outline" size="12" /> {{ fill("panel.catalog.players", { n: it.count }) }}</span>
                  <span v-if="it.fromParent" class="kat__soft">{{ tx("panel.catalog.fromParent") }}</span>
                </template>
                <template v-else-if="res.type === 'media'">
                  <span class="kat__pill"><v-icon :icon="it.kind === 'film' ? 'mdi-movie-open-outline' : 'mdi-television-classic'" size="12" /> {{ tx(it.kind === "film" ? "panel.catalog.film" : "panel.catalog.series") }}</span>
                  <span class="kat__pill" :class="{ 'kat__pill--off': !it.rating }"><v-icon icon="mdi-star" size="12" /> {{ it.rating ? it.rating.toFixed(1) : "—" }}<template v-if="it.votes"> · {{ fmt(it.votes) }}</template></span>
                  <span class="kat__pill" :class="{ 'kat__pill--off': !it.prov }"><v-icon icon="mdi-play-circle-outline" size="12" /> {{ fill("panel.catalog.platforms", { n: it.prov || 0 }) }}</span>
                </template>
                <template v-else-if="res.type === 'ours'">
                  <span class="kat__pill" :class="{ 'kat__pill--off': !it.main }"><v-icon icon="mdi-flag-checkered" size="12" /> {{ h(it.main) }}<template v-if="it.count"> · {{ it.count }}</template></span>
                  <span class="kat__pill" :class="{ 'kat__pill--off': !it.full }"><v-icon icon="mdi-trophy-outline" size="12" /> {{ h(it.full) }}<template v-if="it.fullN"> · {{ it.fullN }}</template></span>
                  <span class="kat__who"><v-icon icon="mdi-account-multiple-outline" size="12" /> {{ fill("panel.catalog.players", { n: (it.count || 0) + (it.fullN || 0) }) }}</span>
                </template>
                <template v-else>
                  <span v-if="it.hit && it.igdbId" class="kat__pill">IGDB #{{ it.igdbId }}</span>
                  <span v-else class="kat__pill kat__pill--off">{{ tx("panel.catalog.noMatch") }}</span>
                  <span v-if="it.appId" class="kat__soft">App {{ it.appId }}</span>
                </template>
              </span>
            </span>
          </div>
        </template>
      </div>

      <!-- Sayfalama -->
      <nav v-if="res && res.pages > 1 && !skeleton" class="kat__pager">
        <button type="button" class="kat__pg kat__pg--icon" :disabled="page <= 1 || loading" :aria-label="tx('panel.catalog.first')" :title="tx('panel.catalog.first')" @click="go(1)">
          <v-icon icon="mdi-page-first" size="18" />
        </button>
        <button type="button" class="kat__pg kat__pg--icon" :disabled="page <= 1 || loading" :aria-label="tx('panel.catalog.prev')" :title="tx('panel.catalog.prev')" @click="go(page - 1)">
          <v-icon icon="mdi-chevron-left" size="18" />
        </button>
        <template v-for="(p, i) in pageList" :key="i">
          <span v-if="p === 0" class="kat__gap">…</span>
          <button v-else type="button" class="kat__pg kat__pg--num" :class="{ 'kat__pg--on': p === res.page }" :aria-current="p === res.page ? 'page' : undefined" :disabled="loading" @click="go(p)">
            {{ p }}
          </button>
        </template>
        <button type="button" class="kat__pg kat__pg--icon" :disabled="page >= res.pages || loading" :aria-label="tx('panel.catalog.next')" :title="tx('panel.catalog.next')" @click="go(page + 1)">
          <v-icon icon="mdi-chevron-right" size="18" />
        </button>
        <button type="button" class="kat__pg kat__pg--icon" :disabled="page >= res.pages || loading" :aria-label="tx('panel.catalog.last')" :title="tx('panel.catalog.last')" @click="go(res.pages)">
          <v-icon icon="mdi-page-last" size="18" />
        </button>
        <span class="kat__pginfo">{{ fill("panel.catalog.page", { p: res.page, t: res.pages }) }}</span>
      </nav>
    </template>
  </div>
</template>

<style scoped>
.kat { max-width: 1180px; margin: 0 auto; padding: 1.5rem 1rem 3rem; --line: rgb(var(--v-theme-on-surface) / 0.1); --soft: rgb(var(--v-theme-on-surface) / 0.6); }
.kat__head { margin-bottom: 1.2rem; }
.kat__lead { margin-top: 0.35rem; color: var(--soft); font-size: 0.92rem; }

.kat__types { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.8rem; margin-bottom: 1.1rem; }
.kat__type {
  display: flex; flex-direction: column; align-items: stretch; gap: 0.7rem; padding: 1rem 1.1rem; text-align: left; min-width: 0;
  border-radius: 16px; border: 1px solid var(--line);
  background: linear-gradient(135deg, color-mix(in srgb, var(--tone) 10%, transparent), transparent 70%);
  transition: border-color 0.2s, transform 0.2s, box-shadow 0.2s;
}
.kat__type:hover { transform: translateY(-2px); }
.kat__type--sum { border-color: color-mix(in srgb, var(--tone) 35%, transparent); background: linear-gradient(135deg, color-mix(in srgb, var(--tone) 18%, transparent), color-mix(in srgb, #60a5fa 8%, transparent) 60%, transparent); }
.kat__type--sum:hover { transform: none; }
.kat__type--sum .kat__type-n { background: linear-gradient(90deg, #34d399, #60a5fa); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
.kat__type--on { border-color: color-mix(in srgb, var(--tone) 60%, transparent); box-shadow: 0 10px 28px -14px var(--tone); }
.kat__type-ico { display: grid; place-items: center; width: 40px; height: 40px; flex: none; border-radius: 12px; color: var(--tone); background: color-mix(in srgb, var(--tone) 16%, transparent); }
.kat__type-top { display: flex; align-items: center; gap: 0.7rem; min-width: 0; }
.kat__type-top strong { font-size: 0.95rem; line-height: 1.2; }
.kat__type-n { display: flex; align-items: baseline; gap: 0.45rem; font-size: 1.9rem; font-weight: 900; line-height: 1; color: var(--tone); }
.kat__type-n small { font-size: 0.72rem; font-weight: 700; color: var(--soft); }
.kat__type-foot { display: flex; flex-wrap: wrap; gap: 0.35rem 0.5rem; padding-top: 0.6rem; border-top: 1px solid var(--line); font-size: 0.74rem; color: var(--soft); }
.kat__type-foot > span { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.2rem 0.55rem; border-radius: 999px; background: rgb(var(--v-theme-on-surface) / 0.05); }
.kat__type-foot b { color: rgb(var(--v-theme-on-surface)); font-weight: 800; }

.kat__tools { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-bottom: 0.8rem; }
.kat__search { display: flex; align-items: center; gap: 0.4rem; flex: 1 1 240px; max-width: 360px; padding: 0.45rem 0.75rem; border-radius: 10px; border: 1px solid var(--line); background: rgb(var(--v-theme-on-surface) / 0.03); }
.kat__search input { flex: 1; min-width: 0; background: none; outline: none; color: inherit; font-size: 0.88rem; }
.kat__chips { display: flex; gap: 0.35rem; }
.kat__chip { padding: 0.35rem 0.8rem; border-radius: 999px; border: 1px solid var(--line); font-size: 0.8rem; font-weight: 600; color: var(--soft); }
.kat__chip--on { color: var(--panel-accent, #69f0ae); border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 50%, transparent); background: color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, transparent); }
.kat__found { margin-left: auto; font-size: 0.8rem; color: var(--soft); }

.kat__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; scroll-margin-top: 90px; transition: opacity 0.2s; }
.kat__list--busy { opacity: 0.55; pointer-events: none; }
.kat__row {
  --tone: #2dd4bf;
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 0;
  padding: 0.7rem 0.9rem 0.7rem 0.7rem;
  overflow: hidden;
  border-radius: 16px;
  border: 1px solid rgb(255 255 255 / 0.08);
  background:
    radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--tone) 13%, transparent), transparent 55%),
    linear-gradient(180deg, rgb(255 255 255 / 0.045), rgb(255 255 255 / 0.015));
  box-shadow: 0 8px 24px -16px rgb(0 0 0 / 0.7);
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
  animation: kat-in 0.35s ease both;
  animation-delay: calc(var(--n, 0) * 18ms);
}
.kat__row:hover { transform: translateY(-2px); border-color: color-mix(in srgb, var(--tone) 40%, transparent); box-shadow: 0 14px 30px -18px color-mix(in srgb, var(--tone) 70%, black); }
.kat__row--skel { animation: none; }
.kat__row--miss { opacity: 0.72; }
@keyframes kat-in { from { opacity: 0; transform: translateY(6px); } }
.kat__thumb { display: grid; place-items: center; flex: none; width: 52px; height: 70px; overflow: hidden; border-radius: 10px; color: var(--soft); background: rgb(255 255 255 / 0.06); box-shadow: 0 4px 12px rgb(0 0 0 / 0.35); }
.kat__thumb--wide { width: 112px; height: 52px; border-radius: 8px; }
.kat__thumb img { width: 100%; height: 100%; object-fit: cover; }
.kat__row-main { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; flex: 1; }
.kat__top { display: flex; align-items: baseline; justify-content: space-between; gap: 0.6rem; min-width: 0; }
.kat__name { font-size: 0.95rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kat__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
.kat__pill { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.15rem 0.5rem; border-radius: 7px; font-size: 0.74rem; font-weight: 700; color: var(--tone); background: color-mix(in srgb, var(--tone) 14%, transparent); border: 1px solid color-mix(in srgb, var(--tone) 22%, transparent); }
.kat__pill--off { color: var(--soft); background: rgb(255 255 255 / 0.05); border-color: transparent; font-weight: 500; }
.kat__who { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.72rem; color: rgb(var(--v-theme-on-surface) / 0.75); background: rgb(255 255 255 / 0.06); }
.kat__soft { font-size: 0.72rem; color: var(--soft); }
.kat__date { display: inline-flex; align-items: center; gap: 0.2rem; flex: none; font-size: 0.7rem; color: var(--soft); white-space: nowrap; }
:global(.panel-shell[data-theme="light"] .kat__row) { border-color: rgb(15 23 42 / 0.1); background: radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--tone) 10%, transparent), transparent 55%), #fff; box-shadow: 0 6px 18px -12px rgb(15 23 42 / 0.25); }
:global(.panel-shell[data-theme="light"] .kat__pill--off),
:global(.panel-shell[data-theme="light"] .kat__who),
:global(.panel-shell[data-theme="light"] .kat__thumb) { background: rgb(15 23 42 / 0.06); }
.kat__empty { grid-column: 1 / -1; padding: 2rem; text-align: center; color: var(--soft); }

.kat__pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.35rem; margin-top: 1.3rem; font-size: 0.85rem; color: var(--soft); }
.kat__pg { display: inline-grid; place-items: center; min-width: 2.25rem; height: 2.25rem; padding: 0 0.55rem; border-radius: 10px; border: 1px solid var(--line); font-weight: 700; color: rgb(var(--v-theme-on-surface)); background: rgb(255 255 255 / 0.03); transition: border-color 0.15s, background 0.15s, color 0.15s; }
.kat__pg:hover:not(:disabled) { border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent); color: var(--panel-accent, #69f0ae); }
.kat__pg:disabled { opacity: 0.35; }
.kat__pg--on, .kat__pg--on:disabled { opacity: 1; color: #04140c; border-color: transparent; background: var(--panel-accent, #69f0ae); }
.kat__gap { padding: 0 0.15rem; }
.kat__pginfo { width: 100%; margin-top: 0.3rem; text-align: center; font-size: 0.75rem; }

.kat__skel { display: block; border-radius: 6px; background: linear-gradient(90deg, rgb(var(--v-theme-on-surface) / 0.06), rgb(var(--v-theme-on-surface) / 0.13), rgb(var(--v-theme-on-surface) / 0.06)); background-size: 200% 100%; animation: kat-sh 1.2s linear infinite; }
.kat__skel--n { width: 3rem; height: 1.3rem; margin-top: 0.15rem; }
.kat__skel--stat { width: 4rem; height: 1.2rem; }
.kat__skel--thumb { width: 52px; height: 70px; flex: none; border-radius: 10px; }
.kat__skel--short { width: 25%; height: 0.7rem; }
.kat__skel--title { width: 60%; height: 0.9rem; }
.kat__skel--line { width: 40%; height: 0.7rem; }
@keyframes kat-sh { to { background-position: -200% 0; } }

@media (max-width: 760px) {
  .kat__list { grid-template-columns: 1fr; }
  .kat__types { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .kat__types { gap: 0.5rem; }
  .kat__type { padding: 0.75rem; gap: 0.5rem; }
  .kat__type-top strong { font-size: 0.8rem; }
  .kat__type-ico { width: 32px; height: 32px; border-radius: 10px; }
  .kat__type-n { font-size: 1.45rem; }
  .kat__type-foot { font-size: 0.68rem; }
  .kat__search { max-width: none; }
  .kat__found { margin-left: 0; }
}
@media (max-width: 600px) {
  .kat { padding: 1rem 0.75rem 2rem; }
  .kat__date { display: none; }
  .kat__thumb { width: 44px; height: 60px; }
  .kat__thumb--wide { width: 88px; height: 41px; }
}
@media (prefers-reduced-motion: reduce) {
  .kat__skel, .kat__row { animation: none; }
}
</style>
