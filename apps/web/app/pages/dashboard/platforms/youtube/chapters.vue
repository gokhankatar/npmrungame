<script setup lang="ts">
import store from "~/store/store";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { useWideLayout } from "~/composables/ui/useWideLayout";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });
useSeoMeta({
  title: () => `${tt("Otomasyon")} | npmrungame`,
  robots: "noindex, nofollow",
});

const _store = store();
const { $auth } = useNuxtApp();
const user = computed(() => _store.user as Record<string, any> | null);

/** Oturum jetonunu (10 dk) ekleyerek istek atar — requireUser bunu bekler. */
async function authFetch<T>(url: string, opts: Record<string, any> = {}): Promise<T> {
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch(url, {
    ...opts,
    headers: { ...(opts.headers || {}), Authorization: `Bearer ${token || ""}` },
  })) as T;
}
const uid = computed(() => String(user.value?.uid || ""));
const isOwner = computed(() => isChannelOwner(uid.value));

type Cfg = {
  enabled: boolean;
  autoWrite: boolean;
  suggestTitle: boolean;
  autoWriteTitle: boolean;
  suggestDesc: boolean;
  autoWriteDesc: boolean;
  playlists: Array<{ id: string; title: string }>;
  lastScanAt?: string | null;
};
type PlStats = { written: number; generated: number; error: number; done: number };
type PlGauge = { total: number; withStamps: number; missing: number };
type Playlist = { id: string; title: string; itemCount: number; thumb: string; stats?: PlStats; gauge?: PlGauge | null };
type AsrProgress = {
  stage: "hazirlik" | "cozumleme" | "bolumleme";
  window: number;
  windows: number;
  pct: number;
  startedAt: string;
  etaSec: number | null;
  segs: number;
};
type VideoRow = {
  id: string;
  title: string;
  publishedAt: string | null;
  thumb: string;
  status: string;
  chapterCount: number;
  chaptersText: string | null;
  error: string | null;
  writtenAt: string | null;
  pendingWrite?: string | null;
  nextCheckAt?: string | null;
  progress?: AsrProgress | null;
  suggestedTitle?: string | null;
  suggestedDescription?: string | null;
  titleWrittenAt?: string | null;
  descWrittenAt?: string | null;
};

const loading = ref(true);
const pageError = ref("");
const needRelink = ref(false);
const linked = ref(false);
const hasToken = ref(false);
type Quota = { unlimited: boolean; limit: number; used: number; left: number; month: string; renewAt: string };
const quota = ref<Quota | null>(null);
type YtUnits = { used: number; budget: number; limit: number; blocked: boolean; day: string };
const ytUnits = ref<YtUnits | null>(null);
// Günlük kota göstergesi: gösterilen oran bizim saydığımız birim / Google tavanı (10.000).
const ytPct = computed(() => {
  const u = ytUnits.value;
  if (!u) return 0;
  return Math.min(100, Math.round((u.used / u.limit) * 100));
});
const cfg = ref<Cfg>({ enabled: false, autoWrite: false, suggestTitle: false, autoWriteTitle: false, suggestDesc: false, autoWriteDesc: false, playlists: [] });
const playlists = ref<Playlist[]>([]);
const playlistsLoading = ref(false);
const playlistsError = ref("");
const selectedId = ref("");
const videos = ref<VideoRow[]>([]);
const videosLoading = ref(false);
const busy = ref<Record<string, string>>({});
const openPreview = ref<Record<string, boolean>>({});
const toast = ref("");

// Şık onay kutusu (native confirm yerine). 3 yollu: cancel | ok | alt
type ConfirmResult = "ok" | "alt" | "cancel";
type ConfirmState = {
  open: boolean;
  title: string;
  body: string;
  sub: string;
  thumb: string;
  okLabel: string;
  altLabel: string;
  danger: boolean;
  resolve?: (v: ConfirmResult) => void;
};
const confirmBox = ref<ConfirmState>({ open: false, title: "", body: "", sub: "", thumb: "", okLabel: "Onayla", altLabel: "", danger: false });
function askConfirm(opts: {
  title: string;
  body?: string;
  sub?: string;
  thumb?: string;
  okLabel?: string;
  altLabel?: string;
  danger?: boolean;
}): Promise<ConfirmResult> {
  return new Promise((resolve) => {
    confirmBox.value = {
      open: true,
      title: opts.title,
      body: opts.body || "",
      sub: opts.sub || "",
      thumb: opts.thumb || "",
      okLabel: opts.okLabel || tt("Onayla"),
      altLabel: opts.altLabel || "",
      danger: !!opts.danger,
      resolve,
    };
  });
}
function closeConfirm(v: ConfirmResult) {
  confirmBox.value.resolve?.(v);
  confirmBox.value = { ...confirmBox.value, open: false, resolve: undefined };
}

const bulk = ref<{ running: boolean; done: number; total: number; write: boolean }>({
  running: false,
  done: 0,
  total: 0,
  write: false,
});

const selectedSet = computed(() => new Set(cfg.value.playlists.map((p) => p.id)));
const pendingCount = computed(() => videos.value.filter((v) => v.status === "generated").length);

// Playlist sayfalama — sayfa başına kart sayısı satırdaki sütun sayısının katı (hep tam satır).
const PL_ROW_OPTIONS = [3, 6, 9, 12] as const; // kaç SATIR gösterilsin
const plRows = ref(3);
const vw = ref(1280);
const { wide } = useWideLayout();
/** .ytc__pl-grid CSS kırılımlarını birebir yansıtır → satırdaki sütun sayısı. */
function colsFor(w: number, isWide: boolean) {
  if (w <= 560) return 1;
  if (w <= 900) return 2;
  let c = w >= 1400 ? 4 : 3;
  if (isWide && w >= 2500) c = 6;
  else if (isWide && w >= 1700) c = 5;
  return c;
}
const plCols = computed(() => colsFor(vw.value, wide.value));
const PL_PAGE_OPTIONS = computed(() => PL_ROW_OPTIONS.map((r) => r * plCols.value));
const plPerPage = computed(() => plRows.value * plCols.value);
const plPage = ref(0);
const plTotalPages = computed(() => Math.max(1, Math.ceil(playlists.value.length / plPerPage.value)));
const pagedPlaylists = computed(() =>
  playlists.value.slice(plPage.value * plPerPage.value, plPage.value * plPerPage.value + plPerPage.value)
);
watch(plPerPage, () => {
  plPage.value = 0;
});

type VideoFilter = "all" | "todo" | "generated" | "written" | "error";
const filter = ref<VideoFilter>("all");

const counts = computed(() => {
  const c = { all: videos.value.length, todo: 0, generated: 0, written: 0, external: 0, error: 0, skipped: 0 };
  for (const v of videos.value) {
    if (v.status === "written") c.written++;
    else if (v.status === "external") c.external++;
    else if (v.status === "generated") c.generated++;
    else if (v.status === "error") c.error++;
    else if (v.status === "skipped") c.skipped++;
    else c.todo++; // none | pending
  }
  return c;
});

const filteredVideos = computed(() => {
  switch (filter.value) {
    case "todo":
      return videos.value.filter((v) => v.status === "none" || v.status === "pending");
    case "generated":
      return videos.value.filter((v) => v.status === "generated");
    case "written":
      return videos.value.filter((v) => v.status === "written");
    case "error":
      return videos.value.filter((v) => v.status === "error");
    default:
      return videos.value;
  }
});

// Video listesi sayfalama
const VID_PER_PAGE = 10;
const vidPage = ref(0);
const vidTotalPages = computed(() => Math.max(1, Math.ceil(filteredVideos.value.length / VID_PER_PAGE)));
const pagedVideos = computed(() =>
  filteredVideos.value.slice(vidPage.value * VID_PER_PAGE, vidPage.value * VID_PER_PAGE + VID_PER_PAGE)
);
watch(filter, () => {
  vidPage.value = 0;
});

const statCards = computed(() => [
  { key: "all" as VideoFilter, label: tt("Tüm videolar"), n: counts.value.all, icon: "mdi-playlist-play", cls: "all" },
  { key: "todo" as VideoFilter, label: tt("Zaman damgası yok"), n: counts.value.todo, icon: "mdi-timer-sand", cls: "todo" },
  { key: "generated" as VideoFilter, label: tt("Onay bekliyor"), n: counts.value.generated, icon: "mdi-eye-check-outline", cls: "generated" },
  { key: "written" as VideoFilter, label: tt("Yazıldı"), n: counts.value.written, icon: "mdi-check-circle-outline", cls: "written" },
]);

function showToast(m: string) {
  toast.value = m;
  setTimeout(() => {
    if (toast.value === m) toast.value = "";
  }, 3200);
}

function errMsg(e: any): string {
  const code = e?.data?.code || e?.data?.data?.code;
  const status = Number(e?.status || e?.statusCode || 0);
  if (code === "youtube_relink" || status === 409) {
    needRelink.value = true;
    return tt("YouTube kanalını 'yazma izniyle' yeniden bağlaman gerekiyor.");
  }
  if (status === 429 && code !== "youtube_quota") return tt("Çok hızlı gittin, bir dakika sonra tekrar dene.");
  if (code === "youtube_quota") {
    return tt("YouTube Data API kotası şu an dolu (Google tarafı). Pasifik gece yarısı (TR ~11:00) sıfırlanır; sonra tekrar dene.");
  }
  // Ayrıntılı sebep (data.data.message) genel statusMessage'dan (data.message) önce gelir.
  return e?.data?.data?.message || e?.data?.message || e?.message || tt("Bir hata oluştu.");
}

async function loadConfig() {
  const res = await authFetch<{ config: Cfg; linked: boolean; hasToken: boolean; quota?: Quota; ytUnits?: YtUnits }>(
    "/api/youtube/chapters/config"
  );
  cfg.value = res.config;
  linked.value = res.linked;
  hasToken.value = res.hasToken;
  quota.value = res.quota ?? null;
  ytUnits.value = res.ytUnits ?? null;
}

async function loadPlaylists() {
  playlistsLoading.value = true;
  playlistsError.value = "";
  try {
    const res = await authFetch<{ playlists: Playlist[] }>("/api/youtube/chapters/playlists");
    playlists.value = res.playlists;
    if (!selectedId.value) {
      selectedId.value = cfg.value.playlists[0]?.id || playlists.value[0]?.id || "";
    }
  } catch (e: any) {
    playlistsError.value = errMsg(e);
  } finally {
    playlistsLoading.value = false;
  }
}

async function loadVideos() {
  if (!selectedId.value) return;
  videosLoading.value = true;
  try {
    const res = await authFetch<{ videos: VideoRow[] }>("/api/youtube/chapters/videos", {
      query: { playlistId: selectedId.value },
    });
    videos.value = res.videos;
    // Açılan playlist'in kart sayacını videolardan anında güncelle (cache'i bekleme)
    const stamped = res.videos.filter((x) => x.status === "written" || x.status === "external").length;
    const pl = playlists.value.find((p) => p.id === selectedId.value);
    if (pl) pl.gauge = { total: res.videos.length, withStamps: stamped, missing: res.videos.length - stamped };
  } catch (e: any) {
    showToast(errMsg(e));
  } finally {
    videosLoading.value = false;
  }
}

/* ---- Tüm işlerin kuyruğu (sayfa altı, playlist'ten bağımsız) ---- */
type QueueJob = {
  videoId: string;
  title: string;
  thumb?: string | null;
  status: string;
  playlistId?: string | null;
  error?: string | null;
  chapterCount?: number;
  pendingWrite?: string | null;
  nextCheckAt?: string | null;
  queuedAt?: string | null;
  generatedAt?: string | null;
  writtenAt?: string | null;
  publishedAt?: string | null;
};
const allJobs = ref<QueueJob[]>([]);
// Terminal olmayan = kuyrukta bekleyen iş (atlandı/yazıldı/zaten damgalı hariç).
const QUEUE_STATUSES = ["queued", "pending", "generated", "error"];
const queueJobs = computed(() =>
  allJobs.value
    .filter((j) => QUEUE_STATUSES.includes(j.status))
    .sort((a, b) => String(b.generatedAt || "").localeCompare(String(a.generatedAt || "")))
);
const queueCounts = computed(() => {
  const c = { queued: 0, pending: 0, generated: 0, error: 0 };
  for (const j of allJobs.value) if (j.status in c) c[j.status as keyof typeof c]++;
  return c;
});
// Kuyrukta aktif (ses çözülen / bekleyen) iş var mı — poll'u tetikler.
const queueActive = computed(() => queueJobs.value.some((j) => j.status === "queued" || j.status === "pending"));

/** YouTube kotası bekleyen iş (ses çözümleme değil). */
const waitsQuota = (j: { status: string; error?: string | null }) => j.status === "queued" && j.error === "yt_kota";
/** Yeni videonun altyazısı henüz çıkmamış; sistem birazdan yeniden bakacak. */
const waitsCaption = (j: { status: string; error?: string | null }) => j.status === "queued" && j.error === "altyazi_bekliyor";
const captionQueue = computed(() => allJobs.value.filter(waitsCaption).length);
const quotaQueue = computed(() =>
  allJobs.value
    .filter(waitsQuota)
    .sort((a, b) => String(a.queuedAt || a.generatedAt || "").localeCompare(String(b.queuedAt || b.generatedAt || "")))
    .map((j) => j.videoId)
);
/** Kota kuyruğundaki sıra (1'den başlar); bilinmiyorsa 0. */
const quotaPos = (videoId: string) => quotaQueue.value.indexOf(videoId) + 1;

/** Tüm işleri çeker (DB, kota harcamaz). Sayfa altı kuyruğu + canlı poll bunu kullanır. */
async function loadQueue() {
  try {
    const res = await authFetch<{ jobs: QueueJob[] }>("/api/youtube/chapters/jobs");
    allJobs.value = res.jobs || [];
  } catch {
    // sessiz geç
  }
}

