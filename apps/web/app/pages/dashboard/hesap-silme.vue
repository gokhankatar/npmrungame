<script setup lang="ts">
/** Kayıt silmek isteyenler (yalnızca site sahibi): talepler, nedenleri; onaylayınca hesap ve bütün verisi silinir, veda maili gider */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { DELETE_REASONS, type DeletionRequest } from "~/utils/account/deletion";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { tx, locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const { $auth } = useNuxtApp() as any;
useSeoMeta({ title: () => `${tx("panel.services.deletions")} | npmrungame`, robots: "noindex, nofollow" });

const items = ref<DeletionRequest[] | null>(null);
const failed = ref(false);
const confirmFor = ref<DeletionRequest | null>(null);
const typed = ref("");
const busy = ref("");
const err = ref("");

async function authed<T>(url: string, method: "GET" | "POST" = "GET"): Promise<T> {
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch(url, { method, headers: { Authorization: `Bearer ${token || ""}` }, retry: 0, timeout: 45_000 })) as T;
}
async function load() {
  failed.value = false;
  try {
    items.value = (await authed<{ items: DeletionRequest[] }>("/api/admin/deletions")).items;
  } catch {
    failed.value = true;
  }
}
watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (!roleCaps.owner.value) void router.replace("/dashboard");
    else void load();
  },
  { immediate: true }
);

