<script setup lang="ts">
/** Oyuncu profili: bakan üyeyle ortak oyunlar, tür ve arkadaşlar. Ortak bir şey yoksa hiç görünmez. */
import type { CommonGround } from "~/utils/social/playerDiscover";

const props = defineProps<{ uid: string }>();
const { authGet } = useQuiz();
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");

/** IGDB tür kimlikleri */
const GENRES: Record<number, [string, string]> = {
  2: ["Macera (tıkla ve ilerle)", "Point-and-click"], 4: ["Dövüş", "Fighting"], 5: ["Nişancı", "Shooter"], 7: ["Müzik", "Music"], 8: ["Platform", "Platformer"], 9: ["Bulmaca", "Puzzle"], 10: ["Yarış", "Racing"],
  11: ["Gerçek zamanlı strateji", "Real-time strategy"], 12: ["RYO (RPG)", "RPG"], 13: ["Simülasyon", "Simulator"], 14: ["Spor", "Sports"], 15: ["Strateji", "Strategy"], 16: ["Sıra tabanlı strateji", "Turn-based strategy"],
  24: ["Taktik", "Tactical"], 25: ["Hack and slash", "Hack and slash"], 26: ["Bilgi yarışması", "Quiz"], 31: ["Macera", "Adventure"], 32: ["Bağımsız", "Indie"], 33: ["Arcade", "Arcade"], 34: ["Görsel roman", "Visual novel"], 35: ["Kart ve masa oyunu", "Card & board game"], 36: ["MOBA", "MOBA"],
};

const data = ref<CommonGround | null>(null);
const all = ref(false);
const broken = reactive<Record<number, boolean>>({});
const PREVIEW = 6;
let run = 0;
watch(
  () => props.uid,
  async (uid) => {
    const id = ++run;
    data.value = null;
    all.value = false;
    const r = await authGet<CommonGround>(`/api/players/common?uid=${encodeURIComponent(uid)}`).catch(() => null);
    if (id === run) data.value = r;
  },
  { immediate: true }
);
const genre = computed(() => (data.value?.genre ? GENRES[data.value.genre]?.[en.value ? 1 : 0] : ""));
const games = computed(() => data.value?.games.slice(0, all.value ? undefined : PREVIEW) || []);
</script>

<template>
  <section v-if="data && (data.count || data.friends)" class="pcg" aria-labelledby="pcg-title">
    <div class="pcg__head">
      <h2 id="pcg-title">{{ tt("Ortak noktalarınız") }}</h2>
      <button v-if="data.games.length > PREVIEW" type="button" :aria-expanded="all" @click="all = !all">{{ all ? tt("Daha az göster") : tt("Tümünü gör") }}</button>
    </div>
    <dl>
      <div v-if="data.count"><dd>{{ data.count }}</dd><dt>{{ tt("Ortak oyun") }}</dt></div>
      <div v-if="genre"><dd class="pcg__genre">{{ genre }}</dd><dt>{{ tt("En çok ortak tür") }}</dt></div>
      <div v-if="data.friends"><dd>{{ data.friends }}</dd><dt>{{ tt("Ortak arkadaş") }}</dt></div>
    </dl>
    <ul v-if="games.length">
      <li v-for="g in games" :key="g.id">
        <span><img v-if="g.image && !broken[g.id]" :src="g.image" alt="" loading="lazy" decoding="async" @error="broken[g.id] = true" /></span>
        <small>{{ g.name }}</small>
      </li>
    </ul>
    <p v-if="all && data.count > data.games.length">{{ tt("ve {0} oyun daha", [data.count - data.games.length]) }}</p>
  </section>
</template>

<style scoped>
.pcg { --mint: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)); margin-top: 1.25rem; padding: 1.1rem 1.25rem 1.25rem; border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.3) var(--gk), rgb(37 99 235 / 0.25)); border-radius: 1.1rem; background: linear-gradient(120deg, color-mix(in srgb, rgb(52 211 153 / 0.13) var(--gk), rgb(37 99 235 / 0.1)), transparent), color-mix(in srgb, #080c14 var(--dk), #fff); }
.pcg :where(h2, dl, dd, ul, p) { margin: 0; padding: 0; list-style: none; }
.pcg__head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 2rem; }
.pcg h2 { font-size: 1.05rem; font-weight: 850; }
.pcg button { min-height: 2.75rem; margin: -0.4rem 0; border: 0; background: none; color: var(--mint); font: inherit; font-size: 0.86rem; font-weight: 750; cursor: pointer; }
.pcg button:hover { text-decoration: underline; }
.pcg dl { display: flex; flex-wrap: wrap; gap: 0.5rem 2.25rem; margin-top: 0.6rem; }
.pcg dd { color: var(--mint); font-size: 1.6rem; font-weight: 850; line-height: 1.2; font-variant-numeric: tabular-nums; }
.pcg dt { color: var(--muted); font-size: 0.82rem; font-weight: 600; }
.pcg ul { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 0.75rem 0.6rem; margin-top: 1rem; }
.pcg li span { display: block; aspect-ratio: 46 / 21; overflow: hidden; border-radius: 0.5rem; background: rgb(148 163 184 / 0.16); }
.pcg img { width: 100%; height: 100%; object-fit: cover; }
.pcg small { display: block; margin-top: 0.3rem; overflow: hidden; font-size: 0.78rem; font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
.pcg p { margin-top: 0.8rem; color: var(--muted); font-size: 0.84rem; }
@media (max-width: 760px) { .pcg ul { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 420px) { .pcg { padding-inline: 1rem; } .pcg dl { justify-content: space-between; gap: 0.5rem 0.75rem; } .pcg dd { font-size: 1.25rem; } .pcg dt { font-size: 0.76rem; } }
</style>