// Çöp işler: hatalılar + "Private video" (silinmiş/özel) → toplu temizlenebilir.
const staleCount = computed(
  () => queueJobs.value.filter((j) => j.status === "error" || String(j.title || "").trim() === "Private video").length
);
const queueBusy = ref(false);

/** Bir işi kuyruktan kaldırır (job'ı siler). */
async function dismissOne(videoId: string) {
  if (queueBusy.value) return;
  queueBusy.value = true;
  try {
    await authFetch("/api/youtube/chapters/dismiss", { method: "POST", body: { videoId } });
    allJobs.value = allJobs.value.filter((j) => j.videoId !== videoId);
    showToast(tt("Kuyruktan kaldırıldı"));
  } catch (e: any) {
    showToast(errMsg(e));
  } finally {
    queueBusy.value = false;
  }
}

/** Hatalı + silinmiş/özel (çöp) işleri toplu temizler. */
async function clearQueue() {
  if (queueBusy.value) return;
  queueBusy.value = true;
  try {
    const res = await authFetch<{ ok: boolean; removed: number }>("/api/youtube/chapters/dismiss", {
      method: "POST",
      body: { clear: true },
    });
    showToast(`${res.removed} ${tt("iş temizlendi")}`);
    await loadQueue();
  } catch (e: any) {
    showToast(errMsg(e));
  } finally {
    queueBusy.value = false;
  }
}

const playlistTitleOf = (id?: string | null) =>
  (id && (cfg.value.playlists.find((p) => p.id === id)?.title || playlists.value.find((p) => p.id === id)?.title)) || "";

/* ---- Çözümleme (ASR) ilerleme kartı: queued işleri canlı izle ---- */
const nowMs = ref(Date.now());
let pollTimer: ReturnType<typeof setInterval> | null = null;
let clockTimer: ReturnType<typeof setInterval> | null = null;
const hasQueued = computed(() => videos.value.some((v) => v.status === "queued"));

let lastPoll = 0;
/** jobs.get (yalnızca DB, YouTube kotası harcamaz) ile queued işlerin durum/ilerlemesini tazeler. */
async function pollQueued() {
  // Hepsi kotayı bekliyorsa saatlerce sürebilir: dakikada bir bakmak yeter.
  const live = allJobs.value.some((j) => (j.status === "queued" && !waitsQuota(j) && !waitsCaption(j)) || j.status === "pending");
  if (!live && Date.now() - lastPoll < 60_000) return;
  lastPoll = Date.now();
  try {
    const res = await authFetch<{ jobs: Array<Record<string, any>> }>("/api/youtube/chapters/jobs");
    allJobs.value = res.jobs as QueueJob[]; // sayfa altı kuyruğunu da canlı tut
    const byId = new Map(res.jobs.map((j) => [String(j.videoId), j]));
    for (const v of videos.value) {
      const j = byId.get(v.id);
      if (!j) continue;
      v.status = j.status || v.status;
      v.chapterCount = j.chapterCount || 0;
      v.chaptersText = j.chaptersText || null;
      v.error = j.error || null;
      v.writtenAt = j.writtenAt || null;
      v.pendingWrite = j.pendingWrite || null;
      v.nextCheckAt = j.nextCheckAt || null;
      v.progress = j.status === "queued" ? (j.progress as AsrProgress) || null : null;
      v.suggestedTitle = j.suggestedTitle || null;
      v.suggestedDescription = j.suggestedDescription || null;
      v.titleWrittenAt = j.titleWrittenAt || null;
      v.descWrittenAt = j.descWrittenAt || null;
    }
  } catch {
    // sessiz geç — bir sonraki turda tekrar dener
  }
}

/** Kuyrukta/aktif iş varsa 4 sn'de bir poll + 1 sn'de bir saat (geçen süre canlı); yoksa durdur. */
function syncPolling() {
  const want = hasQueued.value || queueActive.value;
  if (want && !pollTimer) {
    pollTimer = setInterval(pollQueued, 4000);
    clockTimer = setInterval(() => (nowMs.value = Date.now()), 1000);
  } else if (!want && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = null;
  }
}
watch([hasQueued, queueActive], syncPolling);

const ASR_STAGE: Record<string, { label: string; icon: string }> = {
  hazirlik: { label: tt("Hazırlanıyor"), icon: "mdi-cog-outline" },
  cozumleme: { label: tt("Ses çözümleniyor"), icon: "mdi-waveform" },
  bolumleme: { label: tt("Bölümler oluşturuluyor"), icon: "mdi-format-list-bulleted" },
};
/** İlerleme aşamasının etiket+ikonu; bilinmezse "hazırlanıyor"a düşer (her zaman tanımlı döner). */
function asrStage(p?: AsrProgress | null): { label: string; icon: string } {
  return ASR_STAGE[p?.stage || "hazirlik"] || { label: tt("Hazırlanıyor"), icon: "mdi-cog-outline" };
}
/** Saniyeyi "2 dk 5 sn" / "45 sn" gibi gösterir. */
function fmtDur(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} ${tt("sn")}`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} ${tt("dk")} ${r} ${tt("sn")}` : `${m} ${tt("dk")}`;
}
/** İşin başından beri geçen süre (canlı). */
function elapsedOf(p: AsrProgress): number {
  const t0 = Date.parse(p.startedAt || "");
  return Number.isFinite(t0) ? (nowMs.value - t0) / 1000 : 0;
}

async function saveConfig(patch: Partial<Cfg>) {
  try {
    const res = await authFetch<{ config: Cfg }>("/api/youtube/chapters/config", {
      method: "POST",
      body: patch,
    });
    cfg.value = res.config;
  } catch (e: any) {
    showToast(errMsg(e));
  }
}

/** Açıklama / Başlık şeritleri: üç durum (kapalı · öner · otomatik). Motor bayraklarına birebir oturur. */
type TrackState = "off" | "suggest" | "auto";
// Motor yalnızca "öner açık + otomatik açık" ise yazar; tek başına autoWrite* bayrağı iş yapmaz.
const descState = computed<TrackState>(() =>
  cfg.value.suggestDesc ? (cfg.value.autoWriteDesc ? "auto" : "suggest") : "off"
);
const titleState = computed<TrackState>(() =>
  cfg.value.suggestTitle ? (cfg.value.autoWriteTitle ? "auto" : "suggest") : "off"
);
function setDesc(s: TrackState) {
  // autoWrite (düz bölüm): artık açıklama şeridine katlandı, kapalı tutulur
  saveConfig({ suggestDesc: s !== "off", autoWriteDesc: s === "auto", autoWrite: false });
}
function setTitle(s: TrackState) {
  saveConfig({ suggestTitle: s !== "off", autoWriteTitle: s === "auto" });
}

async function togglePlaylist(p: Playlist) {
  const next = selectedSet.value.has(p.id)
    ? cfg.value.playlists.filter((x) => x.id !== p.id)
    : [...cfg.value.playlists, { id: p.id, title: p.title }];
  await saveConfig({ playlists: next });
}

async function genVideo(v: VideoRow) {
  const r = await askConfirm({
    title: tt("Bölümler üretilsin mi?"),
    body: tt("Videonun konuşmasından bölümler üretilecek. İstersen aynı anda açıklamaya da yazabilirim (herkese açık)."),
    sub: v.title,
    thumb: v.thumb,
    okLabel: tt("Sadece üret"),
    altLabel: tt("Üret & yaz"),
  });
  if (r === "cancel") return;
  const alsoWrite = r === "alt";

  busy.value = { ...busy.value, [v.id]: "gen" };
  try {
    const res = await authFetch<{ ok: boolean; job: any }>("/api/youtube/chapters/generate", {
      method: "POST",
      body: {
        videoId: v.id,
        title: v.title,
        playlistId: selectedId.value,
        thumb: v.thumb,
        publishedAt: v.publishedAt,
        writeAfter: alsoWrite ? "chapters" : "none",
      },
    });
    const job = res.job;
    v.status = job.status;
    v.chapterCount = job.chapterCount || 0;
    v.chaptersText = job.chaptersText || null;
    v.error = job.error || null;
    v.nextCheckAt = job.nextCheckAt || null;
    v.suggestedTitle = job.suggestedTitle || null;
    v.suggestedDescription = job.suggestedDescription || null;
    v.titleWrittenAt = job.titleWrittenAt || null;
    v.descWrittenAt = job.descWrittenAt || null;
    if (job.status === "generated") {
      if (alsoWrite) {
        busy.value = { ...busy.value, [v.id]: "write" };
        const w = await authFetch<{ ok: boolean; queued?: boolean; job: any }>("/api/youtube/chapters/write", {
          method: "POST",
          body: { videoId: v.id },
        });
        v.status = w.job.status;
        v.writtenAt = w.job.writtenAt || null;
        v.pendingWrite = w.job.pendingWrite || null;
        showToast(w.queued ? tt(WRITE_QUEUED) : tt("Üretildi ve açıklamaya yazıldı") + " ✅");
      } else {
        openPreview.value = { ...openPreview.value, [v.id]: true };
        showToast(tt("Bölümler üretildi. Önizle ve 'Yaz' de."));
      }
    } else if (job.status === "queued") {
      showToast(
        waitsQuota(job)
          ? tt("YouTube kotası dolu, video sıraya alındı. Kota açılınca otomatik işlenecek.")
          : waitsCaption(job)
            ? tt("Altyazı henüz hazır değil. Birazdan otomatik olarak yeniden bakılacak.")
          : tt("Bu videoda hazır altyazı yok, ses çözümleme sırasına alındı.")
      );
    } else {
      showToast(
        job.error === "altyazi_yok"
          ? tt("YouTube bu videoda henüz otomatik altyazı üretmemiş olabilir (yeni video / altyazı kapalı).")
          : job.error === "altyazi_inemedi"
            ? tt("Altyazı parçası var ama indirilemedi, birazdan tekrar dene.")
            : tt("Bölüm üretilemedi.")
      );
    }
  } catch (e: any) {
    showToast(errMsg(e));
  } finally {
    busy.value = { ...busy.value, [v.id]: "" };
    void loadQueue();
  }
}

const WRITE_QUEUED = "YouTube kotası dolu. Bölümler hazır, kota açılınca otomatik yazılacak.";

async function writeVideo(v: VideoRow) {
  const r = await askConfirm({
    title: tt("Açıklamaya yazılsın mı?"),
    body: tt("Bu videonun açıklamasına bölümler yazılacak (herkese açık)."),
    sub: v.title,
    thumb: v.thumb,
    okLabel: tt("Evet, yaz"),
    danger: true,
  });
  if (r !== "ok") return;
  busy.value = { ...busy.value, [v.id]: "write" };
  try {
    const res = await authFetch<{ ok: boolean; queued?: boolean; job: any }>("/api/youtube/chapters/write", {
      method: "POST",
      body: { videoId: v.id },
    });
    v.status = res.job.status;
    v.writtenAt = res.job.writtenAt || null;
    v.pendingWrite = res.job.pendingWrite || null;
    showToast(res.queued ? tt(WRITE_QUEUED) : tt("Açıklamaya yazıldı") + " ✅");
    loadPlaylists(); // kart "damga yok" sayacını tazele
    loadQueue();
  } catch (e: any) {
    showToast(errMsg(e));
  } finally {
    busy.value = { ...busy.value, [v.id]: "" };
  }
}

// Hangi önizleme sekmesi açık: bolum | baslik | aciklama
const previewTab = ref<Record<string, "bolum" | "baslik" | "aciklama">>({});
const tabOf = (id: string) => previewTab.value[id] || "bolum";
function setTab(id: string, t: "bolum" | "baslik" | "aciklama") {
  previewTab.value = { ...previewTab.value, [id]: t };
}

async function writeTitleFor(v: VideoRow) {
  if (!v.suggestedTitle) return;
  const r = await askConfirm({
    title: tt("Başlık değiştirilsin mi?"),
    body: tt("Videonun başlığı önerilen başlıkla değiştirilecek (herkese açık). #numara, oyun adı ve platform etiketi korunur."),
    sub: v.suggestedTitle,
    thumb: v.thumb,
    okLabel: tt("Evet, başlığı yaz"),
    danger: true,
  });
  if (r !== "ok") return;
  busy.value = { ...busy.value, [v.id]: "title" };
  try {
    const res = await authFetch<{ ok: boolean; job: any }>("/api/youtube/chapters/write-title", {
      method: "POST",
      body: { videoId: v.id },
    });
    v.titleWrittenAt = res.job.titleWrittenAt || null;
    v.title = v.suggestedTitle; // panelde de güncel görünsün
    showToast(tt("Başlık güncellendi") + " ✅");
  } catch (e: any) {
    showToast(errMsg(e));
  } finally {
    busy.value = { ...busy.value, [v.id]: "" };
  }
}

async function writeDescFor(v: VideoRow) {
  if (!v.suggestedDescription) return;
  const r = await askConfirm({
    title: tt("Açıklama yazılsın mı?"),
    body: tt("Önerilen açıklama (giriş + bölümler + hashtag) yazılacak. Mevcut linklerin, hesapların ve metnin korunur (herkese açık)."),
    sub: v.title,
    thumb: v.thumb,
    okLabel: tt("Evet, açıklamayı yaz"),
    danger: true,
  });
  if (r !== "ok") return;
  busy.value = { ...busy.value, [v.id]: "desc" };
  try {
    const res = await authFetch<{ ok: boolean; job: any }>("/api/youtube/chapters/write-desc", {
      method: "POST",
      body: { videoId: v.id },
    });
    v.status = res.job.status;
    v.writtenAt = res.job.writtenAt || null;
    v.descWrittenAt = res.job.descWrittenAt || null;
    showToast(tt("Açıklama yazıldı") + " ✅");
    loadPlaylists();
    loadQueue();
  } catch (e: any) {
    showToast(errMsg(e));
  } finally {
    busy.value = { ...busy.value, [v.id]: "" };
  }
}

