<script setup lang="ts">
/**
 * Yıl özeti videosu: veri /api/recap/year'dan, video tarayıcıda (canvas + WebAudio).
 * Oynatıcı: zaman ses saatinden okunur; duraklatma / sarma müziği o saniyeden yeniden kurar (askıya alma yok, çıt sesi yok).
 * Paylaşım için MP4 ayrı bir tuvalde kare kare üretilir (utils/recap/recapExport), oynatıcı serbest kalır.
 */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { createRecapVideo, createVerticalFrame, RECAP_H, RECAP_VH, RECAP_VW, RECAP_W, type RecapLabels, type RecapVideo } from "~/utils/recap/recapVideo";
import type { RecapMusic } from "~/utils/recap/recapMusic";
import { loadRecapTrack, recapMusic, type MusicFn } from "~/utils/recap/recapTrack";
import { exportVideo, ExportUnsupported, recordMp4Realtime, type ExportContainer, type ExportOptions, type ExportStage } from "~/utils/recap/recapExport";
import type { RecapData } from "~/utils/recap/recapRules";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const _store = store();
const { $auth } = useNuxtApp() as any;
const year = 2026;
useSeoMeta({ title: () => `${tt("{0} yıl özetin", [year])} | npmrungame`, robots: "noindex, nofollow" });

type Res = ({ open: true } & RecapData) | { open: false };
const res = ref<Res | null>(null);
const failed = ref(false);
const canvas = ref<HTMLCanvasElement | null>(null);
const player = ref<HTMLElement | null>(null);
const preparing = ref(false);
let video: RecapVideo | null = null;
let musicFn: MusicFn | null = null;

/* ---- oynatıcı durumu ---- */
const playing = ref(false);
const now = ref(0);
const duration = ref(0);
let audio: AudioContext | null = null;
let volNode: GainNode | null = null;
let music: RecapMusic | null = null;
/** Videonun 0. saniyesinin ses saatindeki karşılığı (çalarken) */
let t0 = 0;
let raf = 0;
const volume = ref(0.8);
const muted = ref(false);
const fullscreen = ref(false);
const canFullscreen = ref(false);
const idle = ref(false);
let idleTimer: ReturnType<typeof setTimeout> | undefined;
/** Çubukta sürüklerken çalıyorsa bırakınca devam eder */
let resumeAfterScrub = false;

/* ---- MP4 hazırlama ---- */
const recording = ref(false);
const recStage = ref<ExportStage>("audio");
const recPct = ref(0);
const recEta = ref(0);
const recError = ref("");
/** h: yatay 16:9 (X, YouTube, WhatsApp sohbet) · v: dikey 9:16 (Instagram Reels / Hikâye, TikTok, WhatsApp durumu) */
const format = ref<"h" | "v">("h");
const preview = ref<HTMLElement | null>(null);
let abort: AbortController | null = null;
type Result = { file: File; url: string; format: "h" | "v"; size: number };
/** İndirme seçenekleri: paylaşım için hazırlanan MP4 1080p'dir; diğerleri istenince ayrıca üretilip indirilir */
type DlOption = { id: string; container: ExportContainer; p: 1080 | 720; title: string; sub: string; best?: boolean };
const dlOptions = computed<DlOption[]>(() => [
  { id: "mp4-1080", container: "mp4", p: 1080, title: "MP4 · Full HD", sub: tt("Instagram, WhatsApp, X ve YouTube için"), best: true },
  { id: "mp4-720", container: "mp4", p: 720, title: "MP4 · HD 720p", sub: tt("Daha küçük dosya, hızlı gönderim") },
  { id: "webm-1080", container: "webm", p: 1080, title: "WebM · Full HD", sub: tt("Web siteleri ve Discord için, daha küçük") },
]);
const dlBusy = ref("");
const result = ref<Result | null>(null);
const shareMsg = ref("");

const data = computed(() => (res.value && res.value.open ? res.value : null));

function labels(): RecapLabels {
  const loc = isEnglish() ? "en-US" : "tr-TR";
  const months = Array.from({ length: 12 }, (_, m) => {
    const s = new Date(2026, m, 15).toLocaleDateString(loc, { month: "long" });
    return s.charAt(0).toLocaleUpperCase(loc) + s.slice(1);
  });
  return {
    title: tt("Yıl özeti"),
    months,
    gamesIn: (n) => tt("{0} oyun bitirdin", [n]),
    statsTitle: tt("Yılın özeti"),
    games: tt("oyun"),
    hours: tt("saat"),
    full: tt("%100 tamamlama"),
    topMonth: tt("en yoğun ay"),
    gameOfYear: tt("Senin için yılın oyunu"),
    teaser: tt("Ve senin için yılın oyunu…"),
    playedHours: (h) => tt("{0} saat oynadın", [h]),
    achieved: tt("başarım tamamlandı"),
    allAchieved: tt("Bütün başarımlar 🏆"),
    outro: (n) => tt("{0} oyun. Tek yıl.", [n]),
    level: (l) => tt("Seviye {0}", [l]),
  };
}

async function token() {
  return (await $auth?.currentUser?.getIdToken?.().catch(() => null)) || "";
}

