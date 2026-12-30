<script setup lang="ts">
/** Dış servis hataları penceresi (yalnızca site sahibi): hangi istek, neden, kaç kez, düzeldi mi; raporu kopyalanır */
import { apiErrorAdvice, type ApiErrorGroup } from "~/utils/admin/apiErrors";
import { formatNotifTime } from "~/utils/social/notifTime";

type Svc = { svc: string; name: string; icon: string; color: string; /** Son 7 günün sayacı */ week: number };
/** svc "" = hepsi, null = kapalı */
const props = defineProps<{ svc: string | null; services: Svc[] }>();
const emit = defineEmits<{ close: [] }>();

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
const { authGet } = useQuiz();
const errors = ref<ApiErrorGroup[] | null>(null);
const failed = ref(false);
const copied = ref(false);
const now = ref(Date.now());

async function load() {
  failed.value = false;
  copied.value = false;
  try {
    errors.value = (await authGet<{ errors: ApiErrorGroup[] }>("/api/admin/api-errors")).errors;
    now.value = Date.now();
  } catch {
    failed.value = true;
  }
}
watch(() => props.svc, (v) => v !== null && void load(), { immediate: true });

const picked = computed(() => props.services.filter((s) => !props.svc || s.svc === props.svc));
const list = computed(() => (errors.value ?? []).filter((e) => !props.svc || e.svc === props.svc));
const counted = computed(() => picked.value.reduce((n, s) => n + s.week, 0));
/** Ayrıntı kaydı sonradan eklendi: önceki hataların yalnızca sayısı var */
const unknown = computed(() => Math.max(0, counted.value - list.value.reduce((n, e) => n + e.week, 0)));
const svcOf = (id: string) => props.services.find((s) => s.svc === id);
const ago = (ms: number) => formatNotifTime(ms, en.value ? "en" : "tr", now.value);
const say = (p: [string, string]) => L(p[0], p[1]);
const codeOf = (e: ApiErrorGroup) => (e.code === "net" ? e.reason : [e.code, e.reason].filter(Boolean).join(" "));

async function copy() {
  const lines = list.value.map((e) => {
    const a = apiErrorAdvice(e);
    return `- ${svcOf(e.svc)?.name ?? e.svc}: ${e.call}\n  ${codeOf(e)}: ${say(a.title)}\n  ${L("bugün", "today")} ${e.today}, ${L("7 gün", "7 days")} ${e.week}, ${L("son", "last")} ${new Date(e.lastMs).toISOString()}${e.fixedMs ? `, ${L("sonra düzeldi", "recovered")}` : ""}`;
  });
  try {
    await navigator.clipboard.writeText([`npmrungame: ${L("dış servis hataları", "external service errors")} (${new Date(now.value).toISOString()})`, ...lines].join("\n"));
    copied.value = true;
  } catch {
    copied.value = false;
  }
}
</script>

