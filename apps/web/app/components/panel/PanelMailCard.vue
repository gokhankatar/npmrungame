<script setup lang="ts">
const WARM = "color-mix(in oklab, #fdba74 var(--ck), #b45309)";
const RED = "color-mix(in oklab, #fca5a5 var(--ck), #b42318)";
/** Masaüstü uygulaması duyurusu: kendine deneme ya da bütün üyelere. Gönderimi sunucu yapar, sayfa kapansa da sürer. */
type Status = {
  status: "idle" | "running" | "paused" | "done";
  error: string;
  pending: number;
  sent: number;
  failed: number;
  optedOut: number;
  daily: number;
  released: boolean;
};
const { quizFetch } = useQuiz();
const s = ref<Status | null>(null);
const busy = ref<"" | "test" | "start" | "stop">("");
const note = ref<{ ok: boolean; text: string } | null>(null);
const ask = ref(false);

const ERRORS: Record<string, string> = {
  forbidden: "Bu düğmeler yalnızca site sahibinin hesabında çalışır.",
  unauthorized: "Oturumun kapanmış, yeniden giriş yap.",
  not_released: "Windows uygulaması henüz yayında değil.",
  no_email: "Hesabında e-posta adresi yok.",
  rate_limited: "Çok hızlı bastın, bir dakika sonra tekrar dene.",
  mail_failed: "Posta gönderilemedi. Biraz sonra tekrar dene.",
};
const fail = (e: any) => (note.value = { ok: false, text: ERRORS[String(e?.data?.statusMessage || "")] || "Bağlantı kurulamadı, tekrar dene." });

async function load() {
  try {
    s.value = await quizFetch<Status>("/api/admin/mail");
  } catch (e) {
    if (!s.value) fail(e);
  }
}
async function act(action: "test" | "start" | "stop") {
  ask.value = false;
  note.value = null;
  busy.value = action;
  try {
    const r = await quizFetch<any>("/api/admin/mail", { action });
    if (action === "test") note.value = { ok: true, text: `Deneme postası ${r.to} adresine gitti. Gelmediyse spam klasörüne bak.` };
    else s.value = r;
  } catch (e) {
    fail(e);
  } finally {
    busy.value = "";
  }
}

const people = computed(() => (s.value ? s.value.pending + s.value.failed : 0));
const running = computed(() => s.value?.status === "running");
const progress = computed(() => (s.value ? Math.round((s.value.sent / Math.max(1, s.value.sent + people.value)) * 100) : 0));
const line = computed(() => {
  const v = s.value;
  if (!v) return "";
  if (running.value) return `Gönderiliyor: ${v.sent} kişiye gitti, ${v.pending} kişi sırada. Sayfayı kapatabilirsin.`;
  if (v.error) return v.error;
  if (!v.released) return "Herkese gönderim, Windows uygulaması yayınlanınca açılır.";
  if (!people.value) return `Bitti: ${v.sent} üyeye gitti.`;
  return v.sent ? `${v.sent} kişiye gitti, ${people.value} kişi kaldı.` : `${people.value} üyeye gidecek.`;
});

let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  void load();
  timer = setInterval(() => running.value && !document.hidden && load(), 10_000);
});
onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
  <section class="amail" aria-labelledby="amail-title">
    <span class="amail__icon" aria-hidden="true"><v-icon icon="mdi-email" size="24" /></span>
    <div class="amail__text">
      <h2 id="amail-title">Windows uygulaması duyurusu</h2>
      <p aria-live="polite">{{ line || (note ? "" : "Yükleniyor…") }}</p>
      <i v-if="s && (running || s.sent > 0)" class="amail__bar" role="progressbar" aria-label="Gönderim" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="progress"><u :style="{ width: `${progress}%` }" /></i>
      <p v-if="note" class="amail__note" :class="{ 'amail__note--bad': !note.ok }" role="status">{{ note.text }}</p>
    </div>
    <div class="amail__btns">
      <v-btn variant="tonal" color="var(--panel-accent)" :loading="busy === 'test'" :disabled="!!busy" @click="act('test')">Kendime deneme gönder</v-btn>
      <v-btn v-if="running" variant="tonal" :color="RED" :loading="busy === 'stop'" :disabled="!!busy" @click="act('stop')">Durdur</v-btn>
      <v-btn v-else variant="tonal" :color="WARM" :loading="busy === 'start'" :disabled="!!busy || !s?.released || !people" @click="ask = true">
        {{ s?.sent && people ? "Kalanlara gönder" : "Tüm üyelere gönder" }}
      </v-btn>
    </div>

    <v-dialog v-model="ask" max-width="440">
      <div class="amail__ask">
        <h3>{{ people }} üyeye posta gitsin mi?</h3>
        <p>Giden posta geri alınamaz. Önce kendine deneme gönderip baktığından emin ol.<template v-if="people > (s?.daily || 0)"> Günde {{ s?.daily }} kişiye gider, kalanı ertesi gün kendiliğinden sürer.</template></p>
        <div>
          <v-btn variant="text" @click="ask = false">Vazgeç</v-btn>
          <v-btn variant="tonal" :color="WARM" @click="act('start')">{{ people }} üyeye gönder</v-btn>
        </div>
      </div>
    </v-dialog>
  </section>
</template>

<style scoped>
.amail { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; padding: 1rem 1.15rem; border: 1px solid var(--panel-card-border); border-radius: 16px; background: var(--panel-card); color: var(--panel-text); box-shadow: var(--panel-card-shadow); }
.amail__icon { display: grid; flex: none; place-items: center; width: 2.9rem; height: 2.9rem; border-radius: 0.85rem; background: var(--panel-icon-bg); color: var(--panel-accent); }
.amail__text { flex: 1 1 16rem; min-width: 0; }
.amail h2 { margin: 0 0 0.15rem; font-size: 1.02rem; font-weight: 800; }
.amail p { margin: 0; color: var(--panel-muted); font-size: 0.88rem; line-height: 1.5; overflow-wrap: anywhere; }
.amail__bar { display: block; overflow: hidden; height: 6px; margin: 0.5rem 0 0; border-radius: 9px; background: rgb(148 163 184 / 0.22); }
.amail__bar u { display: block; height: 100%; border-radius: inherit; background: var(--panel-accent); transition: width 0.4s ease; }
.amail .amail__note { margin-top: 0.35rem; color: var(--panel-accent); font-weight: 600; }
.amail .amail__note--bad { color: color-mix(in oklab, #fca5a5 var(--ck), #b42318); }
.amail__btns { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.amail__btns .v-btn, .amail__ask .v-btn { min-height: 2.75rem; border-radius: 0.8rem; font-weight: 700; letter-spacing: 0; text-transform: none; }
.amail__ask { padding: 1.4rem; border: 1px solid rgb(148 163 184 / 0.25); border-radius: 18px; background: var(--panel-card); color: var(--panel-text); }
.amail__ask h3 { margin: 0 0 0.5rem; font-size: 1.15rem; font-weight: 800; }
.amail__ask p { margin: 0 0 1.2rem; color: var(--panel-muted); font-size: 0.92rem; line-height: 1.55; }
.amail__ask > div { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.5rem; }
@media (max-width: 600px) { .amail__btns, .amail__btns .v-btn { width: 100%; } }
</style>