async function load(fresh = false) {
  failed.value = false;
  try {
    res.value = (await $fetch(`/api/recap/year${fresh ? "?fresh=1" : ""}`, { headers: { Authorization: `Bearer ${await token()}` }, retry: 0 })) as Res;
  } catch {
    failed.value = true;
    return;
  }
  await nextTick();
  if (data.value?.eligible && canvas.value) {
    preparing.value = true;
    pause();
    const [v, track] = await Promise.all([createRecapVideo(canvas.value, data.value, labels()), loadRecapTrack()]);
    video = v;
    musicFn = recapMusic(track, v.segments, v.duration, v.cues);
    duration.value = video.duration;
    now.value = 0;
    // Kapak karesi: başlık ve oyuncu görünür
    video.draw(3.6);
    preparing.value = false;
    if (result.value) {
      URL.revokeObjectURL(result.value.url);
      result.value = null;
    }
  }
}

watch(
  () => _store.user?.uid,
  (uid) => uid && void load(),
  { immediate: true }
);

/* ---- ses ---- */
function ensureAudio() {
  if (!audio || audio.state === "closed") {
    audio = new AudioContext();
    volNode = audio.createGain();
    volNode.connect(audio.destination);
    applyVolume(true);
  }
  if (audio.state === "suspended") void audio.resume();
  return audio;
}
function applyVolume(instant = false) {
  if (!volNode || !audio) return;
  const v = muted.value ? 0 : volume.value ** 2; // kulak logaritmik duyar
  if (instant) volNode.gain.value = v;
  else volNode.gain.setTargetAtTime(v, audio.currentTime, 0.03);
}
watch([volume, muted], () => {
  applyVolume();
  try {
    localStorage.setItem("recap:volume", JSON.stringify({ v: volume.value, m: muted.value }));
  } catch {
    /* gizli sekme */
  }
});
onMounted(() => {
  try {
    const s = JSON.parse(localStorage.getItem("recap:volume") || "null");
    if (s && typeof s.v === "number") {
      volume.value = Math.min(1, Math.max(0, s.v));
      muted.value = !!s.m;
    }
  } catch {
    /* yok */
  }
  canFullscreen.value = !!document.fullscreenEnabled;
  document.addEventListener("fullscreenchange", onFsChange);
  window.addEventListener("keydown", onKey);
});
function setVolume(e: Event) {
  volume.value = Number((e.target as HTMLInputElement).value);
  if (volume.value > 0) muted.value = false;
}
const volIcon = computed(() => (muted.value || volume.value === 0 ? "mdi-volume-off" : volume.value < 0.35 ? "mdi-volume-low" : volume.value < 0.7 ? "mdi-volume-medium" : "mdi-volume-high"));

/* ---- oynatma ---- */
function loop() {
  if (!audio || !video) return;
  const t = audio.currentTime - t0;
  if (t >= duration.value) {
    stopMusic();
    playing.value = false;
    now.value = duration.value;
    video.draw(duration.value - 0.001);
    showControls();
    return;
  }
  now.value = Math.max(0, t);
  video.draw(Math.max(0, t));
  raf = requestAnimationFrame(loop);
}
function stopMusic() {
  cancelAnimationFrame(raf);
  music?.stop();
  music = null;
}
function play() {
  if (!video || preparing.value) return;
  const ctx = ensureAudio();
  if (now.value >= duration.value - 0.05) now.value = 0;
  stopMusic();
  const at = ctx.currentTime + 0.05;
  t0 = at - now.value;
  music = musicFn!(ctx, [volNode!], at, now.value);
  playing.value = true;
  raf = requestAnimationFrame(loop);
  bumpIdle();
}
function pause() {
  if (playing.value && audio) now.value = Math.min(duration.value, Math.max(0, audio.currentTime - t0));
  stopMusic();
  playing.value = false;
  showControls();
}
function toggle() {
  if (playing.value) pause();
  else play();
}
function seek(x: number) {
  if (!video) return;
  const t = Math.min(duration.value, Math.max(0, x));
  if (playing.value) {
    now.value = t;
    play();
  } else {
    now.value = t;
    video.draw(Math.min(t, duration.value - 0.001));
  }
}
const skip = (d: number) => seek(now.value + d);
function restart() {
  seek(0);
  if (!playing.value) play();
}

/* sarma çubuğu */
function scrubStart() {
  resumeAfterScrub = playing.value;
  if (playing.value) pause();
}
function scrubMove(e: Event) {
  seek(Number((e.target as HTMLInputElement).value));
}
function scrubEnd() {
  if (resumeAfterScrub) play();
  resumeAfterScrub = false;
}

/* tam ekran */
function onFsChange() {
  fullscreen.value = document.fullscreenElement === player.value;
  bumpIdle();
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await player.value?.requestFullscreen({ navigationUI: "hide" });
  } catch {
    /* izin verilmedi */
  }
}

/* çalarken kontroller 2.5 sn hareketsizlikte gizlenir (yalnızca tam ekranda) */
function showControls() {
  idle.value = false;
  clearTimeout(idleTimer);
}
function bumpIdle() {
  showControls();
  if (playing.value) idleTimer = setTimeout(() => (idle.value = playing.value && fullscreen.value), 2500);
}

