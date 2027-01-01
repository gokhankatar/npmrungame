<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import {
  CONNECTOR_SYNC_EVERY_MS,
  useConnectorSync,
  type ConnectorSyncInfo,
  type ConnectorSyncLogEntry,
  type ConnectorSyncPlatform,
} from "~/composables/platforms/useConnectorSync";
import {
  compareVersions,
  forgetConnectorLocalState,
  pingConnectorLocal,
  requestConnectorLocalSyncAll,
  requestConnectorLocalSync,
  requestConnectorLocalUpdate,
  requestConnectorLocalUpdateCheck,
  type ConnectorLocalHealth,
} from "~/utils/platforms/connectorLocal";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx, locale } = useAppLocale();
useSeoMeta({
  title: () => `${tx("panel.sync.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

const sync = useConnectorSync();
type LinkedInfo = Extract<ConnectorSyncInfo, { linked: true }>;

/** Bu bilgisayarda connector açık mı (yerel ajan) */
const local = ref<ConnectorLocalHealth | null>(null);
const localChecked = ref(false);
const syncingPlat = ref<ConnectorSyncPlatform | null>(null);
const notice = ref("");

/** "x dk önce" metinleri canlı kalsın */
const now = ref(Date.now());
let clock: ReturnType<typeof setInterval> | null = null;

onMounted(async () => {
  clock = setInterval(() => (now.value = Date.now()), 30_000);
  document.addEventListener("visibilitychange", onVisible);
  await sync.load(true);
  const [, latest] = await Promise.all([
    probeLocal(),
    $fetch<{ version: string | null }>("/api/connector/latest").catch(() => null),
  ]);
  latestVersion.value = latest?.version || null;
  if (!local.value?.ok) startProbing();
});

/*
 * Connector'ı yoklama. Tek deneme yetmiyor: Chrome'un yerel ağ izni sorusu ya da
 * tarayıcının ilk isteği geciktirmesi yüzünden ilk ping zaman aşımına düşebiliyor.
 * Bulunamazsa sayfa açıkken birkaç saniyede bir yeniden dener; bulununca kutu kaybolur.
 * "Görünmüyor" uyarısı ancak üst üste 2 başarısız denemeden sonra çıkar (yanıp sönmesin).
 */
const PROBE_TIMEOUT_MS = 3000;
const PROBE_EVERY_MS = 5000;
let probeTimer: ReturnType<typeof setInterval> | null = null;
let probing = false;
let failStreak = 0;

async function probeLocal() {
  if (probing) return;
  probing = true;
  try {
    forgetConnectorLocalState();
    const h = await pingConnectorLocal(PROBE_TIMEOUT_MS);
    if (h?.ok) {
      local.value = h;
      failStreak = 0;
      localChecked.value = true;
      stopProbing();
    } else {
      failStreak++;
      if (failStreak >= 2) {
        local.value = null;
        localChecked.value = true;
      }
    }
  } finally {
    probing = false;
  }
}

function startProbing() {
  if (probeTimer) return;
  probeTimer = setInterval(() => void probeLocal(), PROBE_EVERY_MS);
}

function stopProbing() {
  if (probeTimer) clearInterval(probeTimer);
  probeTimer = null;
}

/** Sekmeye geri dönülünce (ör. Connector'ı açıp gelince) hemen yokla */
function onVisible() {
  if (document.visibilityState === "visible" && !local.value?.ok) void probeLocal();
}

/** Bu bilgisayarda Connector bulunamadı (kapalı ya da yerel servisi olmayan eski sürüm) */
const connectorMissing = computed(
  () =>
    localChecked.value && !local.value?.ok && sync.linked.value.length > 0,
);

/* ── Tümünü senkronla (Connector açık ve güncelse) ── */
const syncingAll = ref(false);

/*
 * Senkron sırasında kart siyah beyazdan rengine soldan sağa dolar. Connector yüzde bildirmez:
 * hız, bu tarayıcıdaki son senkronun süresinden tahmin edilir; kart ancak günlüğe kayıt düşünce tam renklenir.
 */
const FILL_KEY = "npmrg.sync.sec";
const fill = ref<Partial<Record<ConnectorSyncPlatform, number>>>({});
const activePlat = ref<ConnectorSyncPlatform | null>(null);
let fillTimer: ReturnType<typeof setInterval> | null = null;
let fillStart = 0;

function lastSeconds(): Partial<Record<ConnectorSyncPlatform, number>> {
  try {
    return JSON.parse(localStorage.getItem(FILL_KEY) || "{}") || {};
  } catch {
    return {};
  }
}
function startFill(p: ConnectorSyncPlatform) {
  if (activePlat.value === p) return;
  if (fillTimer) clearInterval(fillTimer);
  activePlat.value = p;
  fillStart = Date.now();
  const expected = Math.min(120, Math.max(6, Number(lastSeconds()[p]) || 20));
  fill.value[p] = 0;
  fillTimer = setInterval(() => {
    fill.value[p] = 95 * (1 - Math.exp((-2 * (Date.now() - fillStart)) / 1000 / expected));
  }, 250);
}
/** Kaydı düştü: kalan kısım hızla dolar, sonra örtü kalkar */
function finishFill(p: ConnectorSyncPlatform) {
  if (fill.value[p] == null || fill.value[p] === 100) return;
  if (activePlat.value === p) {
    if (fillTimer) clearInterval(fillTimer);
    fillTimer = null;
    activePlat.value = null;
    try {
      localStorage.setItem(FILL_KEY, JSON.stringify({ ...lastSeconds(), [p]: Math.round((Date.now() - fillStart) / 1000) }));
    } catch {
      /* depolama kapalı */
    }
  }
  fill.value[p] = 100;
  setTimeout(() => {
    if (fill.value[p] === 100) delete fill.value[p];
  }, 900);
}
function stopFill() {
  if (fillTimer) clearInterval(fillTimer);
  fillTimer = null;
  activePlat.value = null;
  for (const p of Object.keys(fill.value) as ConnectorSyncPlatform[]) if (fill.value[p] !== 100) delete fill.value[p];
}
const canSyncAll = computed(
  () => !!local.value?.ok && !!local.value.canSyncAll && !outdated.value,
);

async function syncAll() {
  notice.value = "";
  syncingAll.value = true;
  try {
    const before = new Map(
      sync.linked.value.map((x) => [x.platform, lastRunMs(x) || 0]),
    );
    const res = await requestConnectorLocalSyncAll();
    if (!res) {
      notice.value = tx("panel.sync.localUnavailable");
      return;
    }
    if (res.skipped) {
      notice.value = tx(
        res.reason === "busy" ? "panel.sync.busy" : "panel.sync.cooldown",
      );
      return;
    }
    const isDone = (x: LinkedInfo) => (lastRunMs(x) || 0) > (before.get(x.platform) || 0);
    for (const x of sync.linked.value) fill.value[x.platform] = 0;
    const showProgress = () => {
      sync.linked.value.filter(isDone).forEach((x) => finishFill(x.platform));
      const next = sync.linked.value.find((x) => !isDone(x));
      if (next) startFill(next.platform);
    };
    showProgress();
    // Platformlar sırayla senkronlanır; hepsi günlüğe düşene kadar izle (~4 dk)
    for (let i = 0; i < 80; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      await sync.load(true);
      showProgress();
      const done = sync.linked.value.every(isDone);
      if (done) {
        notice.value = tx("panel.sync.allDone");
        return;
      }
    }
    notice.value = tx("panel.sync.slow");
  } finally {
    stopFill();
    syncingAll.value = false;
    now.value = Date.now();
  }
}

/* ── Connector sürümü ── */
const latestVersion = ref<string | null>(null);
const updating = ref(false);
const updateMsg = ref("");
const outdated = computed(
  () =>
    !!local.value?.ok &&
    !!latestVersion.value &&
    compareVersions(local.value.version || "0.0.0", latestVersion.value) < 0,
);

/*
 * "Güncellemeleri kontrol et". 1.0.1+ uygulamaya kendisi sorar (yeni sürüm varsa arka planda iner);
 * daha eski sürümde sitenin bildiği son sürümle karşılaştırılır.
 */
type AppPhase = "idle" | "checking" | "latest" | "available" | "downloading" | "ready" | "error";
const appPhase = ref<AppPhase>("idle");
const appNext = ref("");
const appPercent = ref(0);

function readUpdate(u: ConnectorLocalHealth["update"]): AppPhase | null {
  if (!u) return null;
  if (u.version) appNext.value = u.version;
  appPercent.value = Math.round(u.percent || 0);
  if (u.state === "checking") return "checking";
  if (u.state === "latest") return "latest";
  if (u.state === "downloading") return "downloading";
  if (u.state === "downloaded") return "ready";
  if (u.state === "error") return "error";
  return null;
}

/** Uygulama arka planda zaten indirdiyse ya da site daha yeni sürüm biliyorsa düğme hemen ona döner */
watch([local, latestVersion], () => {
  if (appPhase.value !== "idle") return;
  const seen = readUpdate(local.value?.update ?? null);
  if (seen === "ready" || seen === "downloading") appPhase.value = seen;
  else if (outdated.value) {
    appNext.value = latestVersion.value || "";
    appPhase.value = "available";
  }
});

let appPoll = false;
async function checkAppUpdate() {
  updateMsg.value = "";
  appPhase.value = "checking";
  if (!local.value?.canCheckUpdate) {
    const latest = await $fetch<{ version: string | null }>("/api/connector/latest").catch(() => null);
    latestVersion.value = latest?.version || latestVersion.value;
    if (!latest?.version) appPhase.value = "error";
    else if (outdated.value) {
      appNext.value = latest.version;
      appPhase.value = "available";
    } else appPhase.value = "latest";
    return;
  }
  const first = await requestConnectorLocalUpdateCheck();
  if (!first) {
    appPhase.value = "error";
    return;
  }
  appPhase.value = readUpdate(first) || "checking";
  if (appPoll) return;
  appPoll = true;
  try {
    // Kontrol birkaç saniye, indirme birkaç dakika sürer
    for (let i = 0; i < 200 && (appPhase.value === "checking" || appPhase.value === "downloading"); i++) {
      await new Promise((r) => setTimeout(r, 1500));
      forgetConnectorLocalState();
      const h = await pingConnectorLocal(1500);
      if (!h?.ok) continue;
      local.value = h;
      appPhase.value = readUpdate(h.update ?? null) || appPhase.value;
    }
  } finally {
    appPoll = false;
  }
}

async function updateConnector() {
  // Eski sürümlerde (0.2.2 ve öncesi) uzaktan güncelleme yok → kurulum dosyası
  if (!local.value?.canUpdate) {
    window.location.href = "/api/connector/download";
    return;
  }
  updating.value = true;
  updateMsg.value = tx("panel.sync.updating");
  const from = local.value.version || "";
  const res = await requestConnectorLocalUpdate();
  if (!res?.ok) {
    updating.value = false;
    updateMsg.value = tx("panel.sync.updateFail");
    return;
  }
  // İndirme + sessiz kurulum + yeniden başlama: birkaç dakika sürebilir
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    try {
      sessionStorage.removeItem("npmrg.connector.localAgent");
    } catch {}
    const h = await pingConnectorLocal(1500);
    if (h?.ok && h.version && compareVersions(h.version, from) > 0) {
      local.value = h;
      updating.value = false;
      updateMsg.value = tx("panel.sync.updated").replace("{v}", h.version);
      // Yeni sürüm açılır açılmaz senkronlar; günlüğü birkaç kez tazele
      for (let k = 0; k < 6; k++) {
        await new Promise((r) => setTimeout(r, 10_000));
        await sync.load(true);
      }
      return;
    }
    if (h?.update?.state === "error") break;
  }
  updating.value = false;
  updateMsg.value = tx("panel.sync.updateSlow");
}
onBeforeUnmount(() => {
  if (clock) clearInterval(clock);
  stopFill();
  stopProbing();
  document.removeEventListener("visibilitychange", onVisible);
});

async function refresh() {
  notice.value = "";
  await Promise.all([sync.load(true), local.value?.ok ? null : probeLocal()]);
  now.value = Date.now();
}

const PLAT_META: Record<
  ConnectorSyncPlatform,
  { name: string; icon: string; href: string }
> = {
  epic: { name: "Epic Games", icon: EPIC_GAMES_ICON, href: "/dashboard/platforms/epic" },
  nintendo: {
    name: "Nintendo",
    icon: "mdi-nintendo-switch",
    href: "/dashboard/platforms/nintendo",
  },
  ubisoft: { name: "Ubisoft", icon: "mdi-ubisoft", href: "/dashboard/platforms/ubisoft" },
};

/** Connector'ın son çalışması: gönderim veya "değişiklik yok" kontrolü */
function lastRunMs(p: LinkedInfo) {
  return Math.max(p.lastCheckAtMs || 0, p.lastUploadAtMs || 0) || null;
}

type Health = "ok" | "late" | "error" | "never";
function health(p: LinkedInfo): Health {
  const last = lastRunMs(p);
  if (!last) return "never";
  if (p.lastStatus === "error") return "error";
  // Aralığın 2 katı + 10 dk pay: bir tur kaçırmak normal (bilgisayar uykuda vb.)
  const grace = CONNECTOR_SYNC_EVERY_MS[p.platform] * 2 + 10 * 60 * 1000;
  return now.value - last > grace ? "late" : "ok";
}

const HEALTH_ICON: Record<Health, string> = {
  ok: "mdi-check-circle",
  late: "mdi-clock-alert-outline",
  error: "mdi-alert-circle",
  never: "mdi-help-circle-outline",
};

function intl() {
  return locale.value === "en" ? "en-GB" : "tr-TR";
}

function relative(ms: number | null) {
  if (!ms) return tx("panel.sync.never");
  const diff = Math.max(0, now.value - ms);
  const min = Math.round(diff / 60_000);
  const rtf = new Intl.RelativeTimeFormat(intl(), { numeric: "auto" });
  if (min < 1) return tx("panel.sync.justNow");
  if (min < 60) return rtf.format(-min, "minute");
  const h = Math.round(min / 60);
  if (h < 48) return rtf.format(-h, "hour");
  return rtf.format(-Math.round(h / 24), "day");
}

function absolute(ms: number | null) {
  if (!ms) return "";
  return new Date(ms).toLocaleString(intl(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const STATUS_ICON: Record<ConnectorSyncLogEntry["status"], string> = {
  uploaded: "mdi-cloud-upload-outline",
  unchanged: "mdi-check",
  error: "mdi-alert-outline",
};

/** Günlük satırının açıklaması: "37 oyun · tüm başarımlar ve oynama saatleri tarandı…" */
function rowDetail(platform: ConnectorSyncPlatform, e: ConnectorSyncLogEntry) {
  const scope = tx(
    platform !== "epic" ? "panel.sync.scopePlaytime" : "panel.sync.scopeFull",
  );
  const tail = tx(
    e.status === "uploaded" ? "panel.sync.detailUploaded" : "panel.sync.detailUnchanged",
  ).replace("{scope}", scope);
  return e.count != null
    ? `${tx("panel.sync.rowGames").replace("{n}", String(e.count))} · ${tail}`
    : tail.charAt(0).toLocaleUpperCase(intl()) + tail.slice(1);
}

const localHas = (p: ConnectorSyncPlatform) =>
  !!local.value?.ok && (local.value.platforms || []).includes(p);

async function syncNow(p: LinkedInfo) {
  notice.value = "";
  syncingPlat.value = p.platform;
  try {
    const before = lastRunMs(p) || 0;
    const res = await requestConnectorLocalSync(p.platform, {
      lastSyncAtMs: before,
    });
    if (!res) {
      notice.value = tx("panel.sync.localUnavailable");
      return;
    }
    if (res.skipped) {
      notice.value = tx("panel.sync.cooldown");
      return;
    }
    startFill(p.platform);
    // Connector bitince günlüğe yeni kayıt düşer
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      await sync.load(true);
      const fresh = sync.linked.value.find((x) => x.platform === p.platform);
      if (fresh && (lastRunMs(fresh) || 0) > before) {
        finishFill(p.platform);
        notice.value = tx("panel.sync.done");
        return;
      }
    }
    notice.value = tx("panel.sync.slow");
  } finally {
    stopFill();
    syncingPlat.value = null;
    now.value = Date.now();
  }
}
</script>

<template>
  <div class="sy">
    <header class="sy__head">
      <div>
        <PanelPageTitle :text="tx('panel.sync.title')" />
      </div>
      <div class="sy__head-actions">
      <button
        v-if="canSyncAll"
        type="button"
        class="sy__btn sy__btn--accent"
        :disabled="syncingAll || !!syncingPlat"
        @click="syncAll"
      >
        <v-icon icon="mdi-sync" size="18" :class="{ sy__spin: syncingAll }" />
        {{ syncingAll ? tx("panel.sync.syncing") : tx("panel.sync.syncAll") }}
      </button>
      <button
        type="button"
        class="sy__btn"
        :disabled="sync.loading.value"
        @click="refresh"
      >
        <v-icon
          icon="mdi-refresh"
          size="18"
          :class="{ 'sy__spin': sync.loading.value }"
        />
        {{ tx("panel.sync.refresh") }}
      </button>
      </div>
    </header>

    <p v-if="notice" class="sy__notice" role="status">{{ notice }}</p>

    <div
      v-if="connectorMissing"
      class="sy-update sy-update--warn"
      role="status"
    >
      <v-icon icon="mdi-lan-disconnect" size="20" />
      <div class="sy-update__text">
        <strong>{{ tx("panel.sync.localOff") }}</strong>
        <span>{{ tx("panel.sync.missingHint") }}</span>
      </div>
      <a class="sy__btn" href="/api/connector/download">
        <v-icon icon="mdi-download" size="17" />
        {{ tx("panel.sync.download") }}
      </a>
    </div>

    <section v-if="local?.ok" class="sy-update sy-app" :class="{ 'sy-app--new': appPhase === 'available' || appPhase === 'ready' }" aria-labelledby="sy-app-title">
      <v-icon :icon="appPhase === 'latest' ? 'mdi-check-circle-outline' : 'mdi-update'" size="20" />
      <div class="sy-update__text">
        <strong id="sy-app-title">{{ tx("panel.sync.app") }} · v{{ local.version || "?" }}</strong>
        <span role="status">
          <template v-if="updateMsg">{{ updateMsg }}</template>
          <template v-else-if="appPhase === 'checking'">{{ tx("panel.sync.checking") }}</template>
          <template v-else-if="appPhase === 'latest'">{{ tx("panel.sync.latest") }}</template>
          <template v-else-if="appPhase === 'available'">{{ tx("panel.sync.available").replace("{v}", appNext) }} {{ tx("panel.sync.outdatedHint") }}</template>
          <template v-else-if="appPhase === 'downloading'">{{ tx("panel.sync.downloadingV").replace("{v}", appNext).replace("{p}", String(appPercent)) }}</template>
          <template v-else-if="appPhase === 'ready'">{{ tx("panel.sync.ready").replace("{v}", appNext) }}</template>
          <template v-else-if="appPhase === 'error'">{{ tx("panel.sync.checkFail") }}</template>
          <template v-else>{{ tx("panel.sync.appHint") }}</template>
        </span>
        <i v-if="appPhase === 'downloading'" class="sy-app__bar" role="progressbar" :aria-label="tx('panel.sync.app')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="appPercent"><u :style="{ width: `${appPercent}%` }" /></i>
      </div>
      <button
        v-if="appPhase === 'available' || appPhase === 'ready' || updating"
        type="button"
        class="sy__btn sy__btn--accent"
        :disabled="updating"
        @click="updateConnector"
      >
        <v-icon icon="mdi-download" size="17" :class="{ sy__spin: updating }" />
        {{ updating ? tx("panel.sync.updatingShort") : appPhase === "ready" ? tx("panel.sync.install") : tx("panel.sync.update") }}
      </button>
      <button
        v-else
        type="button"
        class="sy__btn"
        :disabled="appPhase === 'checking' || appPhase === 'downloading'"
        @click="checkAppUpdate"
      >
        <v-icon icon="mdi-refresh" size="17" :class="{ sy__spin: appPhase === 'checking' }" />
        {{ appPhase === "checking" ? tx("panel.sync.checking") : tx("panel.sync.check") }}
      </button>
    </section>

    <div
      v-if="!sync.loaded.value && sync.loading.value"
      class="sy__grid"
      aria-busy="true"
    >
      <div v-for="n in 2" :key="n" class="sy-card sy-card--skel" />
    </div>

    <p v-else-if="sync.error.value" class="sy__empty">
      {{ tx("panel.sync.loadFail") }}
    </p>

    <div v-else-if="!sync.linked.value.length" class="sy__empty">
      <v-icon icon="mdi-link-variant-off" size="28" />
      <p>{{ tx("panel.sync.none") }}</p>
      <div class="sy__empty-links">
        <NuxtLink to="/dashboard/platforms/epic">Epic Games</NuxtLink>
        <NuxtLink to="/dashboard/platforms/nintendo">Nintendo</NuxtLink>
        <NuxtLink to="/dashboard/platforms/ubisoft">Ubisoft</NuxtLink>
      </div>
    </div>

    <template v-else>
      <div class="sy__grid">
        <article
          v-for="p in sync.linked.value"
          :key="p.platform"
          class="sy-card"
          :data-plat="p.platform"
          :data-health="health(p)"
          :class="{ 'sy-card--fill': fill[p.platform] != null, 'sy-card--active': activePlat === p.platform }"
          :style="{ '--fill': `${fill[p.platform] ?? 100}%` }"
          :aria-busy="fill[p.platform] != null"
        >
          <div class="sy-card__top">
            <NuxtLink :to="PLAT_META[p.platform].href" class="sy-card__plat">
              <span class="sy-card__ico">
                <v-icon :icon="PLAT_META[p.platform].icon" size="20" />
              </span>
              {{ PLAT_META[p.platform].name }}
            </NuxtLink>
            <span v-if="fill[p.platform] != null && fill[p.platform] !== 100" class="sy-badge">
              <v-icon :icon="activePlat === p.platform ? 'mdi-sync' : 'mdi-timer-sand'" size="15" :class="{ sy__spin: activePlat === p.platform }" />
              {{ activePlat === p.platform ? tx("panel.sync.syncing") : tx("panel.sync.queued") }}
            </span>
            <span v-else class="sy-badge" :data-health="health(p)">
              <v-icon :icon="HEALTH_ICON[health(p)]" size="15" />
              {{ tx(`panel.sync.health.${health(p)}`) }}
            </span>
          </div>

          <div class="sy-card__main">
            <span class="sy-card__label">{{ tx("panel.sync.lastRun") }}</span>
            <strong class="sy-card__when">{{ relative(lastRunMs(p)) }}</strong>
            <time
              v-if="lastRunMs(p)"
              class="sy-card__abs"
              :datetime="new Date(lastRunMs(p)!).toISOString()"
            >
              {{ absolute(lastRunMs(p)) }}
            </time>
          </div>

          <p v-if="health(p) === 'error' && p.lastError" class="sy-card__err">
            <v-icon icon="mdi-alert-outline" size="16" />
            {{ p.lastError }}
          </p>
          <p v-else-if="health(p) === 'late' && !connectorMissing" class="sy-card__warn">
            {{ tx("panel.sync.lateHint") }}
          </p>

          <p v-if="p.platform === 'nintendo'" class="sy-card__note">
            <v-icon icon="mdi-information-outline" size="15" />
            {{ tx("panel.sync.nintendoDelay") }}
          </p>

          <div class="sy-card__actions">
            <button
              v-if="localHas(p.platform)"
              type="button"
              class="sy__btn sy__btn--accent"
              :disabled="!!syncingPlat || syncingAll"
              @click="syncNow(p)"
            >
              <v-icon
                icon="mdi-sync"
                size="17"
                :class="{ 'sy__spin': syncingPlat === p.platform }"
              />
              {{
                syncingPlat === p.platform
                  ? tx("panel.sync.syncing")
                  : tx("panel.sync.syncNow")
              }}
            </button>
            <dl class="sy-card__facts">
              <div>
                <dt>{{ tx("panel.sync.lastUpload") }}</dt>
                <dd :title="absolute(p.lastUploadAtMs)">
                  {{ relative(p.lastUploadAtMs) }}
                </dd>
              </div>
              <div>
                <dt>{{ tx("panel.sync.games") }}</dt>
                <dd>{{ p.gameCount }}</dd>
              </div>
              <div v-if="p.devices[0]">
                <dt>{{ tx("panel.sync.device") }}</dt>
                <dd :title="p.devices[0].name">{{ p.devices[0].name }}</dd>
              </div>
            </dl>
          </div>
        </article>
      </div>

      <section
        v-for="p in sync.linked.value.filter((x) => x.entries.length)"
        :key="`log-${p.platform}`"
        class="sy-log"
      >
        <h2 class="sy-log__title">
          <v-icon :icon="PLAT_META[p.platform].icon" size="17" />
          {{ tx("panel.sync.logTitle").replace("{p}", PLAT_META[p.platform].name) }}
        </h2>
        <div class="sy-log__days">
          <div class="sy-log__day">
            <ul>
              <li
                v-for="e in p.entries"
                :key="`${e.atMs}-${e.status}`"
                class="sy-row"
                :data-status="e.status"
              >
                <span class="sy-row__dot" aria-hidden="true">
                  <v-icon :icon="STATUS_ICON[e.status]" size="16" />
                </span>
                <div class="sy-row__body">
                  <strong>{{ tx(`panel.sync.status.${e.status}`) }}</strong>
                  <span v-if="e.status !== 'error'" class="sy-row__meta">
                    {{ rowDetail(p.platform, e) }}
                  </span>
                  <p v-if="e.message" class="sy-row__msg">{{ e.message }}</p>
                </div>
                <div class="sy-row__side">
                  <time class="sy-row__time" :datetime="new Date(e.atMs).toISOString()">
                    {{ absolute(e.atMs) }}
                  </time>
                  <span v-if="e.trigger" class="sy-row__tag">
                    {{ tx(`panel.sync.trigger.${e.trigger}`) }}
                  </span>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </section>

    </template>
  </div>
</template>

<style scoped>
.sy {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
  max-width: max(72rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 0.25rem 2rem;
}
.sy__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.sy__head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.sy__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.9rem;
  border-radius: 10px;
  border: 1px solid var(--panel-border, rgb(148 163 184 / 0.2));
  background: var(--panel-soft, rgb(255 255 255 / 0.04));
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;
}
.sy__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.sy__btn--accent {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 14%, transparent);
  color: var(--panel-accent, #69f0ae);
}
.sy__spin {
  animation: sy-spin 0.9s linear infinite;
}
@keyframes sy-spin {
  to {
    transform: rotate(360deg);
  }
}
.sy__notice {
  margin: 0;
  padding: 0.65rem 0.9rem;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 30%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, transparent);
  font-size: 0.86rem;
}
.sy__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  padding: 2rem 1rem;
  border-radius: 16px;
  border: 1px dashed var(--panel-border, rgb(148 163 184 / 0.25));
  color: var(--panel-muted, #94a3b8);
  text-align: center;
}
.sy__empty p {
  margin: 0;
}
.sy__empty-links {
  display: flex;
  gap: 0.75rem;
}
.sy__empty-links a {
  color: var(--panel-accent, #69f0ae);
  font-weight: 700;
  text-decoration: none;
}
.sy__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 1rem;
}

/* ── Platform kartı ── */
.sy-card {
  --plat: #94a3b8;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.9rem 1rem;
  border-radius: 16px;
  border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.16));
  background:
    radial-gradient(
      110% 80% at 0% 0%,
      color-mix(in srgb, var(--plat) 12%, transparent),
      transparent 60%
    ),
    var(--panel-card, #0c1220);
}
/* Senkron: renkli kartın üstünde siyah beyaz örtü; sol kenarı ilerledikçe renk açılır */
.sy-card {
  position: relative;
  overflow: hidden;
}
.sy-card--fill::after {
  content: "";
  position: absolute;
  inset: 0 0 0 var(--fill);
  pointer-events: none;
  backdrop-filter: grayscale(1) brightness(0.72);
  -webkit-backdrop-filter: grayscale(1) brightness(0.72);
  transition: left 0.45s linear;
}
.sy-card--active::after {
  border-left: 2px solid color-mix(in srgb, #34d399 var(--gk), var(--gb));
  box-shadow: -10px 0 22px color-mix(in srgb, rgb(52 211 153 / 0.45) var(--gk), rgb(37 99 235 / 0.45));
}
@media (prefers-reduced-motion: reduce) {
  .sy-card--fill::after {
    transition: none;
  }
}
.sy-card[data-plat="epic"] {
  --plat: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
}
.sy-card[data-plat="nintendo"] {
  --plat: #e60012;
}
.sy-card[data-plat="ubisoft"] {
  --plat: #3b82f6;
}
.sy-card--skel {
  min-height: 15rem;
  animation: sy-pulse 1.3s ease-in-out infinite;
}
@keyframes sy-pulse {
  50% {
    opacity: 0.55;
  }
}
.sy-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.sy-card__plat {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: var(--panel-text, #e8eef7);
  font-weight: 800;
  font-size: 1rem;
  text-decoration: none;
}
.sy-card__ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.9rem;
  height: 1.9rem;
  border-radius: 9px;
  color: var(--plat);
  background: color-mix(in srgb, var(--plat) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--plat) 30%, transparent);
}
.sy-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 800;
  border: 1px solid currentColor;
}
.sy-badge[data-health="ok"] {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
  background: rgb(52 211 153 / 0.1);
}
.sy-badge[data-health="late"] {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
  background: rgb(251 191 36 / 0.1);
}
.sy-badge[data-health="error"] {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
  background: rgb(248 113 113 / 0.1);
}
.sy-badge[data-health="never"] {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
.sy-card__main {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.sy-card__label {
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}
.sy-card__when {
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(1.3rem, 2.6vw, 1.6rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.1;
  color: var(--panel-text, #e8eef7);
}
.sy-card[data-health="ok"] .sy-card__when {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}
.sy-card[data-health="late"] .sy-card__when {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}
.sy-card[data-health="error"] .sy-card__when {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
}
.sy-card__abs {
  font-size: 0.8rem;
  color: var(--panel-muted, #94a3b8);
}
.sy-card__err,
.sy-card__warn {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin: 0;
  padding: 0.4rem 0.6rem;
  border-radius: 9px;
  font-size: 0.78rem;
  line-height: 1.4;
}
.sy-card__err {
  color: color-mix(in oklab, #fecaca var(--ck), #90474a);
  background: rgb(248 113 113 / 0.1);
  border: 1px solid rgb(248 113 113 / 0.3);
}
.sy-card__warn {
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
  background: rgb(251 191 36 / 0.08);
  border: 1px solid rgb(251 191 36 / 0.28);
}
/* Kartın sağ altı: son gönderim · oyun · cihaz */
.sy-card__facts {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem 1.4rem;
  margin: 0 0 0 auto;
  text-align: right;
}
.sy-card__facts div {
  min-width: 0;
  max-width: 100%;
}
.sy-card__facts dt {
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}
.sy-card__facts dd {
  margin: 0.1rem 0 0;
  font-size: 0.86rem;
  font-weight: 800;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sy-card__note {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.45;
  color: var(--panel-muted, #94a3b8);
}
.sy-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: auto;
  padding-top: 0.65rem;
  border-top: 1px solid var(--panel-border, rgb(148 163 184 / 0.12));
}

/* ── Günlük ── */
.sy-log {
  padding: 1rem 1.2rem;
  border-radius: 16px;
  border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.16));
  background: var(--panel-card, #0c1220);
}
.sy-log__title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0 0 0.75rem;
  font-size: 0.8rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}
.sy-log__empty {
  margin: 0;
  font-size: 0.86rem;
  color: var(--panel-muted, #94a3b8);
}
.sy-log__days {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  max-height: 32rem;
  overflow-y: auto;
  padding-right: 0.25rem;
}
.sy-log__day h3 {
  margin: 0 0 0.35rem;
  font-size: 0.76rem;
  font-weight: 800;
  color: var(--panel-text, #e8eef7);
}
.sy-log__day ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.sy-row {
  --c: #94a3b8;
  display: grid;
  grid-template-columns: 2.1rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: 0.65rem 0.85rem;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--c) 22%, transparent);
  background: color-mix(in srgb, var(--c) 6%, transparent);
}
.sy-row[data-status="uploaded"] {
  --c: color-mix(in srgb, #34d399 var(--gk), var(--gb));
}
.sy-row[data-status="unchanged"] {
  --c: #60a5fa;
}
.sy-row[data-status="error"] {
  --c: #f87171;
}
.sy-row__dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.1rem;
  height: 2.1rem;
  border-radius: 999px;
  color: var(--c);
  background: color-mix(in srgb, var(--c) 14%, var(--panel-card, #0c1220));
  border: 1px solid color-mix(in srgb, var(--c) 40%, transparent);
}
.sy-row__body {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}
.sy-row__body strong {
  font-size: 0.9rem;
  color: var(--c);
}
.sy-row__meta {
  font-size: 0.8rem;
  line-height: 1.4;
  color: var(--panel-text, #e8eef7);
}
.sy-row__side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.25rem;
}
.sy-row__time {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
  font-variant-numeric: tabular-nums;
}
.sy-row__tag {
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
  border: 1px solid var(--panel-border, rgb(148 163 184 / 0.2));
}
.sy-row__msg {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.4;
  color: color-mix(in oklab, #fecaca var(--ck), #90474a);
}
.sy-update {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border-radius: 14px;
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  background: rgb(96 165 250 / 0.08);
  border: 1px solid rgb(96 165 250 / 0.3);
}
.sy-update__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  font-size: 0.82rem;
  color: var(--panel-text, #e8eef7);
}
.sy-update__text strong {
  font-size: 0.9rem;
}
.sy-update--warn {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
  background: rgb(251 191 36 / 0.07);
  border-color: rgb(251 191 36 / 0.3);
}
.sy-update .sy__btn {
  text-decoration: none;
  white-space: nowrap;
}
.sy-app {
  color: var(--panel-muted, #9fb0c4);
  background: var(--panel-card, rgb(255 255 255 / 0.03));
  border-color: var(--panel-card-border, rgb(148 163 184 / 0.22));
}
.sy-app--new {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  background: rgb(96 165 250 / 0.08);
  border-color: rgb(96 165 250 / 0.3);
}
.sy-app__bar {
  display: block;
  overflow: hidden;
  height: 5px;
  margin-top: 0.4rem;
  border-radius: 9px;
  background: rgb(148 163 184 / 0.22);
}
.sy-app__bar u {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--panel-accent, #6ee7b7);
  transition: width 0.4s ease;
}
@media (max-width: 600px) {
  .sy-update {
    flex-wrap: wrap;
  }
  .sy-update__text {
    flex-basis: calc(100% - 2rem);
  }
  .sy-update .sy__btn {
    flex: 1 1 100%;
    justify-content: center;
  }
}

/* Açık tema: koyu renkli metinler */
.panel-shell[data-theme="light"] .sy-card__err {
  color: #991b1b;
}
.panel-shell[data-theme="light"] .sy-card__warn {
  color: #92400e;
}
.panel-shell[data-theme="light"] .sy-row__msg {
  color: #b91c1c;
}
.panel-shell[data-theme="light"] .sy-card[data-plat="epic"] {
  --plat: #334155;
}
.panel-shell[data-theme="light"] .sy-card[data-health="ok"] .sy-card__when,
.panel-shell[data-theme="light"] .sy-badge[data-health="ok"] {
  color: #047857;
}
.panel-shell[data-theme="light"] .sy-card[data-health="late"] .sy-card__when,
.panel-shell[data-theme="light"] .sy-badge[data-health="late"] {
  color: #92400e;
}
.panel-shell[data-theme="light"] .sy-card[data-health="error"] .sy-card__when,
.panel-shell[data-theme="light"] .sy-badge[data-health="error"] {
  color: #b91c1c;
}
.panel-shell[data-theme="light"] .sy-row[data-status="uploaded"] {
  --c: #2563eb;
}
.panel-shell[data-theme="light"] .sy-row[data-status="unchanged"] {
  --c: #1d4ed8;
}
.panel-shell[data-theme="light"] .sy-row[data-status="error"] {
  --c: #b91c1c;
}
.panel-shell[data-theme="light"] .sy-card--fill::after {
  backdrop-filter: grayscale(1) brightness(0.88);
  -webkit-backdrop-filter: grayscale(1) brightness(0.88);
}
</style>
