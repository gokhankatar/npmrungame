<script setup lang="ts">
/** Mail deneme (yalnızca site sahibi): projedeki her e-posta türünün örneğini kendi adresine gönderir */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { GIFT_REJECT_REASONS, type GiftRejectReasonId } from "~/utils/referral/referral";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type Id = "register" | "reset" | "password_changed" | "login_code" | "gift_warn" | "gift_approved" | "gift_rejected" | "farewell" | "link" | "desktop" | "signup" | "contact";
type Card = { id: Id; icon: string; tone: string; title: string; who: string; desc: string };

const { tx, locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const { $auth } = useNuxtApp() as any;
useSeoMeta({ title: () => `${tx("panel.services.mailDemo")} | npmrungame`, robots: "noindex, nofollow" });

const GROUPS = computed<{ t: string; items: Card[] }[]>(() => [
  {
    t: L("Hesap", "Account"),
    items: [
      { id: "register", icon: "mdi-email-check-outline", tone: "#22c55e", title: L("Kayıt doğrulama kodu", "Sign-up code"), who: L("Kayıt olan kişiye", "To the new member"), desc: L("E-postayla kayıt olurken gelen 6 haneli kod.", "The 6-digit code sent while signing up by email.") },
      { id: "reset", icon: "mdi-lock-reset", tone: "#38bdf8", title: L("Şifre yenileme", "Password reset"), who: L("Şifresini unutana", "To whoever forgot it"), desc: L("\"Şifremi unuttum\" bağlantısı. Örnekteki bağlantı çalışmaz.", "The \"forgot password\" link. The sample link doesn't work.") },
      { id: "password_changed", icon: "mdi-shield-check-outline", tone: "#22d3ee", title: L("Şifre değişti", "Password changed"), who: L("Şifresini değiştirene", "To whoever changed it"), desc: L("Şifre sıfırlanınca ya da hesap ayarlarından değişince giden güvenlik bildirimi.", "Security notice after a reset or a change in account settings.") },
      { id: "login_code", icon: "mdi-map-marker-alert-outline", tone: "#fbbf24", title: L("Yeni cihazdan giriş", "New device sign-in"), who: L("Tanınmayan cihaz ya da yeni ülkeden girene", "To whoever signs in from a new device or country"), desc: L("6 haneli giriş kodu; IP adresi, konum ve cihazla birlikte.", "6-digit sign-in code with IP address, location and device.") },
      { id: "farewell", icon: "mdi-account-remove-outline", tone: "#fb7185", title: L("Hesap silindi vedası", "Account deleted farewell"), who: L("Hesabı silinene", "To the deleted member"), desc: L("Hesap silme onaylanınca giden veda postası.", "Sent once an account deletion is approved.") },
    ],
  },
  {
    t: L("Oyun hediyesi kampanyası", "Game giveaway"),
    items: [
      { id: "gift_warn", icon: "mdi-bell-alert-outline", tone: "#fbbf24", title: L("Uyarı: Steam bağla", "Warning: link Steam"), who: L("Bekleyen katılımcıya", "To a pending entrant"), desc: L("Kampanya yönetiminde \"Uyar\" deyince giden hoş geldin + Steam bağla postası.", "The welcome + link Steam email sent with \"Warn\".") },
      { id: "gift_approved", icon: "mdi-check-decagram-outline", tone: "#4ade80", title: L("Katılım onaylandı", "Entry approved"), who: L("Onaylanan katılımcıya", "To the approved entrant"), desc: L("Elle ya da otomatik onaylanınca giden posta.", "Sent on manual or automatic approval.") },
      { id: "gift_rejected", icon: "mdi-account-cancel-outline", tone: "#f87171", title: L("Katılım reddedildi", "Entry rejected"), who: L("Reddedilen katılımcıya", "To the rejected entrant"), desc: L("Seçtiğin gerekçenin metniyle gider. Gerekçeyi aşağıdan seç.", "Goes with the chosen reason's text. Pick it below.") },
    ],
  },
  {
    t: L("Duyuru ve site sahibine gelenler", "Announcements and owner mail"),
    items: [
      { id: "link", icon: "mdi-link-variant", tone: "#fcd34d", title: L("Platformunu bağla", "Link a platform"), who: L("Bir haftadır platform bağlamayana", "To members with no platform after a week"), desc: L("Hangi platformun kaç jeton verdiğini anlatan hatırlatma. Gönderimi yukarıdan açılır.", "A reminder listing the tokens each platform gives. Turn it on above.") },
      { id: "desktop", icon: "mdi-monitor-dashboard", tone: "#a78bfa", title: L("Masaüstü uygulaması duyurusu", "Desktop app announcement"), who: L("Bütün üyelere (toplu)", "To all members (bulk)"), desc: L("Toplu duyuru postasının kendisi; \"istemiyorum\" bağlantısı dahil.", "The bulk announcement itself, unsubscribe link included.") },
      { id: "signup", icon: "mdi-account-plus-outline", tone: "#2dd4bf", title: L("Yeni üye bildirimi", "New member alert"), who: L("Sana", "To you"), desc: L("Biri kaydolunca sana gelen posta (örnek üyeyle).", "The email you get when someone signs up (sample member).") },
      { id: "contact", icon: "mdi-message-text-outline", tone: "#f472b6", title: L("İletişim formu mesajı", "Contact form message"), who: L("Sana", "To you"), desc: L("İletişim sayfasından yazılan mesaj (örnek ziyaretçiyle).", "A message from the contact page (sample visitor).") },
    ],
  },
]);

const reason = ref<GiftRejectReasonId>(GIFT_REJECT_REASONS[0]!.id);
const busy = ref<Id | "">("");
const done = ref<Partial<Record<Id, string>>>({});
const err = ref<Partial<Record<Id, string>>>({});

async function send(id: Id) {
  if (busy.value) return;
  busy.value = id;
  err.value = { ...err.value, [id]: "" };
  try {
    const token = await $auth?.currentUser?.getIdToken?.();
    const r = (await $fetch("/api/admin/mail-demo", { method: "POST", body: { id, ...(id === "gift_rejected" ? { reason: reason.value } : {}) }, headers: { Authorization: `Bearer ${token || ""}` }, retry: 0, timeout: 30_000 })) as { to: string };
    done.value = { ...done.value, [id]: r.to };
  } catch (e: any) {
    const code = String(e?.data?.statusMessage || e?.statusMessage || "");
    err.value = {
      ...err.value,
      [id]: e?.statusCode === 429 ? L("Biraz yavaşla, birkaç dakika sonra dene.", "Slow down, try again in a few minutes.") : code === "no_email" ? L("Hesabında e-posta yok.", "No email on your account.") : L("Gönderilemedi, tekrar dene.", "Couldn't send, try again."),
    };
  } finally {
    busy.value = "";
  }
}

/* ---- platform hatırlatması: otomatik gönderim ---- */
type Campaign = { status: "idle" | "running" | "paused" | "done"; error: string; pending: number; sent: number; failed: number; optedOut: number };
const link = ref<Campaign | null>(null);
const linkBusy = ref(false);
const linkErr = ref("");
const linkOn = computed(() => link.value?.status === "running");
async function callLink(action?: "start" | "stop") {
  if (linkBusy.value) return;
  linkBusy.value = true;
  linkErr.value = "";
  try {
    const headers = { Authorization: `Bearer ${(await $auth?.currentUser?.getIdToken?.()) || ""}` };
    link.value = action
      ? ((await $fetch("/api/admin/mail", { method: "POST", body: { kind: "link", action }, headers, retry: 0 })) as Campaign)
      : ((await $fetch("/api/admin/mail", { query: { kind: "link" }, headers })) as Campaign);
  } catch {
    linkErr.value = L("Sunucudan cevap alınamadı, tekrar dene.", "No answer from the server, try again.");
  } finally {
    linkBusy.value = false;
  }
}

watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (!roleCaps.owner.value) void router.replace("/dashboard");
    else void callLink();
  },
  { immediate: true }
);
</script>

