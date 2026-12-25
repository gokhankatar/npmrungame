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
// Geri sayım saniye saniye akar (veri yine dakikada bir yenilenir)
const clock = ref(Date.now());
const tick = setInterval(() => (clock.value = Date.now()), 1000);
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  clearInterval(tick);
});

const num = (n: number) => n.toLocaleString(en.value ? "en" : "tr");
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toLocaleString(en.value ? "en" : "tr", { maximumFractionDigits: 1 })} M` : n >= 1e4 ? `${Math.round(n / 1e3)} B`.replace("B", en.value ? "K" : "B") : num(n));
const today = computed(() => r.value?.days[0] ?? null);
const month = computed(() => {
  const d = r.value?.days || [];
  return { calls: d.reduce((a, x) => a + x.calls, 0), tok: d.reduce((a, x) => a + x.inTok + x.outTok + x.thinkTok, 0), err: d.reduce((a, x) => a + x.calls - x.ok, 0) };
});
const quota = computed(() => today.value?.errors["429"] || 0);
const errToday = computed(() => (today.value ? today.value.calls - today.value.ok : 0));
/** Bugünkü jetonun dağılımı (giren / çıkan / düşünme), yüzde */
const tokSplit = computed(() => {
  const d = today.value;
  const t = d ? d.inTok + d.outTok + d.thinkTok : 0;
  if (!d || !t) return [];
  return [
    { k: "in", v: d.inTok, p: (d.inTok / t) * 100, c: "#a78bfa", n: L("Giren", "In") },
    { k: "out", v: d.outTok, p: (d.outTok / t) * 100, c: "#69f0ae", n: L("Çıkan", "Out") },
    { k: "think", v: d.thinkTok, p: (d.thinkTok / t) * 100, c: "#fbbf24", n: L("Düşünme", "Thinking") },
  ].filter((x) => x.v > 0);
});
const okPct = computed(() => (today.value?.calls ? Math.round((today.value.ok / today.value.calls) * 100) : 100));

/** Günlük sınır Pasifik saatiyle gece yarısı sıfırlanır: kalan süre, günün geçen kısmı ve Türkiye saatiyle sıfırlanma anı */
const reset = computed(() => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(clock.value));
  const part = (t: string) => Number(p.find((x) => x.type === t)?.value || 0);
  const passed = part("hour") * 3600 + part("minute") * 60 + part("second");
  const left = Math.max(0, 86_400 - passed);
  const pad = (n: number) => String(n).padStart(2, "0");
  const at = new Date(clock.value + left * 1000).toLocaleTimeString(en.value ? "en-GB" : "tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
  return {
    text: `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`,
    pct: Math.round((passed / 86_400) * 1000) / 10,
    at,
  };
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
/** Hata türü: ikon, renk (r g b) ve ne anlama geldiği */
const ERR_META: Record<string, { icon: string; c: string; tip: [string, string] }> = {
  "429": { icon: "mdi-lock-clock", c: "248 113 113", tip: ["Günlük ya da dakikalık sınır doldu, sıfırlanınca düzelir", "Daily or per-minute limit hit; clears on reset"] },
  "503": { icon: "mdi-server-network-off", c: "251 146 60", tip: ["Google tarafı yoğun, tekrar deneme genelde tutar", "Google is overloaded; retries usually work"] },
  "500": { icon: "mdi-server-off", c: "251 146 60", tip: ["Google tarafında geçici hata", "Temporary error on Google's side"] },
  timeout: { icon: "mdi-timer-off-outline", c: "250 204 21", tip: ["Yanıt süre sınırında gelmedi", "No answer within the time limit"] },
  bad_json: { icon: "mdi-code-json", c: "167 139 250", tip: ["Model beklenen biçimde yanıt vermedi", "The model replied in an unexpected format"] },
  network: { icon: "mdi-lan-disconnect", c: "148 163 184", tip: ["Sunucudan Google'a bağlantı kurulamadı", "Couldn't reach Google from the server"] },
  "400": { icon: "mdi-alert-octagon-outline", c: "244 114 182", tip: ["İstek hatalı: istem ya da ayar sorunu", "Bad request: prompt or settings issue"] },
  "403": { icon: "mdi-key-remove", c: "239 68 68", tip: ["API anahtarı reddedildi, anahtarı kontrol et", "API key rejected; check the key"] },
};
const errMeta = (c: string) => ERR_META[c] || { icon: "mdi-alert-circle-outline", c: "148 163 184", tip: ["", ""] as [string, string] };
const errTotal = computed(() => errs.value.reduce((a, [, n]) => a + n, 0));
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
          <div v-if="tokSplit.length" class="ai__split" role="img" :aria-label="tokSplit.map((x) => `${x.n} %${Math.round(x.p)}`).join(', ')">
            <i v-for="x in tokSplit" :key="x.k" :style="{ width: `${Math.max(1.5, x.p)}%`, background: x.c }" :title="`${x.n}: ${short(x.v)}`" />
          </div>
          <ul v-if="tokSplit.length" class="ai__legend">
            <li v-for="x in tokSplit" :key="x.k"><span :style="{ background: x.c }" />{{ x.n }} <b>{{ short(x.v) }}</b> <em>%{{ Math.round(x.p) }}</em></li>
          </ul>
          <small v-else>{{ L("Bugün henüz jeton harcanmadı", "No tokens used yet today") }}</small>
        </article>
        <article class="ai__card" :data-tone="quota ? 'bad' : 'ok'">
          <header><v-icon icon="mdi-timer-sand" size="18" />{{ L("Günlük kota", "Daily quota") }}</header>
          <strong :class="{ 'ai__hit': quota }">{{ quota ? L("Doldu", "Hit") : L("Yeterli", "OK") }}</strong>
          <small>{{ quota ? L(`Bugün ${quota} kez 429 döndü`, `429 returned ${quota} times today`) : L("Bugün kota hatası yok", "No quota errors today") }}</small>
          <div class="ai__reset" role="timer" :aria-label="L(`Sıfırlanmaya ${reset.text}`, `Resets in ${reset.text}`)">
            <div class="ai__resettop">
              <span><v-icon icon="mdi-timer-outline" size="15" />{{ L("Sıfırlanmaya", "Resets in") }}</span>
              <b>{{ reset.text }}</b>
            </div>
            <div class="ai__bar ai__bar--reset"><i :style="{ width: `${reset.pct}%` }" /></div>
            <small>{{ L(`Türkiye saatiyle ${reset.at}'da yenilenir`, `Renews at ${reset.at} Turkey time`) }} · %{{ Math.round(reset.pct) }}</small>
          </div>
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
          <header>
            <h2><v-icon icon="mdi-alert-circle-outline" size="18" />{{ L("Bugünkü hatalar", "Errors today") }}</h2>
            <span v-if="errTotal" class="ai__errsum">{{ L(`${num(errTotal)} hata · %${100 - okPct} başarısız`, `${num(errTotal)} errors · ${100 - okPct}% failed`) }}</span>
          </header>
          <ul v-if="errs.length" class="ai__errs">
            <li v-for="[c, n] in errs" :key="c" :style="{ '--e': errMeta(c).c }">
              <span class="ai__errico"><v-icon :icon="errMeta(c).icon" size="19" /></span>
              <div class="ai__errbody">
                <div class="ai__errtop"><b>{{ errName(c) }}</b><strong>{{ num(n) }}</strong></div>
                <small v-if="errMeta(c).tip[0]">{{ L(...errMeta(c).tip) }}</small>
                <div class="ai__errbar"><i :style="{ width: `${Math.max(4, Math.round((n / errTotal) * 100))}%` }" /></div>
              </div>
            </li>
          </ul>
          <p v-else class="ai__allok"><v-icon icon="mdi-check-circle-outline" size="20" />{{ L("Bugün hata yok, her şey yolunda.", "No errors today, all good.") }}</p>
          <p v-if="r.last" class="ai__last" :style="{ '--e': errMeta(r.last.code).c }">
            <v-icon icon="mdi-clock-alert-outline" size="16" />
            <span>{{ L("Son hata", "Last error") }}: <b>{{ errName(r.last.code) }}</b> · {{ kindName(r.last.kind) }} · {{ lastAgo }}</span>
          </p>
          <p class="ai__muted ai__info"><v-icon icon="mdi-information-outline" size="15" />{{ L("Google kalan kotayı API'den vermiyor; bu sayılar bizim yaptığımız çağrılar. Ücretsiz katmanda dakikalık ve günlük sınır modele göre değişir, 429 gelirse o günlük sınır dolmuştur. Kesin sınırlar 'Google'daki kota' bağlantısında.", "Google doesn't expose remaining quota via the API; these are our own calls. Free-tier per-minute and daily limits vary by model; a 429 means the limit was hit. Exact limits are behind the 'Quota on Google' link.") }}</p>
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
.ai__split { display: flex; gap: 2px; height: 8px; border-radius: 999px; overflow: hidden; background: rgb(255 255 255 / 0.08); }
.ai__split i { display: block; height: 100%; transition: width 0.8s ease; }
.ai__legend { display: flex; flex-wrap: wrap; gap: 0.25rem 0.8rem; margin: 0; padding: 0; list-style: none; font-size: 0.76rem; }
.ai__legend li { display: inline-flex; align-items: center; gap: 0.3rem; opacity: 0.8; }
.ai__legend span { width: 8px; height: 8px; border-radius: 3px; }
.ai__legend b { font-weight: 850; }
.ai__legend em { font-style: normal; opacity: 0.6; }
/* Kota doldu: kırmızı parlayan yazı, dikkat çeksin */
.ai__hit { justify-self: start; background: linear-gradient(100deg, #b91c1c 0%, #f87171 35%, #fecaca 50%, #f87171 65%, #b91c1c 100%); background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 10px rgb(248 113 113 / 0.45)); animation: ai-shimmer 2.4s linear infinite; }
@keyframes ai-shimmer { from { background-position: 120% 0; } to { background-position: -120% 0; } }
@media (prefers-reduced-motion: reduce) { .ai__hit { animation: none; background-position: 50% 0; } }
.ai__reset { display: grid; gap: 0.35rem; margin-top: 0.25rem; padding: 0.6rem 0.7rem; border-radius: 0.8rem; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.07); }
.ai__resettop { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.ai__resettop span { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.76rem; font-weight: 750; opacity: 0.75; }
.ai__resettop b { font-size: 1.05rem; font-weight: 900; font-variant-numeric: tabular-nums; letter-spacing: 0.02em; color: var(--c); }
.ai__bar--reset i { transition: width 1s linear; background: linear-gradient(90deg, color-mix(in srgb, var(--c) 55%, transparent), var(--c)); }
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
.ai__last { --e: 248 113 113; display: flex; align-items: center; gap: 0.45rem; margin: 0; padding: 0.55rem 0.75rem; border-radius: 0.75rem; font-size: 0.82rem; background: rgb(var(--e) / 0.08); border: 1px dashed rgb(var(--e) / 0.35); }
.ai__last > .v-icon { flex: none; color: rgb(var(--e)); }
.ai__errsum { padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.74rem; font-weight: 800; color: #fca5a5; background: rgb(248 113 113 / 0.12); border: 1px solid rgb(248 113 113 / 0.3); }
.ai__errs { display: grid; gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
.ai__errs li { --e: 248 113 113; display: flex; align-items: center; gap: 0.75rem; padding: 0.65rem 0.8rem; border-radius: 0.9rem; background: linear-gradient(135deg, rgb(var(--e) / 0.1), rgb(var(--e) / 0.02)); border: 1px solid rgb(var(--e) / 0.22); }
.ai__errico { display: grid; place-items: center; flex: none; width: 2.4rem; height: 2.4rem; border-radius: 0.75rem; color: rgb(var(--e)); background: rgb(var(--e) / 0.14); border: 1px solid rgb(var(--e) / 0.3); }
.ai__errbody { display: grid; gap: 0.2rem; flex: 1; min-width: 0; }
.ai__errtop { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
.ai__errtop b { font-size: 0.9rem; font-weight: 800; }
.ai__errtop strong { font-size: 1.15rem; font-weight: 900; font-variant-numeric: tabular-nums; color: rgb(var(--e)); }
.ai__errbody small { font-size: 0.75rem; opacity: 0.65; }
.ai__errbar { height: 4px; margin-top: 0.15rem; border-radius: 999px; background: rgb(255 255 255 / 0.07); overflow: hidden; }
.ai__errbar i { display: block; height: 100%; border-radius: inherit; background: rgb(var(--e)); transition: width 0.8s ease; }
.ai__allok { display: flex; align-items: center; gap: 0.5rem; margin: 0; padding: 0.9rem; border-radius: 0.9rem; font-weight: 750; color: #69f0ae; background: rgb(105 240 174 / 0.08); border: 1px solid rgb(105 240 174 / 0.25); }
.ai__info { display: flex; gap: 0.4rem; }
.ai__info .v-icon { flex: none; margin-top: 0.15rem; }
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
:global(.panel-shell[data-theme="light"] .ai__bar), :global(.panel-shell[data-theme="light"] .ai__col), :global(.panel-shell[data-theme="light"] .ai__errbar) { background: rgb(15 23 42 / 0.07); }
:global(.panel-shell[data-theme="light"] .ai__reset) { background: rgb(15 23 42 / 0.035); border-color: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .ai__errsum) { color: #b91c1c; }
:global(.panel-shell[data-theme="light"] .ai__allok) { color: #059669; }
:global(.panel-shell[data-theme="light"] .ai__ref) { border-color: rgb(15 23 42 / 0.15); background: rgb(15 23 42 / 0.04); }
@media (prefers-reduced-motion: reduce) { .ai__spin, .ai__skel div { animation: none; } }
</style>
