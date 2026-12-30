<script setup lang="ts">
/** Oyun çevirisi (yalnızca site sahibi): bekleyen istekler, kullananlar ve hangi oyunun Türkçesine kim oy verdi */
import AdminTranslate from "~/components/admin/AdminTranslate.vue";
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import PanelListPagination from "~/components/panel/PanelListPagination.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { usePanelListPagination } from "~/composables/panel/usePanelListPagination";
import store from "~/store/store";
import { formatNotifTime } from "~/utils/social/notifTime";
import { VOTERS_PER_PAGE, type VoteAdmin, type VoterPage, type VoteRow } from "~/utils/translate/votes";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });
const { tx, locale } = useAppLocale();
useSeoMeta({ title: () => `${tx("panel.services.translate")} | npmrungame`, robots: "noindex, nofollow" });

const { authGet } = useQuiz();
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const data = ref<VoteAdmin | null>(null);
const failed = ref(false);
const openId = ref<number | null>(null);
const now = ref(Date.now());

/** Açık oyunun oy verenleri: sayfa sayfa gelir */
const voters = ref<VoterPage | null>(null);
const voterPage = ref(1);
const votersFailed = ref(false);
async function loadVoters() {
  const id = openId.value;
  const page = voterPage.value;
  if (!id) return;
  votersFailed.value = false;
  try {
    const r = await authGet<VoterPage>(`/api/admin/translate-votes?game=${id}&page=${page}`);
    if (id === openId.value && page === voterPage.value) voters.value = r;
  } catch {
    if (id === openId.value) votersFailed.value = true;
  }
}
function toggle(id: number) {
  openId.value = openId.value === id ? null : id;
  voters.value = null;
  voterPage.value = 1;
  void loadVoters();
}
function goVoters(page: number) {
  voterPage.value = page;
  void loadVoters();
}

async function load() {
  failed.value = false;
  try {
    data.value = await authGet<VoteAdmin>("/api/admin/translate-votes");
    now.value = Date.now();
  } catch {
    failed.value = true;
  }
}
watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (roleCaps.owner.value) void load();
    else void router.replace("/dashboard");
  },
  { immediate: true }
);

const lang = computed(() => (locale.value === "en" ? "en" : "tr"));
const ago = (ms: number) => formatNotifTime(ms, lang.value, now.value);
const country = (c?: string | null) => (c ? new Intl.DisplayNames([lang.value], { type: "region" }).of(c) || c : tt("Ülkesi bilinmiyor"));
const nameOf = (v: VoteRow) => voters.value?.people[v.uid!]?.name ?? tt("Oyuncu");
const games = reactive(usePanelListPagination(computed(() => data.value?.games ?? []), 12));
watch(() => [games.page, games.pageSize], () => (openId.value = null));

const stats = computed(() => {
  const s = data.value?.stats;
  if (!s) return [];
  return [
    { icon: "mdi-vote", color: "#34d399", value: s.total, label: tt("Toplam oy"), sub: tt("son 7 günde {0}", [s.week]) },
    { icon: "mdi-account-check", color: "#60a5fa", value: s.members, label: tt("Üye oyu"), sub: tt("oyların %{0} kadarı", [Math.round((100 * s.members) / Math.max(1, s.total))]) },
    { icon: "mdi-account-outline", color: "#fbbf24", value: s.guests, label: tt("Misafir oyu"), sub: s.topCountry ? tt("en çok: {0}", [country(s.topCountry)]) : tt("ülke bilgisi yok") },
    { icon: "mdi-gamepad-variant", color: "#c084fc", value: data.value!.games.length, label: tt("İstenen oyun"), sub: tt("birinci: {0}", [data.value!.games[0]?.name ?? "-"]) },
  ];
});
</script>

