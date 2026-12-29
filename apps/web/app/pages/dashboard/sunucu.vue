<script setup lang="ts">
/** Sunucu durumu (yalnızca site sahibi): işlemci, bellek, disk, konteynerler, SSH güvenliği. Veri 5 dakikada bir sunucudan gelir */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import AdminTranslate from "~/components/admin/AdminTranslate.vue";
import store from "~/store/store";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type Container = { name: string; status: string; image: string; health: "healthy" | "unhealthy" | "up" | "down"; cpu?: number; mem?: number };
type Status = {
  atMs: number;
  host: string;
  uptimeS: number;
  load: number[];
  cpus: number;
  cpuPct: number;
  mem: { total: number; used: number };
  swap: { total: number; used: number };
  disk: { total: number; used: number; images: string };
  net: { rx: number; tx: number };
  containers: Container[];
  security: { fail2ban: boolean; banned: number; bannedTotal: number; failedNow: number; bannedIps: string[]; sshFails24h: number; topSources: [string, number][] };
  hist: [number, number, number][];
};
type Backup = { atMs: number; ok: boolean; error: string; file: string; size: number; count: number; total: number; lastOkMs: number; tookS: number; offsite: "off" | "ok" | "fail" };
type UsageDay = { date: string; calls: Record<string, number>; limited: Record<string, number>; errors: Record<string, number> };
type ApiUsage = { days: UsageDay[]; services: string[]; limits: Record<string, number> };
type Alarm = { id: string; since: number; text: string; level: "warn" | "crit" };
type Alarms = { checkedAt: number | null; active: Alarm[] };
type QueueItem = { uid: string; videoId: string; title: string; thumb?: string | null; status: string; playlistId?: string | null; error?: string | null; chapterCount?: number; publishedAt?: string | null; generatedAt?: string | null; updatedAt?: string | null };
type ChapterQueue = { counts: Record<string, number>; pending: number; active: QueueItem[]; truncated: boolean };

