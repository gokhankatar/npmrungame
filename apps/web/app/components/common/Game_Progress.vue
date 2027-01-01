<script setup lang="ts">
/**
 * Ortalama süreye göre oynama oranı (ana hikâye / yan içerik / eksiksiz) + tamamlanma durumu.
 * Oran gerçek hikâye ilerlemesi değildir; IGDB oyuncu ortalamalarına göre oynanan sürenin oranıdır.
 */
import { COMPLETION_LABELS, displayRatios, hoursText, progressPhase, ttbUsable } from "~/utils/games/completion";
import type { GameProgress } from "~/composables/games/useGameProgress";

const props = defineProps<{
  progress?: GameProgress | null;
  loading?: boolean;
  wide?: boolean;
  /** Oyun Bitirdiklerimde de var: durum çipinde "Bitirdiklerine eklendi" yazar */
  completed?: boolean;
  /** Başka bir oyuncunun kartı: "sen" diye hitap eden cümleler gösterilmez */
  other?: boolean;
}>();
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");

const PLATFORM_ICON: Record<string, string> = {
  steam: "mdi-steam",
  psn: "mdi-sony-playstation",
  xbox: "mdi-microsoft-xbox",
  epic: "mdi-gamepad-variant-outline",
  nintendo: "mdi-nintendo-switch",
  ubisoft: "mdi-ubisoft",
};
const LABEL_ICON: Record<string, string> = {
  playing: "mdi-play",
  likely: "mdi-flag-checkered",
  story: "mdi-check-decagram",
  all_achievements: "mdi-trophy-outline",
  declared: "mdi-flag-checkered",
  not_started: "mdi-play-circle-outline",
  endless: "mdi-infinity",
  insufficient: "mdi-progress-question",
};
/** Çipte: "3.3 saat" / "45 dk" */
const playedText = computed(() => {
  const h = hours.value;
  if (h == null) return "";
  return hoursText(h, en.value).replace(/ sa$/, " saat");
});
const PLATFORM: Record<string, string> = { steam: "Steam", psn: "PlayStation", xbox: "Xbox", epic: "Epic Games", nintendo: "Nintendo", ubisoft: "Ubisoft" };
const TONE: Record<string, string> = {
  story: "green",
  all_achievements: "gold",
  likely: "teal",
  declared: "violet",
  playing: "blue",
  not_started: "slate",
  endless: "slate",
  insufficient: "slate",
};

const p = computed(() => props.progress || null);
const RING_C = 2 * Math.PI * 18;
const achTip = computed(() => {
  const a = p.value?.ach;
  if (!a) return "";
  return en.value
    ? `Achievements collected: ${a.got}/${a.total} (${achPct.value}%)`
    : `${props.other ? "Toplanan" : "Topladığın"} başarımlar: ${a.got}/${a.total} (%${achPct.value})`;
});
const achPct = computed(() => {
  const a = p.value?.ach;
  return a && a.total > 0 ? Math.round((a.got / a.total) * 100) : 0;
});
const hours = computed(() => (p.value?.minutes == null ? null : p.value.minutes / 60));
const label = computed(() => (p.value ? COMPLETION_LABELS[p.value.result.label][en.value ? 1 : 0] : ""));
const bars = computed(() => {
  const t = p.value?.ttb;
  const r = p.value ? displayRatios(p.value.result, t || null, p.value.minutes) : null;
  if (!r || !t) return [];
  return (
    [
      ["main", t.modes ? "Solo" : en.value ? "Main Story" : "Ana Hikâye", t.main, r.main],
      ["extra", t.modes ? "Co-op" : en.value ? "Side Content" : "Yan İçerik", t.extra, r.extra],
      ["full", t.modes ? (en.value ? "Versus" : "Rekabetçi") : en.value ? "Completionist" : "Eksiksiz", t.full, r.full],
    ] as const
  )
    .filter(([, , ref, ratio]) => ref != null && ratio != null)
    .map(([key, name, ref, ratio]) => ({ key, name, ref: ref!, pct: Math.round(ratio! * 100), over: ratio! >= 1 }));
});
/** Ustalık: eksiksiz süresini de aşmış ve tüm başarımları almış */
const mastered = computed(() => {
  const a = p.value?.ach;
  return !!a && a.total > 0 && a.got >= a.total && bars.value.some((b) => b.key === "full" && b.over);
});
const longHours = (h: number) => hoursText(h).replace(/ sa$/, " saat");
/** Geniş kartta tek cümlelik özet: ana hikâyeye göre nerede, ne kadar kaldı */
/**
 * Aşamaya (ana hikâye → yan içerik → eksiksiz) ve o aşamadaki orana göre motive edici kısa cümle,
 * ardından o hedefe kalan yaklaşık süre. Her ~%15'te bir değişir.
 */
