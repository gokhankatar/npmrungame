<script setup lang="ts">
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { PASSWORD_RULES, passwordChecks } from "~/utils/auth/passwordPolicy";

const props = defineProps<{ password: string }>();
const { tx } = useAppLocale();
const checks = computed(() => passwordChecks(props.password));
</script>

<template>
  <ul class="pw-rules" :aria-label="tx('auth.password.rules')">
    <li v-for="r in PASSWORD_RULES" :key="r" :class="{ 'is-ok': checks[r] }">
      <span aria-hidden="true">{{ checks[r] ? "✓" : "○" }}</span>
      {{ tx(`auth.password.rule.${r}`) }}
    </li>
  </ul>
</template>

<style scoped>
.pw-rules {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.9rem;
  margin: 0.5rem 0 0;
  padding: 0;
  list-style: none;
  font-size: 0.78rem;
  line-height: 1.5;
  opacity: 0.75;
}

.pw-rules .is-ok {
  color: color-mix(in oklab, #22c55e var(--ck), #047432);
  opacity: 1;
}
</style>
