<script setup lang="ts">
/** Analiz kayıtları (yalnızca site sahibi): hangi üye hangi analizi ne zaman yaptı, sonucu ne çıktı */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type Row = {
  id: string;
  uid: string;
  at: number;
  type: "watch" | "play" | "scene" | "guide" | "youtube";
  title: string;
  detail: string[];
  results: { t: string; m?: number; tag?: string }[];
  user?: { name: string; photo: string | null };
};

const { tx, locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const { $auth } = useNuxtApp() as any;
useSeoMeta({ title: () => `${tx("panel.services.analyses")} | npmrungame`, robots: "noindex, nofollow" });

const items = ref<Row[] | null>(null);
const next = ref<number | null>(null);
const failed = ref(false);
const busy = ref(false);
const type = ref<"" | "watch" | "play" | "scene" | "guide" | "youtube">("");
type Kind = "watch" | "play" | "scene" | "guide" | "youtube";
type UserRow = { uid: string; name: string; photo: string | null; total: number; counts: Record<Kind, number>; lastAt: number };
const route = useRoute();
const users = ref<UserRow[] | null>(null);
const capped = ref(false);
const uid = computed(() => (typeof route.query.uye === "string" ? route.query.uye : ""));
const who = computed(() => users.value?.find((u) => u.uid === uid.value) || null);
const open = ref<Set<string>>(new Set());

async function authed<T>(url: string): Promise<T> {
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch(url, { headers: { Authorization: `Bearer ${token || ""}` }, retry: 0, timeout: 30_000 })) as T;
}
async function load(more = false) {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    const q = new URLSearchParams();
    if (more && next.value) q.set("before", String(next.value));
    if (type.value) q.set("type", type.value);
    if (uid.value) q.set("uid", uid.value);
    const r = await authed<{ items: Row[]; next: number | null }>(`/api/admin/analyses?${q}`);
    items.value = more ? [...(items.value || []), ...r.items] : r.items;
    next.value = r.next;
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
async function loadUsers() {
  failed.value = false;
  try {
    const r = await authed<{ users: UserRow[]; capped: boolean }>("/api/admin/analyses?view=users");
    users.value = r.users;
    capped.value = r.capped;
  } catch {
    failed.value = true;
  }
}
function openUser(u: string) {
  type.value = "";
  items.value = null;
  next.value = null;
  void router.push({ query: { ...route.query, uye: u } });
}
watch(uid, (u) => {
  items.value = null;
  next.value = null;
  if (u) void load();
});
const KINDS: Kind[] = ["watch", "scene", "play", "guide", "youtube"];
/** Ayrıntıda kayıtlar türüne göre gruplu (tek tür seçiliyse tek grup) */
const groups = computed(() =>
  KINDS.map((k) => ({ k, rows: (items.value || []).filter((r) => r.type === k) })).filter((g) => g.rows.length)
);
function setType(t: "" | "watch" | "play" | "scene" | "guide" | "youtube") {
  if (type.value === t) return;
  type.value = t;
  items.value = null;
  next.value = null;
  void load();
}
watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (!roleCaps.owner.value) return void router.replace("/dashboard");
    void loadUsers();
    if (uid.value) void load();
  },
  { immediate: true }
);

const TYPES = computed(() => [
  { k: "" as const, t: L("Hepsi", "All"), i: "mdi-format-list-bulleted" },
  { k: "watch" as const, t: L("Ne izlesem", "What to watch"), i: "mdi-movie-open-outline" },
  { k: "scene" as const, t: L("Sahne araması", "Scene search"), i: "mdi-text-search" },
  { k: "play" as const, t: L("Ne oynasam", "What to play"), i: "mdi-gamepad-variant-outline" },
  { k: "guide" as const, t: L("Rehber okuma", "Guide reads"), i: "mdi-compass-outline" },
  { k: "youtube" as const, t: L("YouTube otomatik tamamlama", "YouTube auto-complete"), i: "mdi-youtube" },
]);
const typeName = (k: string) => TYPES.value.find((x) => x.k === k)?.t || k;
const typeIcon = (k: string) => TYPES.value.find((x) => x.k === k)?.i || "mdi-movie-open-outline";
const fmtDate = (ms: number) => new Date(ms).toLocaleString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const SHOW = 5;
const shown = (r: Row) => (open.value.has(r.id) ? r.results : r.results.slice(0, SHOW));
function toggle(id: string) {
  const s = new Set(open.value);
  if (s.has(id)) s.delete(id);
  else s.add(id);
  open.value = s;
}
/** Ne izlesem: eşleşme yüzdesi; Ne oynasam: 10 üzerinden uyum puanı */
const score = (r: Row, m: number) => (r.type === "play" ? `${m.toLocaleString(en.value ? "en" : "tr", { maximumFractionDigits: 1 })}/10` : `%${Math.round(m)}`);
</script>

