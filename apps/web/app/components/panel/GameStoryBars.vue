<script setup lang="ts">
/**
 * Oyun sayfası bannerının solunda: oynadığın süre, ortalama bitirme sürelerine (ana hikâye, ana + yan, %100) göre.
 * Süre IGDB'den; en az COMMUNITY_MIN kişi bitirdiyse ana hikâye / %100 için kendi oyuncularımızın ortancası öne geçer.
 * Oynama süresi o platformdaki kaydından gelir. Süre bilinmiyorsa hiç görünmez.
 */
import { useAppLocale } from "~/composables/ui/useAppLocale";

const props = defineProps<{ name: string | null | undefined; platform: "xbox" | "psn" | "epic" | "steam" | "nintendo"; minutes?: number | null; tint?: string }>();
const { tx } = useAppLocale();
const { authGet } = useQuiz();

type Time = { h: number; n: number };
type Story = {
  ttb: { main: number | null; extra: number | null; full: number | null } | null;
  minutes: number | null;
  community?: { main: Time | null; full: Time | null } | null;
};
/** Sunucudaki COMMUNITY_MIN ile aynı */
const COMMUNITY_MIN = 5;
const data = ref<Story | null>(null);
const shown = ref(false);

watch(
  () => [props.name, props.platform] as const,
  async ([name, platform]) => {
    data.value = null;
    shown.value = false;
    const n = String(name || "").trim();
    if (!n) return;
    const r = await authGet<Story>(`/api/games/story?platform=${platform}&name=${encodeURIComponent(n)}`).catch(() => null);
    if (props.name !== name) return;
    data.value = r;
    requestAnimationFrame(() => (shown.value = true));
  },
  { immediate: true }
);

const mins = computed(() => props.minutes ?? data.value?.minutes ?? null);
const hoursText = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} ${tx("panel.story.min")}` : `${h < 10 ? Math.round(h * 10) / 10 : Math.round(h)} ${tx("panel.story.h")}`);
const community = computed(() => data.value?.community || null);
/** Yeterli kişi varsa çubukta bizim süremiz */
const ours = (t: Time | null | undefined) => (t && t.n >= COMMUNITY_MIN ? t : null);
const rows = computed(() => {
  const t = data.value?.ttb;
  const c = community.value;
  if (!t && !ours(c?.main) && !ours(c?.full)) return [];
  const played = mins.value ? mins.value / 60 : null;
  return (
    [
      { key: "main", h: ours(c?.main)?.h ?? t?.main ?? null, n: ours(c?.main)?.n ?? 0 },
      { key: "extra", h: t?.extra ?? null, n: 0 },
      { key: "full", h: ours(c?.full)?.h ?? t?.full ?? null, n: ours(c?.full)?.n ?? 0 },
    ] as const
  )
    .filter((r) => r.h && r.h > 0)
    .map((r) => ({ ...r, pct: played == null ? null : Math.min(100, Math.round((played / r.h!) * 100)) }));
});
/** Az kişide çubuğa geçmez, altta bilgi olarak durur */
const note = computed(() => {
  const c = community.value;
  if (!c) return "";
  const part = (t: Time | null, key: string) =>
    t && !ours(t) ? tx(key).replace("{t}", hoursText(t.h)).replace("{n}", String(t.n)) : "";
  return [part(c.main, "panel.story.ourMain"), part(c.full, "panel.story.ourFull")].filter(Boolean).join(" · ");
});
</script>

<template>
  <div v-if="rows.length" class="gsb" :style="tint ? { '--gsb': tint } : undefined">
    <p class="gsb__played">
      <v-icon icon="mdi-clock-outline" size="15" />
      <template v-if="mins">{{ tx("panel.story.played").replace("{t}", hoursText(mins / 60)) }}</template>
      <template v-else>{{ tx("panel.story.noTime") }}</template>
    </p>
    <div v-for="r in rows" :key="r.key" class="gsb__row" :class="{ 'gsb__row--done': r.pct === 100 }">
      <div class="gsb__head">
        <span>
          {{ tx(`panel.story.${r.key}`) }} <em>~{{ hoursText(r.h!) }}</em>
          <small v-if="r.n" class="gsb__ours" :title="tx('panel.story.oursTip')">
            <v-icon icon="mdi-account-group" size="12" /> {{ r.n }}
          </small>
        </span>
        <strong v-if="r.pct != null">
          <v-icon v-if="r.pct === 100" icon="mdi-check-circle" size="14" />
          %{{ r.pct }}
        </strong>
      </div>
      <div class="gsb__bar">
        <span :style="{ width: shown && r.pct != null ? `${r.pct}%` : '0%' }" />
      </div>
    </div>
    <p v-if="note" class="gsb__note">
      <v-icon icon="mdi-account-group-outline" size="13" />
      {{ note }}
    </p>
  </div>
</template>

<style scoped>
.gsb__ours {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-left: 0.3rem;
  padding: 0 0.35rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--gsb, #69f0ae);
  background: color-mix(in srgb, var(--gsb, #69f0ae) 16%, transparent);
  vertical-align: middle;
}
.gsb__note {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0;
  font-size: 0.74rem;
  color: rgb(241 245 249 / 0.7);
}
.gsb {
  display: grid;
  gap: 0.5rem;
  width: min(26rem, 100%);
  margin-top: 0.85rem;
  color: #f1f5f9;
}
.gsb__played {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  font-size: 0.8rem;
  font-weight: 750;
  color: rgb(226 232 240 / 0.9);
}
.gsb__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.25rem;
  font-size: 0.76rem;
  font-weight: 700;
}
.gsb__head em {
  margin-left: 0.2rem;
  font-style: normal;
  font-weight: 600;
  opacity: 0.65;
}
.gsb__head strong {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-weight: 850;
  font-variant-numeric: tabular-nums;
}
.gsb__bar {
  position: relative;
  height: 0.42rem;
  border-radius: 999px;
  overflow: hidden;
  background: rgb(255 255 255 / 0.12);
}
.gsb__bar span {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: inherit;
  background: var(--gsb, #34d399);
  box-shadow: 0 0 10px color-mix(in srgb, var(--gsb, #34d399) 55%, transparent);
  transition: width 1s cubic-bezier(0.22, 1, 0.36, 1);
}
.gsb__row--done .gsb__bar span {
  background: linear-gradient(90deg, #f59e0b, #fcd34d);
  box-shadow: 0 0 10px rgb(245 158 11 / 0.5);
}
.gsb__row--done .gsb__head strong {
  color: #fcd34d;
}
@media (prefers-reduced-motion: reduce) {
  .gsb__bar span {
    transition: none;
  }
}
</style>