function onKey(e: KeyboardEvent) {
  if (!video || recording.value || preparing.value) return;
  const el = e.target as HTMLElement | null;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && (el as HTMLInputElement).type !== "range") return;
  const k = e.key.toLowerCase();
  if (k === " " || k === "k") {
    if (el?.tagName === "BUTTON" && k === " ") return; // düğmenin kendi tıklaması
    e.preventDefault();
    toggle();
  } else if (k === "arrowleft" && el?.tagName !== "INPUT") {
    e.preventDefault();
    skip(-5);
  } else if (k === "arrowright" && el?.tagName !== "INPUT") {
    e.preventDefault();
    skip(5);
  } else if (k === "m") muted.value = !muted.value;
  else if (k === "f" && canFullscreen.value) void toggleFullscreen();
  else return;
  bumpIdle();
}

/* ---- MP4 hazırla ---- */
/** opt yoksa paylaşım için MP4 1080p hazırlanır; varsa o format üretilip doğrudan indirilir */
async function makeVideo(opt?: DlOption) {
  if (!video || recording.value || !data.value) return;
  recError.value = "";
  shareMsg.value = "";
  if (!opt) {
    if (result.value) URL.revokeObjectURL(result.value.url);
    result.value = null;
  }
  dlBusy.value = opt?.id || "";
  pause();
  const fmt = format.value;
  recording.value = true;
  recStage.value = "audio";
  recPct.value = 0;
  recEta.value = 0;
  abort = new AbortController();

  // Ayrı tuval: oynatıcı bozulmaz, hazırlanan kare küçük önizlemede görünür
  const src = document.createElement("canvas");
  const exp = await createRecapVideo(src, data.value, labels());
  const out = fmt === "v" ? document.createElement("canvas") : src;
  const vframe = fmt === "v" ? createVerticalFrame(out, src, data.value, labels()) : null;
  out.className = "yo__pv-canvas";
  await nextTick();
  preview.value?.replaceChildren(out);

  const started = performance.now();
  const k = opt?.p === 720 ? 2 / 3 : 1;
  const container: ExportContainer = opt?.container || "mp4";
  const opts: ExportOptions = {
    container,
    music: recapMusic(await loadRecapTrack(), exp.segments, exp.duration, exp.cues),
    width: Math.round((fmt === "v" ? RECAP_VW : RECAP_W) * k),
    height: Math.round((fmt === "v" ? RECAP_VH : RECAP_H) * k),
    duration: exp.duration,
    render: (t) => {
      exp.draw(t);
      vframe?.(t);
      return out;
    },
    onProgress: (stage, pct) => {
      recStage.value = stage;
      // Toplam: ses %5, kareler %90, paketleme %5
      const total = stage === "audio" ? pct * 0.05 : stage === "frames" ? 5 + pct * 0.9 : 95 + pct * 0.05;
      recPct.value = Math.min(100, Math.round(total));
      const spent = (performance.now() - started) / 1000;
      recEta.value = total > 8 ? Math.max(1, Math.round((spent / total) * (100 - total))) : 0;
    },
    signal: abort.signal,
  };

  try {
    let blob: Blob;
    try {
      blob = await exportVideo(opts);
    } catch (e) {
      if (!(e instanceof ExportUnsupported) || container !== "mp4" || k !== 1) throw e;
      blob = await recordMp4Realtime(opts);
    }
    const name = `npmrungame-${year}-yil-ozeti-${fmt === "v" ? "dikey" : "yatay"}${opt && opt.p === 720 ? "-720p" : ""}.${container}`;
    const file = new File([blob], name, { type: `video/${container}` });
    if (opt) {
      const url = URL.createObjectURL(file);
      download(url, name);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } else result.value = { file, url: URL.createObjectURL(file), format: fmt, size: file.size };
  } catch (e: any) {
    if (e?.name !== "AbortError") {
      recError.value =
        e instanceof ExportUnsupported
          ? container === "webm"
            ? tt("Bu tarayıcı WebM hazırlayamıyor, MP4'ü seç.")
            : tt("Bu tarayıcı MP4 hazırlayamıyor. Chrome, Edge ya da Safari'nin güncel sürümüyle dene.")
          : tt("Video hazırlanamadı, bir kez daha dene.");
      console.error("[yil-ozeti] mp4", e);
    }
  } finally {
    recording.value = false;
    dlBusy.value = "";
    abort = null;
    preview.value?.replaceChildren();
  }
}
function cancelVideo() {
  abort?.abort();
}

const stageText = computed(() =>
  recStage.value === "audio" ? tt("Müzik hazırlanıyor") : recStage.value === "pack" ? tt("MP4 paketleniyor") : tt("Sahneler işleniyor")
);
const fmtSize = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

