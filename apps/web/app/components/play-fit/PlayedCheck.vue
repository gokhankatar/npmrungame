<script setup lang="ts">
/** Öneriden önceki soru: listelerinde görünmeyen ama daha önce oynadığı oyun var mı? İşaretledikleri hiçbir listeye yazılmaz, yalnızca önerilmez. */
import type { FitPickItem } from "~/utils/play-fit/playFit";

type Item = Pick<FitPickItem, "id" | "name" | "cover">;
const props = defineProps<{ games: FitPickItem[]; loading: boolean; saving: boolean }>();
const emit = defineEmits<{ go: [played: number[]]; close: [] }>();

const { locale } = useAppLocale();
const L = (tr: string, e: string) => (locale.value === "en" ? e : tr);
const { query, hits, searching, searchFailed, searched } = useGameSearch(6);

const picked = ref(new Set<number>());
/** Aramadan eklenenler listenin başında durur */
const extra = ref<Item[]>([]);
const shown = computed(() => [...extra.value, ...props.games.filter((g) => !extra.value.some((x) => x.id === g.id))]);
function toggle(g: Item) {
  if (!picked.value.delete(g.id)) picked.value.add(g.id);
}
function addHit(h: Item) {
  if (!shown.value.some((x) => x.id === h.id)) extra.value.unshift({ id: h.id, name: h.name, cover: h.cover });
  picked.value.add(h.id);
  query.value = "";
}
const n = computed(() => picked.value.size);
/** İnen kapaklar yumuşakça açılır; inene kadar kart nabız gibi atar */
const loaded = reactive(new Set<number>());
</script>

<template>
  <section class="pc" aria-labelledby="pc-title">
    <header>
      <h2 id="pc-title">{{ L("Bunlardan daha önce bitirdiğin ya da oynadığın var mı?", "Have you finished or played any of these before?") }}</h2>
      <p>{{ L("İşaretlediklerini sana önermeyiz. Listelerin değişmez.", "We won't suggest the ones you mark. Your lists stay the same.") }}</p>
    </header>

    <p v-if="loading" class="pc__wait" role="status">
      <v-progress-circular indeterminate size="18" width="2" />
      {{ L("Kütüphanen okunuyor, ilk seferde bir dakikayı bulabilir.", "Reading your library; the first time can take up to a minute.") }}
    </p>
    <div v-if="loading" class="pc__grid" aria-hidden="true">
      <span v-for="i in 5" :key="i" class="pc__ghost" />
    </div>
    <div v-else-if="shown.length" class="pc__grid">
      <button v-for="g in shown" :key="g.id" type="button" class="pc__game" :aria-pressed="picked.has(g.id)" :disabled="saving" @click="toggle(g)">
        <img v-if="g.cover" :src="g.cover" alt="" loading="lazy" :class="{ on: loaded.has(g.id) }" @load="loaded.add(g.id)" />
        <v-icon v-else icon="mdi-gamepad-variant-outline" size="32" />
        <span class="pc__tick" aria-hidden="true"><v-icon icon="mdi-check-bold" size="18" /></span>
        <strong>{{ g.name }}</strong>
      </button>
    </div>

    <div v-if="!loading" class="pc__find">
      <label class="pc__field">
        <v-icon icon="mdi-magnify" size="20" />
        <input v-model="query" type="search" autocomplete="off" :disabled="saving" :placeholder="L('Başka bir oyun ara', 'Search for another game')" :aria-label="L('Bitirdiğin ya da oynadığın başka bir oyunu ara', 'Search for another game you finished or played')" />
        <v-progress-circular v-if="searching" indeterminate size="18" width="2" />
      </label>
      <ul v-if="hits.length">
        <li v-for="h in hits" :key="h.id">
          <button type="button" @click="addHit(h)">
            <img :src="h.cover" alt="" loading="lazy" />
            <span><strong>{{ h.name }}</strong><small>{{ h.year }}</small></span>
            <v-icon icon="mdi-plus" size="20" />
          </button>
        </li>
      </ul>
      <p v-else-if="searchFailed">{{ L("Oyun araması şu an çalışmıyor.", "Game search isn't working right now.") }}</p>
      <p v-else-if="searched && !searching">{{ L("Bu isimde oyun bulamadık. Orijinal adıyla dene.", "No game found. Try its original name.") }}</p>
    </div>

    <footer>
      <button v-if="!loading" type="button" class="pc__btn pc__btn--main" :disabled="saving" @click="emit('go', [...picked])">
        <v-progress-circular v-if="saving" indeterminate size="18" width="2" />
        <v-icon v-else icon="mdi-auto-fix" size="20" />
        {{ n ? L(`${n} oyunu geç ve öner`, `Skip ${n} and suggest`) : L("Hiçbirini oynamadım, öner", "None of them, suggest") }}
      </button>
      <button type="button" class="pc__btn" :disabled="saving" @click="emit('close')">{{ L("Vazgeç", "Cancel") }}</button>
    </footer>
  </section>
</template>