const pending = computed(() => (items.value || []).filter((x) => x.status === "pending"));
const done = computed(() => (items.value || []).filter((x) => x.status !== "pending"));
const fmtDate = (ms?: number) => (ms ? new Date(ms).toLocaleString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const reason = (k: string) => (DELETE_REASONS as Record<string, readonly [string, string]>)[k]?.[en.value ? 1 : 0] || k;
/** Yanlışlıkla onayı önlemek için üyenin adını yazmak gerekir */
const SURE = computed(() => L("SİL", "DELETE"));

function ask(r: DeletionRequest) {
  confirmFor.value = r;
  typed.value = "";
  err.value = "";
}
async function approve() {
  const r = confirmFor.value;
  if (!r || typed.value.trim().toLocaleUpperCase(en.value ? "en" : "tr") !== SURE.value) return;
  busy.value = r.uid;
  err.value = "";
  try {
    const { item } = await authed<{ item: DeletionRequest }>(`/api/admin/deletions/${encodeURIComponent(r.uid)}`, "POST");
    items.value = [...(items.value || []).filter((x) => x.uid !== r.uid), item];
    confirmFor.value = null;
  } catch (e: any) {
    err.value = e?.statusCode === 409 ? L("Bu talep artık beklemede değil (üye geri çekmiş olabilir).", "This request is no longer pending.") : L("Silme yapılamadı, tekrar dene.", "Could not delete, try again.");
    if (e?.statusCode === 409) void load();
  } finally {
    busy.value = "";
  }
}
</script>

<template>
  <div class="adm-page">
    <header class="adm-page__head">
      <PanelPageTitle :text="tx('panel.services.deletions')" />
      <p class="adm-page__lead">{{ tx("panel.services.deletionsDesc") }}</p>
    </header>

    <div v-if="!items && !failed" class="hs__skel"><div v-for="n in 3" :key="n" /></div>
    <p v-else-if="failed" class="hs__empty">{{ L("Talepler yüklenemedi.", "Could not load requests.") }} <button type="button" @click="load">{{ L("Tekrar dene", "Retry") }}</button></p>

    <template v-else>
      <h2 class="hs__h">{{ L("Bekleyen talepler", "Pending") }} <span>{{ pending.length }}</span></h2>
      <p v-if="!pending.length" class="hs__empty"><v-icon icon="mdi-check-circle-outline" size="20" />{{ L("Bekleyen talep yok.", "No pending requests.") }}</p>
      <div class="hs__list">
        <article v-for="r in pending" :key="r.uid" class="hs__item">
          <div class="hs__who">
            <img v-if="r.photo" :src="r.photo" alt="" referrerpolicy="no-referrer" />
            <span v-else class="hs__ph">{{ r.name.slice(0, 1).toUpperCase() }}</span>
            <div>
              <NuxtLink :to="`/dashboard/players/${r.uid}`" class="hs__name">{{ r.name }}</NuxtLink>
              <small>{{ fmtDate(r.at) }}</small>
            </div>
          </div>
          <div class="hs__reasons"><span v-for="k in r.reasons" :key="k">{{ reason(k) }}</span></div>
          <blockquote v-if="r.other">“{{ r.other }}”</blockquote>
          <div class="hs__acts">
            <button type="button" class="hs__btn hs__btn--danger" :disabled="!!busy" @click="ask(r)"><v-icon icon="mdi-delete-outline" size="18" />{{ L("Onayla ve sil", "Approve & delete") }}</button>
          </div>
        </article>
      </div>

      <template v-if="done.length">
        <h2 class="hs__h">{{ L("Silinen hesaplar", "Deleted accounts") }} <span>{{ done.length }}</span></h2>
        <div class="hs__list hs__list--done">
          <article v-for="r in done" :key="r.uid" class="hs__item hs__item--done">
            <div class="hs__who">
              <span class="hs__ph">{{ r.name.slice(0, 1).toUpperCase() }}</span>
              <div>
                <b>{{ r.name }}</b>
                <small>{{ L("Silindi", "Deleted") }}: {{ fmtDate(r.decidedAt) }}</small>
              </div>
              <span class="hs__mail" :class="{ bad: !r.mailed }"><v-icon :icon="r.mailed ? 'mdi-email-check-outline' : 'mdi-email-alert-outline'" size="16" />{{ r.mailed ? L("Veda maili gitti", "Farewell sent") : L("Mail gitmedi", "Mail failed") }}</span>
            </div>
            <div class="hs__reasons"><span v-for="k in r.reasons" :key="k">{{ reason(k) }}</span></div>
            <blockquote v-if="r.other">“{{ r.other }}”</blockquote>
          </article>
        </div>
      </template>
    </template>

    <v-dialog :model-value="!!confirmFor" max-width="460" @update:model-value="(v: boolean) => !v && (confirmFor = null)">
      <div v-if="confirmFor" class="hs__dlg">
        <h3><v-icon icon="mdi-alert-octagon-outline" size="22" />{{ L(`${confirmFor.name} hesabı silinsin mi?`, `Delete ${confirmFor.name}'s account?`) }}</h3>
        <p>{{ L("Profil, listeler, oyun ve platform verisi, quiz skorları, rozetler, bildirimler, arkadaşlıklar ve oturumlar kalıcı olarak silinir. Gönderdiği mesajlar karşı tarafta \"Silinmiş kullanıcı\" olarak kalır. Ardından veda maili gider. Geri alınamaz.", "Profile, lists, game and platform data, quiz scores, badges, notifications, friendships and sessions are permanently deleted. Their messages stay as \"Deleted user\". A farewell email is sent. This can't be undone.") }}</p>
        <label>
          <span>{{ L(`Onaylamak için ${SURE} yaz`, `Type ${SURE} to confirm`) }}</span>
          <input v-model="typed" type="text" autocomplete="off" @keydown.enter="approve" />
        </label>
        <p v-if="err" class="hs__err">{{ err }}</p>
        <div class="hs__dlgActs">
          <button type="button" class="hs__btn" :disabled="!!busy" @click="confirmFor = null">{{ L("Vazgeç", "Cancel") }}</button>
          <button type="button" class="hs__btn hs__btn--danger" :disabled="!!busy || typed.trim().toLocaleUpperCase(en ? 'en' : 'tr') !== SURE" @click="approve">
            <v-progress-circular v-if="busy" indeterminate size="16" width="2" />
            {{ L("Kalıcı olarak sil", "Delete permanently") }}
          </button>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.adm-page { max-width: 1180px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.adm-page__head { margin-bottom: 1.2rem; }
.adm-page__lead { margin-top: 0.35rem; color: rgb(var(--v-theme-on-surface) / 0.62); font-size: 0.92rem; }
.hs__h { display: flex; align-items: center; gap: 0.5rem; margin: 1.4rem 0 0.8rem; font-size: 1.05rem; font-weight: 800; }
.hs__h span { display: inline-grid; place-items: center; min-width: 1.6rem; height: 1.6rem; padding: 0 0.4rem; border-radius: 999px; font-size: 0.78rem; background: rgb(251 113 133 / 0.15); color: #fb7185; }
.hs__empty { display: flex; align-items: center; gap: 0.5rem; margin: 0; opacity: 0.7; font-size: 0.9rem; }
.hs__empty button { text-decoration: underline; color: inherit; }
.hs__list { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 0.9rem; }
.hs__item { display: grid; gap: 0.7rem; align-content: start; padding: 1rem 1.1rem; border-radius: 1rem; background: var(--panel-card, rgb(255 255 255 / 0.03)); border: 1px solid rgb(251 113 133 / 0.25); }
.hs__item--done { border-color: rgb(148 163 184 / 0.16); opacity: 0.85; }
.hs__who { display: flex; align-items: center; gap: 0.7rem; }
.hs__who img, .hs__ph { flex: none; width: 42px; height: 42px; border-radius: 999px; object-fit: cover; }
.hs__ph { display: grid; place-items: center; font-weight: 800; background: rgb(148 163 184 / 0.18); }
.hs__who > div { display: grid; min-width: 0; flex: 1; }
.hs__name, .hs__who b { font-weight: 800; color: inherit; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hs__name:hover { text-decoration: underline; }
.hs__who small { font-size: 0.75rem; opacity: 0.6; }
.hs__mail { display: inline-flex; align-items: center; gap: 0.25rem; font-size: 0.72rem; font-weight: 700; color: #34d399; }
.hs__mail.bad { color: #fbbf24; }
.hs__reasons { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.hs__reasons span { padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.76rem; font-weight: 700; background: rgb(148 163 184 / 0.12); }
.hs__item blockquote { margin: 0; padding: 0.6rem 0.8rem; border-left: 3px solid #fb7185; border-radius: 0.5rem; font-size: 0.86rem; line-height: 1.5; background: rgb(148 163 184 / 0.06); white-space: pre-line; word-break: break-word; }
.hs__acts { display: flex; justify-content: flex-end; }
.hs__btn { display: inline-flex; align-items: center; gap: 0.35rem; min-height: 38px; padding: 0 1rem; border-radius: 999px; font-weight: 800; font-size: 0.85rem; color: inherit; border: 1px solid rgb(148 163 184 / 0.25); }
.hs__btn:disabled { opacity: 0.5; cursor: not-allowed; }
.hs__btn--danger { color: #fff; background: #dc2626; border-color: #dc2626; }
.hs__btn--danger:hover:not(:disabled) { background: #b91c1c; }
.hs__dlg { display: grid; gap: 0.9rem; padding: 1.3rem; border-radius: 1.2rem; background: #120c10; color: #fff; border: 1px solid rgb(248 113 113 / 0.35); }
.hs__dlg h3 { display: flex; align-items: center; gap: 0.5rem; margin: 0; font-size: 1.05rem; font-weight: 800; }
.hs__dlg h3 .v-icon { color: #f87171; }
.hs__dlg p { margin: 0; font-size: 0.86rem; line-height: 1.55; opacity: 0.85; }
.hs__dlg label { display: grid; gap: 0.35rem; font-size: 0.82rem; font-weight: 700; }
.hs__dlg input { padding: 0.6rem 0.8rem; border-radius: 0.7rem; font: inherit; color: inherit; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.15); outline: none; letter-spacing: 0.1em; }
.hs__dlg input:focus { border-color: #f87171; }
.hs__dlgActs { display: flex; justify-content: flex-end; gap: 0.5rem; }
.hs__err { color: #f87171 !important; opacity: 1 !important; }
.hs__skel { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 0.9rem; }
.hs__skel div { height: 9rem; border-radius: 1rem; background: rgb(148 163 184 / 0.08); animation: hs-p 1.4s ease-in-out infinite; }
@keyframes hs-p { 50% { opacity: 0.5; } }
@media (max-width: 600px) {
  .adm-page { padding: 1rem 0.75rem 2rem; }
  .hs__list, .hs__skel { grid-template-columns: minmax(0, 1fr); }
}
</style>
