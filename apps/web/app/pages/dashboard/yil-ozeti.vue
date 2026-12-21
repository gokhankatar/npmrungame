<script setup lang="ts">
/**
 * Yıl özeti videosu: veri /api/recap/year'dan, video tarayıcıda (canvas + WebAudio).
 * Oynatma zamanı ses saatinden okunur: durdurunca ikisi birlikte durur. İndirme aynı çizimi gerçek zamanlı kaydeder.
 */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { createRecapVideo, createVerticalFrame, type RecapLabels, type RecapVideo } from "~/utils/recap/recapVideo";
import { playRecapMusic, type RecapMusic } from "~/utils/recap/recapMusic";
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
const preparing = ref(false);
let video: RecapVideo | null = null;

const playing = ref(false);
const started = ref(false);
const now = ref(0);
const duration = ref(0);
let audio: AudioContext | null = null;
let music: RecapMusic | null = null;
let t0 = 0;
let raf = 0;

const recording = ref(false);
const recPct = ref(0);
const recError = ref("");
/** h: yatay 16:9 (X, YouTube, WhatsApp sohbet) · v: dikey 9:16 (Instagram Reels / Hikâye, TikTok, WhatsApp durumu) */
const format = ref<"h" | "v">("h");
let vframe: ((t: number) => void) | null = null;
type Result = { file: File; url: string; format: "h" | "v"; mp4: boolean };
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
    gameOfYear: tt("Yılın oyunu"),
    playedHours: (h) => tt("{0} saat oynadın", [h]),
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
    stopAll();
    video = await createRecapVideo(canvas.value, data.value, labels());
    duration.value = video.duration;
    // Kapak karesi: başlık ve oyuncu görünür
    video.draw(3.6);
    now.value = 0;
    started.value = false;
    preparing.value = false;
  }
}

watch(
  () => _store.user?.uid,
  (uid) => uid && void load(),
  { immediate: true }
);

function loop() {
  if (!audio || !video) return;
  const t = audio.currentTime - t0;
  now.value = Math.min(t, duration.value);
  video.draw(t);
  vframe?.(t);
  if (t >= duration.value) {
    playing.value = false;
    if (recording.value) return;
    stopAll(false);
    return;
  }
  raf = requestAnimationFrame(loop);
}

function begin(outs: (ctx: AudioContext) => AudioNode[]) {
  stopAll();
  audio = new AudioContext();
  t0 = audio.currentTime + 0.1;
  music = playRecapMusic(audio, outs(audio), duration.value, t0);
  playing.value = true;
  started.value = true;
  raf = requestAnimationFrame(loop);
}

function stopAll(close = true) {
  cancelAnimationFrame(raf);
  music?.stop();
  music = null;
  if (close) {
    void audio?.close().catch(() => {});
    audio = null;
  }
  playing.value = false;
}

async function toggle() {
  if (!video || recording.value) return;
  if (!started.value || !audio || now.value >= duration.value) return begin((ctx) => [ctx.destination]);
  if (playing.value) {
    await audio.suspend();
    cancelAnimationFrame(raf);
    playing.value = false;
  } else {
    await audio.resume();
    playing.value = true;
    raf = requestAnimationFrame(loop);
  }
}
function restart() {
  if (!video || recording.value) return;
  begin((ctx) => [ctx.destination]);
}

function pickMime() {
  // Instagram, WhatsApp ve X yalnızca MP4 (H.264 + AAC) kabul eder; Chrome, Edge ve Safari kaydedebilir
  const list = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return list.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) || "";
}

