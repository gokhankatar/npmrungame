<script setup lang="ts">
/**
 * Plan oluşturma pop-up'ı: şu an oynadıkların + Radar önerileri, istenirse ada göre arama.
 * Seçim bitince `build` planı kaydeder ve süreleri getirir; hazırlanma ekranından sonra takvim özeti çıkar.
 */
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useGameSearch, type GameHit } from "~/composables/games/useGameSearch";

type Game = { key: string; list: string; name: string; cover: string | null; igdbId: number; note: string };
type ResultRow = { key: string; name: string; cover: string | null; end: string; color: string };

const props = defineProps<{
  games: Game[];
  /** Planda olanlar ve bitirilenler: liste anahtarı ya da IGDB numarası */
  planned: Set<string>;
  done: Set<string>;
  /** Daha kaç oyun eklenebilir */
  room: number;
  result: ResultRow[];
  resultText: string;
  build: (keys: string[]) => Promise<boolean>;
}>();
const open = defineModel<boolean>({ required: true });

const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);
const { query, hits, searching, searchFailed, searched } = useGameSearch(6);

type Picked = { key: string; name: string; cover: string | null };
const picked = ref<Picked[]>([]);
const stage = ref<"pick" | "loading" | "done">("pick");
const failed = ref(false);
const step = ref(0);
const broken = reactive(new Set<string>());

watch(open, (v) => {
  if (!v) return;
  picked.value = [];
  query.value = "";
  failed.value = false;
  stage.value = "pick";
});

const current = computed(() => props.games.filter((g) => g.list === "current" && !props.planned.has(g.key)));
const radar = computed(() => props.games.filter((g) => g.list === "radar" && !props.planned.has(g.key)));
const isPicked = (key: string) => picked.value.some((p) => p.key === key);
const full = computed(() => picked.value.length >= props.room);

function toggle(g: Picked) {
  const i = picked.value.findIndex((p) => p.key === g.key);
  if (i >= 0) picked.value.splice(i, 1);
  else if (!full.value) picked.value.push({ key: g.key, name: g.name, cover: g.cover });
}

/** Aranan oyun zaten listelerindeyse listedeki kaydı kullanılır (oynadığı süre gelsin) */
const found = computed(() =>
  hits.value.map((h: GameHit) => {
    const own = props.games.find((g) => g.key === String(h.id) || g.igdbId === h.id);
    const key = own?.key ?? String(h.id);
    const state = props.planned.has(key) ? "planned" : props.done.has(key) || props.done.has(String(h.id)) ? "done" : "";
    return { key, name: h.name, cover: h.cover || null, note: h.year, state };
  })
);

const STEPS = computed(() => [
  L("Tempona bakıyoruz", "Checking your pace"),
  L("Oyun sürelerini topluyoruz", "Gathering game lengths"),
  L("Takvime diziyoruz", "Laying out the calendar"),
]);

let stepTimer: ReturnType<typeof setInterval> | undefined;
onBeforeUnmount(() => clearInterval(stepTimer));
async function create() {
  if (!picked.value.length || stage.value === "loading") return;
  failed.value = false;
  step.value = 0;
  stage.value = "loading";
  stepTimer = setInterval(() => (step.value = Math.min(STEPS.value.length - 1, step.value + 1)), 800);
  // Adımlar okunabilsin diye en az 2,4 sn
  const [ok] = await Promise.all([props.build(picked.value.map((p) => p.key)), new Promise((r) => setTimeout(r, 2400))]);
  clearInterval(stepTimer);
  failed.value = !ok;
  stage.value = ok ? "done" : "pick";
}
</script>