<template>
  <div class="md">
    <PanelPageTitle :text="tx('panel.services.mailDemo')" />
    <p class="md__lead">
      {{ L("Projedeki her e-posta türünü gerçek kalıbıyla, örnek verilerle kendi adresine gönder. Başkasına gitmez; konunun başında [Deneme] yazar.", "Send every email type, with its real template and sample data, to your own address. Nobody else gets it; the subject starts with [Deneme].") }}
    </p>

    <section class="md__auto" :class="{ on: linkOn }" aria-labelledby="md-auto">
      <span class="md__ic"><v-icon icon="mdi-link-variant" size="22" /></span>
      <div class="md__auto-copy">
        <h2 id="md-auto">{{ L("Platform hatırlatması", "Platform reminder") }} <em v-if="link">{{ linkOn ? L("Açık", "On") : L("Kapalı", "Off") }}</em></h2>
        <p>{{ L("Kaydolalı bir haftayı geçmiş ve hiç platform bağlamamış üyelere kendiliğinden gider. Herkese yalnızca bir kez, 10.00 ile 21.00 arasında.", "Goes automatically to members who joined over a week ago and haven't linked anything. Once per member, between 10:00 and 21:00 Türkiye time.") }}</p>
        <p v-if="link" class="md__auto-n">
          <b>{{ link.pending }}</b> {{ L("üye sırada", "waiting") }} · <b>{{ link.sent }}</b> {{ L("üyeye gitti", "sent") }}<template v-if="link.failed"> · <b>{{ link.failed }}</b> {{ L("gitmedi", "failed") }}</template>
        </p>
        <p v-if="linkErr || link?.error" class="md__err" role="alert">{{ linkErr || link?.error }}</p>
      </div>
      <button v-if="link" type="button" class="md__send" :disabled="linkBusy" @click="callLink(linkOn ? 'stop' : 'start')">
        <v-icon :icon="linkOn ? 'mdi-pause' : 'mdi-play'" size="18" /> {{ linkOn ? L("Durdur", "Stop") : L(`Başlat (${link.pending} üye)`, `Start (${link.pending} members)`) }}
      </button>
      <button v-else-if="linkErr" type="button" class="md__send" @click="callLink()">{{ L("Tekrar dene", "Try again") }}</button>
    </section>

    <section v-for="g in GROUPS" :key="g.t" class="md__group">
      <h2>{{ g.t }}</h2>
      <div class="md__grid">
        <article v-for="c in g.items" :key="c.id" class="md__card" :style="{ '--tone': c.tone }">
          <div class="md__top">
            <span class="md__ic"><v-icon :icon="c.icon" size="22" /></span>
            <div>
              <h3>{{ c.title }}</h3>
              <small>{{ c.who }}</small>
            </div>
          </div>
          <p class="md__desc">{{ c.desc }}</p>
          <label v-if="c.id === 'gift_rejected'" class="md__reason">
            <span>{{ L("Gerekçe", "Reason") }}</span>
            <select v-model="reason">
              <option v-for="r in GIFT_REJECT_REASONS" :key="r.id" :value="r.id">{{ en ? r.label.en : r.label.tr }}</option>
            </select>
          </label>
          <div class="md__foot">
            <button type="button" class="md__send" :disabled="!!busy" @click="send(c.id)">
              <v-progress-circular v-if="busy === c.id" indeterminate size="16" width="2" />
              <v-icon v-else icon="mdi-send-outline" size="17" />
              {{ L("Bana gönder", "Send to me") }}
            </button>
            <span v-if="err[c.id]" class="md__err">{{ err[c.id] }}</span>
            <span v-else-if="done[c.id]" class="md__ok"><v-icon icon="mdi-check-circle" size="15" /> {{ L(`Gönderildi: ${done[c.id]}`, `Sent: ${done[c.id]}`) }}</span>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.md { width: 100%; max-width: 1144px; margin-inline: auto; display: grid; gap: 1.2rem; }