type Stage = { upTo: number; icon: string; tr: string; en: string };
const MAIN_STAGES: Stage[] = [
  { upTo: 10, icon: "mdi-sprout", tr: "Yolun daha başındasın, hikâye yeni açılıyor. Keyfini çıkar!", en: "You're just getting started, the story is only opening up. Enjoy it!" },
  { upTo: 25, icon: "mdi-rocket-launch-outline", tr: "Isınma turları bitti, asıl macera şimdi başlıyor.", en: "Warm-up's over, the real adventure starts now." },
  { upTo: 40, icon: "mdi-trending-up", tr: "Ritmini buldun, hikâye seni içine çekmeye başladı.", en: "You've found your rhythm, the story is pulling you in." },
  { upTo: 55, icon: "mdi-map-marker-path", tr: "Yolun yarısına geldin, en güzel kısımlar hâlâ önünde.", en: "Halfway there, the best parts are still ahead." },
  { upTo: 70, icon: "mdi-fire", tr: "Yarıyı devirdin, artık bırakmak yok!", en: "Past the halfway mark, no stopping now!" },
  { upTo: 85, icon: "mdi-run-fast", tr: "Son düzlüğe giriyorsun, final kokusu alınıyor.", en: "Entering the home stretch, you can smell the finale." },
  { upTo: 101, icon: "mdi-flag-variant-outline", tr: "Bitiş çizgisi göründü, son birkaç adım kaldı!", en: "The finish line is in sight, just a few steps left!" },
];
const EXTRA_STAGES: Stage[] = [
  { upTo: 55, icon: "mdi-sword-cross", tr: "Demek yan görevleri de bitirip içeriği tamamlamak istiyorsun, sağlam oyuncuymuşsun!", en: "So you want to clear the side content too. Respect!" },
  { upTo: 70, icon: "mdi-compass-outline", tr: "Yan görevler bir bir düşüyor, dünyayı köşe bucak keşfediyorsun.", en: "Side quests are falling one by one, you're exploring every corner." },
  { upTo: 85, icon: "mdi-map-check-outline", tr: "Haritada boş yer az kaldı, yan içeriklerin çoğu cebinde.", en: "Hardly any blank spots left on the map, most side content is done." },
  { upTo: 101, icon: "mdi-flag-variant-outline", tr: "Yan içerikleri de bitirmek üzeresin, az kaldı!", en: "Almost done with the side content too!" },
];
const FULL_STAGES: Stage[] = [
  { upTo: 60, icon: "mdi-star-four-points-outline", tr: "Yan içerikler de tamam, şimdi gözün eksiksiz bitirmede. Tamamlayıcı ruhun uyandı!", en: "Side content done, now you're going for the full clear. The completionist has awakened!" },
  { upTo: 80, icon: "mdi-treasure-chest", tr: "Koleksiyonlar, gizli köşeler… eksiksiz bitirmeye emin adımlarla ilerliyorsun.", en: "Collectibles, hidden corners… steady steps toward the full clear." },
  { upTo: 90, icon: "mdi-run-fast", tr: "Eksiksiz bitirmeye çok az kaldı, son parçaları topluyorsun.", en: "So close to the full clear, you're picking up the last pieces." },
  { upTo: 101, icon: "mdi-diamond-stone", tr: "Neredeyse kusursuz, eksiksiz bitirmek an meselesi!", en: "Nearly flawless, the full clear is a matter of moments!" },
];
const phase = computed(() => (p.value ? progressPhase(p.value.result) : null));
const PHASE_TONE: Record<string, string> = { main: "green", extra: "blue", full: "violet", done: "gold", none: "blue" };
const insight = computed(() => {
  const h = hours.value ?? 0;
  const by = (k: string) => bars.value.find((b) => b.key === k);
  const ph = phase.value;
  if (!ph || !bars.value.length) return { icon: "mdi-information-outline", text: "" };
  if (ph === "done") {
    return {
      icon: "mdi-crown-outline",
      text: en.value
        ? "Legend! You've played longer than even a full clear usually takes."
        : "Efsanesin! Oyunu eksiksiz bitirmek için gereken ortalama süreyi bile geçtin.",
    };
  }
  const target = ph === "main" ? by("main") : ph === "extra" ? by("extra") : by("full");
  if (!target) return { icon: "mdi-information-outline", text: "" };
  const table = ph === "main" ? MAIN_STAGES : ph === "extra" ? EXTRA_STAGES : FULL_STAGES;
  const stage = table.find((st) => target.pct < st.upTo) || table[table.length - 1]!;
  const left = longOrShort(Math.max(0, target.ref - h));
  const tail = en.value
    ? ph === "main"
      ? `About ${left} of the main story left.`
      : ph === "extra"
        ? `About ${left} to finish the side content.`
        : `About ${left} to the full clear.`
    : ph === "main"
      ? `Ana hikâyenin bitmesine yaklaşık ${left} var.`
      : ph === "extra"
        ? `Yan içerikleri bitirmeye yaklaşık ${left} var.`
        : `Eksiksiz bitirmeye yaklaşık ${left} var.`;
  return { icon: stage.icon, text: `${en.value ? stage.en : stage.tr} ${tail}` };
});
const longOrShort = (h: number) => (en.value ? hoursText(h, true) : longHours(h));
const note = computed(() => {
  const x = p.value;
  if (!x) return "";
  if (x.result.endless) return en.value ? "No single ending, so no time estimate." : "Tek bir bitişi yok, süre tahmini yapılmaz.";
  if (x.minutes == null) return en.value ? "Playtime isn't available from your platforms." : props.other ? "Oynama süresi bilinmiyor." : "Platformlarından oynama süresi alınamadı.";
  if (!ttbUsable(x.ttb)) return en.value ? "Not enough data on average completion time yet." : "Ortalama bitirme süresi için henüz yeterli veri yok.";
  return "";
});
</script>

