<script setup lang="ts">
/** Zorluk seçici: Kolay / Orta / Zor ve hatasız bitince alınacak puan. */
import { QUIZ_LEVEL_NAMES, QUIZ_LEVEL_NAMES_EN, QUIZ_LEVELS, quizMax, type QuizLevel } from "~/utils/quiz/quiz";

defineProps<{
  modelValue: QuizLevel;
  /** Verilirse yalnızca bunlar seçilebilir */
  open?: readonly QuizLevel[];
  disabled?: boolean;
}>();
defineEmits<{ "update:modelValue": [QuizLevel] }>();

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
</script>

<template>
  <div class="qlp" role="group" :aria-label="en ? 'Difficulty' : 'Zorluk'">
    <button
      v-for="l in QUIZ_LEVELS"
      :key="l"
      type="button"
      class="qlp__btn"
      :class="`qlp__btn--${l}`"
      :aria-pressed="modelValue === l"
      :disabled="disabled || (!!open && !open.includes(l))"
      @click="$emit('update:modelValue', l)"
    >
      <span class="qlp__dots" aria-hidden="true"><i v-for="n in 3" :key="n" :class="{ on: n <= l }" /></span>
      <span class="qlp__name">{{ (en ? QUIZ_LEVEL_NAMES_EN : QUIZ_LEVEL_NAMES)[l] }}</span>
      <small>{{ open && !open.includes(l) ? (en ? "Soon" : "Yakında") : `${quizMax(l)} ${en ? "points" : "puan"}` }}</small>
    </button>
  </div>
</template>

<style scoped>
.qlp {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.3rem;
  padding: 0.3rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  border-radius: 1rem;
  background: color-mix(in srgb, rgb(8 11 22 / 0.6) var(--dk), rgb(255 255 255 / 0.6));
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}
.qlp__btn {
  --lv: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  display: grid;
  grid-template-columns: auto auto;
  justify-content: center;
  align-items: center;
  column-gap: 0.5rem;
  min-height: 3.2rem;
  padding: 0.35rem 0.6rem;
  border-radius: 0.75rem;
  line-height: 1.2;
  transition: background-color 0.2s ease;
}
.qlp__btn--2 {
  --lv: #fbbf24;
}
.qlp__btn--3 {
  --lv: #fb7185;
}
.qlp__btn:hover:not(:disabled) {
  background: rgb(var(--ink) / 0.06);
}
.qlp__btn[aria-pressed="true"] {
  background: color-mix(in srgb, var(--lv) 20%, transparent);
  box-shadow: inset 0 0 0 1px var(--lv);
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.qlp__btn:disabled {
  opacity: 0.45;
}
.qlp__btn:focus-visible {
  outline: 2px solid #c4b5fd;
  outline-offset: 2px;
}
.qlp__name {
  font-size: 0.95rem;
  font-weight: 700;
}
.qlp small {
  grid-column: 1 / -1;
  text-align: center;
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
}
.qlp__dots {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
}
.qlp__dots i {
  width: 4px;
  height: 6px;
  border-radius: 2px;
  background: rgb(var(--ink) / 0.25);
}
.qlp__dots i:nth-child(2) {
  height: 9px;
}
.qlp__dots i:nth-child(3) {
  height: 12px;
}
.qlp__dots .on {
  background: var(--lv);
}
</style>
