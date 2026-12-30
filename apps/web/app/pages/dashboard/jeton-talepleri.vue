<script setup lang="ts">
/** Jeton talepleri (yalnızca site sahibi): hesabı bağlı olduğu hâlde bağlama jetonu gelmeyenler */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import PanelListPagination from "~/components/panel/PanelListPagination.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { usePanelListPagination } from "~/composables/panel/usePanelListPagination";
import store from "~/store/store";
import { LINK_NAMES, LINK_TOKENS, type LinkClaimRow } from "~/utils/play-fit/linkTokens";
import { formatNotifTime } from "~/utils/social/notifTime";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });
const { tx, locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);
useSeoMeta({ title: () => `${tx("panel.services.claims")} | npmrungame`, robots: "noindex, nofollow" });

const { authGet, quizFetch } = useQuiz();
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const claims = ref<LinkClaimRow[] | null>(null);
const failed = ref(false);
const busy = ref("");
const msg = ref("");
const now = ref(Date.now());
const list = reactive(usePanelListPagination(computed(() => claims.value ?? []), 12));
const keyOf = (c: LinkClaimRow) => `${c.uid}_${c.platform}`;

async function load() {
  failed.value = false;
  try {
    claims.value = (await authGet<{ claims: LinkClaimRow[] }>("/api/admin/link-claims")).claims;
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

async function decide(c: LinkClaimRow, approve: boolean) {
  if (busy.value) return;
  busy.value = keyOf(c);
  msg.value = "";
  try {
    await quizFetch("/api/admin/link-claims", { uid: c.uid, platform: c.platform, approve });
    msg.value = approve ? L(`${c.name}: ${LINK_TOKENS[c.platform]} jeton gönderildi, bildirimi gitti.`, `${c.name}: ${LINK_TOKENS[c.platform]} tokens sent, they were notified.`) : L(`${c.name}: talep reddedildi.`, `${c.name}: request declined.`);
  } catch {
    msg.value = L("Kaydedilemedi, liste yenilendi.", "Couldn't save; the list was refreshed.");
  } finally {
    await load();
    busy.value = "";
  }
}
</script>

<template>
  <div class="jt">
    <PanelPageTitle :text="tx('panel.services.claims')" />
    <p class="jt__muted">{{ L("Hesabı bağlı olduğu hâlde bağlama jetonu gelmeyen üyeler. Onaylarsan jeton hemen hesabına geçer.", "Members whose account is linked but who never got the linking tokens. Approve and the tokens arrive right away.") }}</p>
    <p v-if="msg" class="jt__msg" role="status">{{ msg }}</p>
    <p v-if="failed" class="jt__muted">{{ tt("Liste şu an alınamadı.") }} <button type="button" class="jt__retry" @click="load">{{ tt("Tekrar dene") }}</button></p>
    <p v-else-if="!claims" class="jt__muted">{{ tt("Yükleniyor…") }}</p>
    <p v-else-if="!claims.length" class="jt__muted">{{ L("Bekleyen talep yok.", "No pending requests.") }}</p>
    <ul v-else>
      <li v-for="c in list.paginatedItems" :key="keyOf(c)">
        <DiscoverAvatar :src="c.photo" :name="c.name" class="jt__av" />
        <div class="jt__txt">
          <p><NuxtLink :to="`/oyuncu/${c.uid}`">{{ c.name }}</NuxtLink></p>
          <small>{{ LINK_NAMES[c.platform] }} · {{ LINK_TOKENS[c.platform] }} {{ L("jeton", "tokens") }} · {{ formatNotifTime(c.atMs, locale === "en" ? "en" : "tr", now) }}</small>
          <small v-if="!c.linked" class="jt__warn">{{ L("Hesap artık bağlı görünmüyor.", "The account no longer looks linked.") }}</small>
          <small v-else-if="c.used" class="jt__warn">{{ L("Bu hesap daha önce başka bir üyeye jeton kazandırdı.", "This account already earned tokens for another member.") }}</small>
        </div>
        <div class="jt__btns">
          <button type="button" class="jt__ok" :disabled="!!busy || !c.linked" @click="decide(c, true)">{{ L("Jetonu ver", "Give tokens") }}</button>
          <button type="button" :disabled="!!busy" @click="decide(c, false)">{{ tt("Reddet") }}</button>
        </div>
      </li>
    </ul>
    <PanelListPagination v-if="list.totalCount > 12" v-model="list.page" v-model:page-size="list.pageSize" :page-count="list.pageCount" :total-count="list.totalCount" unit="istek" />
  </div>
</template>

<style scoped>
.jt { display: grid; gap: 0.9rem; width: 100%; max-width: 60rem; margin-inline: auto; }
.jt p { margin: 0; }
.jt__muted { color: var(--panel-muted, #94a3b8); font-size: 0.92rem; }
.jt__msg { font-size: 0.9rem; font-weight: 700; }
.jt__retry { font-weight: 700; text-decoration: underline; }
.jt ul { display: grid; gap: 0.6rem; margin: 0; padding: 0; list-style: none; }
.jt li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.7rem 0.9rem; padding: 0.8rem 1rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.22)); border-radius: 1rem; background: var(--panel-card); }
.jt__av { flex: none; width: 2.6rem; height: 2.6rem; overflow: hidden; border-radius: 50%; }
.jt__txt { flex: 1 1 12rem; min-width: 0; }
.jt__txt a { color: inherit; font-weight: 800; }
.jt__txt small { display: block; color: var(--panel-muted, #94a3b8); font-size: 0.82rem; }
.jt__txt .jt__warn { color: color-mix(in oklab, #fbbf24 var(--gk), #92400e); font-weight: 650; }
.jt__btns { display: flex; gap: 0.4rem; }
.jt__btns button { min-height: 2.75rem; padding: 0 1rem; border: 1px solid rgb(148 163 184 / 0.45); border-radius: 99px; font-size: 0.88rem; font-weight: 750; }
.jt__btns .jt__ok { border-color: transparent; background: #34d399; color: #04150e; }
.jt__btns button:disabled { opacity: 0.45; }
</style>
