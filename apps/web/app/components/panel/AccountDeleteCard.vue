<script setup lang="ts">
/**
 * Hesap sayfasının en altı: "Hesabımı sil". Talep site sahibine gider; onaylanana kadar hesap açık kalır ve talep geri çekilebilir.
 */
import { DELETE_OTHER_MIN, DELETE_OTHER_MAX, DELETE_REASON_KEYS, DELETE_REASONS, type DeleteReason } from "~/utils/account/deletion";

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);

const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();
async function call<T>(method: "GET" | "POST" | "DELETE", body?: Record<string, unknown>): Promise<T> {
  await waitForAuth();
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch("/api/account/deletion", { method, body, headers: { Authorization: `Bearer ${token || ""}` }, retry: 0 })) as T;
}

type State = { pending: boolean; at?: number; reasons?: DeleteReason[] };
const state = ref<State | null>(null);
const open = ref(false);
const picked = ref<DeleteReason[]>([]);
const other = ref("");
const busy = ref(false);
const err = ref("");

onMounted(async () => {
  state.value = await call<State>("GET").catch(() => null);
});

const otherOn = computed(() => picked.value.includes("other"));
const otherLen = computed(() => other.value.trim().length);
const canSend = computed(() => picked.value.length > 0 && (!otherOn.value || otherLen.value >= DELETE_OTHER_MIN) && !busy.value);
const toggle = (k: DeleteReason) => {
  picked.value = picked.value.includes(k) ? picked.value.filter((x) => x !== k) : [...picked.value, k];
};
const when = computed(() =>
  state.value?.at ? new Date(state.value.at).toLocaleDateString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric" }) : ""
);