<style scoped>
.pc { display: grid; gap: 1.1rem; padding: 1.4rem; border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.4) var(--gk), rgb(37 99 235 / 0.4)); border-radius: 1.4rem; background: var(--panel-card); }
.pc h2, .pc p, .pc ul { margin: 0; padding: 0; list-style: none; }
.pc h2 { font-size: 1.35rem; font-weight: 800; line-height: 1.25; }
.pc header p, .pc__find p { max-width: 62ch; margin-top: 0.4rem; color: var(--panel-muted, #94a3b8); line-height: 1.5; }
.pc__wait { display: flex; align-items: center; gap: 0.7rem; font-weight: 600; }
.pc__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr)); gap: 0.8rem; }
.pc__ghost { aspect-ratio: 3 / 4; border-radius: 0.85rem; background: rgb(148 163 184 / 0.16); animation: pc-pulse 1.4s ease-in-out infinite; }
@keyframes pc-pulse { 50% { opacity: 0.45; } }
.pc__game { position: relative; display: flex; align-items: center; justify-content: center; aspect-ratio: 3 / 4; overflow: hidden; border-radius: 0.85rem; background: color-mix(in srgb, #0f172a var(--dk), #fff); color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.pc__game img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 0.3s ease; }
.pc__game img.on { opacity: 1; }
.pc__game:has(img:not(.on)) { animation: pc-pulse 1.4s ease-in-out infinite; }
.pc__game strong { position: absolute; inset: auto 0 0; padding: 2rem 0.6rem 0.55rem; background: linear-gradient(transparent, rgb(2 6 23 / 0.92) 55%); font-size: 0.82rem; font-weight: 700; line-height: 1.25; text-align: left; }
.pc__game::after { content: ""; position: absolute; inset: 0; border: 2px solid transparent; border-radius: inherit; transition: border-color 0.15s ease; }
.pc__game:hover::after { border-color: color-mix(in srgb, rgb(52 211 153 / 0.6) var(--gk), rgb(37 99 235 / 0.6)); }
.pc__game[aria-pressed="true"]::after { border-color: color-mix(in srgb, #34d399 var(--gk), var(--gb)); border-width: 3px; }
.pc__game[aria-pressed="true"] img { opacity: 0.55; }
.pc__tick { position: absolute; top: 0.5rem; right: 0.5rem; display: grid; place-items: center; width: 1.8rem; height: 1.8rem; border: 2px solid rgb(var(--ink) / 0.75); border-radius: 50%; background: color-mix(in srgb, rgb(2 6 23 / 0.6) var(--dk), rgb(255 255 255 / 0.6)); }
.pc__tick .v-icon { opacity: 0; }
.pc__game[aria-pressed="true"] .pc__tick { border-color: color-mix(in srgb, #34d399 var(--gk), var(--gb)); background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); }
.pc__game[aria-pressed="true"] .pc__tick .v-icon { opacity: 1; }
.pc__field { display: flex; align-items: center; gap: 0.7rem; max-width: 30rem; min-height: 2.9rem; padding: 0 1rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.3)); border-radius: 0.9rem; }
.pc__field:focus-within { border-color: color-mix(in srgb, #34d399 var(--gk), var(--gb)); }
.pc__field input { flex: 1; min-width: 0; min-height: 2.75rem; border: 0; outline: none; background: transparent; color: inherit; font-weight: 600; }
.pc__field input::placeholder { color: var(--panel-muted, #94a3b8); opacity: 1; }
.pc__find ul { display: grid; gap: 0.35rem; max-width: 30rem; margin-top: 0.5rem; }
.pc__find li button { display: flex; align-items: center; gap: 0.8rem; width: 100%; padding: 0.4rem 0.8rem 0.4rem 0.4rem; border-radius: 0.7rem; background: rgb(148 163 184 / 0.1); color: inherit; text-align: left; }
.pc__find li button:hover { background: color-mix(in srgb, rgb(52 211 153 / 0.18) var(--gk), rgb(37 99 235 / 0.18)); }
.pc__find li img { flex: none; width: 2.2rem; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 0.35rem; }
.pc__find li span { display: grid; flex: 1; min-width: 0; line-height: 1.3; }
.pc__find li small { color: var(--panel-muted, #94a3b8); }
.pc footer { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.pc__btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; min-height: 2.9rem; padding: 0 1.4rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.35)); border-radius: 99px; color: inherit; font-weight: 700; }
.pc__btn:hover { background: rgb(148 163 184 / 0.14); }
.pc__btn--main { border-color: transparent; background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); }
.pc__btn--main:hover { background: color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)); }
.pc__btn:disabled { opacity: 0.55; }
.pc button:focus-visible { outline: 2px solid color-mix(in srgb, #34d399 var(--gk), var(--gb)); outline-offset: 2px; }
@media (max-width: 600px) {
  .pc { padding: 1rem; }
  .pc__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
  .pc__game strong { font-size: 0.74rem; padding: 1.6rem 0.45rem 0.45rem; }
  .pc__btn { width: 100%; }
}
@media (prefers-reduced-motion: reduce) { .pc__ghost { animation: none; } }
</style>
