<script setup lang="ts">
import EpicLibraryHub from "~/components/panel/EpicLibraryHub.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PlatformManage from "~/components/panel/PlatformManage.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import PlatformConnectHero from "~/components/platforms/PlatformConnectHero.vue";
import { usePlatformImport } from "~/composables/platforms/usePlatformImport";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";
import {
  exportRowsCsv,
  importTemplateCsv,
  parsePlatformImport,
  secondsToHours,
  IMPORT_LIMITS,
  type ImportParseResult,
  type ImportPlatform,
} from "~/utils/platforms/platformImport";
import { compareVersions, forgetConnectorLocalState, pingConnectorLocal, requestConnectorLocalSync } from "~/utils/platforms/connectorLocal";
import { desktopApp, type EpicStep } from "~/utils/desktop/desktopApp";

const props = defineProps<{
  platform: ImportPlatform;
  title: string;
  icon: string;
}>();

const { tx, locale } = useAppLocale();
const imp = usePlatformImport(props.platform);

const pasteText = ref("");
const fileName = ref("");
const preview = ref<ImportParseResult | null>(null);
const notice = ref("");
const filter = ref("");
const visible = ref(100);

const isNintendo = computed(() => props.platform === "nintendo");
const isUbisoft = computed(() => props.platform === "ubisoft");

const fmt = (key: string, vars: Record<string, string | number> = {}) =>
  Object.entries(vars).reduce(
    (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
    tx(key)
  );

const nf = computed(() =>
  new Intl.NumberFormat(locale.value === "en" ? "en-US" : "tr-TR", {
    maximumFractionDigits: 1,
  })
);

const hoursLabel = (sec: number | null | undefined) => {
  const h = secondsToHours(sec);
  return h == null ? "—" : `${nf.value.format(h)} ${tx("panel.import.hourUnit")}`;
};

const systemLabel = (s: string) =>
  s === "switch"
    ? "Switch"
    : s === "switch2"
      ? "Switch 2"
      : s
        ? tx("panel.import.systemUnknown")
        : "";

const filtered = computed(() => {
  const q = filter.value.trim().toLowerCase();
  const list = [...imp.games.value].sort((a, b) =>
    a.title.localeCompare(b.title, locale.value === "en" ? "en" : "tr")
  );
  return q ? list.filter((g) => g.title.toLowerCase().includes(q)) : list;
});

const stats = imp.stats;

const pair = ref<{ code: string; expiresAtMs: number } | null>(null);
const origin = computed(() => (import.meta.client ? window.location.origin : ""));
/** Tek satır: companion klasöründe çalışır (PowerShell/bash). Epic: kurulum + giriş + eşleştirme + senkron + görev */
const oneLineCmd = computed(() =>
  pair.value
    ? `node npmrungame-companion.mjs ${props.platform === "epic" ? "setup epic" : "pair"} --server ${origin.value} --code ${pair.value.code}`
    : ""
);
/** Masaüstü Connector: derin bağlantı ile uygulamayı açar ve eşleştirme kodunu iletir */
const CONNECTOR_DOWNLOAD_URL = "/api/connector/download";
const connectorLink = computed(() =>
  pair.value
    ? `npmrungame://pair?code=${encodeURIComponent(pair.value.code)}&server=${encodeURIComponent(origin.value)}`
    : ""
);
const heroIcon = computed(() => ({ epic: EPIC_GAMES_ICON, nintendo: "mdi-nintendo-switch", ubisoft: "mdi-ubisoft" })[props.platform]);
const wizard = ref(false);
const copied = ref(false);
const connectedNow = ref(false);
/** Yeni bir cihaz eşleşti (Connector/komut kodu kullandı) → yükleyicide 2. adıma geçilir */
const devicePaired = ref(false);
let pollTimer: ReturnType<typeof setInterval> | null = null;

/** Connector bu bilgisayarda yok → kurulum dosyası otomatik indirilir, kurulumdan sonra uygulama tekrar açılır */
const needInstall = ref(false);
/** Otomatik açma sonuç vermezse elle aç / indir seçenekleri görünür */
const showFallback = ref(false);
let launchTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setInterval> | null = null;

function clearLaunch() {
  if (launchTimer) clearTimeout(launchTimer);
  if (retryTimer) clearInterval(retryTimer);
  launchTimer = null;
  retryTimer = null;
}

/** npmrungame:// bağlantısını açar. Uygulama/izin penceresi açılırsa sayfa odağı kaybeder → true */
function openProtocol(): Promise<boolean> {
  return new Promise((resolve) => {
    if (!connectorLink.value) return resolve(false);
    let opened = false;
    const mark = () => {
      opened = true;
    };
    const onVis = () => {
      if (document.hidden) opened = true;
    };
    window.addEventListener("blur", mark);
    document.addEventListener("visibilitychange", onVis);
    const a = document.createElement("a");
    a.href = connectorLink.value;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      window.removeEventListener("blur", mark);
      document.removeEventListener("visibilitychange", onVis);
      resolve(opened);
    }, 2500);
  });
}

