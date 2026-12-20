<script setup lang="ts">
/** Oyuncunun bir platformdaki özeti; açılınca oyunları listeler (tüm liste yalnızca kendisine ve arkadaşlarına gelir). */
import PlatformBanner from "~/components/profile/PlatformBanner.vue";
import { hoursLong } from "~/utils/games/completion";
import { FRIEND_PLATFORMS, type FriendPlatform } from "~/utils/social/friendStatus";
import type { PlayerPlatform, PlayerPlatformGame } from "~/utils/platforms/playerPlatform";

const props = defineProps<{ uid: string; platform: FriendPlatform; name: string; note?: string | null; open: boolean }>();
const emit = defineEmits<{ toggle: [] }>();
const { authGet: authFetch } = useQuiz();

const PAGE = 12;
const data = ref<PlayerPlatform | null>(null);
const message = ref("");
const loading = ref(true);
const find = ref("");
const sort = ref<"time" | "ach">("time");
const shown = ref(PAGE);
const broken = ref(new Set<string>());
const meta = computed(() => FRIEND_PLATFORMS[props.platform]);

const FAILED = tt("Veriler şu an alınamadı.");
const ERRORS: Record<string, string> = {
  friends_only: tt("Bu platform yalnızca arkadaşlarına açık."),
  platforms_hidden: tt("Bu oyuncu platform verilerini gizlemiş."),
  rate_limited: tt("Çok hızlı geçtin, birkaç saniye sonra tekrar dene."),
};