/* ---- paylaşım ---- */
const shareText = computed(() =>
  data.value?.totals ? `${tt("{0}'da {1} oyun bitirdim 🎮 npmrungame yıl özetim", [year, data.value.totals.games])} https://www.npmrungame.com #npmrungame` : ""
);
const canShareFile = computed(() => {
  const r = result.value;
  return !!r && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [r.file] });
});
function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}
function saveFile() {
  const r = result.value;
  if (r) download(r.url, r.file.name);
}
/** İndir menüsü: hazır MP4 1080p doğrudan iner, diğer formatlar hazırlanıp iner */
function pickDownload(o: DlOption) {
  if (o.best && result.value && result.value.format === format.value) return saveFile();
  void makeVideo(o.best ? undefined : o).then(() => o.best && saveFile());
}
async function shareNative() {
  const r = result.value;
  if (!r) return;
  try {
    await navigator.share({ files: [r.file], title: tt("{0} yıl özetim", [year]), text: shareText.value });
  } catch (e: any) {
    if (e?.name !== "AbortError") shareMsg.value = tt("Paylaşım açılamadı, videoyu indirip uygulamadan yükleyebilirsin.");
  }
}
/** Bu siteler web'den dosya almaz: metin hazır açılır, video indirilip eklenir */
function shareTo(where: "x" | "whatsapp") {
  saveFile();
  const text = encodeURIComponent(shareText.value);
  window.open(where === "x" ? `https://x.com/intent/post?text=${text}` : `https://wa.me/?text=${text}`, "_blank", "noopener");
  shareMsg.value = tt("Video indirildi; açılan pencerede gönderiye ekle.");
}
function shareInstagram() {
  if (canShareFile.value) return void shareNative();
  saveFile();
  shareMsg.value = tt("Instagram web'den video almıyor: indirdiğin videoyu telefondan Reels ya da Hikâye olarak yükle. Dikey format en iyi sonucu verir.");
}

onBeforeUnmount(() => {
  abort?.abort();
  stopMusic();
  void audio?.close().catch(() => {});
  audio = null;
  clearTimeout(idleTimer);
  document.removeEventListener("fullscreenchange", onFsChange);
  window.removeEventListener("keydown", onKey);
  if (result.value) URL.revokeObjectURL(result.value.url);
});

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const pct = computed(() => (duration.value ? (now.value / duration.value) * 100 : 0));
</script>