/** `download` özniteliği: dosya yoksa sayfa değişmez, sadece indirme başarısız olur */
function downloadInstaller() {
  const a = document.createElement("a");
  a.href = CONNECTOR_DOWNLOAD_URL;
  a.download = "npmrungame-Setup.exe";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function autoLaunch() {
  clearLaunch();
  needInstall.value = false;
  showFallback.value = false;
  const t0 = Date.now();
  const opened = await openProtocol();
  if (opened || devicePaired.value) {
    // Connector açıldı → Nintendo Account girişi + senkron dakikalar sürebilir.
    // Eski sürüm varsayıp Setup indirme: kullanıcıyı "sürekli indiriyor" döngüsüne sokuyordu.
    // Takılırsa sadece yedek / elle güncelle butonunu göster.
    launchTimer = setTimeout(() => {
      if (devicePaired.value || connectedNow.value) return;
      showFallback.value = true;
    }, isNintendo.value ? 45_000 : 15_000);
    return;
  }
  // Protocol açılmadı → kurulu değil say, Setup indir
  needInstall.value = true;
  downloadInstaller();
  launchTimer = setTimeout(() => {
    if (!devicePaired.value) showFallback.value = true;
  }, 25_000);
  retryTimer = setInterval(async () => {
    if (devicePaired.value || connectedNow.value || Date.now() - t0 > 10 * 60_000) {
      clearLaunch();
      return;
    }
    if (await openProtocol()) {
      needInstall.value = false;
      clearLaunch();
      // Açıldıktan sonra eşleşme bekle; Setup tekrar indirme
      launchTimer = setTimeout(() => {
        if (devicePaired.value || connectedNow.value) return;
        showFallback.value = true;
      }, isNintendo.value ? 45_000 : 15_000);
    }
  }, 7000);
}

/* ── Masaüstü uygulamasının içindeyken Epic: tek adım, her aşama canlı ── */
const LIVE_STEPS = ["pair", "login", "verify", "sync"] as const;
type LiveStepName = (typeof LIVE_STEPS)[number];
const live = ref<{ step: EpicStep["step"]; at: LiveStepName; error: string; count: number; progress: EpicStep["progress"] } | null>(null);
let offLive: (() => void) | null = null;
const inAppEpic = () => props.platform === "epic" && !!desktopApp()?.epicConnect;

function liveState(s: LiveStepName): "done" | "active" | "error" | "todo" {
  const l = live.value;
  if (!l) return "todo";
  if (l.step === "done") return "done";
  const cur = LIVE_STEPS.indexOf(l.at), me = LIVE_STEPS.indexOf(s);
  if (me < cur) return "done";
  if (me > cur) return "todo";
  return l.step === "error" ? "error" : "active";
}
const liveSyncText = computed(() => {
  const p = live.value?.progress;
  if (!p) return tx("panel.import.live.sync");
  if (p.phase === "achievements" && p.total) return fmt("panel.import.live.ach", { done: p.done || 0, total: p.total });
  if (p.phase === "playtime") return tx("panel.import.live.playtime");
  if (p.phase === "upload") return tx("panel.import.live.upload");
  if (p.phase === "wait" || p.phase === "retry") return tx("panel.import.live.wait");
  return tx("panel.import.live.sync");
});

/** Genel ilerleme (%): kullanıcı her an bir şeyin ilerlediğini görsün */
const livePct = computed(() => {
  const l = live.value;
  if (!l) return 0;
  if (l.step === "done") return 100;
  const base = { pair: 4, login: 12, verify: 32, sync: 42 }[l.at] ?? 0;
  if (l.at !== "sync") return base;
  const p = l.progress;
  if (!p) return 44;
  if (p.phase === "achievements" && p.total) return Math.round(46 + (44 * (p.done || 0)) / p.total);
  if (p.phase === "wait" || p.phase === "retry") return 90;
  if (p.phase === "playtime") return 92;
  if (p.phase === "upload") return 96;
  return 45;
});
/** Geçen süre: ekran donmadı, saat işliyor */
const liveStartedAt = ref(0);
const liveNow = ref(Date.now());
let liveTick: ReturnType<typeof setInterval> | null = null;
watch(
  () => live.value && live.value.step !== "done" && live.value.step !== "error",
  (running) => {
    if (liveTick) clearInterval(liveTick);
    liveTick = running ? setInterval(() => (liveNow.value = Date.now()), 1000) : null;
  }
);
onBeforeUnmount(() => liveTick && clearInterval(liveTick));
const liveElapsed = computed(() => {
  const s = Math.max(0, Math.floor((liveNow.value - liveStartedAt.value) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
});
const liveTitle = computed(() => {
  const l = live.value;
  if (!l) return "";
  if (l.step === "done") return fmt("panel.import.live.done", { n: l.count });
  if (l.step === "error") return tx(`panel.import.live.${l.at}`);
  return l.at === "sync" ? liveSyncText.value : tx(`panel.import.live.${l.at}`);
});

async function startInAppEpic() {
  const app = desktopApp()!;
  liveStartedAt.value = Date.now();
  liveNow.value = Date.now();
  live.value = { step: "pair", at: "pair", error: "", count: 0, progress: null };
  wizard.value = true;
  pair.value = await imp.createPairCode();
  if (!pair.value) {
    live.value = { ...live.value, step: "error", error: tx("panel.import.live.noCode") };
    return;
  }
  offLive?.();
  offLive = app.onEpicStep!((s) => {
    const cur = live.value!;
    const at = (s.step === "error" ? s.at : s.step === "done" ? cur.at : s.step) as LiveStepName;
    live.value = { step: s.step, at: at || cur.at, error: s.error || "", count: s.count ?? cur.count, progress: s.progress ?? (s.step === "sync" ? cur.progress : null) };
    if (s.step === "done") {
      connectedNow.value = true;
      devicePaired.value = true;
      offLive?.();
      offLive = null;
      void imp.loadStatus().then(() => imp.load());
      // Başarı kısa görünür, sonra kart kapanır ve kütüphane yukarı gelir
      setTimeout(() => {
        if (live.value?.step !== "done") return;
        live.value = null;
        wizard.value = false;
        pair.value = null;
      }, 3000);
    }
    if (s.step === "error") {
      offLive?.();
      offLive = null;
    }
  });
  const ok = await app.epicConnect!(pair.value.code).catch(() => false);
  if (!ok) live.value = { ...live.value!, step: "error", error: tx("panel.import.live.noBridge") };
}

/** Ubisoft 1.2.0 ile geldi: eski uygulama kodu boşa harcar, önce güncelleme istenir */
const UBISOFT_MIN_APP = "1.2.0";
const oldApp = ref(false);
async function ubisoftNeedsUpdate() {
  const inApp = desktopApp();
  if (inApp) return compareVersions(inApp.version, UBISOFT_MIN_APP) < 0;
  forgetConnectorLocalState();
  const h = await pingConnectorLocal(1500);
  return !!h?.ok && !h.supports?.includes("ubisoft");
}

async function startConnect() {
  if (inAppEpic()) return startInAppEpic();
  if (isUbisoft.value) {
    oldApp.value = await ubisoftNeedsUpdate();
    if (oldApp.value) return;
  }
  live.value = null;
  connectedNow.value = false;
  devicePaired.value = false;
  copied.value = false;
  await imp.loadStatus();
  const baseline = new Set((status.value?.devices || []).map((d) => d.id));
  pair.value = await imp.createPairCode();
  wizard.value = true;
  if (pair.value) void autoLaunch();
  const startedAt = Date.now();
  const firstSeen = conn.value?.lastSyncAtMs || 0;
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    await imp.loadStatus();
    if ((status.value?.devices || []).some((d) => !baseline.has(d.id))) devicePaired.value = true;
    const last = conn.value?.lastSyncAtMs || 0;
    if (last > firstSeen) {
      devicePaired.value = true;
      connectedNow.value = true;
      if (pollTimer) clearInterval(pollTimer);
      await imp.load();
    } else if (Date.now() - startedAt > 12 * 60_000 && pollTimer) {
      clearInterval(pollTimer);
    }
  }, 2500);
}
async function copyCmd() {
  try {
    await navigator.clipboard.writeText(oneLineCmd.value);
    copied.value = true;
  } catch {}
}
/** Başka sekmede/pencerede (Connector) bağlanıldıysa sayfaya dönünce durumu tazele */
let focusBusy = false;
async function refreshOnFocus() {
  if (focusBusy || document.hidden || !imp.status.value?.companion?.enabled) return;
  focusBusy = true;
  try {
    await imp.loadStatus();
  } finally {
    focusBusy = false;
  }
}
onMounted(() => {
  window.addEventListener("focus", refreshOnFocus);
  document.addEventListener("visibilitychange", refreshOnFocus);
});
/** Senkron tamamlanınca (sayfa yenilenmese de) oyun listesini çek */
watch(
  () => imp.connection.value?.lastSyncAtMs,
  (v, old) => {
    if (v && v !== old) void imp.load();
  }
);
onBeforeUnmount(() => {
  offLive?.();
  if (pollTimer) clearInterval(pollTimer);
  clearLaunch();
  window.removeEventListener("focus", refreshOnFocus);
  document.removeEventListener("visibilitychange", refreshOnFocus);
});
const openAch = ref("");
const showAch = computed(() => props.platform === "epic" && imp.games.value.some((g) => g.achievements));
const achState = (s?: string) =>
  s === "unsupported"
    ? tx("panel.import.achNone")
    : s === "unavailable"
      ? tx("panel.import.achUnavailable")
      : "—";
const status = imp.status;
const conn = imp.connection;
/** Bağlı değil ve sihirbaz kapalı: logolu tanıtım kartı (sayfa başlığı gizlenir) */
const showHero = computed(() => !booting.value && !!status.value?.companion?.enabled && !conn.value && !wizard.value);

async function revoke(id: string) {
  if (!confirm(tx("panel.import.comp.revokeConfirm"))) return;
  await imp.revokeDevice(id);
}
async function disconnectAll() {
  if (!confirm(tx("panel.import.comp.disconnectConfirm"))) return;
  await imp.disconnect();
  pair.value = null;
}
const capLabel = (v?: string) =>
  v ? tx(`panel.import.cap.${v}`) : tx("panel.import.cap.unknown");

const showLibraryHub = computed(
  () => !!status.value?.companion?.enabled && imp.games.value.length > 0
);
const syncText = computed(() =>
  conn.value
    ? fmt("panel.import.comp.last", { when: dateTime(conn.value.lastSyncAtMs), n: conn.value.count })
    : ""
);
const deviceRows = computed(() =>
  (status.value?.devices || []).map((d) => ({ id: d.id, name: d.name, seen: dateTime(d.lastSeenAtMs) }))
);

/** "Aldığımız veriler" satırları: bağlıysa gerçek yetenek durumu, değilse bağlanınca */
const dataRows = computed(() => {
  const keys = props.platform !== "epic"
    ? ["library", "playtime", "lastPlayed"]
    : ["library", "achievements", "playtime", "lastPlayed"];
  const caps = (conn.value?.capabilities || {}) as Record<string, string>;
  return keys.map((k) => ({
    k,
    value: conn.value
      ? tx(`panel.import.data.state.${["known", "unsupported", "unavailable"].includes(caps[k] || "") ? caps[k] : "unknown"}`)
      : tx("panel.import.data.afterConnect"),
  }));
});

/** Durum + kütüphane gelene kadar iskelet göster (aksi halde eski "manuel içe aktar" ekranı yanıp söner) */
const booting = ref(true);
let booted = false;
const pageSyncHint = ref("");

/** Connector tepsideyse sayfa açılışında sessiz senkron (Epic + Nintendo) */
async function triggerLocalPageSync() {
  if (!status.value?.companion?.enabled || !conn.value) return;
  const before = Number(conn.value.lastSyncAtMs || 0);
  const res = await requestConnectorLocalSync(props.platform, {
    lastSyncAtMs: before,
  });
  if (!res || res.skipped || !res.started) {
    pageSyncHint.value = "";
    return;
  }
  pageSyncHint.value = tx("panel.import.comp.localSyncing");
  // Senkron bitince lastSyncAtMs artar → mevcut watch listeyi yeniler
  for (let i = 0; i < 45; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    await imp.loadStatus();
    const after = Number(imp.connection.value?.lastSyncAtMs || 0);
    if (after > before) {
      pageSyncHint.value = tx("panel.import.comp.localSynced");
      setTimeout(() => {
        pageSyncHint.value = "";
      }, 4000);
      return;
    }
  }
  pageSyncHint.value = "";
}

async function boot() {
  if (booted) return;
  booted = true;
  try {
    await Promise.allSettled([imp.load(), imp.loadStatus()]);
    void triggerLocalPageSync();
  } finally {
    booting.value = false;
  }
}
onMounted(() => {
  // Oturum (uid) hazır olunca yükle; hazır olmazsa 6 sn sonra iskeleti kapat
  if (imp.uid.value) boot();
  else {
    const stop = watch(imp.uid, (v) => {
      if (v) {
        stop();
        boot();
      }
    });
    setTimeout(() => {
      stop();
      if (!booted) {
        booted = true;
        booting.value = false;
      }
    }, 6000);
  }
});

function resetPreview() {
  preview.value = null;
  fileName.value = "";
}

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  notice.value = "";
  if (!file) return;
  if (file.size > IMPORT_LIMITS.maxBytes) {
    preview.value = {
      ok: false,
      rows: [],
      issues: [],
      fatal: tx("panel.import.tooBig"),
      skipped: 0,
    };
    return;
  }
  fileName.value = file.name;
  pasteText.value = await file.text();
  runPreview();
}