async function download() {
  if (!video || !canvas.value || recording.value || !data.value) return;
  const mime = pickMime();
  if (!mime) {
    recError.value = tt("Tarayıcın video kaydını desteklemiyor. Chrome ya da Edge ile dene.");
    return;
  }
  recError.value = "";
  shareMsg.value = "";
  if (result.value) URL.revokeObjectURL(result.value.url);
  result.value = null;
  recording.value = true;
  recPct.value = 0;
  const fmt = format.value;
  const target = fmt === "v" ? document.createElement("canvas") : canvas.value;
  vframe = fmt === "v" ? createVerticalFrame(target, canvas.value, data.value, labels()) : null;
  let dest: MediaStreamAudioDestinationNode | null = null;
  begin((ctx) => {
    dest = ctx.createMediaStreamDestination();
    return [dest, ctx.destination];
  });
  const stream = target.captureStream(30);
  for (const tr of (dest as MediaStreamAudioDestinationNode | null)?.stream.getAudioTracks() || []) stream.addTrack(tr);
  // ~6 Mbit/sn: 50 sn ≈ 40 MB, WhatsApp ve Instagram sınırlarının altında
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start(500);
  await new Promise<void>((r) => {
    const tick = () => {
      recPct.value = Math.min(100, Math.round((now.value / duration.value) * 100));
      if (now.value >= duration.value || !recording.value) return r();
      setTimeout(tick, 200);
    };
    tick();
  });
  await new Promise((r) => setTimeout(r, 300));
  rec.stop();
  await done;
  stream.getTracks().forEach((t) => t.stop());
  stopAll();
  vframe = null;
  video.draw(3.6);
  const mp4 = mime.includes("mp4");
  const type = mp4 ? "video/mp4" : "video/webm";
  const file = new File(chunks, `npmrungame-${year}-yil-ozeti-${fmt === "v" ? "dikey" : "yatay"}.${mp4 ? "mp4" : "webm"}`, { type });
  result.value = { file, url: URL.createObjectURL(file), format: fmt, mp4 };
  recording.value = false;
}

