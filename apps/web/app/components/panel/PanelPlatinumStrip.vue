<script setup lang="ts">
/**
 * Bitirdiklerim: "Platin kartların" şeridi. Platin / %100 olan her oyun için paylaşım kartı (PNG) hazırlanır.
 * Kart tarayıcıda çizilir (utils/platinum/platinumCard). Platini olmayana şerit görünmez.
 */
import store from "~/store/store";
import { cardFile, CARD_SIZE, drawPlatinumCard, type PlatinumLabels, type PlatinumShare, type PlatinumShareGame } from "~/utils/platinum/platinumCard";

const _store = store();
const { $auth } = useNuxtApp() as any;
const data = ref<PlatinumShare | null>(null);

const open = ref(false);
const game = ref<PlatinumShareGame | null>(null);
const format = ref<"v" | "h">("v");
const canvas = ref<HTMLCanvasElement | null>(null);
const drawing = ref(false);
const file = ref<File | null>(null);
const msg = ref("");

const PLAT: Record<string, string> = { psn: "PlayStation", steam: "Steam", xbox: "Xbox", epic: "Epic Games" };

async function load() {
  try {
    const token = (await $auth?.currentUser?.getIdToken?.().catch(() => null)) || "";
    if (!token) return;
    data.value = (await $fetch("/api/library/platinums", { headers: { Authorization: `Bearer ${token}` }, retry: 0 })) as PlatinumShare;
  } catch {
    data.value = null;
  }
}
/** Kullanıcı şeridi kapatabilir; seçim tarayıcıda saklanır */
const COLLAPSE_KEY = "pps:collapsed";
const collapsed = ref(false);
onMounted(() => {
  collapsed.value = localStorage.getItem(COLLAPSE_KEY) === "1";
});
function toggle() {
  collapsed.value = !collapsed.value;
  localStorage.setItem(COLLAPSE_KEY, collapsed.value ? "1" : "0");
}

watch(
  () => _store.user?.uid,
  (uid) => uid && void load(),
  { immediate: true }
);

function labels(): PlatinumLabels {
  const loc = isEnglish() ? "en-US" : "tr-TR";
  return {
    title: (p) => (p === "psn" ? tt("PLATİN") : tt("%100 TAMAMLANDI")),
    subtitle: (p) => (p === "psn" ? tt("Platin kupa kazanıldı") : tt("Bütün başarımlar açıldı")),
    trophies: (p) => (p === "psn" ? tt("kupa") : tt("başarım")),
    hours: tt("saat"),
    date: (ms) => new Date(ms).toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric" }),
    level: (l) => tt("Seviye {0}", [l]),
  };
}

const player = computed(() => data.value?.player || { name: _store.user?.displayName || "Oyuncu", photo: null, level: 1 });


async function render() {
  if (!canvas.value || !game.value) return;
  drawing.value = true;
  file.value = null;
  msg.value = "";
  await drawPlatinumCard(canvas.value, game.value, player.value, format.value, labels());
  const slug = game.value.name.toLowerCase().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40) || "oyun";
  file.value = await cardFile(canvas.value, `npmrungame-platin-${slug}.png`);
  drawing.value = false;
}
async function show(g: PlatinumShareGame) {
  game.value = g;
  open.value = true;
  await nextTick();
  // Pencere açılırken tuval henüz yerinde olmayabilir
  for (let i = 0; i < 20 && !canvas.value; i++) await new Promise((r) => setTimeout(r, 30));
  await render();
}
watch(format, () => open.value && void render());

