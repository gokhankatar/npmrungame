<script setup lang="ts">
/** Forum yönetimi: onay bekleyen yazılar (forum yetkisi). Şikâyetler, bütün konular, gizleme ve silme yalnızca site sahibinde */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import ForumBody from "~/components/forum/ForumBody.vue";
import ForumPager from "~/components/forum/ForumPager.vue";
import ForumStats from "~/components/forum/ForumStats.vue";
import PanelListPagination from "~/components/panel/PanelListPagination.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { useForum } from "~/composables/forum/useForum";
import { usePanelListPagination } from "~/composables/panel/usePanelListPagination";
import store from "~/store/store";
import { forumPath, type ForumList, type ForumQueueItem, type ForumTarget } from "~/utils/forum/forum";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });
const { tx } = useAppLocale();
useSeoMeta({ title: () => `${tx("panel.services.forum")} | npmrungame`, robots: "noindex, nofollow" });

const { authGet, quizFetch } = useQuiz();
const { ago, errorText } = useForum();
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const route = useRoute();
const items = ref<ForumQueueItem[] | null>(null);
const all = ref<ForumList | null>(null);
const q = ref(String(route.query.q || ""));
const page = computed(() => Math.max(1, Math.trunc(Number(route.query.sayfa)) || 1));
const search = () => void router.push({ query: { q: q.value.trim() || undefined } });
const failed = ref(false);
const busy = ref(false);
const msg = ref("");
const sure = ref("");
const list = reactive(usePanelListPagination(computed(() => items.value ?? []), 12));
const keyOf = (i: ForumTarget) => `${i.type}${i.id}`;

async function load() {
  failed.value = false;
  try {
    const qs = new URLSearchParams({ q: String(route.query.q || ""), sayfa: String(page.value) });
    const r = await authGet<{ items: ForumQueueItem[]; list: ForumList | null }>(`/api/admin/forum?${qs}`);
    items.value = r.items;
    all.value = r.list;
  } catch {
    failed.value = true;
  }
}
watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (roleCaps.owner.value || roleCaps.can("forum")) void load();
    else void router.replace("/dashboard");
  },
  { immediate: true }
);

watch(() => [route.query.q, route.query.sayfa], () => items.value && void load());

async function act(i: ForumTarget, action: "approve" | "show" | "hide" | "remove" | "dismiss" | "lock" | "unlock") {
  if (busy.value) return;
  if (action === "remove" && sure.value !== keyOf(i)) {
    sure.value = keyOf(i);
    return;
  }
  busy.value = true;
  msg.value = "";
  try {
    await quizFetch("/api/forum/act", { type: i.type, id: i.id, action });
  } catch (e) {
    msg.value = errorText(e);
  } finally {
    sure.value = "";
    await load();
    busy.value = false;
  }
}
</script>

<template>
  <div class="fm">
    <PanelPageTitle :text="tx('panel.services.forum')" />
    <p v-if="msg" class="fm__muted" role="status">{{ msg }}</p>
    <p v-if="failed" class="fm__muted">{{ tt("Liste şu an alınamadı.") }} <button type="button" class="fm__retry" @click="load">{{ tt("Tekrar dene") }}</button></p>
    <p v-else-if="!items" class="fm__muted">{{ tt("Yükleniyor…") }}</p>
    <p v-else-if="!items.length" class="fm__muted">{{ tt("Bekleyen yazı yok.") }} <NuxtLink to="/forum">{{ tt("Foruma git") }}</NuxtLink></p>
    <h2 v-if="items?.length" class="fm__h">{{ tt("Bekleyenler") }}</h2>
    <ul v-if="items?.length">
      <li v-for="i in list.paginatedItems" :key="keyOf(i)">
        <div class="fm__top">
          <DiscoverAvatar :src="i.author.photo" :name="i.author.name" class="fm__av" />
          <div>
            <p><b>{{ i.author.uid ? i.author.name : tt(i.author.name) }}</b> <small>{{ i.type === "topic" ? tt("konu") : tt("cevap") }} · {{ ago(i.createdAt) }}</small></p>
            <NuxtLink :to="forumPath({ id: i.topicId, title: i.title })">{{ i.title }}</NuxtLink>
          </div>
          <em v-if="i.status === 'pending'">{{ tt("Onay bekliyor") }}</em>
        </div>
        <ForumBody :body="i.body" class="fm__body" />
        <p v-for="(r, n) in i.reports" :key="n" class="fm__report"><v-icon icon="mdi-flag-outline" size="16" /><span><b>{{ r.name }}:</b> {{ r.reason }}</span></p>
        <div class="fm__btns">
          <button type="button" class="fm__ok" :disabled="busy" @click="act(i, i.status === 'pending' ? 'approve' : 'dismiss')">{{ i.status === "pending" ? tt("Yayınla") : tt("Sorun yok") }}</button>
          <button v-if="roleCaps.owner.value" type="button" :disabled="busy" @click="act(i, 'hide')">{{ tt("Gizle") }}</button>
          <button v-if="roleCaps.owner.value" type="button" :disabled="busy" @click="act(i, 'remove')">{{ sure === keyOf(i) ? tt("Kalıcı sil, emin misin?") : tt("Sil") }}</button>
        </div>
      </li>
    </ul>
    <PanelListPagination v-if="list.totalCount > 12" v-model="list.page" v-model:page-size="list.pageSize" :page-count="list.pageCount" :total-count="list.totalCount" unit="istek" />

    <template v-if="all">
      <div class="fm__bar">
        <h2 class="fm__h">{{ tt("Bütün konular") }} <small>{{ all.total }}</small></h2>
        <form role="search" @submit.prevent="search"><v-icon icon="mdi-magnify" size="19" /><input v-model="q" type="search" maxlength="80" enterkeyhint="search" :placeholder="tt('Konu ya da oyun ara')" :aria-label="tt('Forumda ara')" @search="search" /></form>
      </div>
      <p v-if="!all.topics.length" class="fm__muted">{{ tt("Konu bulunamadı") }}</p>
      <ul v-else>
        <li v-for="t in all.topics" :key="t.id">
          <div class="fm__top">
            <img v-if="t.gameCover" :src="t.gameCover" alt="" width="42" height="56" loading="lazy" class="fm__cover" />
            <DiscoverAvatar v-else :src="t.author.photo" :name="t.author.name" class="fm__av" />
            <div>
              <NuxtLink :to="forumPath(t)" class="fm__title">{{ t.title }}</NuxtLink>
              <p><small>{{ t.author.uid ? t.author.name : tt(t.author.name) }} · {{ ago(t.createdAt) }}<template v-if="t.gameName"> · {{ t.gameName }}</template></small></p>
            </div>
            <em v-if="t.status !== 'open'">{{ t.status === "pending" ? tt("Onay bekliyor") : tt("Gizli") }}</em>
            <em v-if="t.locked">{{ tt("Kilitli") }}</em>
          </div>
          <div class="fm__foot">
            <ForumStats :views="t.viewCount" :replies="t.replyCount" :likes="t.likeCount" class="fm__stats" />
            <div class="fm__btns">
              <button type="button" :disabled="busy" @click="act({ type: 'topic', id: t.id }, t.status === 'open' ? 'hide' : 'show')"><v-icon :icon="t.status === 'open' ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" size="18" />{{ t.status === "open" ? tt("Gizle") : tt("Yayınla") }}</button>
              <button type="button" :disabled="busy" @click="act({ type: 'topic', id: t.id }, t.locked ? 'unlock' : 'lock')"><v-icon :icon="t.locked ? 'mdi-lock-open-variant-outline' : 'mdi-lock-outline'" size="18" />{{ t.locked ? tt("Kilidi aç") : tt("Kilitle") }}</button>
              <button type="button" class="fm__del" :disabled="busy" @click="act({ type: 'topic', id: t.id }, 'remove')"><v-icon icon="mdi-delete-outline" size="18" />{{ sure === `topic${t.id}` ? tt("Kalıcı sil, emin misin?") : tt("Sil") }}</button>
            </div>
          </div>
        </li>
      </ul>
      <ForumPager :page="page" :total="all.total" :page-size="all.pageSize" />
    </template>
  </div>
