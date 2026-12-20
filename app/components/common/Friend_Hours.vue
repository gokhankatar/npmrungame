<script setup lang="ts">
/** Bu oyunu oynayan arkadaşlar: kartta tıklanınca açılan chip, oyun detayında (list) hep açık liste. Kimse yoksa çizilmez. */
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import { FRIEND_PLATFORMS, type FriendHoursRow } from "~/utils/social/friendStatus";

const props = defineProps<{ rows: FriendHoursRow[]; list?: boolean }>();
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const open = ref(false);
const FACES = 3;

function hours(min: number) {
  const h = min / 60;
  const n = h < 10 ? Math.round(h * 10) / 10 : Math.round(h);
  return `${n.toLocaleString(en.value ? "en-US" : "tr-TR")} ${en.value ? "h" : "saat"}`;
}
const label = computed(() => {
  const [first] = props.rows;
  if (!first) return "";
  if (props.rows.length === 1) return `${first.name} · ${hours(first.minutes)}`;
  return en.value ? `${props.rows.length} friends played` : `${props.rows.length} arkadaşın oynadı`;
});
</script>

<template>
  <section v-if="rows.length" class="fh" :class="{ 'fh--list': list }" @click.stop @keydown.enter.stop>
    <h2 v-if="list">{{ en ? "Friends who played this" : "Bu oyunu oynayan arkadaşların" }}</h2>
    <button v-else type="button" class="fh__chip" :aria-expanded="open" @click="open = !open">
      <span class="fh__faces" aria-hidden="true"><PanelUserAvatar v-for="r in rows.slice(0, FACES)" :key="r.uid" :src="r.photo" :name="r.name" :size="22" /></span>
      <span class="fh__label">{{ label }}</span>
      <v-icon icon="mdi-chevron-down" size="16" class="fh__chev" />
    </button>
    <ul v-if="list || open">
      <li v-for="r in rows" :key="r.uid">
        <NuxtLink :to="`/oyuncu/${r.uid}`">
          <PanelUserAvatar :src="r.photo" :name="r.name" :size="list ? 36 : 28" />
          <strong>{{ r.name }}</strong>
          <span class="fh__time"><v-icon :icon="FRIEND_PLATFORMS[r.platform].icon" size="15" :title="FRIEND_PLATFORMS[r.platform].label" />{{ hours(r.minutes) }}</span>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.fh { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; min-width: 0; gap: 0.5rem; margin-top: 0.55rem; cursor: default; }
.fh ul { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.3rem; width: min(100%, 22rem); margin: 0; padding: 0; list-style: none; }
.fh h2 { margin: 0; font-size: 1.1rem; font-weight: 800; }
.fh__chip { display: inline-flex; align-items: center; gap: 0.5rem; max-width: 100%; min-height: 2rem; padding: 0.2rem 0.6rem 0.2rem 0.3rem; border: 1px solid rgb(96 165 250 / 0.4); border-radius: 99px; background: rgb(96 165 250 / 0.14); color: inherit; font-size: 0.82rem; font-weight: 700; transition: background 0.15s ease; }
.fh__chip:hover { background: rgb(96 165 250 / 0.26); }
.fh__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fh__faces { display: flex; flex: none; }
.fh__faces > * + * { margin-left: -0.5rem; }
.fh__chev { transition: transform 0.2s ease; }
.fh__chip[aria-expanded="true"] .fh__chev { transform: rotate(180deg); }
.fh li a { display: flex; align-items: center; gap: 0.65rem; padding: 0.4rem 0.7rem 0.4rem 0.4rem; border-radius: 0.75rem; background: rgb(148 163 184 / 0.12); color: inherit; text-decoration: none; }
.fh li a:hover { background: rgb(148 163 184 / 0.22); }
.fh li strong { flex: 1; min-width: 0; overflow: hidden; font-size: 0.88rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.fh__time { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.86rem; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
.fh button:focus-visible, .fh a:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
.fh--list { display: grid; justify-items: stretch; gap: 0.75rem; margin: 0 0 1.5rem; }
.fh--list ul { grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr)); gap: 0.6rem; width: 100%; }
.fh--list li a { padding: 0.6rem 0.9rem 0.6rem 0.6rem; }
@media (prefers-reduced-motion: reduce) { .fh__chev, .fh__chip { transition: none; } }
</style>