async function load() {
  loading.value = true;
  message.value = "";
  try {
    data.value = await authFetch<PlayerPlatform>(`/api/players/platform?uid=${encodeURIComponent(props.uid)}&platform=${props.platform}`);
    if (!data.value.games) message.value = tt("Henüz oynanmış oyun görünmüyor.");
  } catch (e: any) {
    message.value = ERRORS[String(e?.data?.statusMessage || "")] || FAILED;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

const nf = (n: number) => n.toLocaleString(dateLocale());
const achWord = computed(() => (props.platform === "psn" ? tt("kupa") : tt("başarım")));
const stats = computed(() => {
  const d = data.value;
  if (!d) return [];
  return [
    { v: nf(d.games), l: tt("oyun") },
    { v: nf(Math.round(d.minutes / 60)), l: tt("saat") },
    ...(d.got != null ? [{ v: nf(d.got), l: achWord.value }] : []),
    ...(d.full ? [{ v: nf(d.full), l: tt("platin") }] : []),
  ];
});
const achText = (g: PlayerPlatformGame) => (g.total ? `${nf(g.got)}/${nf(g.total)} ${achWord.value}` : g.got ? `${nf(g.got)} ${achWord.value}` : "");
const achPct = (g: PlayerPlatformGame) => (g.total ? Math.min(100, Math.round((g.got / g.total) * 100)) : null);
const hasAch = computed(() => !!data.value?.list?.some((g) => g.got));
const rows = computed(() => {
  const all = data.value?.list || data.value?.top || [];
  const q = find.value.trim().toLocaleLowerCase("tr");
  const hit = all.filter((g) => !q || g.name.toLocaleLowerCase("tr").includes(q));
  return sort.value === "time" ? hit : [...hit].sort((a, b) => b.got - a.got || b.minutes - a.minutes);
});
watch([find, sort], () => (shown.value = PAGE));
const onBroken = (src: string | null) => src && (broken.value = new Set([...broken.value, src]));
</script>

<template>
  <PlatformBanner
    :platform="platform"
    :icon="meta.icon"
    :label="meta.label"
    :note="note"
    :stats="stats"
    :image="data?.top[0]?.image"
    :loading="loading"
    :message="message"
    :retry="message === FAILED"
    :expandable="!!data?.games"
    :open="open"
    @toggle="emit('toggle')"
    @retry="load"
  >
    <div class="ppl" :data-p="platform">
      <div v-if="data?.list && data.list.length > 6" class="ppl__bar">
        <input v-model="find" type="search" :placeholder="tt('Oyun ara')" :aria-label="tt('Oyun ara')" />
        <div v-if="hasAch" role="group" :aria-label="tt('Sıralama')">
          <button type="button" :aria-pressed="sort === 'time'" @click="sort = 'time'">{{ tt("Süre") }}</button>
          <button type="button" :aria-pressed="sort === 'ach'" @click="sort = 'ach'">{{ platform === "psn" ? tt("Kupa") : tt("Başarım") }}</button>
        </div>
      </div>
      <ul>
        <li v-for="(g, i) in rows.slice(0, shown)" :key="`${g.name}-${i}`">
          <img v-if="g.image && !broken.has(g.image)" :src="g.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="onBroken(g.image)" />
          <span v-else class="ppl__ph" aria-hidden="true"><v-icon icon="mdi-gamepad-variant-outline" size="20" /></span>
          <div>
            <b>{{ g.name }}</b>
            <small v-if="achText(g)">{{ achText(g) }}<template v-if="g.full"> {{ tt("· tamamı alındı") }}</template></small>
            <i v-if="achPct(g) != null" aria-hidden="true"><u :style="{ width: `${achPct(g)}%` }" /></i>
          </div>
          <em v-if="g.minutes">{{ hoursLong(g.minutes / 60, isEnglish()) }}</em>
        </li>
      </ul>
      <p v-if="!rows.length" class="ppl__hint">{{ tt("Bu isimde oyun yok.") }}</p>
      <button v-if="rows.length > shown" type="button" class="ppl__next" @click="shown += 24">{{ tt("Daha fazla göster (") }}{{ rows.length - shown }})</button>
      <p v-if="data && !data.list" class="ppl__hint"><v-icon icon="mdi-lock-outline" size="16" /> {{ tt("En çok oynadıkları bunlar. Tüm oyunlarını görmek için") }} {{ name }} {{ tt("ile arkadaş olman gerekiyor.") }}</p>
    </div>
  </PlatformBanner>
</template>

<style scoped>
.ppl { --c: #66c0f4; display: grid; gap: 0.9rem; color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a); }
.ppl[data-p="psn"] { --c: #5aa9ff; }
.ppl[data-p="xbox"] { --c: #6fd15f; }
.ppl[data-p="epic"] { --c: color-mix(in oklab, #dbe1ea var(--tn), #0f172a); }
.ppl[data-p="nintendo"] { --c: #ff7b7b; }
.ppl__bar { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.ppl__bar input { flex: 1 1 12rem; min-width: 0; min-height: 2.5rem; padding: 0 0.85rem; border: 1px solid rgb(148 163 184 / 0.3); border-radius: 0.65rem; background: rgb(148 163 184 / 0.08); color: inherit; font-size: 1rem; }
.ppl__bar input::placeholder { color: color-mix(in oklab, #94a0b2 var(--tk), #0b1220); }
.ppl__bar div { display: flex; padding: 0.2rem; border-radius: 0.65rem; background: rgb(148 163 184 / 0.12); }
.ppl__bar button { min-height: 2.1rem; padding: 0 0.85rem; border-radius: 0.5rem; color: color-mix(in oklab, #c2cbd8 var(--tn), #0f172a); font-size: 0.84rem; font-weight: 700; }
.ppl__bar button[aria-pressed="true"] { background: var(--c); color: #06101a; }
.ppl ul { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 1.5rem; margin: 0; padding: 0; list-style: none; }
.ppl li { display: flex; align-items: center; gap: 0.8rem; min-height: 4rem; padding: 0.5rem 0; border-bottom: 1px solid rgb(148 163 184 / 0.14); }
.ppl li img, .ppl__ph { flex: none; width: 5rem; height: 2.75rem; border-radius: 0.45rem; object-fit: cover; }
.ppl__ph { display: grid; place-items: center; background: rgb(148 163 184 / 0.14); color: color-mix(in oklab, #8b97a8 var(--tk), #0b1220); }
.ppl li > div { flex: 1; min-width: 0; }
.ppl b { display: block; overflow: hidden; font-size: 0.88rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.ppl small { color: color-mix(in oklab, #a7b2c2 var(--tk), #0b1220); font-size: 0.78rem; }
.ppl li div > i { display: block; overflow: hidden; height: 4px; margin-top: 0.25rem; border-radius: 9px; background: rgb(148 163 184 / 0.2); }
.ppl u { display: block; height: 100%; border-radius: inherit; background: var(--c); }
.ppl em { color: var(--c); font-size: 0.88rem; font-style: normal; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ppl__hint { margin: 0; color: color-mix(in oklab, #a7b2c2 var(--tk), #0b1220); font-size: 0.86rem; }
.ppl__next { justify-self: center; min-height: 2.5rem; padding: 0 1.2rem; border: 1px solid color-mix(in srgb, var(--c) 50%, transparent); border-radius: 99px; color: var(--c); font-size: 0.84rem; font-weight: 700; }
.ppl__next:hover { background: color-mix(in srgb, var(--c) 14%, transparent); }
.ppl button:focus-visible, .ppl input:focus-visible { outline: 2px solid var(--c); outline-offset: 2px; }
@media (max-width: 680px) { .ppl ul { grid-template-columns: minmax(0, 1fr); } }
</style>