async function send() {
  if (!canSend.value) return;
  busy.value = true;
  err.value = "";
  try {
    state.value = await call<State>("POST", { reasons: picked.value, other: other.value });
    open.value = false;
  } catch (e: any) {
    err.value = e?.statusCode === 429 ? L("Çok sık denedin, biraz sonra tekrar dene.", "Too many tries, please wait a bit.") : L("Talep gönderilemedi, tekrar dene.", "Could not send the request, try again.");
  } finally {
    busy.value = false;
  }
}
async function cancel() {
  busy.value = true;
  err.value = "";
  try {
    await call("DELETE");
    state.value = { pending: false };
    picked.value = [];
    other.value = "";
  } catch {
    err.value = L("Talep geri çekilemedi, tekrar dene.", "Could not cancel, try again.");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="adc" :aria-label="L('Hesabımı sil', 'Delete my account')">
    <div class="adc__head">
      <span class="adc__icon"><v-icon icon="mdi-account-remove-outline" size="22" /></span>
      <div>
        <h3>{{ L("Hesabımı sil", "Delete my account") }}</h3>
        <p v-if="!state?.pending">{{ L("Hesabın ve sana ait bütün veriler (profil, listeler, oyun ve platform bilgileri, quiz skorları, rozetler) kalıcı olarak silinir. Talebin incelendikten sonra işlem yapılır.", "Your account and all your data (profile, lists, game and platform data, quiz scores, badges) will be permanently deleted after your request is reviewed.") }}</p>
      </div>
    </div>

    <div v-if="state?.pending" class="adc__pending">
      <v-icon icon="mdi-timer-sand" size="20" />
      <p>
        <b>{{ L("Silme talebin inceleniyor", "Your deletion request is under review") }}</b>
        <small>{{ L(`${when} tarihinde gönderdin. Onaylanana kadar hesabını kullanmaya devam edebilirsin; onaylanınca sana bir veda maili gelecek.`, `Sent on ${when}. You can keep using your account until it's approved; you'll get a farewell email.`) }}</small>
      </p>
      <button type="button" class="adc__btn adc__btn--ghost" :disabled="busy" @click="cancel">{{ L("Talebi geri çek", "Cancel request") }}</button>
    </div>

    <template v-else-if="state">
      <button v-if="!open" type="button" class="adc__btn adc__btn--danger" @click="open = true">
        <v-icon icon="mdi-delete-outline" size="18" />{{ L("Hesabımı sil", "Delete my account") }}
      </button>

      <div v-else class="adc__form">
        <p class="adc__q">{{ L("Neden ayrılıyorsun? Birden fazla seçebilirsin.", "Why are you leaving? Pick one or more.") }}</p>
        <div class="adc__reasons">
          <label v-for="k in DELETE_REASON_KEYS" :key="k" :class="{ on: picked.includes(k) }">
            <input type="checkbox" :checked="picked.includes(k)" @change="toggle(k)" />
            <v-icon :icon="picked.includes(k) ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'" size="20" />
            <span>{{ DELETE_REASONS[k][en ? 1 : 0] }}</span>
          </label>
        </div>
        <label v-if="otherOn" class="adc__other">
          <span>{{ L("Biraz anlatır mısın?", "Tell us a bit more") }}</span>
          <textarea v-model="other" rows="3" :maxlength="DELETE_OTHER_MAX" :placeholder="L('Neyi beğenmedin, neyi daha iyi yapabilirdik?', 'What didn\'t work for you?')" />
          <small :class="{ ok: otherLen >= DELETE_OTHER_MIN }">{{ otherLen >= DELETE_OTHER_MIN ? L("Teşekkürler 🙏", "Thanks 🙏") : L(`En az ${DELETE_OTHER_MIN} karakter · ${otherLen}/${DELETE_OTHER_MIN}`, `At least ${DELETE_OTHER_MIN} characters · ${otherLen}/${DELETE_OTHER_MIN}`) }}</small>
        </label>
        <p class="adc__warn"><v-icon icon="mdi-alert-outline" size="18" />{{ L("Onaylandıktan sonra geri alınamaz.", "This can't be undone once approved.") }}</p>
        <div class="adc__acts">
          <button type="button" class="adc__btn adc__btn--ghost" :disabled="busy" @click="open = false">{{ L("Vazgeç", "Never mind") }}</button>
          <button type="button" class="adc__btn adc__btn--danger" :disabled="!canSend" @click="send">
            <v-progress-circular v-if="busy" indeterminate size="16" width="2" />
            {{ L("Gönder", "Send") }}
          </button>
        </div>
      </div>
    </template>
    <p v-if="err" class="adc__err" role="alert">{{ err }}</p>
  </section>
</template>

<style scoped>
.adc { display: grid; gap: 1rem; border-color: rgb(248 113 113 / 0.25) !important; }
.adc__head { display: flex; gap: 0.85rem; align-items: flex-start; }
.adc__icon { flex: none; display: grid; place-items: center; width: 2.4rem; height: 2.4rem; border-radius: 0.8rem; color: #f87171; background: rgb(248 113 113 / 0.12); }
.adc__head h3 { margin: 0; font-size: 0.95rem; font-weight: 800; }
.adc__head p { margin: 0.25rem 0 0; font-size: 0.84rem; line-height: 1.5; opacity: 0.72; }
.adc__btn { justify-self: start; display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem; min-height: 40px; padding: 0 1.1rem; border-radius: 999px; font-weight: 800; font-size: 0.88rem; color: inherit; border: 1px solid rgb(148 163 184 / 0.25); transition: background 0.15s, opacity 0.15s; }
.adc__btn:disabled { opacity: 0.5; cursor: not-allowed; }
.adc__btn--danger { color: #fff; background: #dc2626; border-color: #dc2626; }
.adc__btn--danger:hover:not(:disabled) { background: #b91c1c; }
.adc__btn--ghost:hover:not(:disabled) { background: rgb(148 163 184 / 0.12); }
.adc__form { display: grid; gap: 0.85rem; }
.adc__q { margin: 0; font-weight: 700; font-size: 0.88rem; }
.adc__reasons { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.45rem; }
.adc__reasons label { display: flex; align-items: center; gap: 0.5rem; padding: 0.6rem 0.75rem; border-radius: 0.8rem; cursor: pointer; font-size: 0.86rem; border: 1px solid rgb(148 163 184 / 0.2); transition: border-color 0.15s, background 0.15s; }
.adc__reasons label.on { border-color: #f87171; background: rgb(248 113 113 / 0.08); }
.adc__reasons label.on .v-icon { color: #f87171; }
.adc__reasons input { position: absolute; opacity: 0; pointer-events: none; }
.adc__reasons label:has(input:focus-visible) { outline: 2px solid #f87171; outline-offset: 2px; }
.adc__other { display: grid; gap: 0.35rem; font-size: 0.84rem; font-weight: 700; }
.adc__other textarea { resize: vertical; padding: 0.65rem 0.8rem; border-radius: 0.8rem; font: inherit; font-weight: 500; color: inherit; background: rgb(148 163 184 / 0.06); border: 1px solid rgb(148 163 184 / 0.25); outline: none; }
.adc__other textarea:focus { border-color: #f87171; }
.adc__other small { font-weight: 600; opacity: 0.65; }
.adc__other small.ok { color: #34d399; opacity: 1; }
.adc__warn { display: flex; align-items: center; gap: 0.4rem; margin: 0; font-size: 0.82rem; color: #fbbf24; }
.adc__acts { display: flex; justify-content: flex-end; gap: 0.5rem; flex-wrap: wrap; }
.adc__pending { display: flex; align-items: center; gap: 0.8rem; flex-wrap: wrap; padding: 0.85rem 1rem; border-radius: 0.9rem; background: rgb(251 191 36 / 0.08); border: 1px solid rgb(251 191 36 / 0.3); }
.adc__pending > .v-icon { color: #fbbf24; flex: none; }
.adc__pending p { flex: 1; min-width: 14rem; margin: 0; display: grid; gap: 0.2rem; }
.adc__pending b { font-size: 0.9rem; }
.adc__pending small { font-size: 0.8rem; opacity: 0.75; line-height: 1.45; }
.adc__err { margin: 0; color: #f87171; font-size: 0.84rem; }
@media (max-width: 560px) {
  .adc__reasons { grid-template-columns: minmax(0, 1fr); }
  .adc__acts .adc__btn { flex: 1; }
}
</style>