async function skipVideo(v: VideoRow, skip: boolean) {
  busy.value = { ...busy.value, [v.id]: "skip" };
  try {
    const res = await authFetch<{ job: any }>("/api/youtube/chapters/skip", {
      method: "POST",
      body: {
        videoId: v.id,
        skip,
        title: v.title,
        playlistId: selectedId.value,
        thumb: v.thumb,
        publishedAt: v.publishedAt,
      },
    });
    v.status = res.job.status;
  } catch (e: any) {
    showToast(errMsg(e));
  } finally {
    busy.value = { ...busy.value, [v.id]: "" };
    void loadQueue();
  }
}

function relink() {
  if (!uid.value) return;
  window.location.href = `/api/youtube/oauth/start?uid=${encodeURIComponent(uid.value)}&write=1`;
}

function togglePreview(v: VideoRow) {
  openPreview.value = { ...openPreview.value, [v.id]: !openPreview.value[v.id] };
}

const selectedPlaylist = computed(() => playlists.value.find((p) => p.id === selectedId.value) || null);

/** Seçili playlist'teki tüm (yapılmamış) videoları sırayla işler. write=true ise açıklamaya da yazar. */
async function runPlaylist(write: boolean) {
  const targets = videos.value.filter((v) => v.status !== "written" && v.status !== "skipped" && v.status !== "queued");
  if (!targets.length) {
    showToast(tt("İşlenecek video yok."));
    return;
  }
  const r = await askConfirm(
    write
      ? {
          title: tt("Tümü üretilip yazılsın mı?"),
          body: tt("Bu playlist'teki {n} videonun açıklamasına bölümler üretilip YAZILACAK (herkese açık).").replace(
            "{n}",
            String(targets.length)
          ),
          sub: selectedPlaylist.value?.title || "",
          thumb: selectedPlaylist.value?.thumb || "",
          okLabel: tt("Evet, üret & yaz"),
          danger: true,
        }
      : {
          title: tt("Tümü üretilsin mi?"),
          body: tt("Bu playlist'teki {n} video için bölüm üretilecek (açıklamaya yazılmaz).").replace(
            "{n}",
            String(targets.length)
          ),
          sub: selectedPlaylist.value?.title || "",
          thumb: selectedPlaylist.value?.thumb || "",
          okLabel: tt("Evet, üret"),
        }
  );
  if (r !== "ok") return;

  bulk.value = { running: true, done: 0, total: targets.length, write };
  let ok = 0;
  let fail = 0;
  let queued = 0;
  let stopped = false;
  for (const v of targets) {
    try {
      const gen = await authFetch<{ job: any }>("/api/youtube/chapters/generate", {
        method: "POST",
        body: { videoId: v.id, title: v.title, playlistId: selectedId.value, thumb: v.thumb, publishedAt: v.publishedAt, writeAfter: write ? "auto" : "none" },
      });
      v.status = gen.job.status;
      v.chapterCount = gen.job.chapterCount || 0;
      v.chaptersText = gen.job.chaptersText || null;
      v.error = gen.job.error || null;
      v.nextCheckAt = gen.job.nextCheckAt || null;
      if (gen.job.status === "queued") {
        queued++;
      } else if (gen.job.status === "generated") {
        if (write) {
          // Config'e göre otomatik yaz: başlık (autoWriteTitle) + açıklama/bölüm. Bölümler her hâlükârda yazılır.
          const w = await authFetch<{ queued?: boolean; job: any }>("/api/youtube/chapters/autowrite", {
            method: "POST",
            body: { videoId: v.id },
          });
          v.status = w.job.status;
          v.writtenAt = w.job.writtenAt || null;
          v.pendingWrite = w.job.pendingWrite || null;
          if (w.queued) queued++;
          else if (w.job.status === "written") ok++;
          else fail++;
        } else {
          ok++;
        }
      } else {
        fail++; // altyazı yok / inemedi gibi hata durumları
      }
    } catch (e: any) {
      fail++;
      showToast(errMsg(e));
      if (needRelink.value) {
        stopped = true;
        break; // yazma izni yoksa devam etmenin anlamı yok
      }
    }
    bulk.value.done++;
  }
  bulk.value.running = false;
  loadPlaylists(); // playlist sayaçlarını tazele
  loadQueue();
  if (stopped) {
    showToast(tt("Durduruldu — önce kanalı 'yazma izniyle' bağlaman gerekiyor."));
  } else if (queued) {
    showToast(
      `${ok ? `${ok} ${tt("tamam")}, ` : ""}${queued} ${tt("video sıraya alındı, otomatik işlenecek")}` +
        (fail ? `, ${fail} ${tt("başarısız")}` : "")
    );
  } else if (fail && ok) {
    showToast(`${ok} ${tt("tamam")}, ${fail} ${tt("başarısız")} ⚠️`);
  } else if (fail && !ok) {
    showToast(tt("Hiçbiri üretilemedi — altyazısı olmayabilir."));
  } else {
    showToast((write ? tt("Toplu işlem bitti") : tt("Üretim bitti")) + " ✅");
  }
}