<template>
  <div v-if="loading && !p" class="gprog gprog--loading" :class="{ 'gprog--wide': wide }" aria-busy="true">
    <span class="gprog__shimmer" />
    <span class="gprog__shimmer gprog__shimmer--short" />
  </div>
  <div v-else-if="p" class="gprog" :class="{ 'gprog--wide': wide }" @click.stop>
    <div class="gprog__head">
      <div class="gprog__lead">
      <div class="gprog__chips">
        <span v-if="mastered" class="gprog__chip gprog__chip--mine">
          <v-icon icon="mdi-crown" size="15" />{{
            other ? (en ? "This is their game" : "Bu oyun onun oyunu") : en ? "This game is yours" : "Bu oyun senin oyunun"
          }}
        </span>
        <!-- Durum çipi: oyun sürerken gösterilmez (oynama çipi yeterli) -->
        <span v-if="completed" class="gprog__chip" data-tone="green">
          <v-icon icon="mdi-check-decagram" size="14" />{{ en ? "Added to completed" : "Bitirdiklerine eklendi" }}
        </span>
        <span v-else-if="p.result.label !== 'playing' && !(p.result.label === 'endless' && bars.length)" class="gprog__chip" :data-tone="TONE[p.result.label]">
          <v-icon :icon="LABEL_ICON[p.result.label]" size="14" />{{ label }}
        </span>
        <!-- Oynama süresi: rengi hedefe göre (ana hikâye yeşil → yan içerik mavi → eksiksiz mor → altın) -->
        <span
          v-if="playedText"
          class="gprog__chip"
          :data-tone="PHASE_TONE[phase || 'none']"
          :title="en ? 'Playtime' : 'Oynama süresi'"
        >
          <v-icon icon="mdi-play" size="14" />{{ playedText }}
        </span>
        <span v-if="p.platform" class="gprog__chip gprog__chip--platform" :title="PLATFORM[p.platform]">
          <v-icon :icon="PLATFORM_ICON[p.platform]" size="14" />{{ PLATFORM[p.platform] }}
        </span>
      </div>
      <p v-if="wide && !other && bars.length && insight.text" class="gprog__insight" :data-phase="phase || 'main'">
        <span class="gprog__shine-text">{{ insight.text }}</span>
        <v-icon :icon="insight.icon" size="16" class="gprog__insight-icon" />
      </p>
      </div>
      <!-- Başarımlar: geniş kartta sağ üstte halka gösterge -->
      <template v-if="p.ach && wide">
        <v-tooltip location="top" :text="achTip">
          <template #activator="{ props: tipProps }">
      <div
        class="gprog__ring"
        :class="{ 'gprog__ring--max': p.ach.got >= p.ach.total }"
        role="img"
        :aria-label="`${p.ach.got}/${p.ach.total} ${en ? 'achievements' : 'başarım'}`"
        v-bind="tipProps"
      >
        <svg viewBox="0 0 44 44" aria-hidden="true">
          <circle class="gprog__ring-bg" cx="22" cy="22" r="18" />
          <circle
            class="gprog__ring-fill"
            cx="22"
            cy="22"
            r="18"
            :stroke-dasharray="RING_C"
            :stroke-dashoffset="RING_C * (1 - achPct / 100)"
          />
        </svg>
        <span class="gprog__ring-pct" :data-long="`${p.ach.got}/${p.ach.total}`.length > 5 || undefined">
          <v-icon icon="mdi-trophy-outline" size="12" />{{ p.ach.got }}/{{ p.ach.total }}
        </span>
      </div>
          </template>
        </v-tooltip>
      </template>
    </div>

    <template v-if="wide && bars.length">
      <ul class="gprog__tiles" :aria-label="en ? 'Playtime vs. average completion time' : 'Ortalama süreye göre oynama oranı'">
        <li v-for="b in bars" :key="b.key" class="gprog__tile" :class="`gprog__tile--${b.key}`" :data-over="b.over || undefined">
          <div class="gprog__tile-top">
            <span class="gprog__tile-name">{{ b.name }}</span>
            <v-icon v-if="b.over" icon="mdi-check-circle" size="16" class="gprog__tile-check" />
          </div>
          <strong class="gprog__tile-pct">{{ b.over ? (en ? "Completed" : "Tamamlandı") : pctText(b.pct) }}</strong>
          <span
            class="gprog__tile-track"
            role="progressbar"
            :aria-label="b.name"
            :aria-valuenow="Math.min(100, b.pct)"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <span :class="`gprog__fill gprog__fill--${b.key}`" :style="{ width: `${Math.max(2, Math.min(100, b.pct))}%` }" />
          </span>
          <span class="gprog__tile-hours">
            <b>{{ en ? hoursText(hours, true) : longHours(hours ?? 0) }}</b> / {{ en ? hoursText(b.ref, true) : longHours(b.ref) }}
          </span>
        </li>
      </ul>
      <p v-if="p.result.lowSample && p.ttb && p.ttb.count < 2" class="gprog__low">
        <v-icon icon="mdi-information-outline" size="14" />
        {{
          en
            ? "Based on very little data, average times may be misleading."
            : "Az veriden besleniyor, ortalama saatler yanıltıcı olabilir."
        }}
      </p>
    </template>
    <ul v-else-if="bars.length" class="gprog__bars" :aria-label="en ? 'Playtime vs. average completion time' : 'Ortalama süreye göre oynama oranı'">
      <li v-for="b in bars" :key="b.key" :title="`${b.name}: ${en ? 'average' : 'ortalama'} ${hoursText(b.ref, en)}`">
        <span class="gprog__name">{{ b.name }}</span>
        <span class="gprog__track" role="progressbar" :aria-valuenow="Math.min(100, b.pct)" aria-valuemin="0" aria-valuemax="100">
          <span :class="`gprog__fill gprog__fill--${b.key}`" :style="{ width: `${Math.min(100, b.pct)}%` }" />
        </span>
        <span class="gprog__pct">
          <template v-if="wide">
            <v-icon v-if="b.over" icon="mdi-check" size="14" />{{ pctText(b.pct) }}
            <small class="gprog__ref">{{ en ? "avg" : "ort." }} {{ hoursText(b.ref, en) }}</small>
          </template>
          <template v-else>
            <v-icon v-if="b.over" icon="mdi-check" size="12" />{{ b.over ? hoursText(b.ref, en) : pctText(b.pct) }}
          </template>
        </span>
      </li>
    </ul>
    <p v-else-if="note" class="gprog__note">{{ note }}</p>

    <p v-if="p.ach && !wide" class="gprog__ach">
      <v-icon icon="mdi-trophy-outline" size="13" />
      {{ p.ach.got }}/{{ p.ach.total }} {{ en ? "achievements" : "başarım" }}
    </p>
  </div>