const { tx, locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const { $auth } = useNuxtApp() as any;
useSeoMeta({ title: () => `${tx("panel.services.server")} | npmrungame`, robots: "noindex, nofollow" });

const s = ref<Status | null>(null);
const missing = ref(false);
const backup = ref<Backup | null>(null);
const usage = ref<ApiUsage | null>(null);
const alarms = ref<Alarms | null>(null);
const chapterQueue = ref<ChapterQueue | null>(null);
const failed = ref(false);
const busy = ref(false);
const now = ref(Date.now());

/** Kuyruk işinin insan-okur durum etiketi (TR/EN). */
function qLabel(st: string, error?: string | null): string {
  if (st === "queued" && error === "yt_kota") return L("kota bekliyor", "waiting for quota");
  if (st === "queued" && error === "altyazi_bekliyor") return L("altyazı bekliyor", "waiting for captions");
  switch (st) {
    case "queued":
      return L("ses çözülüyor", "transcribing");
    case "pending":
      return L("bekliyor", "pending");
    case "generated":
      return L("onay bekliyor", "awaiting approval");
    case "error":
      return L("hata", "error");
    default:
      return st;
  }
}

async function load() {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    const token = await $auth?.currentUser?.getIdToken?.();
    const r = (await $fetch("/api/admin/server-status", { headers: { Authorization: `Bearer ${token || ""}` }, retry: 0, timeout: 15_000 })) as { status?: Status; missing?: boolean; backup?: Backup | null; apiUsage?: ApiUsage; alarms?: Alarms; chapterQueue?: ChapterQueue | null };
    s.value = r.status ?? null;
    backup.value = r.backup ?? null;
    usage.value = r.apiUsage ?? null;
    alarms.value = r.alarms ?? null;
    chapterQueue.value = r.chapterQueue ?? null;
    missing.value = !!r.missing;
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

const GB = 1024 ** 3;
const gb = (b: number) => `${(b / GB).toLocaleString(en.value ? "en" : "tr", { maximumFractionDigits: b < 10 * GB ? 1 : 0 })} GB`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const tone = (p: number) => (p >= 85 ? "bad" : p >= 65 ? "warn" : "ok");
const memPct = computed(() => (s.value ? pct(s.value.mem.used, s.value.mem.total) : 0));
const diskPct = computed(() => (s.value ? pct(s.value.disk.used, s.value.disk.total) : 0));
const uptime = computed(() => {
  const t = s.value?.uptimeS || 0;
  const d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60);
  return d ? L(`${d} gün ${h} sa`, `${d}d ${h}h`) : h ? L(`${h} sa ${m} dk`, `${h}h ${m}m`) : L(`${m} dk`, `${m}m`);
});
const ago = computed(() => {
  if (!s.value) return "";
  const m = Math.max(0, Math.round((now.value - s.value.atMs) / 60_000));
  return m < 1 ? L("az önce", "just now") : L(`${m} dk önce`, `${m} min ago`);
});
/** Veri 20 dakikadan eskiyse betik durmuş olabilir */
const stale = computed(() => !!s.value && now.value - s.value.atMs > 20 * 60_000);
const healthy = computed(() => s.value?.containers.filter((c) => c.health === "healthy" || c.health === "up").length || 0);

/** Son 24 saat çizgisi (svg yolu) */
function path(i: 1 | 2) {
  const h = s.value?.hist || [];
  if (h.length < 2) return "";
  const t0 = h[0]![0], t1 = h[h.length - 1]![0];
  return h.map((p, k) => `${k ? "L" : "M"}${(((p[0] - t0) / Math.max(1, t1 - t0)) * 100).toFixed(2)},${(40 - (Math.min(100, p[i]) / 100) * 38).toFixed(2)}`).join(" ");
}
const cpuPath = computed(() => path(1));
const memPath = computed(() => path(2));
const peakCpu = computed(() => Math.max(0, ...(s.value?.hist || []).map((p) => p[1])));

const nice = (n: string) => n.replace(/^npmrungame-/, "");
/** Konteynerin görevi, ikonu ve rengi */
function role(name: string): { icon: string; label: string; color: string } {
  const n = nice(name);
  const web = n.match(/^web-(\d+)$/);
  if (web) return { icon: "mdi-nuxt", label: L(`Site kopyası ${web[1]}`, `Site replica ${web[1]}`), color: "#00dc82" };
  if (n.startsWith("api")) return { icon: "mdi-api", label: L("Api · NestJS", "API · NestJS"), color: "#f43f5e" };
  if (n.startsWith("worker")) return { icon: "mdi-cog-sync", label: L("Arka plan işleri", "Background jobs"), color: "#f59e0b" };
  if (n.startsWith("postgres")) return { icon: "mdi-elephant", label: L("Veritabanı · PostgreSQL", "Database · PostgreSQL"), color: "#60a5fa" };
  if (n.startsWith("redis")) return { icon: "mdi-lightning-bolt", label: L("Önbellek · Redis", "Cache · Redis"), color: "#ef4444" };
  if (n.startsWith("caddy")) return { icon: "mdi-earth", label: L("Kapı · HTTPS", "Gateway · HTTPS"), color: "#22d3ee" };
  if (n.startsWith("registry")) return { icon: "mdi-package-variant-closed", label: L("İmaj deposu", "Image registry"), color: "#a78bfa" };
  return { icon: "mdi-docker", label: L("Konteyner", "Container"), color: "#66c0f4" };
}
/** "Up 2 hours (healthy)" → "2 saattir ayakta" */
function upFor(status: string) {
  const m = status.match(/^Up (?:About )?(an?|\d+) (second|minute|hour|day|week|month)s?/i);
  if (!m) return status.startsWith("Up") ? L("Ayakta", "Up") : L("Durmuş", "Stopped");
  const n = /^an?$/i.test(m[1]!) ? 1 : Number(m[1]);
  const u = m[2]!.toLowerCase();
  const tr: Record<string, string> = { second: "sn", minute: "dk", hour: "saat", day: "gün", week: "hafta", month: "ay" };
  return L(`${n} ${tr[u]}tir ayakta`.replace("sntir", "saniyedir").replace("dktir", "dakikadır").replace("saattir", "saattir").replace("güntir", "gündür").replace("haftatir", "haftadır").replace("aytir", "aydır"), `up ${n} ${u}${n > 1 ? "s" : ""}`);
}
const mb = (b?: number) => (b == null ? "" : b >= GB ? `${(b / GB).toLocaleString(en.value ? "en" : "tr", { maximumFractionDigits: 1 })} GB` : `${Math.round(b / 1024 ** 2)} MB`);
const memOfTotal = (b?: number) => (b && s.value?.mem.total ? Math.min(100, (b / s.value.mem.total) * 100) : 0);
/** Kart arkasındaki küçük çizgi (son 24 saat) */
function spark(i: 1 | 2) {
  const h = s.value?.hist || [];
  if (h.length < 2) return "";
  return h.map((p, k) => `${k ? "L" : "M"}${((k / (h.length - 1)) * 100).toFixed(2)},${(30 - (Math.min(100, p[i]) / 100) * 26).toFixed(2)}`).join(" ");
}
const cpuSpark = computed(() => spark(1));

/* ---------- Yedek ---------- */
function since(ms: number | null | undefined) {
  if (!ms) return "";
  const m = Math.max(0, Math.round((now.value - ms) / 60_000));
  if (m < 60) return L(`${m} dk önce`, `${m} min ago`);
  const h = Math.round(m / 60);
  return h < 48 ? L(`${h} saat önce`, `${h} h ago`) : L(`${Math.round(h / 24)} gün önce`, `${Math.round(h / 24)} d ago`);
}
const backupTone = computed(() => {
  const b = backup.value;
  if (!b) return "warn";
  if (!b.ok || now.value - b.lastOkMs > 26 * 3600_000) return "bad";
  return b.offsite === "ok" ? "ok" : "warn";
});

/* ---------- Dış servisler ---------- */
const API_META: Record<string, { name: string; icon: string; color: string; note: [string, string] }> = {
  steam: { name: "Steam", icon: "mdi-steam", color: "#66c0f4", note: ["Günde 100.000 çağrı (anahtar başına, ücretsiz)", "100,000 calls a day per key (free)"] },
  psn: { name: "PlayStation", icon: "mdi-sony-playstation", color: "#4f8bff", note: ["Resmî olmayan uç; sınır açıklanmıyor, 429 izlenir", "Unofficial API; no published limit, watch 429s"] },
  xbox: { name: "Xbox", icon: "mdi-microsoft-xbox", color: "#52b043", note: ["Hesap başına saatlik sınır; 429 izlenir", "Per-account hourly limit; watch 429s"] },
  igdb: { name: "IGDB", icon: "mdi-database-search", color: "#a78bfa", note: ["Saniyede 4 istek, günlük sınır yok", "4 requests a second, no daily cap"] },
  itad: { name: "IsThereAnyDeal", icon: "mdi-tag-outline", color: "#f59e0b", note: ["Fiyatlar; sınır açıklanmıyor", "Prices; no published limit"] },
  youtube: { name: "YouTube", icon: "mdi-youtube", color: "#ff4e45", note: ["Günde 10.000 birim (arama 100, liste 1 birim)", "10,000 units a day (search 100, list 1)"] },
  gemini: { name: "Gemini", icon: "mdi-robot-outline", color: "#69f0ae", note: ["Yapay zekâ; kota Yapay zekâ sayfasında", "AI; quota on the AI page"] },
};
const fmt = (n: number) => n.toLocaleString(en.value ? "en" : "tr");
const apiRows = computed(() => {
  const u = usage.value;
  if (!u?.days?.length) return [];
  const today = u.days[u.days.length - 1]!;
  return u.services.map((svc) => {
    const week = u.days.map((d) => d.calls[svc] || 0);
    const max = Math.max(1, ...week);
    const limit = u.limits[svc] || 0;
    const calls = today.calls[svc] || 0;
    return {
      svc,
      ...(API_META[svc] || { name: svc, icon: "mdi-api", color: "#94a3b8", note: ["", ""] as [string, string] }),
      calls,
      limited: today.limited[svc] || 0,
      errors: today.errors[svc] || 0,
      weekTotal: week.reduce((a, b) => a + b, 0),
      bars: week.map((n) => Math.round((n / max) * 100)),
      limit,
      limitPct: limit ? Math.min(100, (calls / limit) * 100) : 0,
    };
  });
});
const apiToday = computed(() => apiRows.value.reduce((a, r) => a + r.calls, 0));
const apiPeak = computed(() => {
  const u = usage.value;
  if (!u?.days?.length) return 1;
  return Math.max(1, ...u.days.map((d) => Object.values(d.calls).reduce((a, b) => a + (Number(b) || 0), 0)));
});
const apiTop = computed(() => {
  const limited = apiRows.value.filter((r) => r.limit > 0);
  if (!limited.length) return null;
  return limited.reduce((a, b) => (b.limitPct > a.limitPct ? b : a));
});
const memSpark = computed(() => spark(2));
</script>

<template>
  <div class="adm-page sv">
    <header class="adm-page__head sv__head">
      <div>
        <PanelPageTitle :text="tx('panel.services.server')" />
        <p class="adm-page__lead">{{ tx("panel.services.serverDesc") }}</p>
      </div>
      <div v-if="s" class="sv__when" :class="{ 'sv__when--stale': stale }">
        <i class="sv__live" aria-hidden="true" />
        <span>{{ stale ? L("Veri eski", "Stale data") : L("Canlı", "Live") }} · {{ ago }}</span>
        <button type="button" :disabled="busy" :aria-label="L('Yenile', 'Refresh')" @click="load()"><v-icon icon="mdi-refresh" size="16" :class="{ sv__spin: busy }" /></button>
      </div>
    </header>

    <div v-if="!s && !failed && !missing" class="sv__skel"><div v-for="n in 4" :key="n" /></div>
    <p v-else-if="failed && !s" class="sv__empty">{{ L("Durum alınamadı.", "Could not load status.") }} <button type="button" @click="load()">{{ L("Tekrar dene", "Retry") }}</button></p>
    <div v-else-if="missing" class="sv__empty sv__empty--card">
      <v-icon icon="mdi-server" size="28" />
      <strong>{{ L("Sunucu henüz veri göndermedi", "No data from the server yet") }}</strong>
      <span>{{ L("Toplama betiği kurulunca 5 dakikada bir güncellenir.", "Updates every 5 minutes once the collector is installed.") }}</span>
    </div>

    <template v-else-if="s">
      <section v-if="alarms?.active?.length" class="sv__alarms" role="alert">
        <header><v-icon icon="mdi-bell-alert-outline" size="18" />{{ L("Etkin alarmlar", "Active alarms") }} <span>{{ alarms.active.length }}</span></header>
        <ul>
          <li v-for="a in alarms.active" :key="a.id" :data-l="a.level"><v-icon :icon="a.level === 'crit' ? 'mdi-alert-circle-outline' : 'mdi-alert-outline'" size="16" /><span>{{ a.text }}</span><small>{{ since(a.since) }}</small></li>
        </ul>
        <p>{{ L("Sahibinin posta kutusuna gönderildi; sürerse 6 saatte bir hatırlatılır, düzelince haber verilir.", "Sent to the owner's inbox; reminded every 6 hours, and again when resolved.") }}</p>
      </section>
      <p v-else-if="alarms?.checkedAt" class="sv__okline"><v-icon icon="mdi-shield-check-outline" size="16" />{{ L("Alarm yok", "No alarms") }} · {{ L("son denetim", "last check") }} {{ since(alarms.checkedAt) }} · {{ L("sorun çıkarsa posta gelir", "you get an email if something breaks") }}</p>
      <section class="sv__stats">
        <article class="sv__card" :data-tone="tone(s.cpuPct)">
          <v-icon class="sv__wm" icon="mdi-cpu-64-bit" size="96" />
          <svg v-if="cpuSpark" class="sv__spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path :d="`${cpuSpark} L100,30 L0,30 Z`" /></svg>
          <header><span class="sv__ico"><v-icon icon="mdi-cpu-64-bit" size="18" /></span>{{ L("İşlemci", "CPU") }}</header>
          <strong>%{{ Math.round(s.cpuPct) }}</strong>
          <div class="sv__bar"><i :style="{ width: `${Math.min(100, s.cpuPct)}%` }" /></div>
          <small>{{ s.cpus }} {{ L("çekirdek", "cores") }} · {{ L("yük", "load") }} {{ s.load.map((x) => x.toFixed(2)).join(" / ") }}</small>
        </article>
        <article class="sv__card" :data-tone="tone(memPct)">
          <v-icon class="sv__wm" icon="mdi-memory" size="96" />
          <svg v-if="memSpark" class="sv__spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path :d="`${memSpark} L100,30 L0,30 Z`" /></svg>
          <header><span class="sv__ico"><v-icon icon="mdi-memory" size="18" /></span>{{ L("Bellek", "Memory") }}</header>
          <strong>{{ gb(s.mem.used) }} <em>/ {{ gb(s.mem.total) }}</em></strong>
          <div class="sv__bar"><i :style="{ width: `${memPct}%` }" /></div>
          <small>%{{ memPct }} {{ L("kullanımda", "in use") }} · {{ gb(s.mem.total - s.mem.used) }} {{ L("boş", "free") }}</small>
        </article>
        <article class="sv__card" :data-tone="tone(diskPct)">
          <v-icon class="sv__wm" icon="mdi-harddisk" size="96" />
          <header><span class="sv__ico"><v-icon icon="mdi-harddisk" size="18" /></span>{{ L("Disk", "Disk") }}</header>
          <strong>{{ gb(s.disk.used) }} <em>/ {{ gb(s.disk.total) }}</em></strong>
          <div class="sv__bar"><i :style="{ width: `${diskPct}%` }" /></div>
          <small>%{{ diskPct }} {{ L("dolu", "used") }} · {{ L("imajlar", "images") }} {{ s.disk.images }}</small>
        </article>
        <article class="sv__card" data-tone="info">
          <v-icon class="sv__wm" icon="mdi-clock-check-outline" size="96" />
          <header><span class="sv__ico"><v-icon icon="mdi-clock-check-outline" size="18" /></span>{{ L("Çalışma süresi", "Uptime") }}</header>
          <strong>{{ uptime }}</strong>
          <small><v-icon icon="mdi-swap-vertical" size="14" />{{ L("Gelen", "In") }} {{ gb(s.net.rx) }} · {{ L("Giden", "Out") }} {{ gb(s.net.tx) }}</small>
          <small>{{ s.host }}</small>
        </article>
      </section>

      <div class="sv__grid">
        <section class="sv__panel sv__chart">
          <header>
            <h2><v-icon icon="mdi-chart-line" size="18" />{{ L("Son 24 saat", "Last 24 hours") }}</h2>
            <span class="sv__legend"><i class="c" />{{ L("İşlemci", "CPU") }} <i class="m" />{{ L("Bellek", "Memory") }}</span>
          </header>
          <svg v-if="cpuPath" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" :aria-label="L('İşlemci ve bellek grafiği', 'CPU and memory chart')">
            <line v-for="y in [10, 20, 30]" :key="y" x1="0" x2="100" :y1="y" :y2="y" class="sv__grid-line" />
            <path :d="`${memPath} L100,40 L0,40 Z`" class="sv__area sv__area--m" />
            <path :d="memPath" class="sv__line sv__line--m" />
            <path :d="`${cpuPath} L100,40 L0,40 Z`" class="sv__area sv__area--c" />
            <path :d="cpuPath" class="sv__line sv__line--c" />
          </svg>
          <p v-else class="sv__muted">{{ L("Grafik birkaç ölçüm sonra dolacak.", "The chart fills after a few samples.") }}</p>
          <small class="sv__muted">{{ L(`En yüksek işlemci: %${Math.round(peakCpu)}`, `CPU peak: ${Math.round(peakCpu)}%`) }} · {{ (s.hist || []).length }} {{ L("ölçüm", "samples") }}</small>
        </section>

        <section class="sv__panel sv__sec">
          <header>
            <h2><v-icon icon="mdi-shield-lock-outline" size="18" />{{ L("SSH güvenliği", "SSH security") }}</h2>
            <span class="sv__pill" :data-on="s.security.fail2ban">{{ s.security.fail2ban ? L("fail2ban açık", "fail2ban on") : L("fail2ban kapalı", "fail2ban off") }}</span>
          </header>
          <div class="sv__nums">
            <div data-k="fail"><span class="sv__nico"><v-icon icon="mdi-account-alert-outline" size="18" /></span><strong>{{ s.security.sshFails24h }}</strong><small>{{ L("hatalı giriş denemesi (24 sa)", "failed logins (24h)") }}</small></div>
            <div data-k="ban"><span class="sv__nico"><v-icon icon="mdi-block-helper" size="16" /></span><strong>{{ s.security.banned }}</strong><small>{{ L("şu an engelli IP", "IPs banned now") }}</small></div>
            <div data-k="total"><span class="sv__nico"><v-icon icon="mdi-shield-check-outline" size="18" /></span><strong>{{ s.security.bannedTotal }}</strong><small>{{ L("toplam engellenen", "banned in total") }}</small></div>
          </div>
          <template v-if="s.security.topSources.length">
            <p class="sv__sub">{{ L("En çok deneyen adresler", "Top sources") }}</p>
            <ul class="sv__src">
              <li v-for="[ip, n] in s.security.topSources" :key="ip"><v-icon icon="mdi-lan-disconnect" size="15" /><code>{{ ip }}</code><span>{{ n }}×</span></li>
            </ul>
          </template>
          <p class="sv__muted">{{ L("Giriş yalnızca SSH anahtarıyla; şifreyle giriş kapalı. 10 dakikada 5 hatalı deneme yapan IP 1 saat engellenir, tekrar ederse süre uzar.", "Key-only SSH; passwords are off. 5 failures in 10 minutes bans an IP for an hour, longer for repeat offenders.") }}</p>
        </section>
      </div>

      <div class="sv__grid sv__grid--ops">
        <section class="sv__panel sv__api">
          <header>
            <h2><v-icon icon="mdi-swap-horizontal" size="18" />{{ L("Dış servisler", "External APIs") }}</h2>
            <span class="sv__pill" data-on="true">{{ L("bugün", "today") }} {{ fmt(apiToday) }} {{ L("çağrı", "calls") }}</span>
          </header>
          <div v-if="apiRows.length" class="sv__astats">
            <div class="sv__astat">
              <small>{{ L("Bugünkü çağrı", "Calls today") }}</small>
              <strong>{{ fmt(apiToday) }}</strong>
              <div class="sv__alimit"><i :style="{ width: `${Math.min(100, Math.round((apiToday / apiPeak) * 100))}%` }" /></div>
              <em>{{ L("7 günün zirvesi", "7-day peak") }}: {{ fmt(apiPeak) }}</em>
            </div>
            <div v-if="apiTop" class="sv__astat">
              <small>{{ L("En dolu servis", "Fullest service") }}</small>
              <strong>{{ apiTop.name }} · %{{ apiTop.limitPct.toLocaleString(en ? "en" : "tr", { maximumFractionDigits: 1 }) }}</strong>
              <div class="sv__alimit"><i :data-t="apiTop.limitPct >= 80 ? 'bad' : apiTop.limitPct >= 50 ? 'warn' : 'ok'" :style="{ width: `${Math.max(2, apiTop.limitPct)}%` }" /></div>
              <em>{{ fmt(apiTop.calls) }} / {{ fmt(apiTop.limit) }}</em>
            </div>
          </div>
          <ul v-if="apiRows.length" class="sv__apis">
            <li v-for="r in apiRows" :key="r.svc" :style="{ '--ac': r.color }">
              <span class="sv__aico"><v-icon :icon="r.icon" size="18" /></span>
              <div class="sv__ainfo">
                <strong>{{ r.name }}<em v-if="r.limited" class="sv__a429">{{ r.limited }}× 429</em><em v-if="r.errors" class="sv__aerr">{{ r.errors }} {{ L("hata", "errors") }}</em></strong>
                <small>{{ L(r.note[0], r.note[1]) }}</small>
                <div v-if="r.limit" class="sv__alimit"><i :style="{ width: `${r.limitPct}%` }" :data-t="r.limitPct >= 80 ? 'bad' : r.limitPct >= 50 ? 'warn' : 'ok'" /></div>
              </div>
              <span class="sv__week" :title="L('Son 7 gün', 'Last 7 days')" aria-hidden="true"><i v-for="(h, k) in r.bars" :key="k" :style="{ height: `${Math.max(6, h)}%` }" /></span>
              <span class="sv__anum"><b>{{ fmt(r.calls) }}</b><small v-if="r.limit">/ {{ fmt(r.limit) }}</small><small v-else>{{ L("7 gün", "7 days") }} {{ fmt(r.weekTotal) }}</small></span>
            </li>
          </ul>
          <p v-else class="sv__muted">{{ L("Sayaç yeni başladı; ilk çağrılar birkaç dakikada görünür.", "The counter just started; first calls show up in a few minutes.") }}</p>
          <p class="sv__muted">{{ L("Steam, PSN, Xbox ve IGDB için para ödeyerek sınır artırılamıyor; sınıra yaklaşınca çağrıları seyreltmek ve önbelleği uzatmak gerekir. Günlük sınırın %80'inde ya da 50+ kez 429 alınca alarm gelir.", "Steam, PSN, Xbox and IGDB limits can't be raised by paying; near the cap we space out calls and cache longer. Alarm at 80% of a daily cap or 50+ 429s.") }}</p>
        </section>

        <section class="sv__panel sv__bk" :data-tone="backupTone">
          <header>
            <h2><v-icon icon="mdi-backup-restore" size="18" />{{ L("Veritabanı yedeği", "Database backup") }}</h2>
            <span class="sv__pill" :data-on="backupTone === 'ok'">{{ !backup ? L("kurulmadı", "not set up") : backup.ok ? L("başarılı", "ok") : L("başarısız", "failed") }}</span>
          </header>
          <template v-if="backup">
            <div class="sv__bkbig">
              <span class="sv__bkico"><v-icon :icon="backup.ok ? 'mdi-database-check-outline' : 'mdi-alert-circle-outline'" size="26" /></span>
              <div>
                <strong>{{ since(backup.lastOkMs) }}</strong>
                <small>{{ L("son başarılı yedek", "last good backup") }}<template v-if="!backup.ok"> · {{ backup.error }}</template></small>
              </div>
            </div>
            <div class="sv__nums">
              <div><strong>{{ mb(backup.size) }}</strong><small>{{ L("son döküm", "last dump") }} · {{ backup.tookS }} {{ L("sn", "s") }}</small></div>
              <div><strong>{{ backup.count }}</strong><small>{{ L("saklanan yedek", "kept backups") }} · {{ mb(backup.total) }}</small></div>
              <div :data-k="backup.offsite === 'fail' ? 'fail' : ''"><strong><v-icon :icon="backup.offsite === 'off' ? 'mdi-cloud-off-outline' : 'mdi-cloud-upload-outline'" size="20" /></strong><small>{{ backup.offsite === "ok" ? L("sunucu dışı kopya var", "off-site copy ok") : backup.offsite === "fail" ? L("sunucu dışı kopya gitmedi", "off-site copy failed") : L("sunucu dışı kopya kapalı", "no off-site copy") }}</small></div>
            </div>
            <p class="sv__muted">{{ L("Her gece 04:10'da alınır ve doğrulanır; son 7 gün + 4 pazar saklanır. 26 saattir yedek yoksa alarm gelir.", "Taken and verified nightly at 04:10; last 7 days + 4 Sundays kept. Alarm if none for 26 hours.") }}<template v-if="backup.offsite === 'off'">&nbsp;{{ L("Yedek şimdilik aynı diskte: disk giderse korumaz.", "For now it's on the same disk: it won't survive a disk loss.") }}</template></p>
          </template>
          <p v-else class="sv__muted">{{ L("Yedek zamanlayıcısı henüz kurulmadı (docker/db-backup.md).", "The backup timer isn't installed yet (docker/db-backup.md).") }}</p>
        </section>
      </div>

      <AdminTranslate v-if="isChannelOwner(_store.user?.uid)" />

      <section class="sv__panel sv__q">
        <header>
          <h2><v-icon icon="mdi-youtube" size="18" />{{ L("Kuyrukta bekleyen işler", "Queued jobs") }}</h2>
          <span class="sv__pill" :data-on="!chapterQueue || chapterQueue.pending === 0">{{ chapterQueue ? chapterQueue.pending : 0 }} {{ L("bekliyor", "waiting") }}</span>
        </header>
        <template v-if="chapterQueue && chapterQueue.pending">
          <div class="sv__qstats">
            <span class="sv__qstat" data-k="queued"><b>{{ chapterQueue.counts.queued || 0 }}</b>{{ L("sırada", "queued") }}</span>
            <span class="sv__qstat" data-k="pending"><b>{{ chapterQueue.counts.pending || 0 }}</b>{{ L("bekliyor", "pending") }}</span>
            <span class="sv__qstat" data-k="generated"><b>{{ chapterQueue.counts.generated || 0 }}</b>{{ L("onay bekliyor", "awaiting approval") }}</span>
            <span class="sv__qstat" data-k="error"><b>{{ chapterQueue.counts.error || 0 }}</b>{{ L("hata", "error") }}</span>
          </div>
          <ul class="sv__qlist">
            <li v-for="j in chapterQueue.active" :key="j.videoId" :data-k="j.status">
              <a :href="`https://www.youtube.com/watch?v=${j.videoId}`" target="_blank" rel="noopener noreferrer" class="sv__qthumb">
                <img v-if="j.thumb" :src="j.thumb" alt="" referrerpolicy="no-referrer" loading="lazy" />
                <v-icon v-else icon="mdi-youtube" size="18" />
              </a>
              <div class="sv__qmeta">
                <strong>{{ j.title || j.videoId }}</strong>
                <small>
                  {{ qLabel(j.status, j.error) }}
                  <template v-if="j.status === 'generated' && j.chapterCount"> · {{ j.chapterCount }} {{ L("bölüm", "chapters") }}</template>
                  <template v-if="j.status === 'error' && j.error"> · {{ j.error }}</template>
                </small>
              </div>
              <span class="sv__qtag" :data-k="j.status">{{ qLabel(j.status, j.error) }}</span>
            </li>
          </ul>
          <p v-if="chapterQueue.truncated" class="sv__muted">{{ L("İlk 100 iş gösteriliyor.", "Showing first 100 jobs.") }}</p>
        </template>
        <p v-else-if="chapterQueue" class="sv__muted">{{ L("Kuyrukta bekleyen iş yok — hepsi işlendi.", "Nothing waiting — all caught up.") }}</p>
        <p v-else class="sv__muted">{{ L("Kuyruk bilgisi alınamadı.", "Queue data unavailable.") }}</p>
      </section>

      <section class="sv__panel">
        <header>
          <h2><v-icon icon="mdi-docker" size="18" />{{ L("Konteynerler", "Containers") }}</h2>
          <span class="sv__pill" :data-on="healthy === s.containers.length">{{ healthy }}/{{ s.containers.length }} {{ L("ayakta", "running") }}</span>
        </header>
        <ul class="sv__boxes">
          <li v-for="c in s.containers" :key="c.name" :data-h="c.health" :style="{ '--rc': role(c.name).color }">
            <div class="sv__btop">
              <span class="sv__bico"><v-icon :icon="role(c.name).icon" size="22" /></span>
              <div class="sv__bname"><strong>{{ nice(c.name) }}</strong><small>{{ role(c.name).label }}</small></div>
              <i class="sv__dot" :title="c.health" aria-hidden="true" />
            </div>
            <div v-if="c.cpu != null || c.mem != null" class="sv__bstats">
              <span><v-icon icon="mdi-cpu-64-bit" size="13" />%{{ (c.cpu ?? 0).toLocaleString(en ? "en" : "tr", { maximumFractionDigits: 1 }) }}<b class="sv__mini"><i :style="{ width: `${Math.min(100, (c.cpu ?? 0) / Math.max(1, s.cpus))}%` }" /></b></span>
              <span><v-icon icon="mdi-memory" size="13" />{{ mb(c.mem) }}<b class="sv__mini"><i :style="{ width: `${memOfTotal(c.mem)}%` }" /></b></span>
            </div>
            <small class="sv__bup"><v-icon icon="mdi-timer-outline" size="13" />{{ upFor(c.status) }}<template v-if="c.health === 'healthy'"> · {{ L("sağlıklı", "healthy") }}</template><template v-else-if="c.health === 'unhealthy'"> · {{ L("sorunlu", "unhealthy") }}</template></small>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.sv { display: grid; gap: 1.1rem; }
.sv__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.sv__when { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.35rem 0.4rem 0.35rem 0.8rem; border-radius: 999px; font-size: 0.8rem; font-weight: 750; background: rgb(105 240 174 / 0.08); border: 1px solid rgb(105 240 174 / 0.3); }
.sv__when button { display: grid; place-items: center; width: 1.8rem; height: 1.8rem; border: 0; border-radius: 50%; color: inherit; background: rgb(255 255 255 / 0.06); cursor: pointer; }
.sv__when--stale { background: rgb(251 191 36 / 0.1); border-color: rgb(251 191 36 / 0.4); }
.sv__live { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: #69f0ae; animation: sv-pulse 1.8s infinite; }
.sv__when--stale .sv__live { background: #fbbf24; }
@keyframes sv-pulse { 0% { box-shadow: 0 0 0 0 rgb(105 240 174 / 0.6); } 70%, 100% { box-shadow: 0 0 0 0.45rem rgb(105 240 174 / 0); } }
.sv__spin { animation: sv-spin 0.9s linear infinite; }
@keyframes sv-spin { to { transform: rotate(360deg); } }

.sv__stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 0.85rem; }
.sv__card, .sv__panel { position: relative; display: grid; gap: 0.45rem; padding: 1rem 1.1rem; border-radius: 1.1rem; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.08); }
.sv__card { --c: #69f0ae; overflow: hidden; min-height: 9.5rem; }
.sv__card[data-tone="warn"] { --c: #fbbf24; }
.sv__card[data-tone="bad"] { --c: #f87171; }
.sv__card[data-tone="info"] { --c: #a78bfa; }
.sv__card::before { content: ""; position: absolute; inset: 0 0 auto; height: 2px; background: var(--c); opacity: 0.8; }
.sv__card header, .sv__panel h2 { display: flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 0.78rem; font-weight: 850; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.7; }
.sv__card header .v-icon { color: var(--c); }
.sv__card strong { font-size: 1.6rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.sv__card strong em { font-size: 0.95rem; font-style: normal; font-weight: 700; opacity: 0.55; }
.sv__card small { display: flex; align-items: center; gap: 0.3rem; font-size: 0.78rem; opacity: 0.65; }
.sv__bar { height: 6px; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.sv__bar i { display: block; height: 100%; border-radius: inherit; background: var(--c); transition: width 0.8s ease; }

.sv__grid { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 0.85rem; }
.sv__panel header { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; flex-wrap: wrap; }
.sv__panel h2 { opacity: 0.85; }
.sv__chart svg { width: 100%; height: 11rem; overflow: visible; }
.sv__grid-line { stroke: rgb(255 255 255 / 0.06); stroke-width: 0.3; }
.sv__line { fill: none; stroke-width: 1.4; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.sv__line { stroke-width: 2; }
.sv__line--c { stroke: #69f0ae; }
.sv__line--m { stroke: #a78bfa; }
.sv__area--c { fill: rgb(105 240 174 / 0.12); }
.sv__area--m { fill: rgb(167 139 250 / 0.1); }
.sv__legend { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.76rem; opacity: 0.75; }
.sv__legend i { width: 0.7rem; height: 0.2rem; border-radius: 2px; }
.sv__legend i.c { background: #69f0ae; }
.sv__legend i.m { background: #a78bfa; margin-left: 0.4rem; }
.sv__muted { margin: 0; font-size: 0.78rem; line-height: 1.5; opacity: 0.6; }
.sv__pill { padding: 0.2rem 0.65rem; border-radius: 999px; font-size: 0.74rem; font-weight: 800; color: #fbbf24; background: rgb(251 191 36 / 0.1); border: 1px solid rgb(251 191 36 / 0.35); }
.sv__pill[data-on="true"] { color: #69f0ae; background: rgb(105 240 174 / 0.1); border-color: rgb(105 240 174 / 0.35); }
.sv__nums { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; }
.sv__nums div { display: grid; gap: 0.1rem; padding: 0.65rem 0.75rem; border-radius: 0.85rem; background: rgb(255 255 255 / 0.04); }
.sv__nums strong { font-size: 1.4rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.sv__nums small { font-size: 0.72rem; line-height: 1.3; opacity: 0.65; }
.sv__sub { margin: 0.3rem 0 0; font-size: 0.74rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.6; }
.sv__src { display: grid; gap: 0.3rem; margin: 0; padding: 0; list-style: none; }
.sv__src li { display: flex; justify-content: space-between; padding: 0.35rem 0.6rem; border-radius: 0.6rem; font-size: 0.82rem; background: rgb(255 255 255 / 0.03); }
.sv__src code { font-family: ui-monospace, monospace; }
.sv__boxes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.65rem; margin: 0; padding: 0; list-style: none; }
.sv__boxes li { --h: #69f0ae; --rc: #66c0f4; position: relative; display: grid; gap: 0.55rem; padding: 0.8rem 0.9rem; border-radius: 0.95rem; overflow: hidden; background: linear-gradient(135deg, color-mix(in srgb, var(--rc) 12%, transparent), transparent 60%), rgb(255 255 255 / 0.035); border: 1px solid color-mix(in srgb, var(--rc) 22%, rgb(255 255 255 / 0.06)); transition: transform 0.15s, border-color 0.15s; }
.sv__boxes li:hover { transform: translateY(-2px); border-color: color-mix(in srgb, var(--rc) 50%, transparent); }
.sv__boxes li[data-h="up"] { --h: #66c0f4; }
.sv__boxes li[data-h="unhealthy"] { --h: #fbbf24; }
.sv__boxes li[data-h="down"] { --h: #f87171; }
.sv__btop { display: flex; align-items: center; gap: 0.65rem; min-width: 0; }
.sv__bico { flex: none; display: grid; place-items: center; width: 2.4rem; height: 2.4rem; border-radius: 0.75rem; color: var(--rc); background: color-mix(in srgb, var(--rc) 16%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--rc) 30%, transparent); }
.sv__bname { display: grid; flex: 1; min-width: 0; }
.sv__bname strong { font-size: 0.92rem; font-weight: 850; }
.sv__bname small { overflow: hidden; font-size: 0.72rem; white-space: nowrap; text-overflow: ellipsis; opacity: 0.65; }
.sv__dot { flex: none; width: 0.6rem; height: 0.6rem; border-radius: 50%; background: var(--h); box-shadow: 0 0 0 0 var(--h); animation: sv-dot 2.4s infinite; }
@keyframes sv-dot { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--h) 60%, transparent); } 70%, 100% { box-shadow: 0 0 0 0.4rem transparent; } }
.sv__bstats { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
.sv__bstats span { display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 0.25rem; row-gap: 0.25rem; font-size: 0.76rem; font-weight: 750; font-variant-numeric: tabular-nums; }
.sv__bstats .v-icon { opacity: 0.6; }
.sv__mini { grid-column: 1 / -1; display: block; height: 4px; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.sv__mini i { display: block; height: 100%; min-width: 2px; border-radius: inherit; background: var(--rc); }
.sv__bup { display: flex; align-items: center; gap: 0.3rem; font-size: 0.72rem; opacity: 0.6; }
.sv__ico { display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 0.6rem; color: var(--c); background: color-mix(in srgb, var(--c) 15%, transparent); }
.sv__wm { position: absolute; right: -0.6rem; bottom: -0.9rem; color: var(--c); opacity: 0.07; pointer-events: none; }
.sv__spark { position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: 42%; pointer-events: none; }
.sv__spark path { fill: color-mix(in srgb, var(--c) 10%, transparent); stroke: color-mix(in srgb, var(--c) 45%, transparent); stroke-width: 1; vector-effect: non-scaling-stroke; }
.sv__card > :not(.sv__wm):not(.sv__spark) { position: relative; }
.sv__nums div { position: relative; --k: #94a3b8; border: 1px solid color-mix(in srgb, var(--k) 25%, transparent); background: linear-gradient(160deg, color-mix(in srgb, var(--k) 12%, transparent), transparent 70%); }
.sv__nums div[data-k="fail"] { --k: #f87171; }
.sv__nums div[data-k="ban"] { --k: #fb923c; }
.sv__nums div[data-k="total"] { --k: #69f0ae; }
.sv__nums div[data-k="fail"] strong { color: #fca5a5; }
.sv__nico { position: absolute; top: 0.6rem; right: 0.6rem; display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 0.6rem; color: var(--k); background: color-mix(in srgb, var(--k) 16%, transparent); }
.sv__src li { align-items: center; gap: 0.5rem; }
.sv__src li .v-icon { color: #f87171; opacity: 0.8; }
.sv__src li span { margin-left: auto; font-weight: 800; color: #fca5a5; }
.sv__alarms { padding: 1rem 1.15rem; border-radius: 1.1rem; background: linear-gradient(135deg, rgb(244 63 94 / 0.14), rgb(251 191 36 / 0.06)); border: 1px solid rgb(244 63 94 / 0.4); }
.sv__alarms header { display: flex; align-items: center; gap: 0.45rem; font-weight: 850; }
.sv__alarms header span { padding: 0 0.5rem; border-radius: 999px; background: #f43f5e; color: #fff; font-size: 0.75rem; }
.sv__alarms ul { display: grid; gap: 0.4rem; margin: 0.7rem 0; padding: 0; list-style: none; }
.sv__alarms li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.55rem; padding: 0.5rem 0.7rem; border-radius: 0.7rem; background: rgb(0 0 0 / 0.2); font-size: 0.86rem; font-weight: 650; }
.sv__alarms li[data-l="crit"] .v-icon { color: #fb7185; }
.sv__alarms li[data-l="warn"] .v-icon { color: #fbbf24; }
.sv__alarms li small { opacity: 0.6; white-space: nowrap; }
.sv__alarms p { margin: 0; font-size: 0.78rem; opacity: 0.7; }
.sv__okline { display: inline-flex; align-items: center; gap: 0.4rem; margin: 0; font-size: 0.8rem; font-weight: 700; color: #69f0ae; opacity: 0.9; }
.sv__grid--ops { grid-template-columns: minmax(0, 1fr); }
.sv__apis { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.45rem; margin: 0 0 0.6rem; padding: 0; list-style: none; }
@media (max-width: 760px) { .sv__apis { grid-template-columns: minmax(0, 1fr); } }
.sv__astats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; margin: 0 0 0.7rem; }
.sv__astat { display: grid; gap: 0.28rem; padding: 0.7rem 0.8rem; border-radius: 0.9rem; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.07); }
.sv__astat > small { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; opacity: 0.55; }
.sv__astat > strong { font-size: 1.1rem; font-weight: 900; font-variant-numeric: tabular-nums; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sv__astat > em { font-size: 0.68rem; font-style: normal; opacity: 0.55; }
.sv__apis li { display: grid; grid-template-columns: auto minmax(0, 1fr) 4.2rem 5.5rem; align-items: center; gap: 0.7rem; padding: 0.55rem 0.7rem; border-radius: 0.85rem; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.06); }
.sv__aico { display: grid; place-items: center; width: 2.1rem; height: 2.1rem; border-radius: 0.65rem; color: var(--ac); background: color-mix(in srgb, var(--ac) 16%, transparent); }
.sv__ainfo { display: grid; gap: 0.15rem; min-width: 0; }
.sv__ainfo strong { display: flex; align-items: center; gap: 0.4rem; font-size: 0.88rem; }
.sv__ainfo small { font-size: 0.72rem; opacity: 0.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sv__a429, .sv__aerr { padding: 0 0.4rem; border-radius: 999px; font-style: normal; font-size: 0.66rem; font-weight: 800; }
.sv__a429 { color: #fbbf24; background: rgb(251 191 36 / 0.14); }
.sv__aerr { color: #fb7185; background: rgb(244 63 94 / 0.14); }
.sv__alimit { height: 4px; margin-top: 0.2rem; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.sv__alimit i { display: block; height: 100%; border-radius: inherit; background: #69f0ae; }
.sv__alimit i[data-t="warn"] { background: #fbbf24; }
.sv__alimit i[data-t="bad"] { background: #f43f5e; }
.sv__week { display: flex; align-items: flex-end; gap: 3px; height: 1.8rem; }
.sv__week i { flex: 1; border-radius: 2px; background: color-mix(in srgb, var(--ac) 55%, transparent); }
.sv__week i:last-child { background: var(--ac); }
.sv__anum { display: grid; justify-items: end; line-height: 1.15; font-variant-numeric: tabular-nums; }
.sv__anum b { font-size: 1rem; font-weight: 900; }
.sv__anum small { font-size: 0.68rem; opacity: 0.6; }
.sv__bkbig { display: flex; align-items: center; gap: 0.8rem; margin-bottom: 0.8rem; }
.sv__bkico { display: grid; place-items: center; width: 3rem; height: 3rem; border-radius: 0.9rem; color: #69f0ae; background: rgb(105 240 174 / 0.12); }
.sv__bk[data-tone="warn"] .sv__bkico { color: #fbbf24; background: rgb(251 191 36 / 0.12); }
.sv__bk[data-tone="bad"] .sv__bkico { color: #fb7185; background: rgb(244 63 94 / 0.12); }
.sv__bkbig strong { display: block; font-size: 1.35rem; font-weight: 900; }
.sv__bkbig small { font-size: 0.78rem; opacity: 0.65; }
:global(.panel-shell[data-theme="light"] .sv__apis li) { background: rgb(15 23 42 / 0.035); border-color: rgb(15 23 42 / 0.08); }
:global(.panel-shell[data-theme="light"] .sv__alarms li) { background: rgb(255 255 255 / 0.6); }
@media (max-width: 520px) { .sv__apis li { grid-template-columns: auto minmax(0, 1fr) auto; } .sv__week { display: none; } }
@media (max-width: 1100px) { .sv__boxes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 640px) { .sv__boxes { grid-template-columns: minmax(0, 1fr); } }
.sv__skel { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 0.85rem; }
.sv__skel div { height: 8rem; border-radius: 1.1rem; background: linear-gradient(90deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0.09), rgb(255 255 255 / 0.04)); background-size: 200% 100%; animation: sv-sk 1.4s linear infinite; }
@keyframes sv-sk { to { background-position: -200% 0; } }
.sv__empty { display: flex; align-items: center; gap: 0.5rem; margin: 0; opacity: 0.8; }
.sv__empty button { border: 0; background: none; color: #69f0ae; font-weight: 800; cursor: pointer; text-decoration: underline; }
.sv__empty--card { flex-direction: column; justify-content: center; padding: 2.5rem 1rem; border-radius: 1.1rem; text-align: center; background: rgb(255 255 255 / 0.035); border: 1px dashed rgb(255 255 255 / 0.15); }
.sv__empty--card span { font-size: 0.85rem; opacity: 0.7; }
@media (max-width: 900px) {
  .sv__grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 480px) {
  .sv__nums { grid-template-columns: minmax(0, 1fr); }
}
:global(.panel-shell[data-theme="light"] .sv__card), :global(.panel-shell[data-theme="light"] .sv__panel), :global(.panel-shell[data-theme="light"] .sv__boxes li), :global(.panel-shell[data-theme="light"] .sv__nums div) { background: rgb(15 23 42 / 0.035); border-color: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .sv__mini) { background: rgb(15 23 42 / 0.08); }
:global(.panel-shell[data-theme="light"] .sv__nums div[data-k="fail"] strong) { color: #dc2626; }
:global(.panel-shell[data-theme="light"] .sv__src li span) { color: #dc2626; }
:global(.panel-shell[data-theme="light"] .sv__bar) { background: rgb(15 23 42 / 0.08); }
:global(.panel-shell[data-theme="light"] .sv__grid-line) { stroke: rgb(15 23 42 / 0.08); }
@media (prefers-reduced-motion: reduce) { .sv__live, .sv__spin, .sv__skel div, .sv__dot { animation: none; } }

/* ---- YouTube bölüm kuyruğu (owner) ---- */
.sv__qstats { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.2rem; }
.sv__qstat { --k: #94a3b8; display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.28rem 0.6rem; border-radius: 0.6rem; font-size: 0.74rem; font-weight: 700; color: var(--k); background: color-mix(in srgb, var(--k) 15%, transparent); border: 1px solid color-mix(in srgb, var(--k) 30%, transparent); }
.sv__qstat b { font-size: 0.9rem; font-weight: 900; }
.sv__qstat[data-k="queued"] { --k: #66c0f4; }
.sv__qstat[data-k="generated"] { --k: #fbbf24; }
.sv__qstat[data-k="error"] { --k: #f87171; }
.sv__qlist { display: grid; gap: 0.4rem; margin: 0; padding: 0; list-style: none; max-height: 24rem; overflow-y: auto; }
.sv__qlist li { --k: #94a3b8; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.7rem; padding: 0.45rem 0.6rem; border-radius: 0.75rem; background: rgb(255 255 255 / 0.035); border: 1px solid color-mix(in srgb, var(--k) 22%, rgb(255 255 255 / 0.06)); }
.sv__qlist li[data-k="queued"] { --k: #66c0f4; }
.sv__qlist li[data-k="generated"] { --k: #fbbf24; }
.sv__qlist li[data-k="error"] { --k: #f87171; }
.sv__qthumb { flex: none; display: grid; place-items: center; width: 3.4rem; height: 2rem; border-radius: 0.4rem; overflow: hidden; color: var(--k); background: color-mix(in srgb, var(--k) 16%, transparent); }
.sv__qthumb img { width: 100%; height: 100%; object-fit: cover; }
.sv__qmeta { min-width: 0; display: grid; gap: 0.1rem; }
.sv__qmeta strong { font-size: 0.82rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sv__qmeta small { font-size: 0.72rem; opacity: 0.62; }
.sv__qtag { flex: none; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.68rem; font-weight: 800; color: var(--k); background: color-mix(in srgb, var(--k) 15%, transparent); border: 1px solid color-mix(in srgb, var(--k) 32%, transparent); white-space: nowrap; }
@media (max-width: 520px) { .sv__qlist li { grid-template-columns: auto minmax(0, 1fr); } .sv__qtag { display: none; } }
:global(.panel-shell[data-theme="light"] .sv__qlist li) { background: rgb(15 23 42 / 0.035); }
:global(.panel-shell[data-theme="light"] .sv__qstat), :global(.panel-shell[data-theme="light"] .sv__qtag) { color: color-mix(in srgb, var(--k) 72%, #0f172a); }
</style>
