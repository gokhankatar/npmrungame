<script setup lang="ts">
/** Sunucu durumu (yalnızca site sahibi): işlemci, bellek, disk, konteynerler, SSH güvenliği. Veri 5 dakikada bir sunucudan gelir */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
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
const failed = ref(false);
const busy = ref(false);
const now = ref(Date.now());

async function load() {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    const token = await $auth?.currentUser?.getIdToken?.();
    const r = (await $fetch("/api/admin/server-status", { headers: { Authorization: `Bearer ${token || ""}` }, retry: 0, timeout: 15_000 })) as { status?: Status; missing?: boolean };
    s.value = r.status ?? null;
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
</style>