<template>
  <v-dialog v-model="open" max-width="720" :persistent="stage === 'loading'" scrollable>
    <div class="pb" role="dialog" :aria-label="L('Plan oluştur', 'Create plan')">
      <template v-if="stage === 'pick'">
        <header>
          <div>
            <h2>{{ L("Planına hangi oyunlar girsin?", "Which games go in your plan?") }}</h2>
            <p>{{ L("Seçtiğin sırayla dizilir, sonra değiştirebilirsin.", "They line up in the order you pick. You can change it later.") }}</p>
          </div>
          <button type="button" class="pb__x" :aria-label="L('Kapat', 'Close')" @click="open = false"><v-icon icon="mdi-close" size="22" /></button>
        </header>

        <div class="pb__body">
          <label class="pb__search">
            <v-icon icon="mdi-magnify" size="20" />
            <input v-model="query" type="search" autocomplete="off" :placeholder="L('Başka bir oyun ara: adını yaz', 'Search any other game by name')" />
            <v-icon v-if="searching" icon="mdi-loading" size="18" class="pb__spin" />
          </label>

          <section v-if="query.trim().length >= 2">
            <h3>{{ L("Arama sonuçları", "Search results") }}</h3>
            <p v-if="searchFailed" class="pb__info">{{ L("Arama şu an çalışmıyor, biraz sonra tekrar dene.", "Search isn't working right now, try again shortly.") }}</p>
            <p v-else-if="!searching && searched && !found.length" class="pb__info">{{ L("Bu adla oyun bulunamadı.", "No game found with that name.") }}</p>
            <ul class="pb__list">
              <li v-for="g in found" :key="g.key">
                <button type="button" class="pb__game" :aria-pressed="isPicked(g.key)" :disabled="!!g.state || (full && !isPicked(g.key))" @click="toggle(g)">
                  <img v-if="g.cover && !broken.has(g.key)" :src="g.cover" alt="" @error="broken.add(g.key)" />
                  <span v-else class="pb__noimg"><v-icon icon="mdi-gamepad-variant-outline" size="20" /></span>
                  <span class="pb__txt"><b>{{ g.name }}</b><small>{{ g.note }}</small></span>
                  <span class="pb__pick"><template v-if="g.state">{{ g.state === "planned" ? L("Planda", "In plan") : L("Bitirdin", "Finished") }}</template><template v-else><v-icon :icon="isPicked(g.key) ? 'mdi-check' : 'mdi-plus'" size="16" />{{ isPicked(g.key) ? L("Eklendi", "Added") : L("Plana ekle", "Add") }}</template></span>
                </button>
              </li>
            </ul>
          </section>

          <template v-else>
            <section v-for="s in [{ id: 'current', title: L('Şu an oynadıkların', 'Playing now'), items: current }, { id: 'radar', title: L('Radarındakiler', 'On your radar'), items: radar }]" v-show="s.items.length" :key="s.id">
              <h3>{{ s.title }}</h3>
              <ul class="pb__list">
                <li v-for="g in s.items" :key="g.key">
                  <button type="button" class="pb__game" :aria-pressed="isPicked(g.key)" :disabled="full && !isPicked(g.key)" @click="toggle(g)">
                    <img v-if="g.cover && !broken.has(g.key)" :src="g.cover" alt="" loading="lazy" @error="broken.add(g.key)" />
                    <span v-else class="pb__noimg"><v-icon icon="mdi-gamepad-variant-outline" size="20" /></span>
                    <span class="pb__txt"><b>{{ g.name }}</b><small>{{ g.note }}</small></span>
                    <span class="pb__pick"><v-icon :icon="isPicked(g.key) ? 'mdi-check' : 'mdi-plus'" size="16" />{{ isPicked(g.key) ? L("Eklendi", "Added") : L("Plana ekle", "Add") }}</span>
                  </button>
                </li>
              </ul>
            </section>
            <p v-if="!current.length && !radar.length" class="pb__info">{{ L("Listelerinde eklenecek oyun yok. Yukarıdan adını yazarak arayabilirsin.", "Nothing left to add from your lists. Search by name above.") }}</p>
          </template>
        </div>

        <footer>
          <p v-if="failed" class="pb__err" role="alert">{{ L("Plan oluşturulamadı, seçimlerin duruyor. Tekrar dene.", "Couldn't create the plan. Your picks are still here, try again.") }}</p>
          <div v-if="picked.length" class="pb__chips">
            <button v-for="p in picked" :key="p.key" type="button" :aria-label="L(`${p.name}: çıkar`, `Remove ${p.name}`)" @click="toggle(p)">{{ p.name }}<v-icon icon="mdi-close" size="14" /></button>
          </div>
          <button type="button" class="pb__go" :disabled="!picked.length" @click="create">
            {{ picked.length ? L(`${picked.length} oyunla planı oluştur`, `Create plan with ${picked.length} ${picked.length === 1 ? "game" : "games"}`) : L("Önce oyun seç", "Pick a game first") }}
          </button>
        </footer>
      </template>

      <div v-else-if="stage === 'loading'" class="pb__load" role="status">
        <div class="pb__cal" aria-hidden="true">
          <i v-for="n in 28" :key="n" :style="{ '--d': `${n * 0.07}s` }" />
        </div>
        <div class="pb__covers" aria-hidden="true">
          <span v-for="(p, i) in picked.slice(0, 5)" :key="p.key" :style="{ '--d': `${i * 0.18}s` }"><img v-if="p.cover" :src="p.cover" alt="" /><v-icon v-else icon="mdi-gamepad-variant-outline" size="18" /></span>
        </div>
        <h2>{{ L("Planın hazırlanıyor", "Building your plan") }}</h2>
        <ol>
          <li v-for="(s, i) in STEPS" :key="i" :data-s="i < step ? 'ok' : i === step ? 'on' : ''"><v-icon :icon="i < step ? 'mdi-check' : 'mdi-loading'" size="16" :class="{ pb__spin: i === step }" />{{ s }}</li>
        </ol>
      </div>

      <div v-else class="pb__done">
        <span class="pb__flag"><v-icon icon="mdi-flag-checkered" size="30" /></span>
        <h2>{{ L("Planın hazır", "Your plan is ready") }}</h2>
        <p v-if="resultText">{{ resultText }}</p>
        <ul>
          <li v-for="(r, i) in result" :key="r.key" :style="{ '--c': r.color, '--d': `${Math.min(i, 8) * 0.09}s` }">
            <img v-if="r.cover && !broken.has(r.key)" :src="r.cover" alt="" @error="broken.add(r.key)" />
            <span v-else class="pb__noimg"><v-icon icon="mdi-gamepad-variant-outline" size="18" /></span>
            <b>{{ r.name }}</b><span>{{ r.end }}</span>
          </li>
        </ul>
        <button type="button" class="pb__go" @click="open = false">{{ L("Planımı gör", "See my plan") }}</button>
      </div>
    </div>
  </v-dialog>