<template>
  <div class="adm-page">
    <header class="adm-page__head">
      <PanelPageTitle :text="tx('panel.services.analyses')" />
      <p class="adm-page__lead">{{ tx("panel.services.analysesDesc") }}</p>
    </header>

    <!-- Üyeler -->
    <template v-if="!uid">
      <div v-if="!users && !failed" class="al__skel al__skel--u"><div v-for="n in 6" :key="n" /></div>
      <p v-else-if="failed && !users" class="al__empty">{{ L("Kayıtlar yüklenemedi.", "Could not load logs.") }} <button type="button" @click="loadUsers()">{{ L("Tekrar dene", "Retry") }}</button></p>
      <p v-else-if="users && !users.length" class="al__empty"><v-icon icon="mdi-text-box-search-outline" size="20" />{{ L("Henüz analiz yapılmamış.", "No analyses yet.") }}</p>
      <template v-else-if="users">
        <p class="al__count">{{ L(`${users.length} üye analiz yaptı`, `${users.length} members ran analyses`) }}<template v-if="capped"> · {{ L("son 3000 kayda göre", "based on the latest 3000 entries") }}</template></p>
        <div class="al__users">
          <button v-for="u in users" :key="u.uid" type="button" class="al__user" @click="openUser(u.uid)">
            <div class="al__who">
              <img v-if="u.photo" :src="u.photo" alt="" referrerpolicy="no-referrer" />
              <span v-else class="al__ph">{{ (u.name || "?").slice(0, 1).toUpperCase() }}</span>
              <div>
                <strong class="al__name">{{ u.name }}</strong>
                <small>{{ L("Son analiz", "Last") }} · {{ fmtDate(u.lastAt) }}</small>
              </div>
              <span class="al__total">{{ u.total }}</span>
            </div>
            <div class="al__chips">
              <span v-for="k in KINDS.filter((k) => u.counts[k])" :key="k" class="al__chip" :class="`al__chip--${k}`"><v-icon :icon="typeIcon(k)" size="14" />{{ typeName(k) }} <b>{{ u.counts[k] }}</b></span>
            </div>
            <v-icon class="al__go" icon="mdi-chevron-right" size="20" />
          </button>
        </div>
      </template>
    </template>

    <!-- Bir üyenin analizleri -->
    <template v-else>
      <div class="al__head">
        <NuxtLink :to="{ query: { ...route.query, uye: undefined } }" class="al__back"><v-icon icon="mdi-chevron-left" size="18" />{{ L("Bütün üyeler", "All members") }}</NuxtLink>
        <div v-if="who" class="al__who al__who--big">
          <img v-if="who.photo" :src="who.photo" alt="" referrerpolicy="no-referrer" />
          <span v-else class="al__ph">{{ (who.name || "?").slice(0, 1).toUpperCase() }}</span>
          <div>
            <NuxtLink :to="`/dashboard/players/${who.uid}`" class="al__name">{{ who.name }}</NuxtLink>
            <small>{{ L(`${who.total} analiz`, `${who.total} analyses`) }} · {{ L("son", "last") }} {{ fmtDate(who.lastAt) }}</small>
          </div>
        </div>
      </div>

      <div class="al__filters" role="tablist">
        <button v-for="f in TYPES.filter((f) => !f.k || !who || who.counts[f.k])" :key="f.k" type="button" role="tab" :aria-selected="type === f.k" :class="{ on: type === f.k }" @click="setType(f.k)">
          <v-icon :icon="f.i" size="16" />{{ f.t }}<b v-if="who">{{ f.k ? who.counts[f.k] : who.total }}</b>
        </button>
      </div>

      <div v-if="!items && !failed" class="al__skel"><div v-for="n in 4" :key="n" /></div>
      <p v-else-if="failed && !items" class="al__empty">{{ L("Kayıtlar yüklenemedi.", "Could not load logs.") }} <button type="button" @click="load()">{{ L("Tekrar dene", "Retry") }}</button></p>
      <p v-else-if="items && !items.length" class="al__empty"><v-icon icon="mdi-text-box-search-outline" size="20" />{{ L("Bu türde analiz yok.", "No analyses of this kind.") }}</p>

      <template v-else-if="items">
        <section v-for="g in groups" :key="g.k" class="al__group">
          <h2 class="al__gh" :class="`al__gh--${g.k}`"><v-icon :icon="typeIcon(g.k)" size="18" />{{ typeName(g.k) }}<span>{{ who && g.rows.length < who.counts[g.k] ? `${g.rows.length}/${who.counts[g.k]}` : g.rows.length }}</span></h2>
          <div class="al__list">
            <article v-for="r in g.rows" :key="r.id" class="al__item" :class="`al__item--${r.type}`">
              <small class="al__when">{{ fmtDate(r.at) }}</small>
              <h3 class="al__title">{{ r.title }}</h3>
              <div v-if="r.detail.length" class="al__detail"><span v-for="(d, i) in r.detail" :key="i">{{ d }}</span></div>
              <ol v-if="r.results.length" class="al__res">
                <li v-for="(x, i) in shown(r)" :key="i">
                  <span class="al__resT">{{ x.t }}</span>
                  <em v-if="x.tag" class="al__tag">{{ x.tag }}</em>
                  <b v-if="x.m != null">{{ score(r, x.m) }}</b>
                </li>
              </ol>
              <button v-if="r.results.length > SHOW" type="button" class="al__more" @click="toggle(r.id)">
                {{ open.has(r.id) ? L("Daha az", "Less") : L(`Tümü (${r.results.length})`, `All (${r.results.length})`) }}
              </button>
            </article>
          </div>
        </section>
        <div class="al__pager">
          <button v-if="next" type="button" class="al__btn" :disabled="busy" @click="load(true)">
            <v-progress-circular v-if="busy" indeterminate size="16" width="2" />
            <v-icon v-else icon="mdi-chevron-down" size="18" />{{ L("Daha eskiler", "Older") }}
          </button>
          <p v-else-if="items.length > 20" class="al__end">{{ L("Hepsi bu kadar.", "That's all.") }}</p>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.adm-page { max-width: 1180px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.adm-page__head { margin-bottom: 1rem; }
.adm-page__lead { margin-top: 0.35rem; color: rgb(var(--v-theme-on-surface) / 0.62); font-size: 0.92rem; }
.al__filters { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 1rem; }
.al__filters button { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.45rem 0.9rem; border-radius: 999px; font-weight: 700; font-size: 0.85rem; color: inherit; border: 1px solid rgb(148 163 184 / 0.25); transition: background 0.15s, border-color 0.15s; }
.al__filters button.on { background: rgb(var(--brand-16) / 0.16); border-color: rgb(var(--brand-16) / 0.6); color: rgb(var(--brand-105)); }
.al__empty { display: flex; align-items: center; gap: 0.5rem; margin: 0; opacity: 0.7; font-size: 0.9rem; }
.al__empty button { text-decoration: underline; color: inherit; }
.al__list { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 0.9rem; }
.al__item { display: grid; gap: 0.65rem; align-content: start; padding: 1rem 1.1rem; border-radius: 1rem; background: var(--panel-card, rgb(255 255 255 / 0.03)); border: 1px solid rgb(148 163 184 / 0.16); border-top: 3px solid #fbbf24; min-width: 0; }
.al__item--play { border-top-color: #a78bfa; }
.al__item--scene { border-top-color: #f472b6; }
.al__item--guide { border-top-color: #66c0f4; }
.al__item--youtube { border-top-color: #ef4444; }
.al__item--guide .al__type { background: rgb(102 192 244 / 0.15); color: #0284c7; }
.al__item--youtube .al__type { background: rgb(239 68 68 / 0.15); color: #dc2626; }
.al__item--scene .al__type { background: rgb(244 114 182 / 0.15); color: #db2777; }
.al__who { display: flex; align-items: center; gap: 0.65rem; min-width: 0; }
.al__who img, .al__ph { flex: none; width: 38px; height: 38px; border-radius: 999px; object-fit: cover; }
.al__ph { display: grid; place-items: center; font-weight: 800; background: rgb(148 163 184 / 0.18); }
.al__who > div { display: grid; min-width: 0; flex: 1; }
.al__name { font-weight: 800; color: inherit; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.al__name:hover { text-decoration: underline; }
.al__who small { font-size: 0.74rem; opacity: 0.6; }
.al__type { flex: none; display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.72rem; font-weight: 800; background: rgb(251 191 36 / 0.14); color: #d97706; }
.al__item--play .al__type { background: rgb(167 139 250 / 0.15); color: #8b5cf6; }
.al__title { margin: 0; font-size: 0.98rem; font-weight: 800; line-height: 1.3; word-break: break-word; }
.al__detail { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.al__detail span { padding: 0.15rem 0.55rem; border-radius: 999px; font-size: 0.74rem; font-weight: 650; background: rgb(148 163 184 / 0.12); }
.al__res { margin: 0; padding: 0; list-style: none; counter-reset: r; display: grid; gap: 0.25rem; }
.al__res li { counter-increment: r; display: flex; align-items: center; gap: 0.45rem; min-width: 0; font-size: 0.85rem; padding: 0.3rem 0.5rem; border-radius: 0.55rem; background: rgb(148 163 184 / 0.06); }
.al__res li::before { content: counter(r); flex: none; width: 1.2rem; font-size: 0.72rem; font-weight: 800; opacity: 0.5; }
.al__resT { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; }
.al__tag { flex: none; font-style: normal; font-size: 0.68rem; font-weight: 800; padding: 0.05rem 0.4rem; border-radius: 999px; background: rgb(103 232 249 / 0.15); color: #0891b2; }
.al__res b { flex: none; font-size: 0.78rem; color: #16a34a; }
.al__more { justify-self: start; font-size: 0.8rem; font-weight: 750; color: inherit; opacity: 0.7; text-decoration: underline; }
.al__count { margin: 0 0 0.8rem; font-size: 0.84rem; opacity: 0.65; }
.al__users { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 0.85rem; }
.al__user { position: relative; display: grid; gap: 0.75rem; padding: 1rem 2.4rem 1rem 1.1rem; border-radius: 1rem; text-align: left; color: inherit; background: var(--panel-card, rgb(255 255 255 / 0.03)); border: 1px solid rgb(148 163 184 / 0.16); cursor: pointer; transition: transform 0.15s, border-color 0.15s, box-shadow 0.15s; }
.al__user:hover { transform: translateY(-2px); border-color: rgb(var(--brand-16) / 0.55); box-shadow: 0 14px 30px -18px rgb(0 0 0 / 0.6); }
.al__user:focus-visible { outline: 2px solid rgb(var(--brand-16)); outline-offset: 2px; }
.al__go { position: absolute; right: 0.8rem; top: 50%; transform: translateY(-50%); opacity: 0.45; }
.al__total { flex: none; display: grid; place-items: center; min-width: 2.2rem; height: 2.2rem; padding: 0 0.5rem; border-radius: 0.7rem; font-weight: 900; font-variant-numeric: tabular-nums; background: rgb(var(--brand-16) / 0.14); color: rgb(var(--brand-105)); }
.al__chips { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.al__chip { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.22rem 0.6rem; border-radius: 999px; font-size: 0.74rem; font-weight: 750; background: rgb(251 191 36 / 0.13); color: #d97706; }
.al__chip b { font-weight: 900; }
.al__chip--play { background: rgb(167 139 250 / 0.15); color: #8b5cf6; }
.al__chip--scene { background: rgb(244 114 182 / 0.15); color: #db2777; }
.al__chip--guide { background: rgb(102 192 244 / 0.15); color: #0284c7; }
.al__chip--youtube { background: rgb(239 68 68 / 0.14); color: #dc2626; }
.al__head { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; flex-wrap: wrap; margin-bottom: 0.9rem; }
.al__back { display: inline-flex; align-items: center; gap: 0.2rem; padding: 0.35rem 0.8rem 0.35rem 0.5rem; border-radius: 999px; font-size: 0.84rem; font-weight: 800; color: inherit; text-decoration: none; border: 1px solid rgb(148 163 184 / 0.25); }
.al__back:hover { border-color: rgb(var(--brand-16) / 0.6); }
.al__who--big img, .al__who--big .al__ph { width: 44px; height: 44px; }
.al__filters b { margin-left: 0.15rem; padding: 0 0.4rem; border-radius: 999px; font-size: 0.72rem; background: rgb(148 163 184 / 0.18); }
.al__group { margin-bottom: 1.4rem; }
.al__gh { display: flex; align-items: center; gap: 0.45rem; margin: 0 0 0.65rem; font-size: 0.82rem; font-weight: 850; letter-spacing: 0.06em; text-transform: uppercase; color: #d97706; }
.al__gh span { padding: 0 0.45rem; border-radius: 999px; font-size: 0.72rem; background: rgb(148 163 184 / 0.16); color: inherit; }
.al__gh--play { color: #8b5cf6; }
.al__gh--scene { color: #db2777; }
.al__gh--guide { color: #0284c7; }
.al__gh--youtube { color: #dc2626; }
.al__when { font-size: 0.74rem; opacity: 0.6; }
.al__skel--u div { height: 7.5rem; }
.al__pager { display: flex; justify-content: center; margin-top: 1.2rem; }
.al__btn { display: inline-flex; align-items: center; gap: 0.35rem; min-height: 40px; padding: 0 1.2rem; border-radius: 999px; font-weight: 800; font-size: 0.88rem; color: inherit; border: 1px solid rgb(148 163 184 / 0.28); }
.al__btn:disabled { opacity: 0.6; }
.al__end { margin: 0; font-size: 0.85rem; opacity: 0.6; }
.al__skel { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 0.9rem; }
.al__skel div { height: 12rem; border-radius: 1rem; background: rgb(148 163 184 / 0.08); animation: al-p 1.4s ease-in-out infinite; }
@keyframes al-p { 50% { opacity: 0.5; } }
@media (max-width: 600px) {
  .adm-page { padding: 1rem 0.75rem 2rem; }
  .al__list, .al__skel, .al__users { grid-template-columns: minmax(0, 1fr); }
}
</style>