</template>

<style scoped>
.fm { display: grid; gap: 0.9rem; width: 100%; max-width: 60rem; margin-inline: auto; }
.fm p { margin: 0; }
.fm__muted { color: var(--panel-muted, #94a3b8); font-size: 0.92rem; }
.fm__retry, .fm__muted a { font-weight: 700; text-decoration: underline; }
.fm ul { display: grid; gap: 0.7rem; margin: 0; padding: 0; list-style: none; }
.fm > ul > li { display: grid; gap: 0.7rem; padding: 1rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.22)); border-radius: 1rem; background: var(--panel-card); }
.fm__top { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; }
.fm__top > div { flex: 1 1 12rem; min-width: 0; }
.fm__top a { font-size: 0.9rem; font-weight: 650; overflow-wrap: anywhere; }
.fm__top small { color: var(--panel-muted, #94a3b8); }
.fm__top em { padding: 0.2rem 0.65rem; border-radius: 99px; background: rgb(251 191 36 / 0.16); color: color-mix(in oklab, #fbbf24 var(--gk), #92400e); font-size: 0.78rem; font-style: normal; font-weight: 750; }
.fm__av { flex: none; width: 2.5rem; height: 2.5rem; overflow: hidden; border-radius: 50%; }
.fm__body { max-height: 14rem; overflow-y: auto; font-size: 0.93rem; }
.fm__report { display: flex; gap: 0.4rem; font-size: 0.88rem; overflow-wrap: anywhere; }
.fm__btns { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.fm__btns button { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.75rem; padding: 0 1rem; border: 1px solid rgb(148 163 184 / 0.45); border-radius: 0.8rem; font-size: 0.88rem; font-weight: 750; }
.fm__btns .fm__ok { border-color: transparent; background: #34d399; color: #04150e; }
.fm__btns .fm__del { border-color: rgb(251 113 133 / 0.5); color: color-mix(in oklab, #fda4af var(--ck), #be123c); }
.fm__h { margin: 0.5rem 0 0; font-size: 1.1rem; font-weight: 850; }
.fm__h small { color: var(--panel-muted, #94a3b8); font-size: 0.85rem; }
.fm__bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.6rem 1rem; margin-top: 0.75rem; }
.fm__bar form { display: flex; flex: 0 1 20rem; align-items: center; gap: 0.5rem; min-height: 2.75rem; padding: 0 0.9rem; border: 1px solid rgb(148 163 184 / 0.4); border-radius: 0.9rem; }
.fm__bar form:focus-within { border-color: #34d399; }
.fm__bar input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; }
.fm__cover { flex: none; object-fit: cover; border-radius: 0.5rem; }
.fm .fm__title { font-size: 1rem; font-weight: 800; }
.fm__foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.6rem; }
.fm .fm__stats { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.fm__btns button:disabled { opacity: 0.45; }
</style>