</template>

<style scoped>
.pb { --ac: color-mix(in srgb, #69f0ae var(--gk), #059669); --mut: color-mix(in oklab, #a7b2c2 var(--tk), #0b1220); display: flex; flex-direction: column; overflow: hidden; max-height: 88vh; border: 1px solid rgb(148 163 184 / 0.25); border-radius: 1.2rem; background: color-mix(in srgb, #0a0f18 var(--dk), #fff); color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a); font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif; }
.pb header { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; padding: 1.1rem 1.25rem 0.9rem; }
.pb h2 { margin: 0; font-size: 1.2rem; font-weight: 850; }
.pb header p { margin: 0.2rem 0 0; font-size: 0.85rem; color: var(--mut); }
.pb__x { display: grid; flex: none; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 0.65rem; }
.pb__x:hover { background: rgb(148 163 184 / 0.16); }
.pb__body { display: grid; align-content: start; gap: 1.1rem; flex: 1; min-height: 0; overflow-y: auto; padding: 0.2rem 1.25rem 1.2rem; }
.pb__search { display: flex; align-items: center; gap: 0.6rem; padding: 0 0.9rem; border-radius: 0.9rem; background: rgb(148 163 184 / 0.1); border: 1px solid rgb(148 163 184 / 0.25); }
.pb__search:focus-within { border-color: var(--ac); }
.pb__search input { flex: 1; min-width: 0; padding: 0.8rem 0; font: inherit; font-size: 1rem; color: inherit; background: none; border: 0; outline: none; }
.pb__spin { animation: pb-spin 0.9s linear infinite; }
@keyframes pb-spin { to { transform: rotate(360deg); } }
.pb h3 { margin: 0 0 0.5rem; font-size: 0.86rem; font-weight: 750; color: var(--mut); }
.pb__info { margin: 0; font-size: 0.86rem; color: var(--mut); }
.pb__list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.45rem; margin: 0; padding: 0; list-style: none; }
.pb__game { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.8rem; width: 100%; padding: 0.5rem 0.7rem; border-radius: 0.85rem; text-align: left; background: rgb(148 163 184 / 0.07); border: 1px solid transparent; cursor: pointer; transition: background 0.15s, border-color 0.15s; }
.pb__game:hover:not(:disabled) { background: rgb(148 163 184 / 0.15); }
.pb__game[aria-pressed="true"] { border-color: var(--ac); background: rgb(105 240 174 / 0.1); }
.pb__game:disabled { opacity: 0.55; cursor: default; }
.pb__game img, .pb__noimg { width: 2.5rem; height: 3.3rem; border-radius: 0.45rem; object-fit: cover; background: rgb(148 163 184 / 0.15); }
.pb__noimg { display: grid; place-items: center; }
.pb__txt { display: grid; gap: 0.1rem; min-width: 0; }
.pb__txt b { overflow: hidden; font-size: 0.92rem; text-overflow: ellipsis; white-space: nowrap; }
.pb__txt small { font-size: 0.77rem; color: var(--mut); }
.pb__pick { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.35rem 0.75rem; border-radius: 999px; font-size: 0.78rem; font-weight: 750; color: var(--ac); border: 1px solid currentcolor; white-space: nowrap; }
.pb__game[aria-pressed="true"] .pb__pick { color: #06281a; background: #69f0ae; border-color: #69f0ae; }
.pb footer { display: grid; gap: 0.7rem; padding: 0.9rem 1.25rem 1.1rem; border-top: 1px solid rgb(148 163 184 / 0.16); }
.pb__chips { display: flex; gap: 0.4rem; overflow-x: auto; }
.pb__chips button { display: inline-flex; flex: none; align-items: center; gap: 0.3rem; max-width: 14rem; padding: 0.3rem 0.7rem; border-radius: 999px; font-size: 0.78rem; font-weight: 650; background: rgb(148 163 184 / 0.16); white-space: nowrap; }
.pb__err { margin: 0; font-size: 0.85rem; color: color-mix(in srgb, #fca5a5 var(--dk), #b91c1c); }
.pb__go { width: 100%; padding: 0.85rem 1.2rem; border-radius: 0.9rem; font-size: 0.95rem; font-weight: 850; color: #06281a; background: #69f0ae; cursor: pointer; }
.pb__go:hover:not(:disabled) { background: #8df5c2; }
.pb__go:disabled { color: inherit; background: rgb(148 163 184 / 0.18); opacity: 0.7; cursor: default; }
.pb button:focus-visible { outline: 2px solid #66c0f4; outline-offset: 2px; }

.pb__load, .pb__done { display: grid; justify-items: center; gap: 0.9rem; padding: 2.2rem 1.25rem; overflow-y: auto; text-align: center; }
.pb__cal { display: grid; grid-template-columns: repeat(7, 1.7rem); gap: 0.4rem; }
.pb__cal i { height: 1.7rem; border-radius: 0.45rem; background: rgb(148 163 184 / 0.16); animation: pb-day 2.4s ease-in-out var(--d) infinite; }
@keyframes pb-day {
  0%, 70%, 100% { background: rgb(148 163 184 / 0.16); transform: scale(1); }
  25% { background: #69f0ae; transform: scale(1.1); }
}
.pb__covers { display: flex; justify-content: center; margin-top: -2.6rem; }
.pb__covers span { display: grid; place-items: center; width: 3.3rem; height: 4.4rem; margin: 0 -0.35rem; overflow: hidden; border-radius: 0.6rem; background: color-mix(in srgb, #162033 var(--dk), #e2e8f0); border: 2px solid color-mix(in srgb, #0a0f18 var(--dk), #fff); animation: pb-in 0.5s ease-out var(--d) backwards; }
.pb__covers img { width: 100%; height: 100%; object-fit: cover; }
@keyframes pb-in { from { opacity: 0; transform: translateY(1rem); } }
.pb__load ol { display: grid; gap: 0.45rem; margin: 0; padding: 0; list-style: none; text-align: left; }
.pb__load li { display: flex; align-items: center; gap: 0.5rem; font-size: 0.9rem; opacity: 0.45; transition: opacity 0.3s; }
.pb__load li[data-s] { opacity: 1; }
.pb__load li[data-s=""] { opacity: 0.45; }
.pb__load li[data-s="ok"] .v-icon { color: var(--ac); }

.pb__flag { display: grid; place-items: center; width: 4rem; height: 4rem; border-radius: 50%; color: #06281a; background: #69f0ae; animation: pb-pop 0.5s cubic-bezier(0.2, 1.4, 0.4, 1); }
@keyframes pb-pop { from { transform: scale(0.4); opacity: 0; } }
.pb__done p { max-width: 30rem; margin: 0; font-size: 0.92rem; line-height: 1.5; color: var(--mut); }
.pb__done ul { display: grid; gap: 0.4rem; width: 100%; margin: 0.2rem 0; padding: 0; list-style: none; }
.pb__done li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.75rem; padding: 0.45rem 0.8rem 0.45rem 0.45rem; border-radius: 0.8rem; text-align: left; background: color-mix(in srgb, var(--c) 12%, transparent); animation: pb-in 0.45s ease-out var(--d) backwards; }
.pb__done li img, .pb__done .pb__noimg { width: 2.2rem; height: 2.9rem; border-radius: 0.4rem; object-fit: cover; }
.pb__done li b { overflow: hidden; font-size: 0.9rem; text-overflow: ellipsis; white-space: nowrap; }
.pb__done li > span:last-child { font-size: 0.85rem; font-weight: 700; }
@media (max-width: 520px) {
  .pb header, .pb__body, .pb footer { padding-right: 0.9rem; padding-left: 0.9rem; }
  .pb__game { gap: 0.6rem; padding: 0.45rem 0.55rem; }
  .pb__txt b { display: -webkit-box; overflow: hidden; font-size: 0.86rem; line-height: 1.25; white-space: normal; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
  .pb__pick { padding: 0.35rem 0.6rem; font-size: 0.74rem; }
}
@media (prefers-reduced-motion: reduce) {
  .pb__cal i, .pb__covers span, .pb__flag, .pb__done li { animation: none; }
}
</style>