<template>
  <div class="yo">
    <header class="yo__head">
      <PanelPageTitle :text="tt('{0} yıl özetin', [year])" compact />
    </header>

    <!-- Yükleniyor -->
    <div v-if="!res && !failed" class="yo__frame yo__frame--skel" />
    <p v-else-if="failed" class="yo__msg">{{ tt("Yüklenemedi, biraz sonra yeniden dene.") }}</p>

    <!-- Dönem dışı -->
    <p v-else-if="res && !res.open" class="yo__msg">{{ tt("Yıl özeti 15 Aralık'ta açılır.") }}</p>

    <!-- Koşul sağlanmadı -->
    <section v-else-if="data && !data.eligible" class="yo__locked">
      <v-icon icon="mdi-movie-open-star-outline" size="42" />
      <h2>{{ tt("Yıl özeti videon için az kaldı") }}</h2>
      <p>{{ tt("Rozet seviyen en az {0} olmalı ve bu yıl en az {1} oyun bitirmiş olmalısın.", [data.need.level, data.need.games]) }}</p>
      <div class="yo__need">
        <div>
          <span>{{ tt("Rozet seviyesi") }}</span>
          <b>{{ data.have.level }} / {{ data.need.level }}</b>
          <i><u :style="{ width: `${Math.min(100, (data.have.level / data.need.level) * 100)}%` }" /></i>
        </div>
        <div>
          <span>{{ tt("Bu yıl bitirdiklerin") }}</span>
          <b>{{ data.have.games }} / {{ data.need.games }}</b>
          <i><u :style="{ width: `${Math.min(100, (data.have.games / data.need.games) * 100)}%` }" /></i>
        </div>
      </div>
    </section>

    <!-- Video -->
    <template v-else-if="data">
      <div
        ref="player"
        class="yo__player"
        :class="{ 'is-fs': fullscreen, 'is-idle': idle, 'is-playing': playing }"
        @mousemove="bumpIdle"
        @touchstart.passive="bumpIdle"
      >
        <div class="yo__frame" :class="{ 'yo__frame--busy': preparing }">
          <canvas ref="canvas" class="yo__canvas" @click="toggle" @dblclick="canFullscreen && toggleFullscreen()" />
          <button v-if="!playing && !preparing" type="button" class="yo__big" :aria-label="tt('Oynat')" @click="play">
            <v-icon icon="mdi-play" size="54" />
          </button>
          <div v-if="preparing" class="yo__prep"><v-progress-circular indeterminate size="42" width="3" /></div>
        </div>

        <div class="yo__ctrl">
          <div class="yo__seek" :style="{ '--p': `${pct}%` }">
            <input
              type="range"
              min="0"
              :max="duration || 1"
              step="0.05"
              :value="now"
              :disabled="preparing"
              :aria-label="tt('Videoda ilerle')"
              :aria-valuetext="`${fmtTime(now)} / ${fmtTime(duration)}`"
              @pointerdown="scrubStart"
              @input="scrubMove"
              @change="scrubEnd"
              @pointerup="scrubEnd"
            />
          </div>
          <div class="yo__bar">
            <button type="button" class="yo__btn yo__btn--main" :disabled="preparing" :aria-label="playing ? tt('Durdur') : tt('Oynat')" @click="toggle">
              <v-icon :icon="playing ? 'mdi-pause' : 'mdi-play'" size="24" />
            </button>
            <button type="button" class="yo__btn" :disabled="preparing" :aria-label="tt('5 saniye geri')" :title="tt('5 saniye geri')" @click="skip(-5)">
              <v-icon icon="mdi-rewind-5" size="20" />
            </button>
            <button type="button" class="yo__btn" :disabled="preparing" :aria-label="tt('5 saniye ileri')" :title="tt('5 saniye ileri')" @click="skip(5)">
              <v-icon icon="mdi-fast-forward-5" size="20" />
            </button>
            <button type="button" class="yo__btn yo__btn--hide-sm" :disabled="preparing" :aria-label="tt('Baştan')" :title="tt('Baştan')" @click="restart">
              <v-icon icon="mdi-restart" size="20" />
            </button>
            <div class="yo__vol">
              <button type="button" class="yo__btn" :aria-label="muted ? tt('Sesi aç') : tt('Sesi kapat')" @click="muted = !muted">
                <v-icon :icon="volIcon" size="20" />
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                :value="muted ? 0 : volume"
                :style="{ '--p': `${(muted ? 0 : volume) * 100}%` }"
                :aria-label="tt('Ses seviyesi')"
                @input="setVolume"
              />
            </div>
            <span class="yo__time">{{ fmtTime(now) }} / {{ fmtTime(duration) }}</span>
            <button
              v-if="canFullscreen"
              type="button"
              class="yo__btn yo__btn--end"
              :aria-label="fullscreen ? tt('Tam ekrandan çık') : tt('Tam ekran')"
              :title="fullscreen ? tt('Tam ekrandan çık') : tt('Tam ekran')"
              @click="toggleFullscreen"
            >
              <v-icon :icon="fullscreen ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'" size="22" />
            </button>
          </div>
        </div>
      </div>

      <!-- Paylaşım -->
      <section class="yo__share">
        <div class="yo__share-head">
          <div>
            <h2>{{ tt("Paylaş") }}</h2>
            <p>{{ tt("Formatı seç, video hazırlansın; sonra Instagram, WhatsApp ya da X'te paylaş.") }}</p>
          </div>
          <div class="yo__fmt" role="radiogroup">
            <button type="button" role="radio" :aria-checked="format === 'h'" :class="{ on: format === 'h' }" :disabled="recording" @click="format = 'h'">
              <i class="yo__fmt-h" />
              <span><b>{{ tt("Yatay") }}</b><small>X · WhatsApp · YouTube</small></span>
            </button>
            <button type="button" role="radio" :aria-checked="format === 'v'" :class="{ on: format === 'v' }" :disabled="recording" @click="format = 'v'">
              <i class="yo__fmt-v" />
              <span><b>{{ tt("Dikey") }}</b><small>Reels · {{ tt("Hikâye") }} · TikTok</small></span>
            </button>
          </div>
        </div>

        <!-- Hazırlanıyor -->
        <div v-if="recording" class="yo__mk" :class="`yo__mk--${format}`">
          <div class="yo__pv">
            <div ref="preview" class="yo__pv-box" />
            <span class="yo__pv-scan" aria-hidden="true" />
            <span class="yo__pv-tag">{{ format === "v" ? "9:16" : "16:9" }}</span>
          </div>
          <div class="yo__mk-body">
            <p class="yo__mk-eyebrow">
              <v-icon icon="mdi-movie-open-cog-outline" size="16" />
              {{ format === "v" ? tt("Dikey") : tt("Yatay") }} · {{ dlBusy === "mp4-720" ? (format === "v" ? "720×1280" : "1280×720") : format === "v" ? "1080×1920" : "1920×1080" }} · {{ dlBusy.startsWith("webm") ? "WebM" : "MP4" }}
            </p>
            <div class="yo__mk-row">
              <b class="yo__mk-pct">%{{ recPct }}</b>
              <span class="yo__mk-stage">{{ stageText }}…</span>
            </div>
            <i class="yo__mk-bar"><u :style="{ width: `${recPct}%` }" /></i>
            <div class="yo__mk-steps">
              <span :class="{ on: recStage === 'audio', done: recStage !== 'audio' }"><v-icon icon="mdi-music-note" size="14" /> {{ tt("Müzik") }}</span>
              <span :class="{ on: recStage === 'frames', done: recStage === 'pack' }"><v-icon icon="mdi-filmstrip" size="14" /> {{ tt("Sahneler") }}</span>
              <span :class="{ on: recStage === 'pack' }"><v-icon icon="mdi-package-variant-closed" size="14" /> {{ dlBusy.startsWith("webm") ? "WebM" : "MP4" }}</span>
            </div>
            <div class="yo__mk-foot">
              <small v-if="recEta">{{ tt("Yaklaşık {0} sn kaldı", [recEta]) }}</small>
              <small v-else>{{ tt("Hazırlanıyor…") }}</small>
              <button type="button" class="yo__link" @click="cancelVideo">{{ tt("Vazgeç") }}</button>
            </div>
          </div>
        </div>


        <div v-if="result && !recording" class="yo__ready">
          <p class="yo__ready-title">
            <v-icon icon="mdi-check-circle" size="18" />
            {{ tt("Video hazır") }} · {{ result.format === "v" ? tt("Dikey") : tt("Yatay") }} · MP4 · {{ fmtSize(result.size) }}
            <button type="button" class="yo__link" @click="result = null">{{ tt("Yeniden hazırla") }}</button>
          </p>
        </div>
        <div v-if="!recording" class="yo__row">
          <div v-if="result" class="yo__brands">
            <button type="button" class="yo__brand yo__brand--ig" aria-label="Instagram" title="Instagram" @click="shareInstagram">
              <v-icon icon="mdi-instagram" size="24" />
            </button>
            <button type="button" class="yo__brand yo__brand--wa" aria-label="WhatsApp" title="WhatsApp" @click="shareTo('whatsapp')">
              <v-icon icon="mdi-whatsapp" size="24" />
            </button>
            <button type="button" class="yo__brand yo__brand--x" aria-label="X" title="X" @click="shareTo('x')">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
            </button>
          </div>
          <button v-else type="button" class="yo__dl" :disabled="preparing" @click="makeVideo()">
            <v-icon icon="mdi-movie-open-play-outline" size="18" />
            {{ tt("Videoyu hazırla") }}
          </button>
          <v-menu location="bottom end" :offset="8">
            <template #activator="{ props: mp }">
              <button v-bind="mp" type="button" class="yo__dlmenu" :disabled="preparing">
                <v-icon icon="mdi-download" size="20" /> {{ tt("İndir") }} <v-icon icon="mdi-chevron-down" size="18" />
              </button>
            </template>
            <div class="yo__dlpop">
              <p class="yo__dlpop-head">{{ tt("Hangi formatta indirelim?") }} · {{ format === "v" ? tt("Dikey") : tt("Yatay") }}</p>
              <button v-for="o in dlOptions" :key="o.id" type="button" class="yo__dlopt" @click="pickDownload(o)">
                <v-icon :icon="o.container === 'webm' ? 'mdi-web' : 'mdi-file-video-outline'" size="22" />
                <span>
                  <b>{{ o.title }} <em v-if="o.best">{{ tt("Önerilen") }}</em></b>
                  <small>{{ o.sub }}</small>
                </span>
              </button>
            </div>
          </v-menu>
        </div>
        <p v-if="shareMsg && !recording" class="yo__hint">{{ shareMsg }}</p>
      </section>
      <p v-if="recError" class="yo__hint yo__hint--err">{{ recError }}</p>
      <p class="yo__hint">
        {{ tt("Bu yıl bitirdiğin oyunlardan hazırlandı. Yeni oyun bitirdikçe yıl sonuna kadar güncellenir.") }}
        <button type="button" class="yo__link" :disabled="preparing || recording" @click="load(true)">{{ tt("Şimdi güncelle") }}</button>
      </p>
    </template>
  </div>