const shareText = computed(() => (game.value ? `${tt("{0} platinledim 🏆", [game.value.name])} https://www.npmrungame.com #npmrungame` : ""));
const canShareFile = computed(() => !!file.value && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file.value] }));
function save() {
  if (!file.value) return;
  const url = URL.createObjectURL(file.value);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.value.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
async function shareNative() {
  if (!file.value) return;
  try {
    await navigator.share({ files: [file.value], text: shareText.value });
  } catch (e: any) {
    if (e?.name !== "AbortError") msg.value = tt("Paylaşım açılamadı, görseli indirip uygulamadan yükleyebilirsin.");
  }
}
function shareInstagram() {
  if (isTouch() && canShareFile.value) return void shareNative();
  save();
  msg.value = tt("Instagram web'den görsel almıyor: indirdiğin kartı telefondan gönderi ya da hikâye olarak yükle.");
}
/** Telefonda sistemin paylaş menüsü; bilgisayarda (Windows'un paylaş penceresi yerine) kart panoya kopyalanır, uygulama açılır */
const isTouch = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
async function copyCard(): Promise<boolean> {
  if (!file.value || typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": file.value })]);
    return true;
  } catch {
    return false;
  }
}
async function shareTo(where: "x" | "whatsapp") {
  if (isTouch() && canShareFile.value) return void shareNative();
  const copied = await copyCard();
  if (!copied) save();
  const t = encodeURIComponent(shareText.value);
  window.open(where === "x" ? `https://x.com/intent/post?text=${t}` : `https://web.whatsapp.com/send?text=${t}`, "_blank", "noopener");
  msg.value = copied
    ? tt("Kart panoya kopyalandı: açılan pencerede sohbete ya da gönderiye Ctrl+V ile yapıştır.")
    : tt("Kart indirildi; açılan pencerede gönderiye ekle.");
}
const ratio = computed(() => `${CARD_SIZE[format.value].w} / ${CARD_SIZE[format.value].h}`);
</script>

<template>
  <section v-if="data?.games.length" class="pps" :class="{ 'is-collapsed': collapsed }" :aria-label="tt('Platin kartların')">
    <button type="button" class="pps__head" :aria-expanded="!collapsed" @click="toggle">
      <div>
        <h2><v-icon icon="mdi-trophy-award" size="20" /> {{ tt("Platin kartların") }} <span>{{ data.games.length }}</span></h2>
        <p v-if="collapsed">{{ tt("{0} oyunu platinledin! Platin kartlarını paylaşmak ister misin?", [data.games.length]) }}</p>
        <p v-else>{{ tt("Platinlediğin oyun için paylaşılacak bir kart hazırla.") }}</p>
      </div>
      <v-icon class="pps__chev" :icon="collapsed ? 'mdi-chevron-down' : 'mdi-chevron-up'" size="22" />
    </button>
    <div v-if="!collapsed" class="pps__row">
      <button v-for="g in data.games" :key="`${g.platform}:${g.name}`" type="button" class="pps__item" :title="g.name" @click="show(g)">
        <span class="pps__cover">
          <img v-if="g.cover || g.art" :src="(g.cover || g.art)!" alt="" loading="lazy" referrerpolicy="no-referrer" />
          <v-icon class="pps__medal" icon="mdi-trophy" size="14" />
        </span>
        <b>{{ g.name }}</b>
        <small>{{ PLAT[g.platform] }}</small>
      </button>
    </div>

    <v-dialog v-model="open" max-width="1040" scrollable>
      <div class="pps__dlg k-dark">
        <button type="button" class="pps__close" :aria-label="tt('Kapat')" @click="open = false"><v-icon icon="mdi-close" size="22" /></button>
        <div class="pps__stage" :class="`is-${format}`">
          <div class="pps__frame" :style="{ aspectRatio: ratio }">
            <canvas ref="canvas" />
            <div v-if="drawing" class="pps__busy"><v-progress-circular indeterminate size="36" width="3" /></div>
          </div>
        </div>
        <aside class="pps__side">
          <p class="pps__eyebrow"><v-icon icon="mdi-trophy-award" size="16" /> {{ tt("Platin kartı") }}</p>
          <h3>{{ game?.name }}</h3>
          <div class="pps__fmt" role="radiogroup">
            <button type="button" role="radio" :aria-checked="format === 'v'" :class="{ on: format === 'v' }" @click="format = 'v'">
              <i class="pps__fmt-v" /><span><b>{{ tt("Dikey") }}</b><small>Instagram · WhatsApp</small></span>
            </button>
            <button type="button" role="radio" :aria-checked="format === 'h'" :class="{ on: format === 'h' }" @click="format = 'h'">
              <i class="pps__fmt-h" /><span><b>{{ tt("Yatay") }}</b><small>X · LinkedIn · Discord</small></span>
            </button>
          </div>
          <div class="pps__actions">
            <button type="button" class="pps__brand pps__brand--ig" aria-label="Instagram" title="Instagram" :disabled="!file" @click="shareInstagram">
              <v-icon icon="mdi-instagram" size="24" />
            </button>
            <button type="button" class="pps__brand pps__brand--wa" aria-label="WhatsApp" title="WhatsApp" :disabled="!file" @click="shareTo('whatsapp')">
              <v-icon icon="mdi-whatsapp" size="24" />
            </button>
            <button type="button" class="pps__brand pps__brand--x" aria-label="X" title="X" :disabled="!file" @click="shareTo('x')">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
            </button>
            <button type="button" class="pps__dl" :disabled="!file" @click="save">
              <v-icon icon="mdi-download" size="20" /> {{ tt("İndir") }} <small>PNG</small>
            </button>
          </div>
          <p v-if="msg" class="pps__hint">{{ msg }}</p>
        </aside>
      </div>
    </v-dialog>
  </section>
</template>

<style scoped>
.pps { margin: 0 0 1.2rem; padding: 1rem 1.1rem; border-radius: 18px; border: 1px solid rgb(200 220 255 / 0.18); background: radial-gradient(90% 140% at 0% 0%, rgb(200 220 255 / 0.12), transparent 60%), rgb(255 255 255 / 0.02); }
.pps__head { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; width: 100%; text-align: left; color: inherit; cursor: pointer; }
.pps__chev { flex: none; opacity: 0.7; transition: opacity 0.15s; }
.pps__head:hover .pps__chev { opacity: 1; }
.pps.is-collapsed { padding-block: 0.75rem; }
.pps__head h2 { display: flex; align-items: center; gap: 0.4rem; font-size: 1rem; font-weight: 800; }
.pps__head h2 span { padding: 0 0.45rem; border-radius: 99px; font-size: 0.75rem; color: #0b1222; background: linear-gradient(135deg, #f8fbff, #9fb7d9); }
.pps__head p { font-size: 0.8rem; opacity: 0.65; }
.pps__row { display: flex; gap: 0.75rem; margin-top: 0.85rem; overflow-x: auto; padding-bottom: 0.3rem; scrollbar-width: thin; }
.pps__item { flex: none; width: 104px; display: grid; gap: 0.2rem; text-align: left; color: inherit; }
.pps__cover { position: relative; display: block; width: 104px; aspect-ratio: 3 / 4; border-radius: 12px; overflow: hidden; background: #111827; box-shadow: 0 0 0 2px rgb(200 220 255 / 0.5), 0 10px 22px -12px rgb(160 190 255 / 0.6); transition: transform 0.15s; }
.pps__item:hover .pps__cover { transform: translateY(-3px); }
.pps__cover img { width: 100%; height: 100%; object-fit: cover; }
.pps__medal { position: absolute; right: 6px; bottom: 6px; width: 24px; height: 24px; border-radius: 50%; color: #0b1222; background: linear-gradient(135deg, #f8fbff, #9fb7d9); }
.pps__item b { font-size: 0.78rem; line-height: 1.2; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.pps__item small { font-size: 0.68rem; opacity: 0.6; }

.pps__dlg { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 1.4rem; padding: 1.4rem; border-radius: 22px; color: #e8edf5; background: radial-gradient(80% 120% at 30% 0%, rgb(200 220 255 / 0.12), transparent 60%), #0a0f1a; border: 1px solid rgb(200 220 255 / 0.18); }
.pps__close { position: absolute; top: 10px; right: 10px; display: grid; place-items: center; width: 38px; height: 38px; border-radius: 10px; color: inherit; z-index: 2; }
.pps__close:hover { background: rgb(255 255 255 / 0.08); }
.pps__stage { display: grid; place-items: center; min-height: 0; }
.pps__frame { position: relative; width: 100%; max-height: 72vh; border-radius: 16px; overflow: hidden; box-shadow: 0 24px 60px -25px rgb(160 190 255 / 0.55); }
.pps__stage.is-v .pps__frame { width: auto; height: min(72vh, 640px); }
.pps__frame canvas { display: block; width: 100%; height: 100%; }
.pps__busy { position: absolute; inset: 0; display: grid; place-items: center; color: #cfe0ff; background: rgb(6 9 18 / 0.5); }
.pps__side { display: flex; flex-direction: column; gap: 0.9rem; padding-top: 1.4rem; }
.pps__eyebrow { display: flex; align-items: center; gap: 0.35rem; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.05em; color: #cfe0ff; }
.pps__side h3 { font-size: 1.25rem; font-weight: 900; line-height: 1.2; }
.pps__fmt { display: grid; gap: 0.5rem; }
.pps__fmt button { display: flex; align-items: center; gap: 0.7rem; padding: 0.6rem 0.8rem; border-radius: 12px; border: 1px solid rgb(255 255 255 / 0.12); text-align: left; color: inherit; }
.pps__fmt button.on { border-color: #cfe0ff; background: rgb(200 220 255 / 0.1); }
.pps__fmt span { display: grid; line-height: 1.2; }
.pps__fmt small { font-size: 0.7rem; opacity: 0.6; }
.pps__fmt-v, .pps__fmt-h { display: block; border: 2px solid currentColor; border-radius: 4px; opacity: 0.8; }
.pps__fmt-v { width: 18px; height: 22px; }
.pps__fmt-h { width: 28px; height: 16px; }
.pps__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.pps__brand { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 14px; color: #fff; transition: transform 0.15s; }
.pps__brand:hover:not(:disabled) { transform: translateY(-2px); }
.pps__brand:disabled, .pps__dl:disabled { opacity: 0.4; }
.pps__brand--ig { background: radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285aeb 90%); }
.pps__brand--wa { background: #25d366; }
.pps__brand--x { background: #000; border: 1px solid rgb(255 255 255 / 0.2); }
.pps__dl { display: inline-flex; align-items: center; gap: 0.35rem; height: 48px; padding: 0 1rem; margin-left: auto; border-radius: 14px; font-weight: 800; color: #0b1222; background: linear-gradient(135deg, #f8fbff, #9fb7d9); }
.pps__dl small { font-size: 0.68rem; opacity: 0.7; }
.pps__hint { font-size: 0.8rem; opacity: 0.75; }
@media (max-width: 760px) {
  .pps__dlg { grid-template-columns: 1fr; padding: 1rem; gap: 0.9rem; }
  .pps__stage.is-v .pps__frame { height: auto; width: min(100%, 360px); }
  .pps__side { padding-top: 0; }
  .pps__fmt { grid-template-columns: 1fr 1fr; }
}
</style>