/* ---- paylaşım ---- */
const shareText = computed(() =>
  data.value?.totals ? `${tt("{0}'da {1} oyun bitirdim 🎮 npmrungame yıl özetim", [year, data.value.totals.games])} https://www.npmrungame.com #npmrungame` : ""
);
const canShareFile = computed(() => {
  const r = result.value;
  return !!r && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [r.file] });
});
function saveFile() {
  const r = result.value;
  if (!r) return;
  const a = document.createElement("a");
  a.href = r.url;
  a.download = r.file.name;
  a.click();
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
  recording.value = false;
  stopAll();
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
      <div class="yo__frame" :class="{ 'yo__frame--busy': preparing }">
        <canvas ref="canvas" class="yo__canvas" @click="toggle" />
        <button v-if="!playing && !recording && !preparing" type="button" class="yo__big" :aria-label="tt('Oynat')" @click="toggle">
          <v-icon icon="mdi-play" size="54" />
        </button>
        <div v-if="preparing" class="yo__prep"><v-progress-circular indeterminate size="42" width="3" /></div>
      </div>

      <div class="yo__bar">
        <button type="button" class="yo__btn" :disabled="preparing || recording" :aria-label="playing ? tt('Durdur') : tt('Oynat')" @click="toggle">
          <v-icon :icon="playing ? 'mdi-pause' : 'mdi-play'" size="22" />
        </button>
        <button type="button" class="yo__btn" :disabled="preparing || recording" :aria-label="tt('Baştan')" @click="restart">
          <v-icon icon="mdi-restart" size="20" />
        </button>
        <span class="yo__time">{{ fmtTime(now) }} / {{ fmtTime(duration) }}</span>
        <i class="yo__track"><u :style="{ width: `${pct}%` }" /></i>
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

        <button v-if="!result || recording" type="button" class="yo__dl" :disabled="preparing || recording" @click="download">
          <v-icon :icon="recording ? 'mdi-record-rec' : 'mdi-movie-open-play-outline'" size="18" />
          {{ recording ? tt("Hazırlanıyor %{0}", [recPct]) : tt("Videoyu hazırla") }}
        </button>
        <i v-if="recording" class="yo__track yo__track--rec"><u :style="{ width: `${recPct}%` }" /></i>

        <div v-if="result && !recording" class="yo__ready">
          <p class="yo__ready-title">
            <v-icon icon="mdi-check-circle" size="18" />
            {{ tt("Video hazır") }} · {{ result.format === "v" ? tt("Dikey") : tt("Yatay") }} · {{ result.mp4 ? "MP4" : "WebM" }}
            <button type="button" class="yo__link" @click="result = null">{{ tt("Yeniden hazırla") }}</button>
          </p>
          <div class="yo__targets">
            <button v-if="canShareFile" type="button" class="yo__tg yo__tg--main" @click="shareNative">
              <v-icon icon="mdi-share-variant" size="20" /> {{ tt("Paylaş") }}
            </button>
            <button type="button" class="yo__tg yo__tg--ig" @click="shareInstagram"><v-icon icon="mdi-instagram" size="20" /> Instagram</button>
            <button type="button" class="yo__tg yo__tg--wa" @click="shareTo('whatsapp')"><v-icon icon="mdi-whatsapp" size="20" /> WhatsApp</button>
            <button type="button" class="yo__tg yo__tg--x" @click="shareTo('x')"><span class="yo__x">𝕏</span> X</button>
            <button type="button" class="yo__tg" @click="saveFile"><v-icon icon="mdi-download" size="20" /> {{ tt("İndir") }}</button>
          </div>
          <p v-if="shareMsg" class="yo__hint">{{ shareMsg }}</p>
          <p v-if="!result.mp4" class="yo__hint yo__hint--err">{{ tt("Bu tarayıcı MP4 kaydedemiyor; Instagram ve WhatsApp WebM kabul etmez. Chrome, Edge ya da Safari ile hazırla.") }}</p>
        </div>
      </section>
      <p v-if="recording" class="yo__hint">{{ tt("Video gerçek zamanlı kaydediliyor, bitene kadar bu sekmede kal.") }}</p>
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
.yo__frame { position: relative; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 20px; background: #05070d; box-shadow: 0 30px 70px -30px rgb(105 240 174 / 0.35), 0 0 0 1px rgb(255 255 255 / 0.08); }
.yo__frame--skel { background: linear-gradient(90deg, #0b1020, #121a2e, #0b1020); background-size: 200% 100%; animation: yo-sh 1.3s linear infinite; }
@keyframes yo-sh { to { background-position: -200% 0; } }
.yo__canvas { display: block; width: 100%; height: 100%; cursor: pointer; }
.yo__frame--busy .yo__canvas { opacity: 0.3; }
.yo__big { position: absolute; inset: 0; margin: auto; display: grid; place-items: center; width: 104px; height: 104px; border-radius: 50%; color: #04140c; background: #69f0ae; box-shadow: 0 0 0 12px rgb(105 240 174 / 0.18), 0 20px 40px rgb(0 0 0 / 0.5); transition: transform 0.2s; }
.yo__big:hover { transform: scale(1.06); }
.yo__prep { position: absolute; inset: 0; display: grid; place-items: center; color: #69f0ae; }
.yo__bar { display: flex; align-items: center; gap: 0.6rem; margin-top: 0.9rem; flex-wrap: wrap; }
.yo__btn { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 12px; border: 1px solid rgb(255 255 255 / 0.12); background: rgb(255 255 255 / 0.05); color: inherit; }
.yo__btn:disabled, .yo__dl:disabled, .yo__link:disabled { opacity: 0.4; }
.yo__time { font-variant-numeric: tabular-nums; font-size: 0.85rem; opacity: 0.75; }
.yo__track { flex: 1; min-width: 120px; height: 6px; border-radius: 99px; background: rgb(255 255 255 / 0.1); overflow: hidden; }
.yo__track u { display: block; height: 100%; background: linear-gradient(90deg, #69f0ae, #22d3ee); }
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
.yo__track--rec { flex: none; width: 100%; }
.yo__ready { display: grid; gap: 0.7rem; }
.yo__ready-title { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; font-weight: 700; color: #69f0ae; }
.yo__targets { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.yo__tg { display: inline-flex; align-items: center; gap: 0.45rem; height: 44px; padding: 0 1rem; border-radius: 12px; font-weight: 700; border: 1px solid rgb(255 255 255 / 0.12); background: rgb(255 255 255 / 0.05); color: inherit; }
.yo__tg--main { color: #04140c; background: #69f0ae; border-color: transparent; }
.yo__tg--ig { background: linear-gradient(135deg, #f58529, #dd2a7b 50%, #8134af); border-color: transparent; color: #fff; }
.yo__tg--wa { background: #25d366; border-color: transparent; color: #04140c; }
.yo__tg--x { background: #000; color: #fff; }
.yo__x { font-size: 1.05rem; font-weight: 800; }
.yo__dl { justify-self: start; display: inline-flex; align-items: center; gap: 0.4rem; height: 42px; padding: 0 1rem; border-radius: 12px; font-weight: 700; color: #04140c; background: #69f0ae; }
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
@media (max-width: 600px) {
  .yo { padding: 1rem 0.75rem 2rem; }
  .yo__frame { border-radius: 14px; }
  .yo__big { width: 72px; height: 72px; }
  .yo__track { order: 5; flex-basis: 100%; }
  .yo__dl { margin-left: auto; }
  .yo__need { grid-template-columns: 1fr; width: 100%; }
}
</style>