.md__lead { margin: -0.4rem 0 0; max-width: 46rem; font-size: 0.92rem; line-height: 1.55; opacity: 0.75; }
.md__auto { --tone: #fcd34d; display: flex; align-items: center; gap: 1rem; padding: 1.1rem; border-radius: 18px; border: 1px solid rgb(148 163 184 / 0.22); background: linear-gradient(120deg, rgb(245 158 11 / 0.12), transparent 60%); }
.md__auto.on { --tone: #4ade80; border-color: rgb(74 222 128 / 0.45); }
.md__auto-copy { flex: 1; min-width: 0; }
.md__auto h2 { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin: 0; font-size: 1.05rem; font-weight: 800; }
.md__auto h2 em { padding: 0.1rem 0.6rem; border-radius: 99px; background: rgb(148 163 184 / 0.2); font-size: 0.76rem; font-style: normal; }
.md__auto.on h2 em { background: #15803d; color: #fff; }
.md__auto p { margin: 0.25rem 0 0; font-size: 0.88rem; line-height: 1.5; }
.md__auto-n b { font-variant-numeric: tabular-nums; }
.md__auto .md__send { flex: none; }
:global(.panel-shell[data-theme="light"] .md__auto .md__ic) { color: #92400e; }
.md__group { display: grid; gap: 0.7rem; }
.md__group h2 { margin: 0.4rem 0 0; font-size: 0.82rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.6; }
.md__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr)); gap: 0.8rem; }
.md__card { display: grid; gap: 0.7rem; align-content: start; padding: 1rem; border-radius: 18px; border: 1px solid rgb(148 163 184 / 0.18); background: linear-gradient(160deg, color-mix(in srgb, var(--tone) 12%, transparent), transparent 60%); transition: border-color 0.2s; }
.md__card:hover { border-color: color-mix(in srgb, var(--tone) 55%, transparent); }
.md__top { display: flex; align-items: center; gap: 0.75rem; }
.md__top h3 { margin: 0; font-size: 1rem; font-weight: 800; }
.md__top small { font-size: 0.78rem; opacity: 0.65; }
.md__ic { flex: none; display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: 14px; color: var(--tone); background: color-mix(in srgb, var(--tone) 16%, transparent); }
.md__desc { margin: 0; font-size: 0.86rem; line-height: 1.5; opacity: 0.8; }
.md__reason { display: grid; gap: 0.3rem; font-size: 0.78rem; font-weight: 700; }
.md__reason select { padding: 0.5rem 0.6rem; border-radius: 10px; font: inherit; font-weight: 600; color: inherit; background: rgb(148 163 184 / 0.1); border: 1px solid rgb(148 163 184 / 0.25); }
.md__reason option { color: #0f172a; }
.md__foot { display: flex; align-items: center; gap: 0.7rem; flex-wrap: wrap; margin-top: auto; }
.md__send { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.55rem 1rem; border-radius: 999px; font-weight: 800; font-size: 0.86rem; color: #04140c; background: var(--tone); transition: transform 0.15s, opacity 0.15s; }
.md__send:hover:not(:disabled) { transform: translateY(-1px); }
.md__send:disabled { opacity: 0.55; }
.md__ok { display: inline-flex; align-items: center; gap: 0.25rem; font-size: 0.8rem; font-weight: 700; color: #4ade80; }
.md__err { font-size: 0.8rem; font-weight: 700; color: #f87171; }
:global(.panel-shell[data-theme="light"] .md__ok) { color: #15803d; }
:global(.panel-shell[data-theme="light"] .md__err) { color: #b91c1c; }
@media (max-width: 600px) {
  .md__auto { flex-wrap: wrap; }
  .md__auto-copy { flex-basis: 70%; }
  .md__send { width: 100%; justify-content: center; }
}
</style>