<template>
  <v-dialog :model-value="svc !== null" max-width="720" scrollable @update:model-value="(v: boolean) => !v && emit('close')">
    <section class="aer" aria-labelledby="aer-title">
      <header>
        <h2 id="aer-title"><v-icon :icon="svc ? svcOf(svc)?.icon : 'mdi-alert-circle-outline'" :color="svc ? svcOf(svc)?.color : '#fb7185'" size="22" />{{ svc ? L(`${svcOf(svc)?.name} hataları`, `${svcOf(svc)?.name} errors`) : L("Dış servis hataları", "External service errors") }}</h2>
        <button type="button" class="aer__x" :aria-label="L('Kapat', 'Close')" @click="emit('close')"><v-icon icon="mdi-close" size="20" /></button>
      </header>
      <div class="aer__body">
        <p v-if="failed" class="aer__muted">{{ L("Hatalar şu an alınamadı.", "Couldn't load the errors.") }} <button type="button" class="aer__retry" @click="load">{{ L("Tekrar dene", "Try again") }}</button></p>
        <p v-else-if="!errors" class="aer__muted">{{ L("Yükleniyor…", "Loading…") }}</p>
        <template v-else>
          <ul v-if="list.length">
            <li v-for="e in list" :key="`${e.svc}|${e.call}|${e.code}|${e.reason}`">
              <div class="aer__top">
                <b>{{ say(apiErrorAdvice(e).title) }}</b>
                <span class="aer__state" :data-ok="!!e.fixedMs">{{ e.fixedMs ? L("Düzeldi", "Recovered") : L("Henüz düzelmedi", "Not recovered yet") }}</span>
              </div>
              <code><template v-if="!svc">{{ svcOf(e.svc)?.name }} · </template>{{ e.call }}</code>
              <p>{{ say(apiErrorAdvice(e).todo) }}</p>
              <small><v-icon icon="mdi-clock-outline" size="14" />{{ ago(e.lastMs) }}<span>{{ L(`bugün ${e.today}, 7 günde ${e.week} kez`, `${e.today} today, ${e.week} in 7 days`) }}</span><span>{{ codeOf(e) }}</span></small>
            </li>
          </ul>
          <p v-if="unknown" class="aer__muted">{{ L(`Son 7 günde ${unknown} hatanın yalnızca sayısı var; ayrıntı kaydı yeni başladı.`, `${unknown} errors in the last 7 days only have a count; detailed logging just started.`) }}</p>
          <p v-else-if="!list.length" class="aer__muted">{{ L("Son 7 günde hata yok.", "No errors in the last 7 days.") }}</p>
        </template>
      </div>
      <footer v-if="list.length">
        <button type="button" class="aer__copy" @click="copy"><v-icon :icon="copied ? 'mdi-check' : 'mdi-content-copy'" size="18" />{{ copied ? L("Kopyalandı", "Copied") : L("Raporu kopyala", "Copy report") }}</button>
      </footer>
    </section>
  </v-dialog>
</template>

<style scoped>
.aer { font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif; display: flex; flex-direction: column; max-height: 84vh; overflow: hidden; border: 1px solid rgb(148 163 184 / 0.25); border-radius: 1.2rem; background: color-mix(in srgb, #0d1422 var(--dk), #fff); color: color-mix(in srgb, #e8eef7 var(--dk), #0f172a); }
.aer header { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; padding: 0.9rem 0.9rem 0.9rem 1.2rem; border-bottom: 1px solid rgb(148 163 184 / 0.2); }
.aer h2 { display: flex; align-items: center; gap: 0.6rem; margin: 0; font-size: 1.1rem; font-weight: 850; }
.aer__x { display: grid; place-items: center; width: 2.75rem; height: 2.75rem; border-radius: 50%; }
.aer__x:hover { background: rgb(148 163 184 / 0.15); }
.aer__body { overflow-y: auto; padding: 0.4rem 1.2rem 1rem; }
.aer ul { display: grid; margin: 0; padding: 0; list-style: none; }
.aer li { display: grid; gap: 0.4rem; padding: 0.95rem 0; }
.aer li + li { border-top: 1px solid rgb(148 163 184 / 0.2); }
.aer p { margin: 0; font-size: 0.9rem; line-height: 1.5; }
.aer__top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.3rem 0.8rem; }
.aer__state { padding: 0.12rem 0.6rem; border-radius: 99px; background: rgb(244 63 94 / 0.16); color: color-mix(in srgb, #fda4af var(--dk), #be123c); font-size: 0.75rem; font-weight: 750; }
.aer__state[data-ok="true"] { background: rgb(52 211 153 / 0.16); color: color-mix(in srgb, #6ee7b7 var(--dk), #047857); }
.aer code { padding: 0; background: none; color: inherit; font-size: 0.8rem; opacity: 0.8; overflow-wrap: anywhere; }
.aer small { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.35rem; font-size: 0.8rem; opacity: 0.75; overflow-wrap: anywhere; }
.aer small span { margin-left: 0.6rem; }
.aer .aer__muted { padding: 0.8rem 0; opacity: 0.75; }
.aer__retry { font-weight: 700; text-decoration: underline; }
.aer footer { padding: 0.8rem 1.2rem; border-top: 1px solid rgb(148 163 184 / 0.2); }
.aer__copy { display: inline-flex; align-items: center; gap: 0.5rem; min-height: 2.75rem; padding: 0 1.2rem; border-radius: 99px; background: #34d399; color: #04150e; font-size: 0.9rem; font-weight: 800; }
</style>