</template>

<style scoped>
.gprog .gprog__chip--mine {
  position: relative;
  overflow: hidden;
  background: linear-gradient(100deg, #f59e0b, #fde68a 50%, #f59e0b);
  background-size: 200% 100%;
  color: #2a1a00;
  animation: gprog-mine-flow 3.6s linear infinite, gprog-mine-glow 2.4s ease-in-out infinite;
}
.gprog__chip--mine::after {
  content: "";
  position: absolute;
  inset: 0 auto 0 0;
  width: 35%;
  background: linear-gradient(100deg, transparent, rgb(255 255 255 / 0.75), transparent);
  transform: translateX(-140%);
  animation: gprog-mine-sweep 3.6s ease-in-out infinite;
}
.gprog__chip--mine :deep(.v-icon) {
  animation: gprog-mine-crown 3.6s ease-in-out infinite;
}
@keyframes gprog-mine-flow { to { background-position: -200% 0; } }
@keyframes gprog-mine-glow {
  0%, 100% { box-shadow: 0 0 6px rgb(251 191 36 / 0.35); }
  50% { box-shadow: 0 0 16px rgb(251 191 36 / 0.75); }
}
@keyframes gprog-mine-sweep { 55%, 100% { transform: translateX(400%); } }
@keyframes gprog-mine-crown {
  0%, 60%, 100% { transform: none; }
  68% { transform: rotate(-14deg) scale(1.15); }
  76% { transform: rotate(12deg) scale(1.15); }
  84% { transform: rotate(-6deg); }
}
@media (prefers-reduced-motion: reduce) {
  .gprog .gprog__chip--mine,
  .gprog__chip--mine::after,
  .gprog__chip--mine :deep(.v-icon) { animation: none; }
}
.gprog {
  display: grid;
  gap: 0.4rem;
  margin-top: 0.55rem;
  padding-top: 0.55rem;
  border-top: 1px solid rgb(var(--ink) / 0.08);
  font-size: 0.72rem;
  cursor: default;
}
.gprog__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
}
.gprog__insight {
  display: block;
  margin: 0.1rem 0 0;
  color: color-mix(in oklab, rgb(226 232 240) var(--tn), #0f172a);
  font-size: 0.88rem;
  font-weight: 600;
}
/* Parlama rengi aşamaya göre: ana hikâye yeşil, yan içerik mavi, eksiksiz mor, bitmiş altın */
.gprog__insight[data-phase="main"] { --shine: color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)); --shine-light: color-mix(in srgb, #059669 var(--gk), var(--gb)); }
.gprog__insight[data-phase="extra"] { --shine: #93c5fd; --shine-light: #2563eb; }
.gprog__insight[data-phase="full"] { --shine: #d8b4fe; --shine-light: #9333ea; }
.gprog__insight[data-phase="done"] { --shine: #fde68a; --shine-light: #b45309; }
.gprog__insight[data-phase="extra"] .v-icon { color: color-mix(in oklab, #93c5fd var(--ck), #2b639c); }
.gprog__insight[data-phase="full"] .v-icon { color: color-mix(in oklab, #d8b4fe var(--ck), #724b97); }
.gprog__insight[data-phase="done"] .v-icon { color: color-mix(in oklab, #fde68a var(--ck), #715f09); }
.gprog__shine-text {
  background: linear-gradient(
    100deg,
    color-mix(in oklab, rgb(226 232 240) var(--tn), #0f172a) 0%,
    color-mix(in oklab, rgb(226 232 240) var(--tn), #0f172a) 40%,
    var(--shine, #a7f3d0) 50%,
    color-mix(in oklab, rgb(226 232 240) var(--tn), #0f172a) 60%,
    color-mix(in oklab, rgb(226 232 240) var(--tn), #0f172a) 100%
  );
  background-size: 250% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: gprog-text-shine 3.2s linear infinite;
}
@keyframes gprog-text-shine {
  from { background-position: 125% 0; }
  to { background-position: -125% 0; }
}
:global(.panel-shell[data-theme="light"] .gprog .gprog__shine-text) {
  background-image: linear-gradient(100deg, #1e293b 0%, #1e293b 40%, var(--shine-light, #2563eb) 50%, #1e293b 60%, #1e293b 100%);
}
.gprog__insight-icon {
  margin-left: 0.3rem;
  vertical-align: -0.15em;
}
.gprog__insight .v-icon {
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}
.gprog__low {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  color: color-mix(in oklab, rgb(148 163 184) var(--tk), #0b1220);
  font-size: 0.74rem;
}
:global(.panel-shell[data-theme="light"] .gprog .gprog__low) { color: #475569; }
.gprog__tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.gprog__tile {
  --c: 110 231 183;
  display: grid;
  gap: 0.35rem;
  padding: 0.7rem 0.8rem 0.75rem;
  border: 1px solid rgb(var(--c) / 0.16);
  border-radius: 0.8rem;
  background: linear-gradient(160deg, rgb(var(--c) / 0.1), rgb(var(--c) / 0.02) 70%);
}
.gprog__tile--extra { --c: 147 197 253; }
.gprog__tile--full { --c: 216 180 254; }
/* Tamamlanan hedef: gri tonlarda sakin kutu, yeşil onay işareti */
.gprog__tile[data-over] {
  --c: 148 163 184;
  border-color: rgb(148 163 184 / 0.22);
  background: rgb(148 163 184 / 0.07);
}
.gprog__tile[data-over] .gprog__tile-pct {
  color: color-mix(in oklab, rgb(203 213 225) var(--tn), #0f172a);
}
.gprog__tile[data-over] .gprog__tile-check {
  color: color-mix(in oklab, #34d399 var(--gk), var(--gt));
}
.gprog__tile[data-over] .gprog__fill {
  background: rgb(148 163 184 / 0.55);
}
.gprog__tile[data-over] .gprog__fill::after {
  display: none;
}
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile[data-over]) {
  --c: 100 116 139;
  border-color: rgb(100 116 139 / 0.25);
  background: rgb(100 116 139 / 0.07);
}
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile[data-over] .gprog__tile-pct) { color: #475569; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile[data-over] .gprog__tile-check) { color: #2563eb; }
.gprog__tile-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.gprog__tile-name {
  color: color-mix(in oklab, rgb(203 213 225) var(--tn), #0f172a);
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.01em;
}
.gprog__tile-check {
  color: rgb(var(--c));
}
.gprog__tile-pct {
  color: rgb(var(--c));
  font-size: 1.55rem;
  font-weight: 800;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.gprog__tile-track {
  height: 6px;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}
.gprog__tile-track .gprog__fill {
  position: relative;
  overflow: hidden;
}
.gprog__tile-track .gprog__fill::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, transparent 20%, rgb(255 255 255 / 0.55) 50%, transparent 80%);
  transform: translateX(-100%);
  animation: gprog-fill-shine 2.6s ease-in-out infinite;
}
.gprog__tile--extra .gprog__fill::after { animation-delay: 0.35s; }
.gprog__tile--full .gprog__fill::after { animation-delay: 0.7s; }
@keyframes gprog-fill-shine {
  0% { transform: translateX(-100%); }
  60%, 100% { transform: translateX(100%); }
}
.gprog__tile-track .gprog__fill {
  box-shadow: 0 0 10px rgb(var(--c) / 0.55);
}
.gprog__tile-hours {
  color: color-mix(in oklab, rgb(148 163 184) var(--tk), #0b1220);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}
.gprog__tile-hours b {
  color: color-mix(in oklab, rgb(226 232 240) var(--tn), #0f172a);
  font-weight: 700;
}
.gprog__tile-hours small {
  margin-left: 0.2rem;
  opacity: 0.8;
}
:global(.panel-shell[data-theme="light"] .gprog .gprog__insight) { color: #1e293b; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__insight .v-icon) { color: #2563eb; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile) { --c: 4 120 87; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile--extra) { --c: 29 78 216; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile--full) { --c: 126 34 206; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile-name),
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile-hours) { color: #475569; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile-hours b) { color: #0f172a; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__tile-track) { background: rgb(15 23 42 / 0.08); }
@media (max-width: 599px) {
  .gprog__tiles {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.45rem;
  }
  .gprog__tile {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    padding: 0.55rem 0.7rem;
  }
  .gprog__tile-top { grid-column: 1; }
  .gprog__tile-pct { grid-column: 2; grid-row: 1; font-size: 1.15rem; }
  .gprog__tile-track { grid-column: 1 / -1; }
  .gprog__tile-hours { grid-column: 1 / -1; }
  .gprog__insight { font-size: 0.8rem; }
}
.gprog__lead {
  display: grid;
  gap: 0.55rem;
  min-width: 0;
  flex: 1 1 auto;
}
.gprog--wide .gprog__head {
  flex-wrap: nowrap;
  align-items: center;
  gap: 0.75rem;
}
.gprog__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.55rem;
  margin-top: 0.2rem;
}
.gprog__ring {
  position: relative;
  width: 3.9rem;
  height: 3.9rem;
  flex: none;
}
.gprog__ring svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}
.gprog__ring circle {
  fill: none;
  stroke-width: 4;
}
.gprog__ring-bg {
  stroke: rgb(var(--ink) / calc(0.1 + var(--ia)));
}
.gprog__ring-fill {
  stroke: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
  stroke-linecap: round;
  transition: stroke-dashoffset 0.6s ease;
}
.gprog__ring-pct {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1.05;
  font-size: 0.78rem;
  font-weight: 800;
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
  font-variant-numeric: tabular-nums;
}
.gprog__ring-pct[data-long] {
  font-size: 0.64rem;
}
.gprog__ring-pct .v-icon {
  opacity: 0.85;
}
/* Tüm başarımlar: altın halkada dönen ışık ve nefes alan parıltı */
.gprog__ring--max {
  isolation: isolate;
}
.gprog__ring--max::before {
  content: "";
  position: absolute;
  inset: -22%;
  z-index: -1;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgb(251 191 36 / 0.5) 35%, rgb(251 191 36 / 0.16) 68%, transparent);
  animation: gprog-ring-breathe 2.8s ease-in-out infinite;
}
.gprog__ring--max::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(transparent 0 52%, rgb(255 251 235 / 0.25) 68%, #fffbeb 96%, transparent);
  -webkit-mask: radial-gradient(closest-side, transparent 71%, #000 73% 90%, transparent 92%);
  mask: radial-gradient(closest-side, transparent 71%, #000 73% 90%, transparent 92%);
  animation: gprog-ring-orbit 2.4s linear infinite;
}
.gprog__ring--max .gprog__ring-pct .v-icon {
  opacity: 1;
  filter: drop-shadow(0 0 4px rgb(251 191 36 / 0.9));
}
@keyframes gprog-ring-orbit {
  to { transform: rotate(360deg); }
}
@keyframes gprog-ring-breathe {
  0%, 100% { opacity: 0.35; transform: scale(0.94); }
  50% { opacity: 0.85; transform: scale(1.04); }
}
@media (prefers-reduced-motion: reduce) {
  .gprog__ring--max::before,
  .gprog__ring--max::after {
    animation: none;
  }
  .gprog__ring--max::after { display: none; }
}
.gprog__ring-text {
  display: grid;
  line-height: 1.15;
  text-align: right;
}
.gprog__ring-text strong {
  color: color-mix(in oklab, rgb(226 232 240) var(--tn), #0f172a);
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}
.gprog__ring-text span {
  color: color-mix(in oklab, rgb(148 163 184) var(--tk), #0b1220);
  font-size: 0.72rem;
}
:global(.panel-shell[data-theme="light"] .gprog .gprog__ring-bg) { stroke: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .gprog .gprog__ring-fill) { stroke: #d97706; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__ring-pct) { color: #92400e; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__ring-text strong) { color: #1e293b; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__ring-text span) { color: #475569; }
.gprog__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.gprog__chip--platform {
  background: rgb(var(--ink) / 0.07) !important;
  color: color-mix(in oklab, rgb(226 232 240) var(--tn), #0f172a) !important;
}
:global(.panel-shell[data-theme="light"] .gprog .gprog__chip--platform) {
  background: rgb(15 23 42 / 0.06) !important;
  color: #1e293b !important;
}
.gprog__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.08rem 0.5rem;
  border-radius: 999px;
  background: rgb(var(--t) / 0.15);
  color: rgb(var(--t));
  font-weight: 800;
  white-space: nowrap;
}
.gprog__played {
  color: color-mix(in oklab, rgb(203 213 225) var(--tn), #0f172a);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.gprog__bars {
  display: grid;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.gprog__bars li {
  display: grid;
  grid-template-columns: 5.6rem minmax(0, 1fr) 2.6rem;
  align-items: center;
  gap: 0.4rem;
}
.gprog__name {
  overflow: hidden;
  color: color-mix(in oklab, rgb(148 163 184) var(--tk), #0b1220);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gprog__track {
  height: 5px;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.09);
  overflow: hidden;
}
.gprog__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  transition: width 0.6s ease;
}
.gprog__fill--main {
  background: linear-gradient(90deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)));
}
.gprog__fill--extra {
  background: linear-gradient(90deg, #60a5fa, #93c5fd);
}
.gprog__fill--full {
  background: linear-gradient(90deg, #a78bfa, #f0abfc);
}
.gprog__pct {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.1rem;
  color: color-mix(in oklab, rgb(226 232 240) var(--tn), #0f172a);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.gprog__note,
.gprog__ach,
.gprog__src {
  margin: 0;
  color: color-mix(in oklab, rgb(148 163 184) var(--tk), #0b1220);
}
.gprog__ach {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
.gprog__src {
  font-size: 0.66rem;
  opacity: 0.8;
}
.gprog--loading {
  gap: 0.35rem;
}
.gprog__shimmer {
  height: 0.55rem;
  border-radius: 99px;
  background: linear-gradient(90deg, rgb(var(--ink) / 0.05), rgb(var(--ink) / 0.12), rgb(var(--ink) / 0.05));
  background-size: 200% 100%;
  animation: gprog-shine 1.2s linear infinite;
}
.gprog__shimmer--short {
  width: 60%;
}
@keyframes gprog-shine {
  to {
    background-position: -200% 0;
  }
}
[data-tone="green"] { --t: var(--brand-52); }
[data-tone="gold"] { --t: 251 191 36; }
[data-tone="teal"] { --t: 45 212 191; }
[data-tone="violet"] { --t: 167 139 250; }
[data-tone="blue"] { --t: 96 165 250; }
[data-tone="slate"] { --t: 148 163 184; }
:global(.panel-shell[data-theme="light"] .gprog) { border-top-color: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .gprog .gprog__played),
:global(.panel-shell[data-theme="light"] .gprog .gprog__pct) { color: #1e293b; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__name),
:global(.panel-shell[data-theme="light"] .gprog .gprog__note),
:global(.panel-shell[data-theme="light"] .gprog .gprog__ach),
:global(.panel-shell[data-theme="light"] .gprog .gprog__src),
:global(.panel-shell[data-theme="light"] .gprog .gprog__ref) { color: #475569; }
:global(.panel-shell[data-theme="light"] .gprog .gprog__track) { background: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .gprog [data-tone="green"]) { --t: 4 120 87; }
:global(.panel-shell[data-theme="light"] .gprog [data-tone="gold"]) { --t: 161 98 7; }
:global(.panel-shell[data-theme="light"] .gprog [data-tone="teal"]) { --t: 15 118 110; }
:global(.panel-shell[data-theme="light"] .gprog [data-tone="violet"]) { --t: 109 40 217; }
:global(.panel-shell[data-theme="light"] .gprog [data-tone="blue"]) { --t: 29 78 216; }
:global(.panel-shell[data-theme="light"] .gprog [data-tone="slate"]) { --t: 71 85 105; }
.gprog--wide {
  gap: 0.6rem;
  margin-top: 0.9rem;
  padding-top: 0.9rem;
  font-size: 0.85rem;
}
.gprog--wide .gprog__chip {
  padding: 0.15rem 0.7rem;
  font-size: 0.8rem;
}
.gprog--wide .gprog__played {
  font-size: 0.95rem;
}
.gprog--wide .gprog__bars {
  gap: 0.55rem;
}
.gprog--wide .gprog__bars li {
  grid-template-columns: 8rem minmax(0, 1fr) 8.5rem;
  gap: 0.75rem;
}
.gprog--wide .gprog__track {
  height: 8px;
}
.gprog--wide .gprog__pct {
  gap: 0.3rem;
}
.gprog__ref {
  color: color-mix(in oklab, rgb(148 163 184) var(--tk), #0b1220);
  font-size: 0.75rem;
  font-weight: 600;
}
.gprog--wide .gprog__src {
  font-size: 0.72rem;
}
.gprog--wide.gprog--loading .gprog__shimmer {
  height: 0.7rem;
}
@media (max-width: 599px) {
  .gprog--wide .gprog__bars li {
    grid-template-columns: 5.4rem minmax(0, 1fr) 5.6rem;
    gap: 0.4rem;
  }
  .gprog--wide {
    font-size: 0.75rem;
  }
  .gprog--wide .gprog__ref {
    font-size: 0.66rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .gprog__fill,
  .gprog__ring-fill { transition: none; }
  .gprog__shine-text { animation: none; background: none; color: inherit; }
  .gprog__tile-track .gprog__fill::after { animation: none; display: none; }
  .gprog__shimmer { animation: none; }
}
</style>