<template>
  <div class="cv">
    <PanelPageTitle :text="tx('panel.services.translate')" />
    <AdminTranslate v-if="roleCaps.owner.value" />
    <h2>{{ tt("Çevirisi istenen oyunlar") }}</h2>
    <p v-if="failed" class="cv__muted">{{ tt("Liste şu an alınamadı.") }} <button type="button" class="cv__retry" @click="load">{{ tt("Tekrar dene") }}</button></p>
    <p v-else-if="!data" class="cv__muted">{{ tt("Yükleniyor…") }}</p>
    <p v-else-if="!data.stats.total" class="cv__muted">{{ tt("Henüz oy veren yok.") }} <NuxtLink to="/turkce-altyazi">{{ tt("Oylama sayfasını aç") }}</NuxtLink></p>
    <template v-else>
      <ul class="cv__stats">
        <li v-for="s in stats" :key="s.label" :style="{ '--c': s.color }">
          <span><v-icon :icon="s.icon" size="24" /></span>
          <p><strong>{{ s.value.toLocaleString(lang) }}</strong><b>{{ s.label }}</b><small :title="s.sub">{{ s.sub }}</small></p>
        </li>
      </ul>
      <ul class="cv__games">
        <li v-for="g in games.paginatedItems" :key="g.id">
          <button type="button" class="cv__game" :aria-expanded="openId === g.id" @click="toggle(g.id)">
            <img v-if="g.cover" :src="g.cover" alt="" loading="lazy" />
            <b>{{ g.name }}<small v-if="g.year">{{ g.year }}</small></b>
            <strong>{{ tt("{0} oy", [g.n]) }}</strong>
            <v-icon icon="mdi-chevron-down" size="22" />
          </button>
          <p v-if="openId === g.id && !voters" class="cv__muted cv__wait">
            <template v-if="votersFailed">{{ tt("Liste şu an alınamadı.") }} <button type="button" class="cv__retry" @click="loadVoters">{{ tt("Tekrar dene") }}</button></template>
            <template v-else>{{ tt("Yükleniyor…") }}</template>
          </p>
          <ul v-else-if="openId === g.id && voters" class="cv__who">
            <li v-for="v in voters.votes" :key="`${v.uid || v.ip}-${v.atMs}`">
              <template v-if="v.uid">
                <DiscoverAvatar :src="voters.people[v.uid]?.photo ?? null" :name="nameOf(v)" class="cv__av" />
                <p><NuxtLink :to="`/oyuncu/${v.uid}`">{{ nameOf(v) }}</NuxtLink><small>{{ tt("Üye") }}</small></p>
              </template>
              <template v-else>
                <span class="cv__av cv__av--guest"><v-icon icon="mdi-account-outline" size="20" /></span>
                <p><b>{{ tt("Misafir") }} · {{ country(v.country) }}</b><small>{{ v.ip || tt("IP bilinmiyor") }}</small></p>
              </template>
              <time :datetime="new Date(v.atMs).toISOString()">{{ ago(v.atMs) }}</time>
            </li>
          </ul>
          <v-pagination v-if="openId === g.id && voters && voters.total > VOTERS_PER_PAGE" :model-value="voterPage" :length="Math.ceil(voters.total / VOTERS_PER_PAGE)" :total-visible="5" density="comfortable" rounded="circle" active-color="success" class="cv__pages" @update:model-value="goVoters" />
        </li>
      </ul>
      <PanelListPagination v-if="games.totalCount > 12" v-model="games.page" v-model:page-size="games.pageSize" :page-count="games.pageCount" :total-count="games.totalCount" />
    </template>
  </div>
</template>

<style scoped>
.cv { width: 100%; max-width: 60rem; margin-inline: auto; display: grid; gap: 0.9rem; }
.cv p { margin: 0; }
.cv h2 { margin: 0.8rem 0 0; font-size: 1.15rem; font-weight: 850; }
.cv__muted { color: var(--panel-muted, #94a3b8); font-size: 0.92rem; }
.cv__muted a, .cv__retry { font-weight: 700; text-decoration: underline; }
.cv__stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.7rem; margin: 0; padding: 0; list-style: none; }
@media (max-width: 1100px) { .cv__stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.cv__stats li { display: flex; gap: 0.8rem; padding: 1rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.22)); border-radius: 1rem; background: var(--panel-card); }
.cv__stats li > span { flex: none; display: grid; place-items: center; width: 2.9rem; height: 2.9rem; border-radius: 0.9rem; background: color-mix(in srgb, var(--c) 18%, transparent); color: var(--c); }
.cv__stats p { min-width: 0; }
.cv__stats strong { display: block; font-size: 1.6rem; font-weight: 900; line-height: 1.1; font-variant-numeric: tabular-nums; }
.cv__stats b { display: block; font-size: 0.88rem; font-weight: 750; }
.cv__stats small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 520px) { .cv__stats li { flex-direction: column; gap: 0.6rem; padding: 0.85rem; } }
.cv__wait { padding: 0.8rem 1rem; border-top: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.22)); }
.cv__pages { padding: 0.5rem 0; border-top: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.22)); }
.cv__games, .cv__who { display: grid; margin: 0; padding: 0; list-style: none; }
.cv__games { gap: 0.6rem; }
.cv__games > li { overflow: hidden; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.22)); border-radius: 1rem; background: var(--panel-card); }
.cv__game { display: flex; align-items: center; gap: 0.9rem; width: 100%; padding: 0.6rem 1rem 0.6rem 0.6rem; text-align: left; }
.cv__game:hover { background: rgb(148 163 184 / 0.1); }
.cv__game img { flex: none; width: 2.7rem; height: 3.6rem; border-radius: 0.5rem; object-fit: cover; }
.cv__game b { flex: 1; min-width: 0; font-weight: 800; overflow-wrap: anywhere; }
.cv small { display: block; color: var(--panel-muted, #94a3b8); font-size: 0.8rem; font-weight: 600; }
.cv__game strong { white-space: nowrap; font-size: 1.05rem; font-weight: 850; }
.cv__game .v-icon { transition: transform 0.2s; }
.cv__game[aria-expanded="true"] .v-icon { transform: rotate(180deg); }
.cv__who > li { display: flex; align-items: center; gap: 0.8rem; padding: 0.65rem 1rem; border-top: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.22)); }
.cv__who p { flex: 1; min-width: 0; font-size: 0.92rem; overflow-wrap: anywhere; }
.cv__who a, .cv__who b { font-weight: 750; }
.cv__who time { flex: none; color: var(--panel-muted, #94a3b8); font-size: 0.82rem; }
.cv__av { flex: none; width: 2.3rem; height: 2.3rem; overflow: hidden; border-radius: 50%; }
.cv__av--guest { display: grid; place-items: center; background: rgb(148 163 184 / 0.18); }
</style>
