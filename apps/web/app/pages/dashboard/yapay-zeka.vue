<script setup lang="ts">
/** Gemini kullanımı (yalnızca site sahibi): kendi saydığımız çağrı, jeton ve hatalar. Google kalan kotayı API'den vermiyor. */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import type { AiLastError, AiUsageDay } from "../../../../../packages/shared/src/aiUsage";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type Res = { configured: boolean; apiReachable: boolean; models: string[]; days: AiUsageDay[]; last: AiLastError | null };

const { tx, locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const { $auth } = useNuxtApp() as any;
useSeoMeta({ title: () => `${tx("panel.services.ai")} | npmrungame`, robots: "noindex, nofollow" });

const r = ref<Res | null>(null);
const failed = ref(false);
const busy = ref(false);
const now = ref(Date.now());

async function load() {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    const token = await $auth?.currentUser?.getIdToken?.();
    r.value = (await $fetch("/api/admin/ai-usage", { headers: { Authorization: `Bearer ${token || ""}` }, retry: 0, timeout: 15_000 })) as Res;
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
let timer: ReturnType<typeof setInterval> | undefined;
watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (!roleCaps.owner.value) return void router.replace("/dashboard");
    void load();
    timer ??= setInterval(() => {
      now.value = Date.now();
      void load();
    }, 60_000);
  },
  { immediate: true }
);
onBeforeUnmount(() => timer && clearInterval(timer));