const STATUS: Record<string, { label: string; cls: string; icon: string }> = {
  none: { label: tt("Yapılmadı"), cls: "none", icon: "mdi-circle-outline" },
  pending: { label: tt("Bekliyor"), cls: "pending", icon: "mdi-timer-sand" },
  queued: { label: tt("Sırada · ses çözülüyor"), cls: "generated", icon: "mdi-progress-clock" },
  generated: { label: tt("Hazır · onay bekliyor"), cls: "generated", icon: "mdi-eye-outline" },
  written: { label: tt("Yazıldı"), cls: "written", icon: "mdi-check-circle" },
  external: { label: tt("Zaman damgası var"), cls: "external", icon: "mdi-clock-outline" },
  skipped: { label: tt("Atlandı"), cls: "skipped", icon: "mdi-minus-circle-outline" },
  error: { label: tt("Hata"), cls: "error", icon: "mdi-alert-circle-outline" },
};
/** İşin gösterilecek durumu: kota beklemesi, ses çözümleme ve onaydan ayrı görünür. */
function statusFor(j: { status: string; error?: string | null; pendingWrite?: string | null; nextCheckAt?: string | null }) {
  if (waitsCaption(j)) {
    const at = j.nextCheckAt ? new Date(j.nextCheckAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" }) : "";
    return { label: tt("Altyazı bekleniyor") + (at ? ` · ${at}` : ""), cls: "pending", icon: "mdi-closed-caption-outline" };
  }
  if (waitsQuota(j)) return { label: tt("Sırada · kota bekliyor"), cls: "pending", icon: "mdi-timer-sand" };
  if (j.status === "generated" && j.pendingWrite)
    return { label: tt("Hazır · kota açılınca yazılacak"), cls: "generated", icon: "mdi-timer-sand" };
  return statusOf(j.status);
}
const statusOf = (s: string) => STATUS[s] || { label: s, cls: "none", icon: "mdi-circle-outline" };

watch(selectedId, () => {
  filter.value = "all";
  vidPage.value = 0;
  if (selectedId.value) loadVideos();
});

function onWinResize() {
  vw.value = window.innerWidth;
}
onMounted(async () => {
  vw.value = window.innerWidth;
  window.addEventListener("resize", onWinResize, { passive: true });
  loading.value = true;
  try {
    await loadConfig();
    if (linked.value) {
      await loadPlaylists();
      await loadQueue();
      syncPolling(); // başka playlist'te queued iş varsa canlı poll başlasın
    }
  } catch (e: any) {
    pageError.value = errMsg(e);
  } finally {
    loading.value = false;
  }
});
onBeforeUnmount(() => {
  window.removeEventListener("resize", onWinResize);
  if (pollTimer) clearInterval(pollTimer);
  if (clockTimer) clearInterval(clockTimer);
});
</script>

<template>
  <div class="ytc">
    <header class="ytc__head">
      <div class="ytc__head-main">
        <h1 class="ytc__title">
          <v-icon icon="mdi-timeline-clock-outline" size="26" />
          {{ tt("Otomasyon") }}
        </h1>
        <p class="ytc__lead">
          {{
            tt(
              "Videolarının konuşmasından otomatik bölüm (chapter) üretir, onayınla açıklamaya yazar. Yeni videolar seçili playlist'lerde otomatik taranır."
            )
          }}
        </p>
      </div>
      <NuxtLink to="/dashboard/platforms/youtube" class="ytc__back">
        <v-icon icon="mdi-chevron-left" size="18" />
        {{ tt("YouTube kanalım") }}
      </NuxtLink>
    </header>

    <div v-if="isOwner && (quota || ytUnits)" class="ytc__quota-row">
      <p v-if="quota && quota.unlimited" class="ytc__quota ytc__quota--unlim">
        <v-icon icon="mdi-infinity" size="15" />
        {{ tt("Bu ay: Sınırsız (kanal sahibi)") }}
      </p>
      <p v-else-if="quota" class="ytc__quota" :class="{ 'ytc__quota--empty': quota.left <= 0 }">
        <v-icon icon="mdi-ticket-confirmation-outline" size="15" />
        {{ tt("Bu ay kalan bölümleme hakkı") }}:
        <strong>{{ quota.left }}</strong> / {{ quota.limit }}
      </p>
      <div
        v-if="ytUnits"
        class="ytc__ytq"
        :class="{ 'ytc__ytq--full': ytUnits.blocked || ytUnits.used >= ytUnits.budget }"
      >
        <div class="ytc__ytq-head">
          <v-icon :icon="ytUnits.blocked ? 'mdi-alert-circle-outline' : 'mdi-youtube'" size="15" />
          <span>
            {{ tt("YouTube günlük kota") }}:
            <strong>~{{ ytUnits.used.toLocaleString() }}</strong> / {{ ytUnits.limit.toLocaleString() }} {{ tt("birim") }}
          </span>
          <span class="ytc__ytq-reset">{{ tt("TR ~11:00'de sıfırlanır") }}</span>
        </div>
        <div class="ytc__ytq-bar"><span :style="{ width: ytPct + '%' }" /></div>
        <p class="ytc__ytq-note">
          {{
            ytUnits.blocked
              ? tt("Kota dolu. Yeni işler sıraya alınır, kota açılınca otomatik işlenir.")
              : tt("Yaklaşık değer (bizim saydığımız); kesin rakam Google Console'da.")
          }}
        </p>
      </div>
    </div>

    <div v-if="!isOwner" class="ytc__state">
      {{ tt("Bu alan kanal sahibine özel.") }}
    </div>

    <template v-else-if="loading">
      <!-- Otomasyon iskeleti -->
      <section class="ytc__card">
        <span class="ytc__skel ytc__skel--head" />
        <div class="ytc__skel-toggle"><span class="ytc__skel ytc__skel--sq" /><span class="ytc__skel ytc__skel--bar" /></div>
        <div class="ytc__skel-toggle"><span class="ytc__skel ytc__skel--sq" /><span class="ytc__skel ytc__skel--bar" /></div>
      </section>
      <!-- Playlist iskeleti -->
      <section class="ytc__card">
        <span class="ytc__skel ytc__skel--head" />
        <div class="ytc__pl-grid">
          <article v-for="n in 8" :key="n" class="ytc__pl-card ytc__pl-card--skel">
            <span class="ytc__skel ytc__skel--thumb" />
            <div class="ytc__pl-body">
              <span class="ytc__skel ytc__skel--title" />
              <span class="ytc__skel ytc__skel--line" />
            </div>
          </article>
        </div>
      </section>
    </template>

    <p v-else-if="pageError" class="ytc__error">{{ pageError }}</p>

    <div v-else-if="!linked" class="ytc__state">
      <v-icon icon="mdi-youtube" size="36" color="#ff5252" />
      <span>{{ tt("Önce YouTube kanalını bağla.") }}</span>
      <NuxtLink to="/dashboard/platforms/youtube" class="ytc__btn ytc__btn--primary">
        {{ tt("YouTube kanalım") }}
      </NuxtLink>
    </div>

    <template v-else>
      <!-- Yazma izni uyarısı -->
      <section v-if="needRelink || !hasToken" class="ytc__relink">
        <v-icon icon="mdi-lock-alert-outline" size="22" />
        <div>
          <strong>{{ tt("Yazma izni gerekli") }}</strong>
          <p>
            {{
              tt(
                "Açıklamaya yazabilmek için kanalı 'yazma izniyle' bağlaman gerekiyor. Google 'doğrulanmamış uygulama' uyarısı gösterirse: Advanced → Go to npmrungame."
              )
            }}
          </p>
        </div>
        <button type="button" class="ytc__btn ytc__btn--primary" @click="relink">
          {{ tt("Yazma izniyle bağla") }}
        </button>
      </section>

      <!-- Ayarlar -->
      <section class="ytc__card">
        <div class="ytc__card-head">
          <h2>{{ tt("Otomatik tamamlamalar") }}</h2>
          <small v-if="cfg.lastScanAt">
            {{ tt("Son tarama") }}: {{ new Date(cfg.lastScanAt).toLocaleString("tr-TR") }}
          </small>
        </div>

        <!-- Ana şalter -->
        <div
          class="ytc__toggle ytc__toggle--master"
          :class="{ 'ytc__toggle--on': cfg.enabled }"
          role="switch"
          :aria-checked="cfg.enabled"
          @click="saveConfig({ enabled: !cfg.enabled })"
        >
          <span class="ytc__toggle-ico"><v-icon icon="mdi-radar" size="22" /></span>
          <div class="ytc__toggle-text">
            <strong>
              {{ tt("Otomatik tarama") }}
              <span class="ytc__pill" :class="{ 'ytc__pill--on': cfg.enabled }">
                {{ cfg.enabled ? tt("AÇIK") : tt("KAPALI") }}
              </span>
            </strong>
            <small>{{
              tt(
                "Açıkken: seçili playlist'lere yeni video düştükçe sistem transkripti çekip bölümleri kendi üretir. Bu ana şalter."
              )
            }}</small>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="cfg.enabled"
            class="ytc__sw"
            :class="{ 'ytc__sw--on': cfg.enabled }"
            @click.stop="saveConfig({ enabled: !cfg.enabled })"
          >
            <span class="ytc__sw-dot" />
          </button>
        </div>

        <!-- Üretilince ne yapılsın: iki şerit, her biri üç durumlu -->
        <div class="ytc__tracks">
          <!-- Açıklama -->
          <div class="ytc__track" :class="{ 'ytc__track--dim': !cfg.enabled }">
            <div class="ytc__track-top">
              <div class="ytc__track-head">
                <span class="ytc__toggle-ico"><v-icon icon="mdi-text-box-outline" size="22" /></span>
                <div class="ytc__track-text">
                  <strong>{{ tt("Açıklama + bölümler") }}</strong>
                  <small>{{ tt("Kısa giriş, hashtag ve zaman damgalı bölümler açıklamaya işlenir.") }}</small>
                </div>
              </div>
              <div class="ytc__seg" role="group" :aria-label="tt('Açıklama modu')">
                <button type="button" class="ytc__seg-btn" :class="{ 'is-on': descState === 'off' }" @click="setDesc('off')">
                  {{ tt("Kapalı") }}
                </button>
                <button type="button" class="ytc__seg-btn ytc__seg-btn--suggest" :class="{ 'is-on': descState === 'suggest' }" @click="setDesc('suggest')">
                  {{ tt("Öner") }}
                </button>
                <button type="button" class="ytc__seg-btn ytc__seg-btn--warn" :class="{ 'is-on': descState === 'auto' }" @click="setDesc('auto')">
                  {{ tt("Otomatik") }}
                </button>
              </div>
            </div>
            <small class="ytc__seg-hint" :class="{ 'ytc__seg-hint--warn': descState === 'auto' }">
              <v-icon v-if="descState === 'auto'" icon="mdi-information-outline" size="15" />
              <template v-if="descState === 'auto'">{{ tt("Onay beklemeden doğrudan açıklamaya yazılır.") }}</template>
              <template v-else-if="descState === 'suggest'">{{ tt("Öneri üretilir; açıklamaya sen 'Yaz' deyince girer.") }}</template>
              <template v-else>{{ tt("Bölümler üretilir ama otomatik yazılmaz; istersen panelden elle işlersin.") }}</template>
            </small>
          </div>

          <!-- Başlık -->
          <div class="ytc__track" :class="{ 'ytc__track--dim': !cfg.enabled }">
            <div class="ytc__track-top">
              <div class="ytc__track-head">
                <span class="ytc__toggle-ico"><v-icon icon="mdi-format-title" size="22" /></span>
                <div class="ytc__track-text">
                  <strong>{{ tt("Başlık") }}</strong>
                  <small>{{ tt("Başlığın açıklayıcı kısmı iyileştirilir. #numara, oyun adı ve platform etiketi korunur.") }}</small>
                </div>
              </div>
              <div class="ytc__seg" role="group" :aria-label="tt('Başlık modu')">
                <button type="button" class="ytc__seg-btn" :class="{ 'is-on': titleState === 'off' }" @click="setTitle('off')">
                  {{ tt("Kapalı") }}
                </button>
                <button type="button" class="ytc__seg-btn ytc__seg-btn--suggest" :class="{ 'is-on': titleState === 'suggest' }" @click="setTitle('suggest')">
                  {{ tt("Öner") }}
                </button>
                <button type="button" class="ytc__seg-btn ytc__seg-btn--warn" :class="{ 'is-on': titleState === 'auto' }" @click="setTitle('auto')">
                  {{ tt("Otomatik") }}
                </button>
              </div>
            </div>
            <small class="ytc__seg-hint" :class="{ 'ytc__seg-hint--warn': titleState === 'auto' }">
              <v-icon v-if="titleState === 'auto'" icon="mdi-information-outline" size="15" />
              <template v-if="titleState === 'auto'">{{ tt("Onay beklemeden başlık otomatik güncellenir.") }}</template>
              <template v-else-if="titleState === 'suggest'">{{ tt("Öneri üretilir; başlığa sen 'Yaz' deyince girer.") }}</template>
              <template v-else>{{ tt("Başlığa dokunulmaz.") }}</template>
            </small>
          </div>
        </div>
      </section>

      <!-- Playlist seçimi -->
      <section class="ytc__card">
        <div class="ytc__card-head ytc__card-head--pl">
          <div class="ytc__pl-head-title">
            <h2>{{ tt("Playlist'ler") }}</h2>
            <small>{{ tt("Otomasyonda olanları işaretle; videolarını görmek için tıkla.") }}</small>
          </div>
          <div v-if="playlists.length > (PL_PAGE_OPTIONS[0] ?? 0)" class="ytc__perpage">
            <span>{{ tt("Sayfa başına") }}</span>
            <div class="ytc__seg">
              <button
                v-for="n in PL_PAGE_OPTIONS"
                :key="n"
                type="button"
                class="ytc__seg-btn"
                :class="{ 'ytc__seg-btn--on': plPerPage === n }"
                @click="plRows = n / plCols"
              >
                {{ n }}
              </button>
            </div>
          </div>
        </div>

        <div v-if="playlistsLoading" class="ytc__pl-grid">
          <article v-for="n in 8" :key="n" class="ytc__pl-card ytc__pl-card--skel">
            <span class="ytc__skel ytc__skel--thumb" />
            <div class="ytc__pl-body">
              <span class="ytc__skel ytc__skel--title" />
              <span class="ytc__skel ytc__skel--line" />
            </div>
          </article>
        </div>
        <p v-else-if="playlistsError" class="ytc__error">{{ playlistsError }}</p>
        <div v-else-if="!playlists.length" class="ytc__state ytc__state--sm">
          {{ tt("Kanalında herkese açık playlist bulunamadı.") }}
        </div>
        <template v-else>
          <div class="ytc__pl-grid">
            <article
              v-for="p in pagedPlaylists"
              :key="p.id"
              class="ytc__pl-card"
              :class="{ 'ytc__pl-card--active': selectedId === p.id }"
              @click="selectedId = p.id"
            >
              <div class="ytc__pl-thumb">
                <img v-if="p.thumb" :src="p.thumb" alt="" referrerpolicy="no-referrer" loading="lazy" />
                <button
                  type="button"
                  class="ytc__pl-check"
                  :class="{ 'ytc__pl-check--on': selectedSet.has(p.id) }"
                  :title="tt('Otomasyona ekle/çıkar')"
                  @click.stop="togglePlaylist(p)"
                >
                  <v-icon :icon="selectedSet.has(p.id) ? 'mdi-check-bold' : 'mdi-plus'" size="16" />
                </button>
                <span v-if="selectedSet.has(p.id)" class="ytc__pl-badge">{{ tt("otomasyonda") }}</span>
                <span
                  v-if="p.gauge && p.gauge.total && p.gauge.missing === 0"
                  class="ytc__pl-done-mark"
                  :title="tt('Tüm videolarda zaman damgası var')"
                >
                  <v-icon icon="mdi-check-circle" size="22" />
                </span>
              </div>
              <div class="ytc__pl-body">
                <strong class="ytc__pl-title">{{ p.title }}</strong>
                <div class="ytc__pl-sub">
                  <span>{{ p.itemCount }} {{ tt("video") }}</span>
                  <span v-if="p.stats && p.stats.generated" class="ytc__pl-wait">
                    {{ p.stats.generated }} {{ tt("bekliyor") }}
                  </span>
                </div>

                <!-- Zaman damgası gauge'u (varsa) -->
                <div v-if="p.gauge && p.gauge.total" class="ytc__pl-gauge">
                  <div
                    class="ytc__pl-gauge-bar"
                    :class="{
                      'ytc__pl-gauge-bar--full': p.gauge.missing === 0,
                      'ytc__pl-gauge-bar--busy': bulk.running && selectedId === p.id,
                    }"
                  >
                    <span :style="{ width: Math.round((p.gauge.withStamps / p.gauge.total) * 100) + '%' }" />
                  </div>
                  <span v-if="bulk.running && selectedId === p.id" class="ytc__pl-gauge-label ytc__pl-gauge-label--busy">
                    <v-icon icon="mdi-autorenew" size="13" class="ytc__spin" />
                    {{ bulk.done }}/{{ bulk.total }} {{ bulk.write ? tt("yazılıyor…") : tt("üretiliyor…") }}
                  </span>
                  <span v-else-if="p.gauge.missing" class="ytc__pl-gauge-label">
                    <v-icon icon="mdi-timer-alert-outline" size="13" />
                    {{ p.gauge.missing }}/{{ p.gauge.total }} {{ tt("damga yok") }}
                  </span>
                </div>
              </div>
            </article>
          </div>

          <div v-if="plTotalPages > 1" class="ytc__pager">
            <button type="button" :disabled="plPage === 0" @click="plPage = Math.max(0, plPage - 1)">
              <v-icon icon="mdi-chevron-left" size="18" />
            </button>
            <span>{{ plPage + 1 }} / {{ plTotalPages }}</span>
            <button
              type="button"
              :disabled="plPage >= plTotalPages - 1"
              @click="plPage = Math.min(plTotalPages - 1, plPage + 1)"
            >
              <v-icon icon="mdi-chevron-right" size="18" />
            </button>
          </div>
        </template>
      </section>

      <!-- Videolar -->
      <section v-if="selectedId" class="ytc__card">
        <div class="ytc__card-head ytc__card-head--vid">
          <div class="ytc__vid-head-title">
            <h2>{{ tt("Videolar") }}</h2>
            <small v-if="selectedPlaylist">{{ selectedPlaylist.title }}</small>
          </div>
          <div class="ytc__bulk">
            <span v-if="bulk.running" class="ytc__bulk-prog">
              <v-icon icon="mdi-loading" size="16" class="ytc__spin" />
              {{ bulk.done }}/{{ bulk.total }}
              {{ bulk.write ? tt("yazılıyor…") : tt("üretiliyor…") }}
            </span>
            <template v-else>
              <button type="button" class="ytc__btn" :disabled="!videos.length" @click="runPlaylist(false)">
                <v-icon icon="mdi-auto-fix" size="16" />
                {{ tt("Tümünü üret") }}
              </button>
              <button
                type="button"
                class="ytc__btn ytc__btn--primary"
                :disabled="!videos.length"
                @click="runPlaylist(true)"
              >
                <v-icon icon="mdi-playlist-check" size="16" />
                {{ tt("Tümünü üret & yaz") }}
              </button>
            </template>
          </div>
        </div>

        <!-- Stat kartları = filtre -->
        <div class="ytc__stats">
          <button
            v-for="s in statCards"
            :key="s.key"
            type="button"
            class="ytc__stat"
            :class="[`ytc__stat--${s.cls}`, { 'ytc__stat--on': filter === s.key }]"
            @click="filter = s.key"
          >
            <v-icon :icon="s.icon" size="72" class="ytc__stat-wm" aria-hidden="true" />
            <span class="ytc__stat-num">{{ s.n }}</span>
            <span class="ytc__stat-label">{{ s.label }}</span>
          </button>
        </div>

        <ul v-if="videosLoading" class="ytc__vids">
          <li v-for="n in 6" :key="n" class="ytc__vid">
            <div class="ytc__vid-row">
              <span class="ytc__skel ytc__skel--vthumb" />
              <div class="ytc__vid-meta">
                <span class="ytc__skel ytc__skel--title" />
                <span class="ytc__skel ytc__skel--line" />
              </div>
              <span class="ytc__skel ytc__skel--btn" />
            </div>
          </li>
        </ul>
        <div v-else-if="!videos.length" class="ytc__state ytc__state--sm">
          {{ tt("Bu playlist'te video yok.") }}
        </div>
        <div v-else-if="!filteredVideos.length" class="ytc__state ytc__state--sm">
          {{ tt("Bu filtrede video yok.") }}
        </div>
        <ul v-else class="ytc__vids">
          <li v-for="v in pagedVideos" :key="v.id" class="ytc__vid">
            <div class="ytc__vid-row">
              <a
                :href="`https://www.youtube.com/watch?v=${v.id}`"
                target="_blank"
                rel="noopener noreferrer"
                class="ytc__vid-thumb"
              >
                <img :src="v.thumb" :alt="v.title" loading="lazy" referrerpolicy="no-referrer" />
              </a>
              <div class="ytc__vid-meta">
                <strong>{{ v.title }}</strong>
                <div class="ytc__vid-sub">
                  <span class="ytc__status" :class="`ytc__status--${statusFor(v).cls}`">
                    <v-icon :icon="statusFor(v).icon" size="13" />
                    {{ statusFor(v).label }}
                  </span>
                  <span v-if="v.chapterCount" class="ytc__chip">
                    <v-icon icon="mdi-format-list-numbered" size="12" />
                    {{ v.chapterCount }} {{ tt("bölüm") }}
                  </span>
                  <span v-if="waitsQuota(v) && quotaPos(v.id)" class="ytc__chip">
                    {{ tt("Kota sırası") }}: {{ quotaPos(v.id) }}
                  </span>
                  <span v-if="v.error === 'altyazi_yok'" class="ytc__chip ytc__chip--warn">
                    <v-icon icon="mdi-closed-caption-outline" size="12" />
                    {{ tt("altyazı yok") }}
                  </span>
                  <span v-else-if="v.error === 'altyazi_inemedi'" class="ytc__chip ytc__chip--warn">
                    <v-icon icon="mdi-cloud-alert" size="12" />
                    {{ tt("altyazı inemedi") }}
                  </span>
                </div>
              </div>
              <div class="ytc__vid-actions">
                <button
                  v-if="v.status === 'none' || v.status === 'pending' || v.status === 'error'"
                  type="button"
                  class="ytc__btn ytc__btn--gen"
                  :disabled="!!busy[v.id]"
                  @click="genVideo(v)"
                >
                  <v-icon
                    :icon="busy[v.id] === 'gen' ? 'mdi-loading' : 'mdi-auto-fix'"
                    size="16"
                    :class="{ ytc__spin: busy[v.id] === 'gen' }"
                  />
                  {{ busy[v.id] === "gen" ? tt("Üretiliyor…") : tt("Üret") }}
                </button>

                <template v-if="v.status === 'generated'">
                  <button type="button" class="ytc__btn" @click="togglePreview(v)">
                    <v-icon :icon="openPreview[v.id] ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" size="16" />
                    {{ openPreview[v.id] ? tt("Gizle") : tt("Önizle") }}
                  </button>
                  <button
                    type="button"
                    class="ytc__btn ytc__btn--primary"
                    :disabled="!!busy[v.id]"
                    @click="writeVideo(v)"
                  >
                    <v-icon
                      :icon="busy[v.id] === 'write' ? 'mdi-loading' : 'mdi-pencil'"
                      size="16"
                      :class="{ ytc__spin: busy[v.id] === 'write' }"
                    />
                    {{ busy[v.id] === "write" ? tt("Yazılıyor…") : tt("Yaz") }}
                  </button>
                </template>

                <a
                  v-if="v.status === 'written' || v.status === 'external'"
                  :href="`https://studio.youtube.com/video/${v.id}/edit`"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ytc__btn"
                >
                  <v-icon icon="mdi-open-in-new" size="16" />
                  {{ tt("Studio'da aç") }}
                </a>

                <button
                  v-if="v.status === 'external'"
                  type="button"
                  class="ytc__btn ytc__btn--ghost"
                  :disabled="!!busy[v.id]"
                  :title="tt('Mevcut damgaların üzerine yeni üret')"
                  @click="genVideo(v)"
                >
                  <v-icon
                    :icon="busy[v.id] === 'gen' ? 'mdi-loading' : 'mdi-autorenew'"
                    size="16"
                    :class="{ ytc__spin: busy[v.id] === 'gen' }"
                  />
                  {{ busy[v.id] === "gen" ? tt("Üretiliyor…") : tt("Yine de üret") }}
                </button>

                <button
                  v-if="v.status !== 'written' && v.status !== 'skipped' && v.status !== 'external'"
                  type="button"
                  class="ytc__btn ytc__btn--ghost"
                  :disabled="!!busy[v.id]"
                  :title="tt('Atla')"
                  @click="skipVideo(v, true)"
                >
                  <v-icon icon="mdi-skip-next" size="16" />
                  {{ tt("Atla") }}
                </button>
                <button
                  v-if="v.status === 'skipped'"
                  type="button"
                  class="ytc__btn ytc__btn--ghost"
                  :disabled="!!busy[v.id]"
                  @click="skipVideo(v, false)"
                >
                  <v-icon icon="mdi-undo" size="16" />
                  {{ tt("Geri al") }}
                </button>
              </div>
            </div>

            <!-- Çözümleme kartı: video altyazısız → ses Gemini ile çözülürken canlı ilerleme -->
            <div v-if="v.status === 'queued' && !waitsQuota(v) && !waitsCaption(v)" class="ytc__asr">
              <div class="ytc__asr-glow" aria-hidden="true" />
              <div class="ytc__asr-head">
                <span class="ytc__asr-spin" aria-hidden="true">
                  <v-icon :icon="asrStage(v.progress).icon" size="18" />
                </span>
                <div class="ytc__asr-head-txt">
                  <strong>{{ asrStage(v.progress).label }}</strong>
                  <span class="ytc__asr-sub">
                    {{ tt("Bu videoda hazır altyazı yok; konuşma sesten çözümleniyor.") }}
                  </span>
                </div>
                <span v-if="v.progress" class="ytc__asr-pct">{{ Math.round(v.progress.pct) }}%</span>
              </div>

              <div class="ytc__asr-bar" :class="{ 'ytc__asr-bar--idle': !v.progress }">
                <span
                  class="ytc__asr-fill"
                  :style="v.progress ? { width: Math.max(4, v.progress.pct) + '%' } : undefined"
                />
              </div>

              <div class="ytc__asr-meta">
                <span v-if="v.progress && v.progress.windows" class="ytc__asr-step">
                  <v-icon icon="mdi-filmstrip" size="12" />
                  {{ tt("Aşama") }} {{ v.progress.window }}/{{ v.progress.windows }}
                </span>
                <span v-if="v.progress && v.progress.segs" class="ytc__asr-step">
                  <v-icon icon="mdi-text" size="12" />
                  {{ v.progress.segs }} {{ tt("satır") }}
                </span>
                <span v-if="v.progress" class="ytc__asr-step">
                  <v-icon icon="mdi-timer-outline" size="12" />
                  {{ fmtDur(elapsedOf(v.progress)) }}
                </span>
                <span
                  v-if="v.progress && v.progress.etaSec != null && v.progress.etaSec > 0"
                  class="ytc__asr-step ytc__asr-step--eta"
                >
                  <v-icon icon="mdi-timer-sand" size="12" />
                  {{ tt("tahmini kalan") }} ~{{ fmtDur(v.progress.etaSec) }}
                </span>
                <span v-else-if="!v.progress" class="ytc__asr-step">{{ tt("Sıraya alındı…") }}</span>
              </div>
            </div>

            <div v-if="openPreview[v.id] && v.chaptersText" class="ytc__pv">
              <!-- Sekmeler: Bölümler | Başlık | Açıklama (öneri varsa) -->
              <div v-if="v.suggestedTitle || v.suggestedDescription" class="ytc__pv-tabs">
                <button
                  type="button"
                  class="ytc__pv-tab"
                  :class="{ 'ytc__pv-tab--on': tabOf(v.id) === 'bolum' }"
                  @click="setTab(v.id, 'bolum')"
                >
                  <v-icon icon="mdi-format-list-numbered" size="14" /> {{ tt("Bölümler") }}
                </button>
                <button
                  v-if="v.suggestedTitle"
                  type="button"
                  class="ytc__pv-tab"
                  :class="{ 'ytc__pv-tab--on': tabOf(v.id) === 'baslik' }"
                  @click="setTab(v.id, 'baslik')"
                >
                  <v-icon icon="mdi-format-title" size="14" /> {{ tt("Başlık") }}
                  <v-icon v-if="v.titleWrittenAt" icon="mdi-check-circle" size="12" class="ytc__pv-done" />
                </button>
                <button
                  v-if="v.suggestedDescription"
                  type="button"
                  class="ytc__pv-tab"
                  :class="{ 'ytc__pv-tab--on': tabOf(v.id) === 'aciklama' }"
                  @click="setTab(v.id, 'aciklama')"
                >
                  <v-icon icon="mdi-text-box-outline" size="14" /> {{ tt("Açıklama") }}
                  <v-icon v-if="v.descWrittenAt" icon="mdi-check-circle" size="12" class="ytc__pv-done" />
                </button>
              </div>

              <!-- Bölümler -->
              <pre v-if="tabOf(v.id) === 'bolum' || (!v.suggestedTitle && !v.suggestedDescription)" class="ytc__preview">{{ v.chaptersText }}</pre>

              <!-- Başlık karşılaştırma -->
              <div v-else-if="tabOf(v.id) === 'baslik'" class="ytc__cmp">
                <div class="ytc__cmp-row">
                  <span class="ytc__cmp-tag">{{ tt("Şu an") }}</span>
                  <p class="ytc__cmp-old">{{ v.title }}</p>
                </div>
                <div class="ytc__cmp-row">
                  <span class="ytc__cmp-tag ytc__cmp-tag--new">{{ tt("Önerilen") }}</span>
                  <p class="ytc__cmp-new">{{ v.suggestedTitle }}</p>
                </div>
                <div class="ytc__cmp-foot">
                  <span v-if="v.titleWrittenAt" class="ytc__cmp-done">
                    <v-icon icon="mdi-check-circle" size="14" /> {{ tt("Başlık yazıldı") }}
                  </span>
                  <button
                    type="button"
                    class="ytc__btn ytc__btn--primary"
                    :disabled="!!busy[v.id]"
                    @click="writeTitleFor(v)"
                  >
                    <v-icon :icon="busy[v.id] === 'title' ? 'mdi-loading' : 'mdi-format-title'" size="16" :class="{ ytc__spin: busy[v.id] === 'title' }" />
                    {{ busy[v.id] === "title" ? tt("Yazılıyor…") : v.titleWrittenAt ? tt("Tekrar yaz") : tt("Başlığı yaz") }}
                  </button>
                </div>
              </div>

              <!-- Açıklama önizleme -->
              <div v-else-if="tabOf(v.id) === 'aciklama'" class="ytc__cmp">
                <p class="ytc__cmp-note">
                  <v-icon icon="mdi-shield-check-outline" size="13" />
                  {{ tt("Mevcut linklerin, hesapların ve metnin korunur; yalnızca giriş, bölümler ve hashtag eklenir/güncellenir.") }}
                </p>
                <pre class="ytc__preview ytc__preview--desc">{{ v.suggestedDescription }}</pre>
                <div class="ytc__cmp-foot">
                  <span v-if="v.descWrittenAt" class="ytc__cmp-done">
                    <v-icon icon="mdi-check-circle" size="14" /> {{ tt("Açıklama yazıldı") }}
                  </span>
                  <button
                    type="button"
                    class="ytc__btn ytc__btn--primary"
                    :disabled="!!busy[v.id]"
                    @click="writeDescFor(v)"
                  >
                    <v-icon :icon="busy[v.id] === 'desc' ? 'mdi-loading' : 'mdi-text-box-check-outline'" size="16" :class="{ ytc__spin: busy[v.id] === 'desc' }" />
                    {{ busy[v.id] === "desc" ? tt("Yazılıyor…") : v.descWrittenAt ? tt("Tekrar yaz") : tt("Açıklamayı yaz") }}
                  </button>
                </div>
              </div>
            </div>
          </li>
        </ul>

        <div v-if="vidTotalPages > 1" class="ytc__pager">
          <button type="button" :disabled="vidPage === 0" @click="vidPage = Math.max(0, vidPage - 1)">
            <v-icon icon="mdi-chevron-left" size="18" />
          </button>
          <span>{{ vidPage + 1 }} / {{ vidTotalPages }}</span>
          <button
            type="button"
            :disabled="vidPage >= vidTotalPages - 1"
            @click="vidPage = Math.min(vidTotalPages - 1, vidPage + 1)"
          >
            <v-icon icon="mdi-chevron-right" size="18" />
          </button>
        </div>
      </section>

      <!-- Kuyruk: tüm playlist'lerdeki bekleyen işlerim (seçili playlist'ten bağımsız) -->
      <section class="ytc__card ytc__queue">
        <div class="ytc__card-head">
          <div class="ytc__vid-head-title">
            <h2>{{ tt("Kuyruk") }}</h2>
            <small>{{ tt("Tüm playlist'lerde bekleyen işlerin burada; iş bittikçe listeden düşer.") }}</small>
          </div>
          <div class="ytc__queue-head-actions">
            <button
              v-if="staleCount"
              type="button"
              class="ytc__btn ytc__btn--sm ytc__btn--danger"
              :disabled="queueBusy"
              @click="clearQueue"
            >
              <v-icon :icon="queueBusy ? 'mdi-loading' : 'mdi-broom'" size="14" :class="{ 'ytc__spin': queueBusy }" />
              {{ tt("Temizle") }} ({{ staleCount }})
            </button>
            <span class="ytc__queue-count" :class="{ 'ytc__queue-count--zero': !queueJobs.length }">
              <v-icon icon="mdi-tray-full" size="15" />
              {{ queueJobs.length }} {{ tt("bekliyor") }}
            </span>
          </div>
        </div>

        <div v-if="queueJobs.length" class="ytc__queue-chips">
          <span v-if="quotaQueue.length" class="ytc__qchip ytc__qchip--pending">
            <v-icon icon="mdi-timer-sand" size="14" />{{ quotaQueue.length }} {{ tt("kota bekliyor") }}
          </span>
          <span v-if="captionQueue" class="ytc__qchip ytc__qchip--pending">
            <v-icon icon="mdi-closed-caption-outline" size="14" />{{ captionQueue }} {{ tt("altyazı bekliyor") }}
          </span>
          <span v-if="queueCounts.queued > quotaQueue.length + captionQueue" class="ytc__qchip ytc__qchip--queued">
            <v-icon icon="mdi-progress-clock" size="14" />{{ queueCounts.queued - quotaQueue.length - captionQueue }} {{ tt("ses çözülüyor") }}
          </span>
          <span v-if="queueCounts.pending" class="ytc__qchip ytc__qchip--pending">
            <v-icon icon="mdi-timer-sand" size="14" />{{ queueCounts.pending }} {{ tt("bekliyor") }}
          </span>
          <span v-if="queueCounts.generated" class="ytc__qchip ytc__qchip--generated">
            <v-icon icon="mdi-eye-outline" size="14" />{{ queueCounts.generated }} {{ tt("onay bekliyor") }}
          </span>
          <span v-if="queueCounts.error" class="ytc__qchip ytc__qchip--error">
            <v-icon icon="mdi-alert-circle-outline" size="14" />{{ queueCounts.error }} {{ tt("hata") }}
          </span>
        </div>

        <ul v-if="queueJobs.length" class="ytc__queue-list">
          <li v-for="j in queueJobs" :key="j.videoId" class="ytc__qitem" :data-k="statusFor(j).cls">
            <a
              :href="`https://www.youtube.com/watch?v=${j.videoId}`"
              target="_blank"
              rel="noopener noreferrer"
              class="ytc__qitem-thumb"
            >
              <img v-if="j.thumb" :src="j.thumb" alt="" referrerpolicy="no-referrer" loading="lazy" />
              <v-icon v-else icon="mdi-youtube" size="20" />
            </a>
            <div class="ytc__qitem-meta">
              <strong>{{ j.title || j.videoId }}</strong>
              <small>
                <span class="ytc__qitem-badge" :class="`ytc__qitem-badge--${statusFor(j).cls}`">
                  <v-icon :icon="statusFor(j).icon" size="13" />{{ statusFor(j).label }}
                </span>
                <template v-if="waitsQuota(j)"> · {{ tt("Kota sırası") }}: {{ quotaPos(j.videoId) }}</template>
                <template v-if="j.status === 'generated' && j.chapterCount"> · {{ j.chapterCount }} {{ tt("bölüm") }}</template>
                <template v-if="j.status === 'error' && j.error"> · {{ j.error }}</template>
                <template v-if="playlistTitleOf(j.playlistId)"> · {{ playlistTitleOf(j.playlistId) }}</template>
              </small>
            </div>
            <div class="ytc__qitem-actions">
              <button
                v-if="j.playlistId && j.playlistId !== selectedId"
                type="button"
                class="ytc__btn ytc__btn--sm"
                @click="selectedId = j.playlistId as string"
              >
                {{ tt("Git") }}
              </button>
              <button
                type="button"
                class="ytc__btn ytc__btn--sm ytc__btn--ghost"
                :disabled="queueBusy"
                :title="tt('Kuyruktan kaldır')"
                @click="dismissOne(j.videoId)"
              >
                <v-icon icon="mdi-close" size="14" />
                {{ tt("Kaldır") }}
              </button>
            </div>
          </li>
        </ul>
        <div v-else class="ytc__state ytc__state--sm">
          <v-icon icon="mdi-check-circle-outline" size="22" color="#22c55e" />
          {{ tt("Kuyrukta bekleyen iş yok — hepsi işlendi.") }}
        </div>
      </section>
    </template>

    <transition name="ytc-toast">
      <div v-if="toast" class="ytc__toast">{{ toast }}</div>
    </transition>

    <!-- Şık onay kutusu -->
    <transition name="ytc-modal">
      <div v-if="confirmBox.open" class="ytc__modal-wrap" @click.self="closeConfirm('cancel')">
        <div class="ytc__modal" role="dialog" aria-modal="true">
          <div v-if="confirmBox.thumb" class="ytc__modal-cover">
            <img :src="confirmBox.thumb" alt="" referrerpolicy="no-referrer" />
            <span class="ytc__modal-cover-fade" aria-hidden="true" />
            <span class="ytc__modal-cover-ico" :class="{ 'ytc__modal-cover-ico--danger': confirmBox.danger }">
              <v-icon :icon="confirmBox.danger ? 'mdi-alert' : 'mdi-auto-fix'" size="22" />
            </span>
          </div>
          <div v-else class="ytc__modal-ico" :class="{ 'ytc__modal-ico--danger': confirmBox.danger }">
            <v-icon :icon="confirmBox.danger ? 'mdi-alert' : 'mdi-help-circle-outline'" size="26" />
          </div>

          <div class="ytc__modal-text">
            <h3 class="ytc__modal-title">{{ confirmBox.title }}</h3>
            <p v-if="confirmBox.body" class="ytc__modal-body">{{ confirmBox.body }}</p>
            <p v-if="confirmBox.sub" class="ytc__modal-sub">{{ confirmBox.sub }}</p>
          </div>

          <div class="ytc__modal-actions">
            <button type="button" class="ytc__btn ytc__btn--ghost" @click="closeConfirm('cancel')">
              {{ tt("Vazgeç") }}
            </button>
            <div class="ytc__modal-actions-right">
              <button
                type="button"
                class="ytc__btn"
                :class="confirmBox.danger ? 'ytc__btn--primary' : 'ytc__btn--gen'"
                @click="closeConfirm('ok')"
              >
                {{ confirmBox.okLabel }}
              </button>
              <button
                v-if="confirmBox.altLabel"
                type="button"
                class="ytc__btn ytc__btn--primary"
                @click="closeConfirm('alt')"
              >
                {{ confirmBox.altLabel }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.ytc {
  max-width: max(1000px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.25rem 0.35rem 3rem;
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
  color: var(--panel-text, #e8eef7);
}

/* Kart yoğun sayfa: geniş görünüm + büyük ekranda kenar boşluğunu kaldır, panele yay. */
@media (min-width: 1600px) {
  :global(html.wide .ytc) {
    max-width: 100%;
  }
}

.ytc__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.25rem;
}

.ytc__head-main {
  min-width: 0;
}

.ytc__back {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.4rem 0.8rem 0.4rem 0.55rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.03);
  color: var(--panel-muted, #94a3b8);
  text-decoration: none;
  font-weight: 750;
  font-size: 0.82rem;
  transition: border-color 0.2s, color 0.2s, background 0.2s;
}

.ytc__back:hover {
  border-color: rgb(var(--ink) / 0.2);
  color: var(--panel-text, #e8eef7);
  background: rgb(var(--ink) / 0.06);
}

@media (max-width: 560px) {
  .ytc__head {
    flex-direction: column-reverse;
    align-items: stretch;
  }
  .ytc__back {
    align-self: flex-end;
  }
}

.ytc__title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.4rem 0 0;
  font-size: clamp(1.4rem, 3vw, 1.8rem);
  font-weight: 900;
  letter-spacing: -0.03em;
}

.ytc__title :deep(.v-icon) {
  color: #ff5252;
}

.ytc__lead {
  margin: 0.45rem 0 0;
  color: var(--panel-muted, #94a3b8);
  max-width: 46rem;
  line-height: 1.5;
  font-size: 0.9rem;
}

/* Aylık hak rozeti + günlük kota kartı yan yana (alt alta değil) */
.ytc__quota-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 0.6rem;
  margin-bottom: 1.25rem;
}
.ytc__quota-row .ytc__quota,
.ytc__quota-row .ytc__ytq {
  margin: 0;
}
.ytc__quota-row .ytc__quota {
  flex: 0 0 auto;
}
.ytc__quota-row .ytc__ytq {
  flex: 0 1 auto;
}

.ytc__quota {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0.6rem 0 0;
  padding: 0.3rem 0.65rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #34d399) 35%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #34d399) 12%, transparent);
  color: var(--panel-text, #e8eef7);
  font-size: 0.8rem;
  font-weight: 650;
}
.ytc__quota strong {
  font-weight: 800;
}
.ytc__quota--unlim {
  border-color: color-mix(in srgb, #a78bfa 40%, transparent);
  background: color-mix(in srgb, #a78bfa 14%, transparent);
}
.ytc__quota--empty {
  border-color: color-mix(in srgb, #f43f5e 45%, transparent);
  background: color-mix(in srgb, #f43f5e 12%, transparent);
}

/* YouTube günlük kota göstergesi */
.ytc__ytq {
  margin: 0.6rem 0 0;
  padding: 0.55rem 0.75rem;
  max-width: 460px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--panel-text, #e8eef7) 14%, transparent);
  background: color-mix(in srgb, var(--panel-text, #e8eef7) 5%, transparent);
}
.ytc__ytq--full {
  border-color: color-mix(in srgb, #f43f5e 45%, transparent);
  background: color-mix(in srgb, #f43f5e 10%, transparent);
}
.ytc__ytq-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8rem;
  font-weight: 650;
  color: var(--panel-text, #e8eef7);
}
.ytc__ytq-head strong {
  font-weight: 800;
}
.ytc__ytq-reset {
  margin-left: auto;
  font-size: 0.72rem;
  font-weight: 600;
  opacity: 0.65;
}
.ytc__ytq-bar {
  margin: 0.4rem 0 0.35rem;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--panel-text, #e8eef7) 12%, transparent);
}
.ytc__ytq-bar > span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--panel-accent, #34d399);
  transition: width 0.3s ease;
}
.ytc__ytq--full .ytc__ytq-bar > span {
  background: #f43f5e;
}
.ytc__ytq-note {
  margin: 0;
  font-size: 0.72rem;
  opacity: 0.7;
  color: var(--panel-text, #e8eef7);
}

.ytc__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
  padding: 2.5rem 1rem;
  text-align: center;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
  color: var(--panel-muted, #94a3b8);
}

.ytc__state--sm {
  padding: 1.35rem;
}

.ytc__error {
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  padding: 0.85rem 1rem;
  border-radius: 0.75rem;
  background: rgba(239, 83, 80, 0.12);
  border: 1px solid rgba(239, 83, 80, 0.3);
}

.ytc__relink {
  display: flex;
  gap: 0.85rem;
  align-items: center;
  flex-wrap: wrap;
  padding: 1rem 1.1rem;
  margin-bottom: 1rem;
  border-radius: 1rem;
  border: 1px solid rgba(255, 171, 64, 0.4);
  background: rgba(255, 171, 64, 0.1);
}

.ytc__relink :deep(.v-icon) {
  color: #ffab40;
}

.ytc__relink strong {
  font-weight: 850;
}

.ytc__relink p {
  margin: 0.15rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.84rem;
  line-height: 1.45;
  max-width: 42rem;
}

.ytc__relink button {
  margin-left: auto;
}

.ytc__card {
  margin-bottom: 1.1rem;
  padding: 1.05rem 1.1rem 1.2rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.ytc__card-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.9rem;
}

.ytc__card-head h2 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 850;
}

.ytc__card-head small {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.76rem;
}

.ytc__pending {
  color: #ffab40 !important;
  font-weight: 800 !important;
}

/* toggle cards */
.ytc__toggle {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.9rem 1rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
  cursor: pointer;
  user-select: none;
  transition: border-color 0.25s, background 0.25s, opacity 0.25s;
}

.ytc__toggle:hover {
  border-color: rgb(var(--ink) / 0.16);
}

.ytc__toggle + .ytc__toggle {
  margin-top: 0.6rem;
}

/* Ana şalter tam genişlik, altında iki eşit şerit */
.ytc__toggle--master {
  margin-bottom: 0.7rem;
}

.ytc__tracks {
  display: grid;
  gap: 0.6rem;
}
@media (min-width: 900px) {
  .ytc__tracks {
    grid-template-columns: 1fr 1fr;
  }
}

.ytc__track {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 0.9rem 1rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
  min-width: 0;
  transition: opacity 0.25s;
}
.ytc__track--dim {
  opacity: 0.55;
}
/* Metin solda, segment seçici sağda (sağdaki boşluk değerlenir) */
.ytc__track-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
  flex-wrap: wrap;
}
.ytc__track-head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 1 1 13rem;
  min-width: 0;
}
.ytc__track-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.ytc__track-text strong {
  font-size: 0.92rem;
  font-weight: 800;
}
.ytc__track-text small {
  font-size: 0.74rem;
  opacity: 0.72;
  line-height: 1.35;
}

/* Üç durumlu segment seçici: Kapalı · Öner · Otomatik (içeriğe göre, sağa yaslı) */
.ytc__seg {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 0.2rem;
  padding: 0.22rem;
  border-radius: 0.7rem;
  background: rgb(var(--ink) / 0.07);
  border: 1px solid rgb(var(--ink) / 0.06);
}
.ytc__seg-btn {
  min-width: 4.4rem;
  padding: 0.48rem 0.7rem;
  border-radius: 0.55rem;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
  background: transparent;
  cursor: pointer;
  transition: background 0.2s, color 0.2s, box-shadow 0.2s;
}
.ytc__seg-btn:hover {
  color: var(--panel-text, #e2e8f0);
}
.ytc__seg-btn.is-on {
  color: #fff;
  background: rgb(var(--ink) / 0.2);
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.22);
}
.ytc__seg-btn--suggest.is-on {
  background: linear-gradient(135deg, #2563eb, #0ea5e9);
}
.ytc__seg-btn--warn.is-on {
  background: linear-gradient(135deg, #ef4444, #dc2626);
}
.ytc__seg-hint {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: auto; /* iki kartta da alta hizalı dursun */
  font-size: 0.73rem;
  opacity: 0.7;
  line-height: 1.35;
  min-height: 1.1em;
}
/* Otomatik seçiliyken nötr bilgi kutusu (hata gibi görünmesin) */
.ytc__seg-hint--warn {
  opacity: 1;
  color: var(--panel-muted, #94a3b8);
  background: rgb(var(--ink) / 0.05);
  border: 1px solid rgb(var(--ink) / 0.12);
  border-radius: 0.55rem;
  padding: 0.4rem 0.6rem;
  font-weight: 600;
}

.ytc__toggle--on {
  border-color: rgba(255, 82, 82, 0.45);
  background:
    radial-gradient(ellipse 60% 120% at 0% 0%, rgba(255, 82, 82, 0.12), transparent 60%),
    rgb(var(--ink) / 0.03);
}

.ytc__toggle--dim {
  opacity: 0.55;
}

.ytc__toggle-ico {
  flex-shrink: 0;
  width: 2.6rem;
  height: 2.6rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 0.75rem;
  background: rgb(var(--ink) / 0.06);
  color: var(--panel-muted, #94a3b8);
  transition: background 0.25s, color 0.25s;
}

.ytc__toggle--on .ytc__toggle-ico {
  background: rgba(255, 82, 82, 0.16);
  color: #ff7a6b;
}

.ytc__toggle-text {
  flex: 1;
  min-width: 0;
}

.ytc__toggle-text strong {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.95rem;
  font-weight: 850;
}

.ytc__toggle-text small {
  display: block;
  margin-top: 0.2rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.8rem;
  line-height: 1.45;
}

.ytc__pill {
  font-size: 0.64rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.12);
  color: var(--panel-muted, #94a3b8);
}

.ytc__pill--on {
  background: rgba(105, 240, 174, 0.2);
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
}

.ytc__pill--warn {
  background: rgba(255, 171, 64, 0.22);
  color: #ffab40;
}

.ytc__pill--soft {
  text-transform: lowercase;
  letter-spacing: 0;
  font-weight: 800;
  background: rgba(138, 180, 255, 0.18);
  color: color-mix(in oklab, #8ab4ff var(--ck), #2a4d8f);
}

/* nice switch */
.ytc__sw {
  position: relative;
  flex-shrink: 0;
  width: 3.1rem;
  height: 1.7rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: rgb(var(--ink) / 0.14);
  cursor: pointer;
  padding: 0;
  transition: background 0.28s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.28s;
}

.ytc__sw-dot {
  position: absolute;
  top: 0.2rem;
  left: 0.2rem;
  width: 1.2rem;
  height: 1.2rem;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.35);
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.ytc__sw--on {
  background: linear-gradient(135deg, #ff6b3d, #ff5252);
  border-color: transparent;
  box-shadow: 0 0 0 4px rgba(255, 82, 82, 0.14), 0 6px 16px -8px rgba(255, 82, 82, 0.9);
}

.ytc__sw--on .ytc__sw-dot {
  transform: translateX(1.4rem);
}

.ytc__sw--sm { width: 2.5rem; height: 1.4rem; }
.ytc__sw--sm .ytc__sw-dot { width: 1rem; height: 1rem; top: 0.17rem; left: 0.17rem; }
.ytc__sw--sm.ytc__sw--on .ytc__sw-dot { transform: translateX(1.08rem); }

/* "öner" altındaki tam-otomatik alt anahtarı */
.ytc__subtoggle {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin: 0.4rem 0 0 1.9rem;
  padding: 0.55rem 0.8rem;
  border-radius: 12px;
  border: 1px dashed rgb(var(--ink) / 0.16);
  background: rgb(var(--ink) / 0.03);
  cursor: pointer;
}
.ytc__subtoggle--on {
  border-style: solid;
  border-color: color-mix(in srgb, #ff5252 40%, transparent);
  background: color-mix(in srgb, #ff5252 8%, transparent);
}
.ytc__subtoggle-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.15rem; }
.ytc__subtoggle-text strong { font-size: 0.82rem; display: inline-flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
.ytc__subtoggle-text small { font-size: 0.73rem; opacity: 0.72; }
@media (max-width: 560px) {
  .ytc__subtoggle { margin-left: 0.5rem; }
}

/* stat / filter cards */
.ytc__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.6rem;
  margin-bottom: 1rem;
}

@media (max-width: 720px) {
  .ytc__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.ytc__stat {
  --tone: #94a3b8;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.1rem;
  padding: 0.8rem 0.9rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.2s, background 0.2s, transform 0.12s;
}

.ytc__stat:hover {
  transform: translateY(-1px);
}

.ytc__stat-wm {
  position: absolute;
  right: -0.35rem;
  bottom: -0.6rem;
  color: var(--tone);
  opacity: 0.14;
  pointer-events: none;
  transition: opacity 0.2s, transform 0.2s;
}

.ytc__stat:hover .ytc__stat-wm {
  opacity: 0.2;
  transform: scale(1.06);
}

.ytc__stat--on .ytc__stat-wm {
  opacity: 0.26;
}

.ytc__stat-num,
.ytc__stat-label {
  position: relative;
  z-index: 1;
}

.ytc__stat--todo {
  --tone: #ffab40;
}
.ytc__stat--generated {
  --tone: #ff8a80;
}
.ytc__stat--written {
  --tone: #69f0ae;
}
.ytc__stat--all {
  --tone: #8ab4ff;
}

.ytc__stat--on {
  border-color: color-mix(in srgb, var(--tone) 65%, transparent);
  background:
    radial-gradient(ellipse 90% 120% at 50% 0%, color-mix(in srgb, var(--tone) 20%, transparent), transparent 70%),
    rgb(var(--ink) / 0.03);
}

.ytc__stat-num {
  font-size: 1.4rem;
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.1;
}

.ytc__stat-label {
  font-size: 0.72rem;
  font-weight: 750;
  color: var(--panel-muted, #94a3b8);
}

/* playlists — card grid */
.ytc__pl-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.7rem;
}

@media (min-width: 1400px) {
  .ytc__pl-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

/* Geniş görünüm açıkken büyük ekranda daha çok sütun.
   html.wide'a bağlı: kapalıyken sayfa 1000px'te kaldığından kartlar daralmasın. */
@media (min-width: 1700px) {
  :global(html.wide .ytc__pl-grid) {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

@media (min-width: 2500px) {
  :global(html.wide .ytc__pl-grid) {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .ytc__pl-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .ytc__pl-grid {
    grid-template-columns: 1fr;
  }
}

.ytc__pl-card {
  position: relative;
  display: flex;
  flex-direction: column;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.02);
  border-radius: 0.9rem;
  overflow: hidden;
  cursor: pointer;
  text-align: left;
  color: inherit;
  padding: 0;
  transition: border-color 0.2s, background 0.2s, transform 0.12s;
}

.ytc__pl-card:hover {
  transform: translateY(-2px);
  border-color: rgb(var(--ink) / 0.18);
}

.ytc__pl-card--active {
  border-color: rgba(255, 82, 82, 0.6);
  background: rgba(255, 82, 82, 0.07);
}

.ytc__pl-thumb {
  position: relative;
  aspect-ratio: 16 / 9;
  background: #000;
}

.ytc__pl-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.ytc__pl-check {
  position: absolute;
  top: 0.45rem;
  left: 0.45rem;
  width: 1.9rem;
  height: 1.9rem;
  border-radius: 0.55rem;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(2px);
  transition: background 0.2s, border-color 0.2s, transform 0.12s;
}

.ytc__pl-check:hover {
  transform: scale(1.08);
}

.ytc__pl-check--on {
  background: #ff5252;
  border-color: transparent;
  color: #fff;
}

.ytc__pl-badge {
  position: absolute;
  bottom: 0.45rem;
  right: 0.45rem;
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 0.18rem 0.5rem;
  border-radius: 999px;
  background: rgba(255, 82, 82, 0.9);
  color: #fff;
}

.ytc__pl-body {
  padding: 0.6rem 0.7rem 0.7rem;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
}

.ytc__pl-title {
  font-size: 0.88rem;
  font-weight: 800;
  line-height: 1.25;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.ytc__pl-sub {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  font-size: 0.74rem;
  color: var(--panel-muted, #94a3b8);
}

.ytc__pl-done {
  color: #69f0ae;
  font-weight: 750;
}

.ytc__pl-wait {
  color: #ffab40;
  font-weight: 750;
}

/* playlist zaman damgası gauge'u (dikey: bar üstte, etiket altta) */
.ytc__pl-gauge {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-top: 0.15rem;
}

.ytc__pl-gauge-bar {
  height: 6px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.1);
  overflow: hidden;
}

.ytc__pl-gauge-bar > span {
  display: block;
  height: 100%;
  border-radius: 999px;
  /* light modda (--ck:0%) daha koyu/az doygun; dark modda (--ck:100%) parlak */
  background: linear-gradient(
    90deg,
    color-mix(in oklab, #ffab40 var(--ck), #b9710a),
    color-mix(in oklab, #ff8a80 var(--ck), #bd5447)
  );
  transition: width 0.45s ease;
}

.ytc__pl-gauge-bar--full > span {
  background: linear-gradient(
    90deg,
    color-mix(in oklab, #69f0ae var(--ck), #0a8f55),
    color-mix(in oklab, #00c853 var(--ck), #0a8f4d)
  );
}

/* toplu işlem sürerken: bar boyunca akan shimmer */
.ytc__pl-gauge-bar--busy {
  position: relative;
  background: rgb(var(--ink) / 0.12);
}
.ytc__pl-gauge-bar--busy > span {
  background: linear-gradient(
    90deg,
    color-mix(in oklab, #ffab40 var(--ck), #b9710a),
    color-mix(in oklab, #ff8a80 var(--ck), #bd5447)
  );
  opacity: 0.55;
}
.ytc__pl-gauge-bar--busy::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(255, 255, 255, 0.55) 50%,
    transparent 100%
  );
  transform: translateX(-100%);
  animation: ytc-gauge-sweep 1.1s ease-in-out infinite;
}
@keyframes ytc-gauge-sweep {
  to {
    transform: translateX(100%);
  }
}

.ytc__pl-gauge-label--busy {
  color: #ffd180;
}

.ytc__pl-gauge-label {
  align-self: flex-end;
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-size: 0.68rem;
  font-weight: 800;
  color: #ffab40;
  white-space: nowrap;
}

/* tüm videolar damgalı → kapakta sağ üst yeşil check */
.ytc__pl-done-mark {
  position: absolute;
  top: 0.45rem;
  right: 0.45rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.5);
  color: #69f0ae;
  backdrop-filter: blur(2px);
}

.ytc__pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  margin-top: 0.9rem;
  font-size: 0.82rem;
  color: var(--panel-muted, #94a3b8);
  font-weight: 700;
}

.ytc__pager button {
  width: 2rem;
  height: 2rem;
  border-radius: 0.6rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: rgb(var(--ink) / 0.03);
  color: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: border-color 0.2s, background 0.2s;
}

.ytc__pager button:hover:not(:disabled) {
  border-color: rgb(var(--ink) / 0.25);
  background: rgb(var(--ink) / 0.07);
}

.ytc__pager button:disabled {
  opacity: 0.35;
  cursor: default;
}

/* playlist başlık + sayfa başına seçici */
.ytc__card-head--pl {
  align-items: center;
}

.ytc__pl-head-title {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.ytc__pl-head-title small {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.76rem;
}

.ytc__perpage {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}

.ytc__seg {
  display: inline-flex;
  padding: 0.18rem;
  gap: 0.15rem;
  border-radius: 0.65rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.04);
}

.ytc__seg-btn {
  min-width: 2rem;
  padding: 0.22rem 0.5rem;
  border: 0;
  border-radius: 0.5rem;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  font-weight: 800;
  font-size: 0.8rem;
  cursor: pointer;
  transition: background 0.18s, color 0.18s, box-shadow 0.18s;
}

.ytc__seg-btn:hover {
  color: var(--panel-text, #e8eef7);
}

.ytc__seg-btn--on {
  background: linear-gradient(135deg, #ff5252, #e53935);
  color: #fff;
  box-shadow: 0 2px 8px rgba(255, 82, 82, 0.3);
}

/* videos header + bulk */
.ytc__card-head--vid {
  align-items: center;
}

.ytc__vid-head-title {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.ytc__vid-head-title small {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.76rem;
  font-weight: 650;
}

.ytc__bulk {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.ytc__bulk-prog {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8rem;
  font-weight: 750;
  color: #ffab40;
}

/* videos */
.ytc__vids {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.6rem;
}

.ytc__vid {
  padding: 0.6rem;
  border-radius: 0.85rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.02);
}

.ytc__vid-row {
  display: flex;
  gap: 0.75rem;
  align-items: center;
}

.ytc__vid-thumb {
  width: 6.5rem;
  flex-shrink: 0;
  aspect-ratio: 16 / 9;
  border-radius: 0.5rem;
  overflow: hidden;
  background: #000;
}

.ytc__vid-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ytc__vid-meta {
  flex: 1;
  min-width: 0;
}

.ytc__vid-meta strong {
  display: block;
  font-size: 0.88rem;
  font-weight: 700;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.ytc__vid-sub {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.35rem;
}

.ytc__status {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-size: 0.7rem;
  font-weight: 800;
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.1);
  color: var(--panel-muted, #94a3b8);
}

.ytc__status--generated {
  background: rgba(255, 171, 64, 0.2);
  color: #ffab40;
}

.ytc__status--written {
  background: rgba(105, 240, 174, 0.18);
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
}

.ytc__status--error {
  background: rgba(239, 83, 80, 0.18);
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
}

.ytc__status--external {
  background: rgba(138, 180, 255, 0.18);
  color: color-mix(in oklab, #8ab4ff var(--ck), #2a4d8f);
}

.ytc__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  color: var(--panel-muted, #94a3b8);
}

.ytc__chip--warn {
  background: rgba(255, 171, 64, 0.16);
  color: #ffab40;
}

.ytc__vid-actions {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  justify-content: flex-end;
  flex-shrink: 0;
}

@media (max-width: 640px) {
  .ytc__vid-row {
    flex-wrap: wrap;
  }
  .ytc__vid-actions {
    width: 100%;
    justify-content: flex-start;
  }
}

.ytc__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 2.1rem;
  padding: 0.35rem 0.8rem;
  border-radius: 0.6rem;
  border: 1px solid rgb(var(--ink) / 0.14);
  background: rgb(var(--ink) / 0.05);
  color: inherit;
  font-weight: 750;
  font-size: 0.82rem;
  text-decoration: none;
  cursor: pointer;
}

.ytc__btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.ytc__btn--primary {
  background: linear-gradient(135deg, #ff5252, #e53935);
  border-color: transparent;
  color: #fff;
}

.ytc__btn--ghost {
  background: transparent;
  color: var(--panel-muted, #94a3b8);
}

/* "Üret" — üretim aksiyonu (sihir/amber) */
.ytc__btn--gen {
  background: color-mix(in srgb, #ffab40 16%, transparent);
  border-color: color-mix(in srgb, #ffab40 45%, transparent);
  color: color-mix(in oklab, #ffab40 var(--ck), #9a5a00);
}

.ytc__btn--gen:hover:not(:disabled) {
  background: color-mix(in srgb, #ffab40 26%, transparent);
  border-color: color-mix(in srgb, #ffab40 65%, transparent);
}

.ytc__btn--gen :deep(.v-icon) {
  color: #ffab40;
}

.ytc__spin {
  animation: ytc-spin 0.9s linear infinite;
}

/* ---- Çözümleme (ASR) kartı ---- */
.ytc__asr {
  position: relative;
  overflow: hidden;
  margin-top: 0.7rem;
  padding: 0.85rem 0.95rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 171, 64, 0.28);
  background: linear-gradient(
    180deg,
    rgba(255, 171, 64, 0.1),
    rgb(var(--ink) / 0.03)
  );
}
.ytc__asr-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(60% 120% at 0% 0%, rgba(255, 171, 64, 0.16), transparent 70%);
  animation: ytc-asr-breathe 3.2s ease-in-out infinite;
}
.ytc__asr-head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.6rem;
}
.ytc__asr-spin {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  flex-shrink: 0;
  border-radius: 50%;
  color: #ffab40;
  background: rgba(255, 171, 64, 0.16);
  box-shadow: 0 0 0 0 rgba(255, 171, 64, 0.45);
  animation: ytc-asr-pulse 1.8s ease-out infinite;
}
.ytc__asr-spin :deep(.v-icon) {
  animation: ytc-spin 2.4s linear infinite;
}
.ytc__asr-head-txt {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}
.ytc__asr-head-txt strong {
  font-size: 0.86rem;
  font-weight: 800;
  color: color-mix(in oklab, #ffab40 var(--ck), #9a5a00);
}
.ytc__asr-sub {
  font-size: 0.72rem;
  color: var(--panel-muted, #94a3b8);
}
.ytc__asr-pct {
  margin-left: auto;
  font-size: 1.05rem;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  color: color-mix(in oklab, #ffab40 var(--ck), #9a5a00);
}
.ytc__asr-bar {
  position: relative;
  height: 7px;
  margin: 0.7rem 0 0.55rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.1);
  overflow: hidden;
}
.ytc__asr-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #ffab40, #ffd27a);
  box-shadow: 0 0 10px rgba(255, 171, 64, 0.5);
  transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}
/* ilerleme henüz yokken (sıraya yeni alındı): belirsiz kayan çubuk */
.ytc__asr-bar--idle .ytc__asr-fill {
  width: 35%;
  animation: ytc-asr-indet 1.3s ease-in-out infinite;
}
.ytc__asr-meta {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.7rem;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}
.ytc__asr-step {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.ytc__asr-step--eta {
  color: color-mix(in oklab, #ffab40 var(--ck), #9a5a00);
}
@keyframes ytc-asr-breathe {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
@keyframes ytc-asr-pulse {
  0% { box-shadow: 0 0 0 0 rgba(255, 171, 64, 0.45); }
  70% { box-shadow: 0 0 0 9px rgba(255, 171, 64, 0); }
  100% { box-shadow: 0 0 0 0 rgba(255, 171, 64, 0); }
}
@keyframes ytc-asr-indet {
  0% { transform: translateX(-120%); }
  100% { transform: translateX(340%); }
}
@media (prefers-reduced-motion: reduce) {
  .ytc__asr-glow,
  .ytc__asr-spin,
  .ytc__asr-spin :deep(.v-icon),
  .ytc__asr-bar--idle .ytc__asr-fill {
    animation: none;
  }
}

/* iskelet (skeleton) yükleme */
.ytc__skel {
  display: block;
  border-radius: 6px;
  background: linear-gradient(
    90deg,
    rgb(var(--ink) / 0.06),
    rgb(var(--ink) / 0.13),
    rgb(var(--ink) / 0.06)
  );
  background-size: 200% 100%;
  animation: ytc-sh 1.2s linear infinite;
}

.ytc__skel--head {
  width: 11rem;
  height: 1.1rem;
  margin-bottom: 0.9rem;
}

.ytc__skel--sq {
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 0.75rem;
  flex-shrink: 0;
}

.ytc__skel--bar {
  flex: 1;
  height: 1.6rem;
}

.ytc__skel-toggle {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.9rem 1rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
}

.ytc__skel-toggle + .ytc__skel-toggle {
  margin-top: 0.6rem;
}

.ytc__skel--thumb {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 0;
}

.ytc__skel--title {
  width: 80%;
  height: 0.85rem;
}

.ytc__skel--line {
  width: 45%;
  height: 0.7rem;
}

.ytc__skel--vthumb {
  width: 6.5rem;
  flex-shrink: 0;
  aspect-ratio: 16 / 9;
  border-radius: 0.5rem;
}

.ytc__skel--btn {
  width: 5rem;
  height: 2.1rem;
  border-radius: 0.6rem;
  flex-shrink: 0;
}

.ytc__pl-card--skel {
  cursor: default;
  pointer-events: none;
}

.ytc__pl-card--skel .ytc__pl-body {
  gap: 0.5rem;
}

@keyframes ytc-sh {
  to {
    background-position: -200% 0;
  }
}

@keyframes ytc-spin {
  to {
    transform: rotate(360deg);
  }
}

.ytc__preview {
  margin: 0.6rem 0 0;
  padding: 0.75rem 0.85rem;
  border-radius: 0.6rem;
  background: rgb(var(--ink) / 0.05);
  border: 1px solid rgb(var(--ink) / 0.08);
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 0.78rem;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--panel-text, #e8eef7);
  max-height: 22rem;
  overflow: auto;
}
.ytc__preview--desc {
  max-height: 26rem;
  font-family: inherit;
  font-size: 0.82rem;
}

/* ---- Önizleme sekmeleri + karşılaştırma ---- */
.ytc__pv {
  margin-top: 0.6rem;
}
.ytc__pv-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  border-bottom: 1px solid rgb(var(--ink) / 0.1);
  padding-bottom: 0.4rem;
}
.ytc__pv-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 800;
  color: var(--panel-muted, #94a3b8);
  background: rgb(var(--ink) / 0.05);
  border: 1px solid transparent;
  transition: all 0.15s;
}
.ytc__pv-tab:hover {
  background: rgb(var(--ink) / 0.09);
}
.ytc__pv-tab--on {
  color: color-mix(in oklab, #ffab40 var(--ck), #9a5a00);
  background: rgba(255, 171, 64, 0.14);
  border-color: rgba(255, 171, 64, 0.3);
}
.ytc__pv-done {
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
}
.ytc__cmp {
  margin-top: 0.6rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.ytc__cmp-row {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.ytc__cmp-tag {
  font-size: 0.66rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--panel-muted, #94a3b8);
}
.ytc__cmp-tag--new {
  color: color-mix(in oklab, #ffab40 var(--ck), #9a5a00);
}
.ytc__cmp-old,
.ytc__cmp-new {
  margin: 0;
  padding: 0.5rem 0.7rem;
  border-radius: 0.5rem;
  font-size: 0.86rem;
  line-height: 1.4;
  word-break: break-word;
}
.ytc__cmp-old {
  background: rgb(var(--ink) / 0.04);
  border: 1px solid rgb(var(--ink) / 0.08);
  color: var(--panel-muted, #94a3b8);
  text-decoration: line-through;
  text-decoration-color: rgba(239, 83, 80, 0.5);
}
.ytc__cmp-new {
  background: rgba(255, 171, 64, 0.1);
  border: 1px solid rgba(255, 171, 64, 0.26);
  color: var(--panel-text, #e8eef7);
  font-weight: 700;
}
.ytc__cmp-note {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin: 0;
  font-size: 0.74rem;
  color: var(--panel-muted, #94a3b8);
}
.ytc__cmp-note :deep(.v-icon) {
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
  margin-top: 1px;
  flex-shrink: 0;
}
.ytc__cmp-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.6rem;
  flex-wrap: wrap;
}
.ytc__cmp-done {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.74rem;
  font-weight: 700;
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
}

.ytc__toast {
  position: fixed;
  left: 50%;
  bottom: 1.5rem;
  transform: translateX(-50%);
  z-index: 60;
  padding: 0.7rem 1.1rem;
  border-radius: 0.8rem;
  background: #1f2937;
  color: #fff;
  font-weight: 700;
  font-size: 0.86rem;
  box-shadow: 0 10px 30px -10px rgba(0, 0, 0, 0.6);
  max-width: 90vw;
}

.ytc-toast-enter-active,
.ytc-toast-leave-active {
  transition: opacity 0.25s, transform 0.25s;
}

.ytc-toast-enter-from,
.ytc-toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 0.5rem);
}

/* onay kutusu (modal) */
.ytc__modal-wrap {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(3px);
}

.ytc__modal {
  width: min(27rem, 100%);
  border-radius: 1.1rem;
  background: var(--panel-bg, #121821);
  border: 1px solid rgb(var(--ink) / 0.1);
  box-shadow: 0 24px 60px -18px rgba(0, 0, 0, 0.7);
  overflow: hidden;
}

/* üstte playlist kapağı */
.ytc__modal-cover {
  position: relative;
  aspect-ratio: 16 / 7;
  background: #000;
}

.ytc__modal-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.ytc__modal-cover-fade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 35%, rgba(18, 24, 33, 0.95));
}

.ytc__modal-cover-ico {
  position: absolute;
  left: 50%;
  bottom: -1.5rem;
  transform: translateX(-50%);
  width: 3rem;
  height: 3rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: #ffab40;
  color: #1a1206;
  border: 3px solid var(--panel-bg, #121821);
  box-shadow: 0 6px 16px -4px rgba(255, 171, 64, 0.5);
}

.ytc__modal-cover-ico--danger {
  background: #ff5252;
  color: #fff;
  box-shadow: 0 6px 16px -4px rgba(255, 82, 82, 0.5);
}

.ytc__modal-ico {
  width: 3.2rem;
  height: 3.2rem;
  margin: 1.5rem auto 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: rgba(255, 171, 64, 0.16);
  color: #ffab40;
}

.ytc__modal-ico--danger {
  background: rgba(255, 82, 82, 0.16);
  color: #ff6b6b;
}

.ytc__modal-text {
  padding: 1.6rem 1.4rem 0;
  text-align: center;
}

.ytc__modal-title {
  margin: 0 0 0.35rem;
  font-size: 1.1rem;
  font-weight: 850;
}

.ytc__modal-body {
  margin: 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
  line-height: 1.5;
}

.ytc__modal-sub {
  margin: 0.6rem 0 0;
  font-size: 0.82rem;
  font-weight: 750;
  color: var(--panel-text, #e8eef7);
  background: rgb(var(--ink) / 0.05);
  border-radius: 0.6rem;
  padding: 0.5rem 0.7rem;
  word-break: break-word;
}

.ytc__modal-actions {
  margin: 1.25rem 0 0;
  padding: 0 1.4rem 1.3rem;
  display: flex;
  gap: 0.6rem;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}

.ytc__modal-actions-right {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-left: auto;
}

.ytc__modal-actions .ytc__btn {
  justify-content: center;
}

.ytc-modal-enter-active,
.ytc-modal-leave-active {
  transition: opacity 0.2s;
}

.ytc-modal-enter-active .ytc__modal,
.ytc-modal-leave-active .ytc__modal {
  transition: transform 0.2s, opacity 0.2s;
}

.ytc-modal-enter-from,
.ytc-modal-leave-to {
  opacity: 0;
}

.ytc-modal-enter-from .ytc__modal,
.ytc-modal-leave-to .ytc__modal {
  transform: translateY(0.8rem) scale(0.97);
  opacity: 0;
}

/* ---- Kuyruk (tüm işlerim, sayfa altı) ---- */
.ytc__queue-count {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 800;
  color: #ffab40;
  background: color-mix(in srgb, #ffab40 14%, transparent);
  border: 1px solid color-mix(in srgb, #ffab40 32%, transparent);
}
.ytc__queue-count--zero {
  color: #69f0ae;
  background: color-mix(in srgb, #69f0ae 12%, transparent);
  border-color: color-mix(in srgb, #69f0ae 30%, transparent);
}
.ytc__queue-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.7rem;
}
.ytc__qchip {
  --tone: #8ab4ff;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.26rem 0.6rem;
  border-radius: 0.6rem;
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 13%, transparent);
  border: 1px solid color-mix(in srgb, var(--tone) 28%, transparent);
}
.ytc__qchip--queued { --tone: #4dd0e1; }
.ytc__qchip--pending { --tone: #ffab40; }
.ytc__qchip--generated { --tone: #ff8a80; }
.ytc__qchip--error { --tone: #ef5350; }
.ytc__queue-list {
  display: grid;
  gap: 0.45rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ytc__qitem {
  --tone: #8ab4ff;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.65rem;
  border-radius: 0.8rem;
  background: rgb(var(--ink) / 0.03);
  border: 1px solid rgb(var(--ink) / 0.08);
  border-left: 3px solid color-mix(in srgb, var(--tone) 60%, transparent);
}
.ytc__qitem[data-k="pending"] { --tone: #ffab40; }
.ytc__qitem[data-k="generated"] { --tone: #ff8a80; }
.ytc__qitem[data-k="error"] { --tone: #ef5350; }
.ytc__qitem-thumb {
  flex: none;
  display: grid;
  place-items: center;
  width: 4rem;
  height: 2.3rem;
  border-radius: 0.4rem;
  overflow: hidden;
  background: rgb(var(--ink) / 0.08);
  color: var(--panel-muted, #94a3b8);
}
.ytc__qitem-thumb img { width: 100%; height: 100%; object-fit: cover; }
.ytc__qitem-meta { min-width: 0; display: grid; gap: 0.15rem; }
.ytc__qitem-meta strong {
  font-size: 0.86rem;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ytc__qitem-meta small {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.74rem;
}
.ytc__qitem-badge {
  --tone: #8ab4ff;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-weight: 700;
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 14%, transparent);
}
.ytc__qitem-badge--pending { --tone: #ffab40; }
.ytc__qitem-badge--generated { --tone: #ff8a80; }
.ytc__qitem-badge--written { --tone: #69f0ae; }
.ytc__qitem-badge--error { --tone: #ef5350; }
.ytc__btn--sm { padding: 0.3rem 0.75rem; font-size: 0.76rem; }
.ytc__btn--danger {
  border-color: color-mix(in srgb, #f43f5e 45%, transparent) !important;
  color: #ff8a9a !important;
}
.ytc__btn--danger:hover:not(:disabled) {
  background: color-mix(in srgb, #f43f5e 16%, transparent) !important;
}
.ytc__queue-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}
.ytc__qitem-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
@media (max-width: 560px) {
  .ytc__qitem { grid-template-columns: auto minmax(0, 1fr); }
  .ytc__qitem-actions { grid-column: 1 / -1; justify-content: flex-end; }
}
</style>