</template>

<style scoped>
.yo { max-width: 1180px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.yo__head { margin-bottom: 1.1rem; }
.yo__player { position: relative; border-radius: 20px; overflow: hidden; background: #05070d; box-shadow: 0 30px 70px -30px rgb(105 240 174 / 0.35), 0 0 0 1px rgb(255 255 255 / 0.08); }
.yo__frame { position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: #05070d; }
.yo__frame--skel { border-radius: 20px; background: linear-gradient(90deg, #0b1020, #121a2e, #0b1020); background-size: 200% 100%; animation: yo-sh 1.3s linear infinite; }
@keyframes yo-sh { to { background-position: -200% 0; } }
.yo__canvas { display: block; width: 100%; height: 100%; cursor: pointer; }
.yo__frame--busy .yo__canvas { opacity: 0.3; }
.yo__big { position: absolute; inset: 0; margin: auto; display: grid; place-items: center; width: 104px; height: 104px; border-radius: 50%; color: #04140c; background: #69f0ae; box-shadow: 0 0 0 12px rgb(105 240 174 / 0.18), 0 20px 40px rgb(0 0 0 / 0.5); transition: transform 0.2s; }
.yo__big:hover { transform: scale(1.06); }
.yo__prep { position: absolute; inset: 0; display: grid; place-items: center; color: #69f0ae; }

/* kontroller */
.yo__ctrl { padding: 0.35rem 0.9rem 0.7rem; background: linear-gradient(180deg, #0a0f1a, #070b13); color: #e8edf5; transition: opacity 0.25s; }
.yo__seek { position: relative; height: 22px; display: flex; align-items: center; }
.yo__seek input, .yo__vol input { -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 99px; cursor: pointer; background: linear-gradient(90deg, #69f0ae, #22d3ee) 0 / var(--p) 100% no-repeat, rgb(255 255 255 / 0.14); transition: height 0.15s; }
.yo__seek:hover input { height: 8px; }
.yo__seek input::-webkit-slider-thumb, .yo__vol input::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 4px rgb(105 240 174 / 0.35); }
.yo__seek input::-moz-range-thumb, .yo__vol input::-moz-range-thumb { width: 16px; height: 16px; border: 0; border-radius: 50%; background: #fff; box-shadow: 0 0 0 4px rgb(105 240 174 / 0.35); }
.yo__seek input:focus-visible, .yo__vol input:focus-visible { outline: 2px solid #69f0ae; outline-offset: 4px; }
.yo__bar { display: flex; align-items: center; gap: 0.4rem; }
.yo__btn { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; color: inherit; background: transparent; transition: background 0.15s; }
.yo__btn:hover:not(:disabled) { background: rgb(255 255 255 / 0.08); }
.yo__btn--main { background: rgb(105 240 174 / 0.14); color: #69f0ae; }
.yo__btn--end { margin-left: auto; }
.yo__btn:disabled, .yo__dl:disabled, .yo__link:disabled { opacity: 0.4; }
.yo__vol { display: flex; align-items: center; gap: 0.2rem; }
.yo__vol input { width: 0; opacity: 0; height: 5px; transition: width 0.2s, opacity 0.2s; }
.yo__vol:hover input, .yo__vol:focus-within input { width: 90px; opacity: 1; margin-right: 0.4rem; }
.yo__time { font-variant-numeric: tabular-nums; font-size: 0.85rem; opacity: 0.8; margin-left: 0.3rem; white-space: nowrap; }

/* tam ekran: video ekrana sığar, kontroller altta üstüne biner */
.yo__player.is-fs { display: flex; align-items: center; justify-content: center; border-radius: 0; background: #000; }
.yo__player.is-fs .yo__frame { width: min(100vw, calc(100vh * 16 / 9)); }
.yo__player.is-fs .yo__ctrl { position: absolute; left: 0; right: 0; bottom: 0; padding: 2.5rem 1.5rem 1rem; background: linear-gradient(0deg, rgb(0 0 0 / 0.85), transparent); }
.yo__player.is-fs.is-idle { cursor: none; }
.yo__player.is-fs.is-idle .yo__ctrl { opacity: 0; pointer-events: none; }

/* paylaşım */
.yo__share { margin-top: 1.4rem; padding: 1.2rem; border-radius: 18px; border: 1px solid rgb(255 255 255 / 0.1); background: radial-gradient(120% 140% at 0% 0%, rgb(105 240 174 / 0.1), transparent 55%), rgb(255 255 255 / 0.025); display: grid; gap: 0.9rem; }
.yo__share-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; }
.yo__share-head h2 { font-size: 1.1rem; font-weight: 800; }
.yo__share-head p { font-size: 0.85rem; opacity: 0.7; }
.yo__fmt { display: flex; gap: 0.5rem; }
.yo__fmt button { display: flex; align-items: center; gap: 0.6rem; padding: 0.55rem 0.8rem; border-radius: 12px; border: 1px solid rgb(255 255 255 / 0.12); background: rgb(255 255 255 / 0.03); text-align: left; }
.yo__fmt button.on { border-color: #69f0ae; background: rgb(105 240 174 / 0.1); }
.yo__fmt span { display: grid; line-height: 1.2; }
.yo__fmt small { font-size: 0.7rem; opacity: 0.65; }
.yo__fmt-h, .yo__fmt-v { display: block; border: 2px solid currentColor; border-radius: 4px; opacity: 0.8; }
.yo__fmt-h { width: 30px; height: 18px; }
.yo__fmt-v { width: 16px; height: 28px; }

/* hazırlama kartı */
.yo__mk { display: flex; gap: 1.2rem; align-items: center; padding: 1rem; border-radius: 16px; border: 1px solid rgb(105 240 174 / 0.25); background: radial-gradient(90% 120% at 0% 50%, rgb(105 240 174 / 0.12), transparent 60%), rgb(5 7 13 / 0.6); }
.yo__pv { position: relative; flex: none; overflow: hidden; border-radius: 12px; background: #05070d; box-shadow: 0 14px 30px -12px rgb(0 0 0 / 0.7), 0 0 0 1px rgb(255 255 255 / 0.1); }
.yo__mk--h .yo__pv { width: 240px; aspect-ratio: 16 / 9; }
.yo__mk--v .yo__pv { width: 108px; aspect-ratio: 9 / 16; }
.yo__pv-box, .yo__pv-box :deep(canvas) { display: block; width: 100%; height: 100%; }
.yo__pv-scan { position: absolute; inset: 0; background: linear-gradient(180deg, transparent 40%, rgb(105 240 174 / 0.18) 50%, transparent 60%); background-size: 100% 220%; animation: yo-scan 1.6s linear infinite; pointer-events: none; }
@keyframes yo-scan { from { background-position: 0 100%; } to { background-position: 0 -120%; } }
.yo__pv-tag { position: absolute; top: 6px; left: 6px; padding: 1px 6px; border-radius: 6px; font-size: 0.65rem; font-weight: 800; color: #04140c; background: #69f0ae; }
.yo__mk-body { flex: 1; min-width: 0; display: grid; gap: 0.45rem; }
.yo__mk-eyebrow { display: flex; align-items: center; gap: 0.35rem; font-size: 0.78rem; font-weight: 700; color: #69f0ae; }
.yo__mk-row { display: flex; align-items: baseline; gap: 0.7rem; }
.yo__mk-pct { font-size: 2rem; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; }
.yo__mk-stage { font-size: 0.9rem; opacity: 0.8; }
.yo__mk-bar { display: block; height: 8px; border-radius: 99px; background: rgb(255 255 255 / 0.1); overflow: hidden; }
.yo__mk-bar u { position: relative; display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #69f0ae, #22d3ee); transition: width 0.25s; overflow: hidden; }
.yo__mk-bar u::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, rgb(255 255 255 / 0.45), transparent); transform: translateX(-100%); animation: yo-shine 1.2s ease-in-out infinite; }
@keyframes yo-shine { to { transform: translateX(100%); } }
.yo__mk-steps { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.yo__mk-steps span { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.15rem 0.55rem; border-radius: 99px; font-size: 0.72rem; font-weight: 700; opacity: 0.45; border: 1px solid rgb(255 255 255 / 0.14); }
.yo__mk-steps span.on { opacity: 1; color: #04140c; background: #69f0ae; border-color: transparent; }
.yo__mk-steps span.done { opacity: 0.85; color: #69f0ae; border-color: rgb(105 240 174 / 0.4); }
.yo__mk-foot { display: flex; align-items: center; justify-content: space-between; font-size: 0.8rem; opacity: 0.85; }

.yo__ready { display: grid; gap: 0.7rem; }
.yo__row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; }
.yo__brands { display: flex; gap: 0.55rem; }
.yo__brand { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 14px; color: #fff; transition: transform 0.15s, box-shadow 0.15s; }
.yo__brand:hover { transform: translateY(-2px); box-shadow: 0 10px 22px -10px rgb(0 0 0 / 0.7); }
.yo__brand--ig { background: radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285aeb 90%); }
.yo__brand--wa { background: #25d366; }
.yo__brand--x { background: #000; border: 1px solid rgb(255 255 255 / 0.2); }
.yo__dlmenu { margin-left: auto; display: inline-flex; align-items: center; gap: 0.35rem; height: 46px; padding: 0 0.9rem 0 1rem; border-radius: 12px; font-weight: 700; border: 1px solid rgb(255 255 255 / 0.14); background: rgb(255 255 255 / 0.05); color: inherit; }
.yo__dlmenu:hover:not(:disabled) { background: rgb(255 255 255 / 0.09); }
.yo__dlmenu:disabled { opacity: 0.4; }
.yo__dlpop { min-width: 290px; padding: 0.4rem; border-radius: 14px; background: #0d1320; color: #e8edf5; border: 1px solid rgb(255 255 255 / 0.12); box-shadow: 0 24px 50px -20px rgb(0 0 0 / 0.8); }
.yo__dlpop-head { padding: 0.45rem 0.6rem 0.35rem; font-size: 0.75rem; opacity: 0.6; }
.yo__dlopt { display: flex; align-items: center; gap: 0.7rem; width: 100%; padding: 0.6rem; border-radius: 10px; text-align: left; color: inherit; }
.yo__dlopt:hover { background: rgb(105 240 174 / 0.1); }
.yo__dlopt span { display: grid; line-height: 1.25; }
.yo__dlopt b { font-size: 0.9rem; }
.yo__dlopt em { margin-left: 0.3rem; padding: 0 0.4rem; border-radius: 6px; font-style: normal; font-size: 0.65rem; color: #04140c; background: #69f0ae; vertical-align: 2px; }
.yo__dlopt small { font-size: 0.74rem; opacity: 0.6; }
.yo__ready-title { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; font-weight: 700; color: #69f0ae; }
.yo__dl { display: inline-flex; align-items: center; gap: 0.4rem; height: 42px; padding: 0 1rem; border-radius: 12px; font-weight: 700; color: #04140c; background: #69f0ae; }
.yo__hint { margin-top: 0.6rem; font-size: 0.82rem; opacity: 0.7; }
.yo__hint--err { color: #f87171; opacity: 1; }
.yo__link { margin-left: 0.3rem; font-weight: 700; color: #69f0ae; text-decoration: underline; }
.yo__msg { padding: 2rem; text-align: center; opacity: 0.75; }
.yo__locked { display: flex; flex-direction: column; align-items: center; gap: 0.6rem; padding: 2.5rem 1.5rem; text-align: center; border-radius: 20px; border: 1px solid rgb(255 255 255 / 0.1); background: radial-gradient(120% 100% at 50% 0%, rgb(105 240 174 / 0.12), transparent 60%); }
.yo__locked h2 { font-size: 1.3rem; font-weight: 800; }
.yo__locked p { max-width: 34rem; opacity: 0.75; }
.yo__need { display: grid; grid-template-columns: repeat(2, minmax(0, 14rem)); gap: 1rem; margin-top: 0.8rem; }
.yo__need div { display: grid; gap: 0.3rem; text-align: left; }
.yo__need span { font-size: 0.8rem; opacity: 0.7; }
.yo__need i { height: 6px; border-radius: 99px; background: rgb(255 255 255 / 0.1); overflow: hidden; }
.yo__need u { display: block; height: 100%; background: #69f0ae; }
@media (hover: none) {
  .yo__vol input { display: none; }
}
@media (max-width: 600px) {
  .yo { padding: 1rem 0.75rem 2rem; }
  .yo__player { border-radius: 14px; }
  .yo__big { width: 72px; height: 72px; }
  .yo__ctrl { padding: 0.2rem 0.5rem 0.5rem; }
  .yo__btn { width: 36px; height: 36px; }
  .yo__btn--hide-sm { display: none; }
  .yo__time { font-size: 0.75rem; }
  .yo__mk { flex-direction: column; align-items: stretch; }
  .yo__mk--h .yo__pv { width: 100%; }
  .yo__mk--v .yo__pv { width: 40%; align-self: center; }
  .yo__need { grid-template-columns: 1fr; width: 100%; }
  .yo__row { flex-wrap: nowrap; }
  .yo__dl { flex: 1; justify-content: center; padding: 0 0.6rem; }
  .yo__dl, .yo__dlmenu { white-space: nowrap; font-size: 0.88rem; height: 44px; }
  .yo__dlmenu { padding: 0 0.6rem; }
  .yo__brand { width: 44px; height: 44px; }
}
</style>