const num = (n: number) => n.toLocaleString(en.value ? "en" : "tr");
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toLocaleString(en.value ? "en" : "tr", { maximumFractionDigits: 1 })} M` : n >= 1e4 ? `${Math.round(n / 1e3)} B`.replace("B", en.value ? "K" : "B") : num(n));
const today = computed(() => r.value?.days[0] ?? null);
const month = computed(() => {
  const d = r.value?.days || [];
  return { calls: d.reduce((a, x) => a + x.calls, 0), tok: d.reduce((a, x) => a + x.inTok + x.outTok + x.thinkTok, 0), err: d.reduce((a, x) => a + x.calls - x.ok, 0) };
});
const quota = computed(() => today.value?.errors["429"] || 0);
const errToday = computed(() => (today.value ? today.value.calls - today.value.ok : 0));
const okPct = computed(() => (today.value?.calls ? Math.round((today.value.ok / today.value.calls) * 100) : 100));

/** Günlük sınır Pasifik saatiyle gece yarısı sıfırlanır */
const resetIn = computed(() => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now.value));
  const h = Number(p.find((x) => x.type === "hour")?.value || 0), m = Number(p.find((x) => x.type === "minute")?.value || 0);
  const left = 24 * 60 - (h * 60 + m);
  const hh = Math.floor(left / 60), mm = left % 60;
  return hh ? L(`${hh} sa ${mm} dk`, `${hh}h ${mm}m`) : L(`${mm} dk`, `${mm}m`);
});

/** Son 30 gün: eskiden yeniye */
const bars = computed(() => [...(r.value?.days || [])].reverse());
const barMax = computed(() => Math.max(1, ...bars.value.map((d) => d.calls)));
const hourMax = computed(() => Math.max(1, ...(today.value?.hours || [])));
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(en.value ? "en" : "tr", { day: "numeric", month: "short" });

const KIND: Record<string, [string, string]> = {
  guide: ["Rehber yazımı", "Guide writing"],
  video: ["Video izleme", "Video analysis"],
  quiz: ["Quiz soruları", "Quiz questions"],
  scene: ["Sahne arama", "Scene search"],
  translate: ["Çeviri", "Translation"],
  finale: ["Final başarımı", "Finale achievement"],
  other: ["Diğer", "Other"],
};
const kindName = (k: string) => L(...(KIND[k] || [k, k]));
const kinds = computed(() => {
  const all: Record<string, number> = {};
  for (const d of r.value?.days || []) for (const [k, v] of Object.entries(d.kinds)) all[k] = (all[k] || 0) + v;
  const t = Object.values(all).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(all).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, p: Math.round((v / t) * 100) }));
});
const models = computed(() => {
  const all: Record<string, { calls: number; ok: number; tokens: number }> = {};
  for (const d of r.value?.days || []) for (const [m, v] of Object.entries(d.models)) {
    const x = (all[m] ||= { calls: 0, ok: 0, tokens: 0 });
    x.calls += v.calls; x.ok += v.ok; x.tokens += v.tokens;
  }
  return Object.entries(all).sort((a, b) => b[1].calls - a[1].calls);
});
const errName = (c: string) =>
  ({ "429": L("Kota doldu (429)", "Quota hit (429)"), "503": L("Yoğunluk (503)", "Overloaded (503)"), "500": L("Sunucu hatası (500)", "Server error (500)"), timeout: L("Zaman aşımı", "Timeout"), bad_json: L("Bozuk yanıt", "Bad response"), network: L("Bağlantı", "Network"), "400": L("Geçersiz istek (400)", "Bad request (400)"), "403": L("Anahtar reddedildi (403)", "Key rejected (403)") })[c] || c;
const errs = computed(() => Object.entries(today.value?.errors || {}).sort((a, b) => b[1] - a[1]));
const lastAgo = computed(() => {
  const t = r.value?.last?.atMs;
  if (!t) return "";
  const m = Math.max(0, Math.round((now.value - t) / 60_000));
  return m < 60 ? L(`${m} dk önce`, `${m} min ago`) : m < 1440 ? L(`${Math.round(m / 60)} sa önce`, `${Math.round(m / 60)}h ago`) : L(`${Math.round(m / 1440)} gün önce`, `${Math.round(m / 1440)}d ago`);
});
</script>

<template>
  <div class="adm-page ai">
    <header class="adm-page__head ai__head">
      <div>
        <PanelPageTitle :text="tx('panel.services.ai')" />
        <p class="adm-page__lead">{{ tx("panel.services.aiDesc") }}</p>
      </div>
      <div class="ai__acts">
        <a class="ai__link" href="https://aistudio.google.com/usage" target="_blank" rel="noopener noreferrer"><v-icon icon="mdi-open-in-new" size="15" />{{ L("Google'daki kota", "Quota on Google") }}</a>
        <button type="button" class="ai__ref" :disabled="busy" :aria-label="L('Yenile', 'Refresh')" @click="load()"><v-icon icon="mdi-refresh" size="16" :class="{ ai__spin: busy }" /></button>
      </div>
    </header>

    <div v-if="!r && !failed" class="ai__skel"><div v-for="n in 4" :key="n" /></div>
    <p v-else-if="failed && !r" class="ai__empty">{{ L("Kullanım alınamadı.", "Could not load usage.") }} <button type="button" @click="load()">{{ L("Tekrar dene", "Retry") }}</button></p>

    <template v-else-if="r && today">
      <p v-if="!r.configured" class="ai__warn"><v-icon icon="mdi-alert-circle-outline" size="18" />{{ L("GEMINI_API_KEY tanımlı değil; model çağrısı yapılmıyor.", "GEMINI_API_KEY is not set; no model calls are made.") }}</p>
      <p v-else-if="!r.apiReachable" class="ai__warn"><v-icon icon="mdi-alert-circle-outline" size="18" />{{ L("Api'ye ulaşılamadı: rehber, video ve quiz sayıları eksik görünüyor.", "API unreachable: guide, video and quiz counts are missing.") }}</p>

      <section class="ai__stats">
        <article class="ai__card" :data-tone="okPct < 70 ? 'bad' : okPct < 90 ? 'warn' : 'ok'">
          <header><v-icon icon="mdi-counter" size="18" />{{ L("Bugünkü çağrı", "Calls today") }}</header>
          <strong>{{ num(today.calls) }}</strong>
          <div class="ai__bar"><i :style="{ width: `${okPct}%` }" /></div>
          <small>{{ num(today.ok) }} {{ L("başarılı", "ok") }} · {{ num(errToday) }} {{ L("hata", "failed") }}</small>
        </article>
        <article class="ai__card" data-tone="info">
          <header><v-icon icon="mdi-brain" size="18" />{{ L("Bugünkü jeton", "Tokens today") }}</header>
          <strong>{{ short(today.inTok + today.outTok + today.thinkTok) }}</strong>
          <small>{{ L("Giren", "In") }} {{ short(today.inTok) }} · {{ L("Çıkan", "Out") }} {{ short(today.outTok) }} · {{ L("Düşünme", "Thinking") }} {{ short(today.thinkTok) }}</small>
        </article>
        <article class="ai__card" :data-tone="quota ? 'bad' : 'ok'">
          <header><v-icon icon="mdi-timer-sand" size="18" />{{ L("Günlük kota", "Daily quota") }}</header>
          <strong>{{ quota ? L("Doldu", "Hit") : L("Yeterli", "OK") }}</strong>
          <small>{{ quota ? L(`Bugün ${quota} kez 429 döndü`, `429 returned ${quota} times today`) : L("Bugün kota hatası yok", "No quota errors today") }}</small>
          <small>{{ L("Sıfırlanmaya", "Resets in") }} {{ resetIn }}</small>
        </article>
        <article class="ai__card" data-tone="info">
          <header><v-icon icon="mdi-chart-line" size="18" />{{ L("Son 30 gün", "Last 30 days") }}</header>
          <strong>{{ num(month.calls) }}</strong>
          <small>{{ short(month.tok) }} {{ L("jeton", "tokens") }} · {{ num(month.err) }} {{ L("hata", "failed") }}</small>
        </article>
      </section>

      <div class="ai__grid">
        <section class="ai__panel">
          <header><h2><v-icon icon="mdi-chart-line" size="18" />{{ L("Günlük çağrı", "Daily calls") }}</h2><span class="ai__legend"><i class="o" />{{ L("Başarılı", "OK") }} <i class="e" />{{ L("Hata", "Failed") }}</span></header>
          <div class="ai__days">
            <div v-for="d in bars" :key="d.day" class="ai__col" :title="`${dayLabel(d.day)}: ${d.calls} (${d.calls - d.ok} ${L('hata', 'failed')})`">
              <i class="e" :style="{ height: `${((d.calls - d.ok) / barMax) * 100}%` }" />
              <i class="o" :style="{ height: `${(d.ok / barMax) * 100}%` }" />
            </div>
          </div>
          <div class="ai__axis"><span>{{ bars[0] ? dayLabel(bars[0].day) : "" }}</span><span>{{ L("Bugün", "Today") }}</span></div>
        </section>

        <section class="ai__panel">
          <header><h2><v-icon icon="mdi-clock-check-outline" size="18" />{{ L("Bugün saat saat", "Today by hour") }}</h2><span class="ai__muted">{{ L("Pasifik saati", "Pacific time") }}</span></header>
          <div class="ai__hours">
            <i v-for="(h, i) in today.hours" :key="i" :style="{ height: `${(h / hourMax) * 100}%` }" :title="`${i}:00 · ${h}`" />
          </div>
          <div class="ai__axis"><span>00</span><span>12</span><span>23</span></div>
        </section>
      </div>

      <div class="ai__grid">
        <section class="ai__panel">
          <header><h2><v-icon icon="mdi-shape-outline" size="18" />{{ L("Ne için kullanıldı (30 gün)", "Used for (30 days)") }}</h2></header>
          <ul v-if="kinds.length" class="ai__rows">
            <li v-for="x in kinds" :key="x.k"><span>{{ kindName(x.k) }}</span><div class="ai__bar"><i :style="{ width: `${x.p}%` }" /></div><b>{{ num(x.v) }}</b></li>
          </ul>
          <p v-else class="ai__muted">{{ L("Henüz çağrı yok.", "No calls yet.") }}</p>
          <p class="ai__sub">{{ L("Modeller", "Models") }}</p>
          <ul v-if="models.length" class="ai__models">
            <li v-for="[m, v] in models" :key="m"><v-icon icon="mdi-chip" size="15" /><code>{{ m }}</code><span>{{ num(v.calls) }} {{ L("çağrı", "calls") }} · %{{ v.calls ? Math.round((v.ok / v.calls) * 100) : 0 }} · {{ short(v.tokens) }}</span></li>
          </ul>
          <p v-else class="ai__muted">{{ r.models.join(", ") }}</p>
        </section>

        <section class="ai__panel">
          <header><h2><v-icon icon="mdi-alert-circle-outline" size="18" />{{ L("Bugünkü hatalar", "Errors today") }}</h2></header>
          <ul v-if="errs.length" class="ai__rows ai__rows--err">
            <li v-for="[c, n] in errs" :key="c"><span>{{ errName(c) }}</span><b>{{ num(n) }}</b></li>
          </ul>
          <p v-else class="ai__muted">{{ L("Bugün hata yok.", "No errors today.") }}</p>
          <p v-if="r.last" class="ai__last">{{ L("Son hata", "Last error") }}: <b>{{ errName(r.last.code) }}</b> · {{ kindName(r.last.kind) }} · {{ lastAgo }}</p>
          <p class="ai__muted">{{ L("Google kalan kotayı API'den vermiyor; bu sayılar bizim yaptığımız çağrılar. Ücretsiz katmanda dakikalık ve günlük sınır modele göre değişir, 429 gelirse o günlük sınır dolmuştur. Kesin sınırlar 'Google'daki kota' bağlantısında.", "Google doesn't expose remaining quota via the API; these are our own calls. Free-tier per-minute and daily limits vary by model; a 429 means the limit was hit. Exact limits are behind the 'Quota on Google' link.") }}</p>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.ai { display: grid; gap: 1.1rem; }
.ai__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.ai__acts { display: inline-flex; align-items: center; gap: 0.5rem; }
.ai__link { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.4rem 0.8rem; border-radius: 999px; font-size: 0.8rem; font-weight: 750; color: #66c0f4; text-decoration: none; background: rgb(102 192 244 / 0.08); border: 1px solid rgb(102 192 244 / 0.3); }
.ai__ref { display: grid; place-items: center; width: 2.1rem; height: 2.1rem; border: 1px solid rgb(255 255 255 / 0.12); border-radius: 50%; color: inherit; background: rgb(255 255 255 / 0.05); cursor: pointer; }
.ai__spin { animation: ai-spin 0.9s linear infinite; }
@keyframes ai-spin { to { transform: rotate(360deg); } }
.ai__warn { display: flex; align-items: center; gap: 0.5rem; margin: 0; padding: 0.7rem 0.9rem; border-radius: 0.9rem; font-size: 0.85rem; color: #fbbf24; background: rgb(251 191 36 / 0.08); border: 1px solid rgb(251 191 36 / 0.3); }

.ai__stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 0.85rem; }
.ai__card, .ai__panel { position: relative; display: grid; align-content: start; gap: 0.45rem; padding: 1rem 1.1rem; border-radius: 1.1rem; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.08); }
.ai__card { --c: #69f0ae; overflow: hidden; }
.ai__card[data-tone="warn"] { --c: #fbbf24; }
.ai__card[data-tone="bad"] { --c: #f87171; }
.ai__card[data-tone="info"] { --c: #a78bfa; }
.ai__card::before { content: ""; position: absolute; inset: 0 0 auto; height: 2px; background: var(--c); opacity: 0.8; }
.ai__card header, .ai__panel h2 { display: flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 0.78rem; font-weight: 850; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.7; }
.ai__card header .v-icon { color: var(--c); }
.ai__card strong { font-size: 1.6rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.ai__card small { font-size: 0.78rem; opacity: 0.65; }
.ai__bar { height: 6px; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.ai__bar i { display: block; height: 100%; border-radius: inherit; background: var(--c, #69f0ae); transition: width 0.8s ease; }

.ai__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.85rem; }
.ai__panel header { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; flex-wrap: wrap; }
.ai__panel h2 { opacity: 0.85; }
.ai__days, .ai__hours { display: flex; align-items: flex-end; gap: 3px; height: 9rem; padding-top: 0.4rem; }
.ai__col { display: flex; flex: 1; flex-direction: column-reverse; height: 100%; min-width: 0; border-radius: 3px; background: rgb(255 255 255 / 0.03); overflow: hidden; }
.ai__col i { display: block; width: 100%; }
.ai__col i.o, .ai__legend i.o { background: #69f0ae; }
.ai__col i.e, .ai__legend i.e { background: #f87171; }
.ai__hours i { flex: 1; min-width: 0; min-height: 2px; border-radius: 3px 3px 0 0; background: linear-gradient(#a78bfa, rgb(167 139 250 / 0.35)); }
.ai__axis { display: flex; justify-content: space-between; font-size: 0.7rem; opacity: 0.55; }
.ai__legend { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.76rem; opacity: 0.75; }
.ai__legend i { width: 0.7rem; height: 0.2rem; border-radius: 2px; }
.ai__legend i.e { margin-left: 0.4rem; }
.ai__rows { display: grid; gap: 0.45rem; margin: 0; padding: 0; list-style: none; }
.ai__rows li { display: grid; grid-template-columns: minmax(6.5rem, 9rem) minmax(0, 1fr) auto; align-items: center; gap: 0.6rem; font-size: 0.84rem; }
.ai__rows b { font-variant-numeric: tabular-nums; }
.ai__rows--err li { grid-template-columns: minmax(0, 1fr) auto; padding: 0.4rem 0.65rem; border-radius: 0.6rem; background: rgb(248 113 113 / 0.07); }
.ai__models { display: grid; gap: 0.35rem; margin: 0; padding: 0; list-style: none; }
.ai__models li { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; padding: 0.4rem 0.65rem; border-radius: 0.6rem; font-size: 0.8rem; background: rgb(255 255 255 / 0.03); }
.ai__models code { font-family: ui-monospace, monospace; font-weight: 700; }
.ai__models span { margin-left: auto; opacity: 0.65; }
.ai__sub { margin: 0.4rem 0 0; font-size: 0.74rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.6; }
.ai__last { margin: 0; font-size: 0.82rem; }
.ai__muted { margin: 0; font-size: 0.78rem; line-height: 1.5; opacity: 0.6; }
.ai__skel { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 0.85rem; }
.ai__skel div { height: 8rem; border-radius: 1.1rem; background: linear-gradient(90deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0.09), rgb(255 255 255 / 0.04)); background-size: 200% 100%; animation: ai-sk 1.4s linear infinite; }
@keyframes ai-sk { to { background-position: -200% 0; } }
.ai__empty { display: flex; align-items: center; gap: 0.5rem; margin: 0; opacity: 0.8; }
.ai__empty button { border: 0; background: none; color: #69f0ae; font-weight: 800; cursor: pointer; text-decoration: underline; }
@media (max-width: 900px) {
  .ai__grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 480px) {
  .ai__rows li { grid-template-columns: minmax(0, 1fr) auto; }
  .ai__rows li .ai__bar { grid-column: 1 / -1; grid-row: 2; }
  .ai__days { gap: 2px; }
}
:global(.panel-shell[data-theme="light"] .ai__card), :global(.panel-shell[data-theme="light"] .ai__panel), :global(.panel-shell[data-theme="light"] .ai__models li) { background: rgb(15 23 42 / 0.035); border-color: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .ai__bar), :global(.panel-shell[data-theme="light"] .ai__col) { background: rgb(15 23 42 / 0.07); }
:global(.panel-shell[data-theme="light"] .ai__ref) { border-color: rgb(15 23 42 / 0.15); background: rgb(15 23 42 / 0.04); }
@media (prefers-reduced-motion: reduce) { .ai__spin, .ai__skel div { animation: none; } }
</style>