function runPreview() {
  notice.value = "";
  preview.value = parsePlatformImport(pasteText.value, props.platform);
}

async function doCommit() {
  const rows = preview.value?.rows;
  if (!rows?.length) return;
  const res = await imp.commit(rows);
  if (res) {
    notice.value = fmt("panel.import.done", { n: res.count });
    pasteText.value = "";
    resetPreview();
  }
}

async function doUndo(batchId: string, count: number) {
  if (!confirm(fmt("panel.import.undoConfirm", { n: count }))) return;
  await imp.undoBatch(batchId);
  notice.value = tx("panel.import.undone");
}

async function doClearAll() {
  if (!confirm(tx("panel.import.clearConfirm"))) return;
  await imp.clearAll();
  notice.value = tx("panel.import.cleared");
}

function download(name: string, text: string) {
  const blob = new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const downloadTemplate = () =>
  download(`${props.platform}-import-template.csv`, importTemplateCsv(props.platform));

const exportAll = () =>
  download(
    `${props.platform}-library.csv`,
    exportRowsCsv(
      imp.games.value.map((g) => ({
        platform: props.platform,
        externalGameId: g.externalGameId,
        title: g.title,
        system: g.system,
        playtimeSeconds: g.playtimeSeconds,
        lastPlayedDate: g.lastPlayedDate,
      }))
    )
  );

const dateTime = (ms: number) =>
  ms
    ? new Date(ms).toLocaleString(locale.value === "en" ? "en-US" : "tr-TR")
    : "—";
</script>

<template>
  <div class="pip" :class="`pip--${platform}`">
    <!-- Kütüphane bannerı varken büyük başlık gereksiz (banner'da platform adı ve logosu var) -->
    <h1 v-if="(showLibraryHub && imp.games.value.length) || showHero" class="sr-only">{{ title }}</h1>
    <header v-else class="pip__head">
      <PanelPageTitle :text="title" />
    </header>

    <!-- İlk yükleme: iskelet (eski içe aktarma ekranı yanıp sönmesin) -->
    <div v-if="booting" class="pip-skel" aria-busy="true">
      <div class="pip-skel__banner"><span class="pip-skel__shine" /></div>
      <div class="pip-skel__bar"><span /><span /></div>
      <ul class="pip-skel__grid"><li v-for="n in 8" :key="n"><span class="pip-skel__shine" /></li></ul>
    </div>
    <template v-else>

    <!-- Durum: dürüst bilgilendirme (companion kapalıyken) -->
    <section v-if="!status?.companion?.enabled" class="pip-card pip-status">
      <div class="pip-status__row">
        <span class="pip-badge pip-badge--warn">
          <v-icon icon="mdi-shield-alert-outline" size="15" />
          {{ tx("panel.import.badge.noApi") }}
        </span>
        <span class="pip-badge pip-badge--ok">
          <v-icon icon="mdi-file-upload-outline" size="15" />
          {{ tx("panel.import.badge.manual") }}
        </span>
        <span class="pip-badge">
          <v-icon icon="mdi-lock-outline" size="15" />
          {{ tx("panel.import.badge.private") }}
        </span>
      </div>
      <p class="pip-status__text">{{ tx(`panel.import.${platform}.status`) }}</p>
      <p v-if="isNintendo" class="pip-status__text pip-status__text--muted">
        {{ tx("panel.import.nintendo.noAch") }}
      </p>
    </section>

    <p v-if="oldApp" class="pip-notice" role="status">
      {{ tx("panel.ubisoft.oldApp") }}
      <NuxtLink to="/dashboard/sync">{{ tx("panel.ubisoft.goUpdate") }}</NuxtLink>
    </p>
    <!-- Bağlı değil: logolu tanıtım kartı (uygulama açılınca sihirbaz aşağıdaki karta geçer) -->
    <PlatformConnectHero
      v-if="showHero"
      :platform="platform"
      :title="tx(`panel.import.connect.${platform}`)"
      :description="tx(`panel.import.${platform}.blurbLinked`)"
      :cta-text="tx('panel.import.connect.go')"
      cta-icon="mdi-link-variant"
      @cta="startConnect"
    />
    <!-- Bağlantı: sade, ortalı kart -->
    <section v-else-if="!conn || wizard || !status?.companion?.enabled" class="pip-card pip-hero">
      <template v-if="status?.companion?.enabled">
        <template v-if="!conn">
          <v-icon :icon="heroIcon" size="46" class="pip-hero__icon" />
          <h2 class="pip-hero__title">
            {{ tx(`panel.import.connect.${platform}`) }}
          </h2>
          <p class="pip-hero__sub">{{ tx(`panel.import.${platform}.blurbLinked`) }}</p>
        </template>

        <button v-if="!conn && !(wizard && live)" type="button" class="pip-btn pip-btn--primary pip-btn--lg" @click="startConnect">
          <v-icon icon="mdi-link-variant" size="20" />
          {{ conn ? tx("panel.import.connect.again") : tx("panel.import.connect.go") }}
        </button>

        <!-- Uygulamanın içinde: Epic tek adımda, her aşama canlı -->
        <div v-if="wizard && live" class="pip-wizard">
          <div class="pip-loader pip-live" :class="{ 'pip-loader--done': live.step === 'done', 'pip-live--error': live.step === 'error' }" role="status" aria-live="polite">
            <div class="pip-loader__orb" aria-hidden="true">
              <template v-if="live.step !== 'done' && live.step !== 'error'">
                <span class="pip-loader__ring" />
                <span class="pip-loader__ring pip-loader__ring--2" />
              </template>
              <v-icon :icon="live.step === 'done' ? 'mdi-check-bold' : live.step === 'error' ? 'mdi-alert' : EPIC_GAMES_ICON" size="26" />
            </div>
            <!-- Büyük ilerleme çubuğu: yüzde + geçen süre -->
            <div class="pip-live__head">
              <strong class="pip-live__title">{{ liveTitle }}</strong>
              <span class="pip-live__time"><v-icon icon="mdi-timer-outline" size="14" /> {{ liveElapsed }}</span>
            </div>
            <div class="pip-live__bar" role="progressbar" :aria-valuenow="livePct" aria-valuemin="0" aria-valuemax="100">
              <span class="pip-live__fill" :style="{ width: `${livePct}%` }" />
            </div>
            <div class="pip-live__meta">
              <span>%{{ livePct }}</span>
              <span v-if="live.step !== 'done' && live.step !== 'error'" class="pip-live__keep">{{ tx("panel.import.live.keepOpen") }}</span>
            </div>
            <p v-if="live.progress && (live.progress.phase === 'wait' || live.progress.phase === 'retry') && live.step === 'sync'" class="pip-live__note">
              <v-icon icon="mdi-coffee-outline" size="16" /> {{ tx("panel.import.live.waitHint") }}
            </p>
            <ol class="pip-loader__steps">
              <li v-for="s in LIVE_STEPS" :key="s" :class="`is-${liveState(s) === 'todo' ? 'todo' : liveState(s)}`">
                <v-icon
                  :icon="liveState(s) === 'done' ? 'mdi-check-circle' : liveState(s) === 'error' ? 'mdi-close-circle' : liveState(s) === 'active' ? 'mdi-loading' : 'mdi-circle-outline'"
                  size="18"
                  :class="{ 'pip-spin': liveState(s) === 'active' }"
                />
                <span>
                  {{ s === "sync" && liveState(s) === "active" ? liveSyncText : tx(`panel.import.live.${s}`) }}
                  <small v-if="s === 'login' && liveState(s) === 'active'" class="pip-live-hint">{{ tx("panel.import.live.loginHint") }}</small>
                  <small v-if="liveState(s) === 'error'" class="pip-live-err">{{ live.error }}</small>
                </span>
              </li>
            </ol>
            <p v-if="live.step === 'done'" class="pip-badge pip-badge--ok">
              <v-icon icon="mdi-check-circle-outline" size="16" /> {{ fmt("panel.import.live.done", { n: live.count }) }}
            </p>
            <button v-if="live.step === 'error'" type="button" class="pip-btn pip-btn--primary" @click="startConnect">
              <v-icon icon="mdi-refresh" size="18" /> {{ tx("panel.import.live.retry") }}
            </button>
          </div>
        </div>

        <div v-else-if="wizard && pair" class="pip-wizard">
          <!-- Masaüstü Connector (Epic + Nintendo) -->
          <div v-if="showFallback || needInstall" class="pip-connector">
            <template v-if="showFallback">
            <button
              v-if="needInstall"
              type="button"
              class="pip-btn pip-btn--primary pip-btn--lg pip-connector__big"
              @click="downloadInstaller"
            >
              <v-icon icon="mdi-download" size="22" />
              {{
                tx(
                  isNintendo
                    ? "panel.import.connector.update"
                    : "panel.import.connector.get"
                )
              }}
            </button>
            <a v-else class="pip-btn pip-btn--primary pip-btn--lg pip-connector__big" :href="connectorLink">
              <v-icon icon="mdi-open-in-app" size="22" />
              {{ tx("panel.import.connector.open") }}
            </a>
            </template>
            <p v-if="needInstall" class="pip-muted pip-connector__dl">
              {{ tx("panel.import.connector.smartscreen") }}
            </p>
          </div>
          <!-- Bağlantı kurulana kadar canlı yükleyici -->
          <div
            class="pip-loader"
            :class="{ 'pip-loader--done': connectedNow }"
            role="status"
            aria-live="polite"
          >
            <div class="pip-loader__orb" aria-hidden="true">
              <template v-if="!connectedNow">
                <span class="pip-loader__ring" />
                <span class="pip-loader__ring pip-loader__ring--2" />
              </template>
              <v-icon :icon="connectedNow ? 'mdi-check-bold' : 'mdi-link-variant'" size="26" />
            </div>
            <ol class="pip-loader__steps">
              <li :class="devicePaired ? 'is-done' : 'is-active'">
                <v-icon :icon="devicePaired ? 'mdi-check-circle' : 'mdi-loading'" size="18" :class="{ 'pip-spin': !devicePaired }" />
                {{
                  needInstall && !devicePaired
                    ? tx("panel.import.loader.install")
                    : tx(isNintendo ? "panel.import.loader.s1n" : "panel.import.loader.s1")
                }}
              </li>
              <li :class="connectedNow ? 'is-done' : devicePaired ? 'is-active' : 'is-todo'">
                <v-icon
                  :icon="connectedNow ? 'mdi-check-circle' : devicePaired ? 'mdi-loading' : 'mdi-circle-outline'"
                  size="18"
                  :class="{ 'pip-spin': devicePaired && !connectedNow }"
                />
                {{ tx(isUbisoft ? "panel.import.loader.s2u" : isNintendo ? "panel.import.loader.s2n" : "panel.import.loader.s2") }}
              </li>
              <li :class="connectedNow ? 'is-done' : 'is-todo'">
                <v-icon :icon="connectedNow ? 'mdi-check-circle' : 'mdi-circle-outline'" size="18" />
                {{ tx("panel.import.loader.s3") }}
              </li>
            </ol>
            <p v-if="connectedNow" class="pip-badge pip-badge--ok">
              <v-icon icon="mdi-check-circle-outline" size="16" /> {{ tx("panel.import.connect.done") }}
            </p>
          </div>
          <p class="pip-muted pip-risk">
            {{ tx(isUbisoft ? "panel.import.data.note.ubisoft" : isNintendo ? "panel.import.comp.riskNintendo" : "panel.import.comp.risk") }}
          </p>
        </div>

      </template>
      <p v-else class="pip-muted">{{ tx("panel.import.comp.disabled") }}</p>
    </section>

    <!-- Bağlıyken hub yoksa: ayarlar küçük bölümde -->
    <details v-if="conn && status?.companion?.enabled && !showLibraryHub" class="pip-more pip-manage">
      <summary>
        <v-icon icon="mdi-cog-outline" size="16" />
        {{ tx("panel.import.comp.connected") }} · {{ syncText }}
      </summary>
      <PlatformManage
        :platform="platform"
        :rows="dataRows"
        :devices="deviceRows"
        @revoke="revoke"
        @again="startConnect"
        @disconnect="disconnectAll"
      />
    </details>

    <!-- Epic / Nintendo: Xbox/PSN tarzı kapaklı hub -->
    <EpicLibraryHub
      v-if="showLibraryHub"
      :platform="platform"
      :games="imp.games.value"
      :sync-text="conn ? syncText : ''"
      :page-sync-hint="pageSyncHint"
    >
      <template v-if="conn" #manage>
        <PlatformManage
          :platform="platform"
          :rows="dataRows"
          :devices="deviceRows"
          @revoke="revoke"
          @again="startConnect"
          @disconnect="disconnectAll"
        />
      </template>
    </EpicLibraryHub>

    <section
      v-if="!showLibraryHub && (imp.games.value.length || !status?.companion?.enabled)"
      class="pip-stats"
      aria-label="stats"
    >
      <div class="pip-stat">
        <span class="pip-stat__label">{{ tx("panel.import.stat.entries") }}</span>
        <strong>{{ stats.entries }}</strong>
      </div>
      <div class="pip-stat">
        <span class="pip-stat__label">{{ tx("panel.import.stat.hours") }}</span>
        <strong>{{ stats.knownPlaytimeEntries ? hoursLabel(stats.totalSeconds) : "—" }}</strong>
      </div>
      <div class="pip-stat">
        <span class="pip-stat__label">{{ tx("panel.import.stat.unknown") }}</span>
        <strong>{{ stats.unknownPlaytimeEntries }}</strong>
      </div>
      <div class="pip-stat">
        <span class="pip-stat__label">{{ tx("panel.import.stat.last") }}</span>
        <strong>{{ stats.lastPlayed || "—" }}</strong>
      </div>
      <template v-if="isNintendo">
        <div class="pip-stat">
          <span class="pip-stat__label">Switch</span>
          <strong>{{ stats.bySystem.switch != null ? hoursLabel(stats.bySystem.switch) : "—" }}</strong>
        </div>
        <div class="pip-stat">
          <span class="pip-stat__label">Switch 2</span>
          <strong>{{ stats.bySystem.switch2 != null ? hoursLabel(stats.bySystem.switch2) : "—" }}</strong>
        </div>
      </template>
    </section>

    <p v-if="notice" class="pip-notice" role="status">{{ notice }}</p>
    <p v-if="imp.error.value" class="pip-error" role="alert">
      {{ tx("panel.import.error") }} ({{ imp.error.value }})
    </p>

    <!-- İçe aktar (alternatif, varsayılan kapalı) -->
    <details v-if="!status?.companion?.enabled" class="pip-card pip-alt" open>
    <summary class="pip-h2 pip-alt__sum">{{ tx("panel.import.step.title") }}</summary>
    <section>
      <p class="pip-muted">{{ tx("panel.import.step.help") }}</p>

      <div class="pip-actions">
        <label class="pip-btn pip-btn--primary">
          <v-icon icon="mdi-upload" size="18" />
          {{ tx("panel.import.chooseFile") }}
          <input
            class="pip-file"
            type="file"
            accept=".csv,.json,text/csv,application/json"
            @change="onFile"
          />
        </label>
        <button type="button" class="pip-btn" @click="downloadTemplate">
          <v-icon icon="mdi-download" size="18" />
          {{ tx("panel.import.template") }}
        </button>
      </div>

      <textarea
        v-model="pasteText"
        class="pip-textarea"
        rows="5"
        spellcheck="false"
        :placeholder="tx('panel.import.paste')"
      />
      <div class="pip-actions">
        <button
          type="button"
          class="pip-btn"
          :disabled="!pasteText.trim()"
          @click="runPreview"
        >
          <v-icon icon="mdi-eye-outline" size="18" />
          {{ tx("panel.import.preview") }}
        </button>
        <span v-if="fileName" class="pip-muted">{{ fileName }}</span>
      </div>

      <div v-if="preview" class="pip-preview">
        <p v-if="preview.fatal" class="pip-error">{{ preview.fatal }}</p>
        <template v-else>
          <p class="pip-preview__sum">
            {{ fmt("panel.import.previewSum", { ok: preview.rows.length, bad: preview.skipped }) }}
          </p>
          <ul v-if="preview.issues.length" class="pip-issues">
            <li v-for="(it, i) in preview.issues.slice(0, 15)" :key="i">
              <b>#{{ it.row }}</b> {{ it.message }}
            </li>
            <li v-if="preview.issues.length > 15" class="pip-muted">
              {{ fmt("panel.import.moreIssues", { n: preview.issues.length - 15 }) }}
            </li>
          </ul>
          <div class="pip-table-wrap">
            <table class="pip-table">
              <thead>
                <tr>
                  <th>{{ tx("panel.import.col.title") }}</th>
                  <th v-if="isNintendo">{{ tx("panel.import.col.system") }}</th>
                  <th>{{ tx("panel.import.col.hours") }}</th>
                  <th>{{ tx("panel.import.col.last") }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(r, i) in preview.rows.slice(0, 10)" :key="i">
                  <td>{{ r.title }}</td>
                  <td v-if="isNintendo">{{ systemLabel(r.system) }}</td>
                  <td>{{ hoursLabel(r.playtimeSeconds) }}</td>
                  <td>{{ r.lastPlayedDate || "—" }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="pip-actions">
            <button
              type="button"
              class="pip-btn pip-btn--primary"
              :disabled="!preview.rows.length || imp.saving.value"
              @click="doCommit"
            >
              <v-icon icon="mdi-check" size="18" />
              {{ fmt("panel.import.commit", { n: preview.rows.length }) }}
            </button>
            <button type="button" class="pip-btn" @click="resetPreview">
              {{ tx("panel.import.cancel") }}
            </button>
          </div>
        </template>
      </div>
    </section>
    </details>

    <!-- Kütüphane tablosu (hub yokken / manuel içe aktarma) -->
    <section
      v-if="!showLibraryHub && (imp.games.value.length || !status?.companion?.enabled)"
      class="pip-card"
    >
      <div class="pip-lib-head">
        <h2 class="pip-h2">{{ tx("panel.import.library") }}</h2>
        <div class="pip-actions">
          <input
            v-model="filter"
            class="pip-input"
            type="search"
            :placeholder="tx('panel.import.search')"
          />
          <button
            type="button"
            class="pip-btn"
            :disabled="!imp.games.value.length"
            @click="exportAll"
          >
            <v-icon icon="mdi-file-export-outline" size="18" />
            {{ tx("panel.import.export") }}
          </button>
        </div>
      </div>

      <p v-if="imp.loading.value" class="pip-muted">{{ tx("panel.import.loading") }}</p>
      <p v-else-if="!imp.games.value.length" class="pip-muted">
        {{ tx("panel.import.empty") }}
      </p>
      <div v-else class="pip-table-wrap">
        <table class="pip-table">
          <thead>
            <tr>
              <th>{{ tx("panel.import.col.title") }}</th>
              <th v-if="isNintendo">{{ tx("panel.import.col.system") }}</th>
              <th>{{ tx("panel.import.col.hours") }}</th>
              <th>{{ tx("panel.import.col.last") }}</th>
              <th v-if="showAch">{{ tx("panel.import.col.achievements") }}</th>
              <th class="pip-th-src">{{ tx("panel.import.col.source") }}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <template v-for="g in filtered.slice(0, visible)" :key="g.id">
            <tr>
              <td>{{ g.title }}</td>
              <td v-if="isNintendo">{{ systemLabel(g.system) }}</td>
              <td>
                {{ hoursLabel(g.playtimeSeconds) }}
                <span v-if="g.playtimeSource === 'playnite_local'" class="pip-chip" :title="tx('panel.import.playniteHint')">
                  Playnite
                </span>
              </td>
              <td>{{ g.lastPlayedDate || "—" }}</td>
              <td v-if="showAch">
                <button
                  v-if="g.achievements && g.achievements.state === 'known'"
                  type="button"
                  class="pip-chip pip-chip-btn"
                  @click="openAch = openAch === g.id ? '' : g.id"
                >
                  {{ g.achievements.unlocked }}/{{ g.achievements.total }}
                </button>
                <span v-else class="pip-muted">{{ achState(g.achievements?.state) }}</span>
              </td>
              <td class="pip-th-src">
                <span class="pip-chip">
                  {{
                    g.source === "companion_sync"
                      ? tx("panel.import.sourceCompanion")
                      : tx("panel.import.sourceManual")
                  }}
                </span>
              </td>
              <td class="pip-td-act">
                <button
                  type="button"
                  class="pip-icon-btn"
                  :aria-label="tx('panel.import.remove')"
                  @click="imp.removeOne(g.id)"
                >
                  <v-icon icon="mdi-delete-outline" size="18" />
                </button>
              </td>
            </tr>
            <tr v-if="openAch === g.id && g.achievements" class="pip-ach-row">
              <td :colspan="isNintendo ? 7 : 6">
                <ul class="pip-ach-list">
                  <li v-for="a in g.achievements.items" :key="a.id" :class="{ 'pip-ach-on': a.unlocked }">
                    <strong>{{ a.name || tx("panel.import.achHidden") }}</strong>
                    <span v-if="a.description" class="pip-muted"> — {{ a.description }}</span>
                    <span v-if="a.unlocked && a.unlockedAt" class="pip-muted"> · {{ a.unlockedAt.slice(0, 10) }}</span>
                    <span v-if="a.rarityPercent != null" class="pip-muted"> · {{ pctText(a.rarityPercent) }}</span>
                  </li>
                </ul>
              </td>
            </tr>
            </template>
          </tbody>
        </table>
      </div>
      <button
        v-if="filtered.length > visible"
        type="button"
        class="pip-btn pip-more"
        @click="visible += 100"
      >
        {{ fmt("panel.import.showMore", { n: filtered.length - visible }) }}
      </button>
    </section>

    <!-- Gruplar / geri al -->
    <section v-if="imp.batches.value.length" class="pip-card">
      <h2 class="pip-h2">{{ tx("panel.import.batches") }}</h2>
      <ul class="pip-batches">
        <li v-for="b in imp.batches.value" :key="b.batchId">
          <span>
            {{ dateTime(b.importedAtMs) }} ·
            {{ fmt("panel.import.batchCount", { n: b.count }) }}
          </span>
          <button
            type="button"
            class="pip-btn"
            :disabled="imp.saving.value"
            @click="doUndo(b.batchId, b.count)"
          >
            <v-icon icon="mdi-undo" size="16" />
            {{ tx("panel.import.undo") }}
          </button>
        </li>
      </ul>
      <button
        type="button"
        class="pip-btn pip-btn--danger"
        :disabled="imp.saving.value"
        @click="doClearAll"
      >
        <v-icon icon="mdi-delete-sweep-outline" size="18" />
        {{ tx("panel.import.clear") }}
      </button>
    </section>
  </template>
  </div>
</template>

<style scoped>
.pip {
  width: 100%;
  max-width: max(980px * var(--wide-k, 1), var(--wide-min, 0px));
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.pip__sub {
  margin: 0.45rem 0 0;
  max-width: 44rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.95rem;
  line-height: 1.45;
}
.pip-card {
  border-radius: 18px;
  padding: 1.1rem 1.15rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
  background: var(--panel-card, #0c1220);
  color: var(--panel-text, #e8eef7);
}
.pip-h2 {
  margin: 0 0 0.35rem;
  font-size: 1.05rem;
  font-weight: 800;
}
.pip-muted {
  margin: 0.25rem 0 0.7rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.86rem;
  line-height: 1.45;
}
.pip-status__row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.7rem;
}
.pip-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.12));
  background: var(--panel-soft, rgb(255 255 255 / 0.05));
}
.pip-badge--warn {
  color: color-mix(in oklab, #f59e0b var(--ck), #865403);
  border-color: rgb(245 158 11 / 0.4);
  background: rgb(245 158 11 / 0.1);
}
.pip-badge--ok {
  color: var(--panel-accent, #69f0ae);
  border-color: rgb(105 240 174 / 0.35);
  background: rgb(105 240 174 / 0.08);
}
.pip-status__text {
  margin: 0 0 0.4rem;
  font-size: 0.9rem;
  line-height: 1.5;
}
.pip-status__text--muted {
  color: var(--panel-muted, #94a3b8);
}
.pip-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 0.7rem;
}
.pip-stat {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.85rem 1rem;
  border-radius: 14px;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
  background: var(--panel-card, #0c1220);
}
.pip-stat__label {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}
.pip-stat strong {
  font-size: 1.3rem;
  color: var(--panel-text, #e8eef7);
}
.pip-notice {
  margin: 0;
  padding: 0.7rem 0.9rem;
  border-radius: 12px;
  background: color-mix(in srgb, rgb(105 240 174 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
  border: 1px solid color-mix(in srgb, rgb(105 240 174 / 0.3) var(--gk), rgb(37 99 235 / 0.3));
  color: var(--panel-accent, #69f0ae);
  font-weight: 700;
  font-size: 0.88rem;
}
.pip-error {
  margin: 0;
  padding: 0.7rem 0.9rem;
  border-radius: 12px;
  background: rgb(248 113 113 / 0.1);
  border: 1px solid rgb(248 113 113 / 0.35);
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
  font-size: 0.88rem;
}
.pip-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  margin: 0.6rem 0;
}
.pip-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.55rem 0.9rem;
  border-radius: 11px;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.14));
  background: transparent;
  color: var(--panel-text, #e8eef7);
  font-weight: 700;
  font-size: 0.85rem;
  cursor: pointer;
}
.pip-btn:hover:not(:disabled) {
  border-color: var(--panel-accent, #69f0ae);
}
.pip-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.pip-btn--primary {
  background: var(--panel-accent, #69f0ae);
  color: var(--panel-accent-ink, #07140f);
  border-color: transparent;
}
.pip-btn--danger {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
  border-color: rgb(248 113 113 / 0.4);
}
.pip-file {
  display: none;
}
.pip-textarea,
.pip-input {
  width: 100%;
  padding: 0.6rem 0.75rem;
  border-radius: 11px;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.14));
  background: var(--panel-soft, rgb(0 0 0 / 0.2));
  color: var(--panel-text, #e8eef7);
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-size: 0.8rem;
}
.pip-input {
  width: auto;
  min-width: 200px;
  font-family: inherit;
  font-size: 0.85rem;
}
.pip-preview {
  margin-top: 0.8rem;
  padding-top: 0.8rem;
  border-top: 1px dashed var(--panel-border, rgb(255 255 255 / 0.12));
}
.pip-preview__sum {
  margin: 0 0 0.5rem;
  font-weight: 700;
  font-size: 0.9rem;
}
.pip-issues {
  margin: 0 0 0.7rem;
  padding-left: 1.1rem;
  font-size: 0.82rem;
  color: color-mix(in oklab, #f59e0b var(--ck), #865403);
}
.pip-table-wrap {
  overflow-x: auto;
}
.pip-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.86rem;
}
.pip-table th,
.pip-table td {
  text-align: left;
  padding: 0.5rem 0.6rem;
  border-bottom: 1px solid var(--panel-border, rgb(255 255 255 / 0.08));
}
.pip-table th {
  font-size: 0.7rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}
.pip-chip {
  display: inline-block;
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.12));
}
.pip-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
  padding: 2.2rem 1.5rem;
  text-align: center;
}
.pip-hero__icon {
  color: color-mix(in oklab, #34d399 var(--gk), var(--gt));
}
.pip-hero__title {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 800;
}
.pip-hero__sub {
  margin: 0 0 0.4rem;
  color: var(--panel-muted, #94a3b8);
}
.pip-hero .pip-wizard,
.pip-hero .pip-data {
  width: 100%;
  max-width: 560px;
  text-align: left;
}
.pip-hero .pip-batches {
  width: 100%;
  max-width: 560px;
}
.pip-h3 {
  margin: 1rem 0 0.4rem;
  font-size: 0.95rem;
  font-weight: 800;
}
.pip-data {
  list-style: none;
  margin: 0 0 0.5rem;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.pip-data li {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.4rem 0.6rem;
  border-radius: 8px;
  background: rgb(var(--ink) / 0.03);
  font-size: 0.88rem;
}
.pip-more {
  margin-top: 0.75rem;
}
.pip-more summary,
.pip-alt__sum {
  cursor: pointer;
}
.pip-alt__sum {
  margin: 0;
}
.pip-skel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.pip-skel__banner,
.pip-skel__bar span,
.pip-skel__grid li {
  position: relative;
  overflow: hidden;
  border-radius: 1.1rem;
  border: 1px solid rgb(var(--ink) / 0.06);
  background: rgb(var(--ink) / 0.04);
}
.pip-skel__banner {
  height: 8.2rem;
}
.pip-skel__bar {
  display: flex;
  justify-content: space-between;
  gap: 0.7rem;
}
.pip-skel__bar span {
  height: 2.4rem;
  border-radius: 0.75rem;
}
.pip-skel__bar span:first-child {
  width: min(100%, 22rem);
}
.pip-skel__bar span:last-child {
  width: 12rem;
}
.pip-skel__grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  gap: 0.85rem;
}
.pip-skel__grid li {
  aspect-ratio: 3 / 4.6;
}
.pip-skel__shine {
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 20%, rgb(var(--ink) / 0.07) 45%, transparent 70%);
  background-size: 220% 100%;
  animation: pip-skel-shine 1.4s ease-in-out infinite;
}
@keyframes pip-skel-shine {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -120% 0;
  }
}
.pip-manage {
  margin: 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.85rem;
}
.pip-manage summary {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
.pip-manage__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.6rem;
}
.pip-btn--lg {
  padding: 0.7rem 1.3rem;
  font-size: 1rem;
}
.pip-loader {
  display: grid;
  justify-items: center;
  gap: 0.9rem;
  margin: 1rem 0 0.75rem;
  padding: 1rem;
  border-radius: 14px;
  border: 1px dashed color-mix(in srgb, var(--panel-accent, #059669) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #059669) 6%, transparent);
}
.pip-loader--done {
  border-style: solid;
}
.pip-loader__orb {
  position: relative;
  display: grid;
  place-items: center;
  width: 3.6rem;
  height: 3.6rem;
  border-radius: 50%;
  color: var(--panel-accent, #059669);
  background: color-mix(in srgb, var(--panel-accent, #059669) 16%, transparent);
}
.pip-loader__ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 2px solid var(--panel-accent, #059669);
  opacity: 0;
  animation: pip-ping 1.8s ease-out infinite;
}
.pip-loader__ring--2 {
  animation-delay: 0.9s;
}
/* Uygulamanın içindeki Epic bağlama: büyük çubuk, yüzde, süre */
.pip-live {
  justify-items: stretch;
  width: min(30rem, 100%);
  margin-inline: auto;
  padding: 1.25rem 1.3rem 1.1rem;
  border-style: solid;
}
.pip-live .pip-loader__orb {
  justify-self: center;
}
.pip-live__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
}
.pip-live__title {
  font-size: 1rem;
  font-weight: 800;
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
}
.pip-live__time {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex: none;
  font-size: 0.8rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  opacity: 0.75;
}
.pip-live__bar {
  position: relative;
  height: 0.7rem;
  border-radius: 999px;
  overflow: hidden;
  background: rgb(var(--ink) / 0.08);
}
.pip-live__fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: inherit;
  background: linear-gradient(90deg, #26bbff, var(--panel-accent, #34d399));
  box-shadow: 0 0 14px color-mix(in srgb, #26bbff 55%, transparent);
  transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
  overflow: hidden;
}
/* Akan parıltı: çubuk beklerken bile hareket ediyor */
.pip-live__fill::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, transparent 0%, rgb(255 255 255 / 0.45) 50%, transparent 100%);
  transform: translateX(-100%);
  animation: pip-live-flow 1.6s ease-in-out infinite;
}
.pip-loader--done .pip-live__fill::after,
.pip-live--error .pip-live__fill::after {
  animation: none;
}
.pip-live--error .pip-live__fill {
  background: #f43f5e;
  box-shadow: none;
}
@keyframes pip-live-flow {
  to {
    transform: translateX(100%);
  }
}
.pip-live__meta {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: -0.45rem;
  font-size: 0.78rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.pip-live__keep {
  font-weight: 600;
  opacity: 0.7;
  text-align: right;
}
.pip-live__note {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  padding: 0.55rem 0.7rem;
  border-radius: 0.7rem;
  background: rgb(250 204 21 / 0.1);
  color: color-mix(in oklab, #fde68a var(--ck), #854d0e);
  font-size: 0.8rem;
  font-weight: 650;
}
.pip-live .pip-loader__steps {
  padding-top: 0.6rem;
  border-top: 1px solid rgb(var(--ink) / 0.08);
}
@media (prefers-reduced-motion: reduce) {
  .pip-live__fill::after {
    animation: none;
  }
}
.pip-loader__steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.45rem;
  font-size: 0.9rem;
}
.pip-loader__steps li {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--panel-muted, #94a3b8);
}
.pip-loader__steps li.is-active {
  color: var(--panel-text, #e8eef7);
  font-weight: 600;
}
.pip-loader__steps li.is-done {
  color: var(--panel-accent, #059669);
}
.pip-loader__steps li.is-error {
  align-items: flex-start;
  color: color-mix(in oklab, #fca5a5 var(--tk, 100%), #b91c1c);
  font-weight: 600;
}
.pip-loader__steps li > span {
  display: grid;
  gap: 0.15rem;
}
.pip-live-hint,
.pip-live-err {
  font-size: 0.8rem;
  font-weight: 500;
  line-height: 1.35;
}
.pip-live-hint {
  color: var(--panel-muted, #94a3b8);
}
.pip-live-err {
  color: inherit;
  opacity: 0.9;
}
.pip-spin {
  animation: pip-rot 0.9s linear infinite;
}
@keyframes pip-ping {
  0% {
    transform: scale(0.85);
    opacity: 0.55;
  }
  100% {
    transform: scale(1.7);
    opacity: 0;
  }
}
@keyframes pip-rot {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pip-loader__ring,
  .pip-spin {
    animation: none;
  }
}
.pip-connector {
  display: grid;
  gap: 0.5rem;
  justify-items: start;
  margin-bottom: 0.75rem;
}
.pip-connector .pip-btn {
  text-decoration: none;
}
.pip-connector__dl {
  margin: 0;
}
.pip-connector__big {
  width: 100%;
  justify-content: center;
  min-height: 3.25rem;
  font-size: 1.05rem;
}
.pip-connector__dl .pip-link {
  margin-left: 0.35rem;
}
.pip-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--panel-accent, #059669);
  font-weight: 600;
  font-size: 0.9rem;
}
.pip-wizard {
  margin: 0.75rem 0;
  padding: 0.9rem 1rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.12));
  border-radius: 12px;
}
.pip-steps {
  margin: 0 0 0.5rem;
  padding-left: 1.2rem;
  display: grid;
  gap: 0.6rem;
}
.pip-risk {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}
.pip-chip-btn {
  cursor: pointer;
  background: transparent;
}
.pip-ach-list {
  margin: 0;
  padding: 0.25rem 0 0.25rem 1.1rem;
  font-size: 0.82rem;
  max-height: 260px;
  overflow: auto;
}
.pip-ach-on strong {
  color: color-mix(in oklab, #34d399 var(--gk), var(--gt));
}
.pip-td-act {
  text-align: right;
  width: 40px;
}
.pip-icon-btn {
  background: transparent;
  border: 0;
  color: var(--panel-muted, #94a3b8);
  cursor: pointer;
}
.pip-icon-btn:hover {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
}
.pip-lib-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.pip-more {
  margin-top: 0.7rem;
}
.pip-batches {
  list-style: none;
  margin: 0.4rem 0 0.8rem;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.pip-batches li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.5rem 0.7rem;
  border-radius: 11px;
  background: var(--panel-soft, rgb(0 0 0 / 0.2));
  font-size: 0.85rem;
}
.pip-direct {
  margin-bottom: 0.6rem;
}
.pip-conn {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0.4rem 0;
  font-size: 0.88rem;
}
.pip-caps {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.4rem 0;
  padding: 0;
  font-size: 0.78rem;
}
.pip-caps li {
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.12));
}
.pip-pair {
  margin: 0.4rem 0 0.8rem;
}
.pip-code {
  display: inline-block;
  padding: 0.35rem 0.8rem;
  border-radius: 10px;
  font-size: 1.3rem;
  font-weight: 800;
  letter-spacing: 0.2em;
  background: var(--panel-soft, rgb(0 0 0 / 0.2));
  border: 1px dashed var(--panel-accent, #69f0ae);
}
.pip-pre {
  margin: 0.4rem 0;
  padding: 0.6rem 0.75rem;
  border-radius: 10px;
  overflow-x: auto;
  font-size: 0.78rem;
  background: var(--panel-soft, rgb(0 0 0 / 0.25));
  white-space: pre-wrap;
  word-break: break-all;
}
@media (max-width: 640px) {
  .pip-th-src {
    display: none;
  }
}
</style>
