<script setup lang="ts">
/** Dikey quiz kartı: Quizler sayfası ve Keşfet kullanır. */
import { NuxtLink } from "#components";
import { quizKind, quizName } from "~/utils/quiz/quizMedia";
import {
  QUIZ_COUNTDOWN_MS,
  QUIZ_LENGTH,
  QUIZ_LEVEL_NAMES,
  QUIZ_LEVEL_NAMES_EN,
  quizMax,
  type QuizGameCard,
  type QuizState,
} from "~/utils/quiz/quiz";

const props = defineProps<{
  game: QuizGameCard;
  to: string;
  /** Haftalık hakkın bitmesine kalan ms (0: geri sayım gösterilmez) */
  left?: number;
  /** Quizi henüz hiç hazırlanmadı (film / dizi) */
  upcoming?: boolean;
}>();

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");

/** Dikey poster → yatay kapak → simge (yüklenmeyen adres atlanır) */
const broken = ref<string[]>([]);
const cover = computed(() => [props.game.poster, props.game.header].find((u) => u && !broken.value.includes(u)) || "");

/** Yalnızca hâlâ çözülebilecek quizde */
const counting = computed(() => !!props.left && (props.game.state === "ready" || props.game.state === "resume"));
const clock = computed(() => {
  const s = Math.ceil((props.left || 0) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
});

/** Başladıysa seçtiği zorluk; başlamadıysa alabileceği en yüksek puan (zorluk girişte seçilir) */
const started = computed(() => props.game.state === "done" || props.game.state === "resume");
const chip = computed(() => {
  if (props.game.state === "ready" && props.game.cleared) {
    const name = (en.value ? QUIZ_LEVEL_NAMES_EN : QUIZ_LEVEL_NAMES)[props.game.cleared];
    return `${name} · ${props.game.points}/${quizMax(props.game.cleared)}`;
  }
  if (!started.value) {
    const top = quizMax(props.game.open.at(-1) || 2);
    return en.value ? `Up to ${top} pts` : `${top} puana kadar`;
  }
  const name = (en.value ? QUIZ_LEVEL_NAMES_EN : QUIZ_LEVEL_NAMES)[props.game.level];
  const max = quizMax(props.game.level);
  return props.game.state === "done" ? `${name} · ${props.game.points}/${max}` : `${name} · ${max} ${en.value ? "pts" : "puan"}`;
});

const LEVEL_UP: [string, string] = ["Zorluğu artır", "Level up"];
const UPCOMING: [string, string] = ["Çok yakında", "Coming soon"];
const CTA: Record<QuizState, [string, string]> = {
  ready: ["Quize başla", "Take the quiz"],
  resume: ["Devam et", "Continue"],
  done: ["Sonucu gör", "See result"],
  soon: ["Yeni sorular yakında", "New questions soon"],
};
const ctaIcon = computed(() => {
  if (props.upcoming || props.game.state === "soon") return "mdi-timer-sand";
  if (props.game.state === "done") return "mdi-podium";
  return props.game.state === "ready" && props.game.cleared ? "mdi-trending-up" : "mdi-play-circle";
});
</script>

<template>
  <component
    :is="game.state === 'soon' ? 'div' : NuxtLink"
    :to="game.state === 'soon' ? undefined : to"
    class="qcard k-dark"
    :class="`qcard--${game.state}`"
  >
    <img
      v-if="cover"
      :key="cover"
      :src="cover"
      alt=""
      class="qcard__img"
      loading="lazy"
      referrerpolicy="no-referrer"
      @error="broken.push(cover)"
    />
    <span v-else class="qcard__img qcard__img--none"><v-icon :icon="quizKind(game.appId) === 'game' ? 'mdi-gamepad-variant-outline' : 'mdi-movie-open-outline'" size="40" /></span>
    <span v-if="game.state !== 'soon'" class="qcard__points" :class="started && `qcard__points--${game.level}`">
      <v-icon :icon="game.state === 'done' || game.cleared ? 'mdi-check-bold' : 'mdi-star-four-points'" size="13" />
      {{ chip }}
    </span>
    <span class="qcard__body">
      <strong>{{ quizName(game, en) }}</strong>
      <small class="qcard__meta">
        <span v-if="game.hours" class="qcard__hours" :title="en ? `You played ${game.hours} hours` : `${game.hours} saat oynadın`">
          <v-icon icon="mdi-clock-time-four-outline" size="14" aria-hidden="true" />{{ game.hours.toLocaleString(en ? "en-US" : "tr-TR") }} {{ en ? "h" : "saat" }}
        </span>
        <span class="qcard__count">{{ game.state === "done" ? `${game.correct}/${QUIZ_LENGTH} ${en ? "correct" : "doğru"}` : `${QUIZ_LENGTH} ${en ? "questions" : "soru"}` }}</span>
      </small>
      <span v-if="counting" class="qcard__left">
        <span class="qcard__left-label">
          <v-icon icon="mdi-clock-alert" size="1.25em" />{{ en ? "Leaving soon" : "Yakında kalkacak" }}
        </span>
        <span class="qcard__left-time">
          <span class="qcard__bar" aria-hidden="true">
            <span :style="{ transform: `scaleX(${left! / QUIZ_COUNTDOWN_MS})` }" />
          </span>
          <b>{{ clock }}</b>
        </span>
      </span>
      <span class="qcard__cta"><v-icon :icon="ctaIcon" size="20" aria-hidden="true" />{{ (upcoming ? UPCOMING : game.state === "ready" && game.cleared ? LEVEL_UP : CTA[game.state])[en ? 1 : 0] }}</span>
    </span>
  </component>
</template>

<style scoped>
/* Kart iki temada da koyu: yazılar görselin üstünde */
.qcard {
  position: relative;
  display: flex;
  align-items: flex-end;
  aspect-ratio: 2 / 3;
  overflow: hidden;
  border-radius: 0.9rem;
  background: color-mix(in srgb, #0f1626 var(--dk), #fff);
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  text-decoration: none;
}
.qcard::after {
  content: "";
  position: absolute;
  inset: 0;
  border: 1px solid rgb(var(--ink) / 0.12);
  border-radius: inherit;
  pointer-events: none;
  transition: border-color 0.2s ease;
}
a.qcard:hover::after,
a.qcard:focus-visible::after {
  border-color: #a78bfa;
}
.qcard__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.35s ease;
}
a.qcard:hover .qcard__img {
  transform: scale(1.04);
}
.qcard--soon .qcard__img,
.qcard--done .qcard__img {
  filter: saturate(0.5) brightness(0.8);
}
.qcard__img--none {
  display: grid;
  place-items: center;
  padding-bottom: 35%;
  background: color-mix(in srgb, #1a2338 var(--dk), #fff);
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}
.qcard__points {
  position: absolute;
  top: 0.6rem;
  left: 0.6rem;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.6rem;
  border-radius: 99px;
  background: color-mix(in srgb, rgb(8 11 22 / 0.82) var(--dk), rgb(255 255 255 / 0.82));
  color: color-mix(in oklab, #ddd6fe var(--ck), #635494);
  font-size: 0.78rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.qcard__points--1 {
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}
.qcard__points--2 {
  color: color-mix(in oklab, #fcd34d var(--ck), #755e01);
}
.qcard__points--3 {
  color: color-mix(in oklab, #fda4af var(--ck), #983e4e);
}
.qcard__body {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 4.5rem 0.75rem 0.75rem;
  background: linear-gradient(to top, rgb(6 9 19 / 0.96) 45%, rgb(6 9 19 / 0.75) 70%, transparent);
}
.qcard__body strong {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-height: 1.25;
}
.qcard__body small {
  margin-top: 0.35rem;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.82rem;
}
.qcard__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.5rem;
  min-height: 1.6rem;
}
.qcard__hours {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.16rem 0.55rem 0.16rem 0.4rem;
  border-radius: 99px;
  background: color-mix(in srgb, rgb(52 211 153 / 0.18) var(--gk), rgb(37 99 235 / 0.18));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  font-size: 0.78rem;
  font-weight: 700;
  white-space: nowrap;
}
.qcard__count {
  margin-left: auto;
  white-space: nowrap;
}
.qcard__left {
  --left-color: #fb7185;
  display: grid;
  gap: 0.2rem;
  margin-top: 0.5rem;
  color: var(--left-color);
  font-size: 0.78rem;
  font-weight: 600;
}
.qcard__left-time {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.qcard__left-label {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.qcard__left b {
  font-variant-numeric: tabular-nums;
}
.qcard__bar {
  flex: 1;
  height: 0.3rem;
  overflow: hidden;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.16);
}
.qcard__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--left-color);
  transform-origin: left;
  transition: transform 1s linear;
}
.qcard__cta {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  overflow: hidden;
  min-height: 2.6rem;
  margin-top: 0.7rem;
  border-radius: 0.65rem;
  background: #7c3aed;
  color: #fff;
  font-size: 0.9rem;
  font-weight: 700;
  transition: background-color 0.2s ease;
}
a.qcard:hover .qcard__cta {
  background: #6d28d9;
}
.qcard--done .qcard__cta,
a.qcard--done:hover .qcard__cta,
.qcard--soon .qcard__cta {
  background: rgb(var(--ink) / 0.14);
}
.qcard--soon .qcard__cta {
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}
/* Başla: simge sağa göz kırpar, kartın üstüne gelince butondan ışık geçer */
.qcard--ready .qcard__cta .v-icon,
.qcard--resume .qcard__cta .v-icon {
  animation: qc-nudge 2.6s ease-in-out infinite;
}
.qcard--ready .qcard__cta::after,
.qcard--resume .qcard__cta::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(105deg, transparent 35%, rgb(var(--ink) / 0.35) 50%, transparent 65%);
  transform: translateX(-100%);
}
a.qcard:hover .qcard__cta::after {
  transform: translateX(100%);
  transition: transform 0.7s ease;
}
/* Çok yakında: kum saati ara ara ters döner, kum akarmış gibi bekler */
.qcard--soon .qcard__cta .v-icon {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
  animation: qc-sand 5s cubic-bezier(0.6, 0, 0.3, 1) infinite;
}
@keyframes qc-nudge {
  0%, 60%, 100% { transform: none; }
  72% { transform: translateX(3px) scale(1.15); }
  84% { transform: translateX(-1px); }
}
@keyframes qc-sand {
  0%, 38% { transform: rotate(0); }
  50%, 88% { transform: rotate(180deg); }
  100% { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .qcard__cta .v-icon { animation: none !important; }
  .qcard__cta::after { display: none; }
}
@media (max-width: 600px) {
  .qcard__cta { font-size: 0.82rem; }
  .qcard__body {
    padding: 3.5rem 0.6rem 0.6rem;
  }
  .qcard__body strong {
    font-size: 0.92rem;
  }
}
</style>
