<script setup lang="ts">
/** Türkçe Çeviriler sayfası: istenen oyunu arayıp oy verme ve herkese açık sıralama. Kişi başına tek oy */
import WavingFlagTr from "~/components/translate/WavingFlagTr.vue";
import type { VoteBoard, VoteGame, VoteHit } from "~/utils/translate/votes";

const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();
const board = ref<VoteBoard | null>(null);
const failed = ref(false);
const q = ref("");
const hits = ref<VoteHit[]>([]);
const searched = ref("");
const searching = ref(false);
const busy = ref(0);
const note = ref<{ text: string; bad?: boolean } | null>(null);
const all = ref(false);
const FIRST = 6;
/** Banner görseli (IGDB, Final Fantasy VII Rebirth): sol yarısı karanlık, yazı üstüne oturur */
const ART = "https://images.igdb.com/igdb/image/upload/t_1080p/ar6by1.jpg";

const games = computed(() => (all.value ? board.value?.games : board.value?.games.slice(0, FIRST)) ?? []);
const top = computed(() => board.value?.games[0]?.n || 1);
const mineName = computed(() => board.value?.games.find((g) => g.id === board.value?.mine)?.name || "");

const headers = async (): Promise<Record<string, string>> => {
  const t = await $auth?.currentUser?.getIdToken?.().catch(() => null);
  return t ? { Authorization: `Bearer ${t}` } : {};
};
async function load() {
  failed.value = false;
  try {
    board.value = await $fetch<VoteBoard>("/api/translate/votes", { headers: await headers() });
  } catch {
    failed.value = true;
  }
}
onMounted(() => void waitForAuth().catch(() => null).then(load));

let timer: ReturnType<typeof setTimeout> | undefined;
watch(q, (v) => {
  clearTimeout(timer);
  const term = v.trim();
  if (term.length < 2) {
    hits.value = [];
    searched.value = "";
    searching.value = false;
    return;
  }
  searching.value = true;
  timer = setTimeout(async () => {
    const found = await $fetch<VoteHit[]>("/api/translate/search", { query: { q: term } }).catch(() => null);
    if (q.value.trim() !== term) return;
    hits.value = found ?? [];
    searched.value = found ? term : "";
    searching.value = false;
    if (!found) note.value = { text: tt("Arama şu an çalışmadı, birazdan tekrar dene."), bad: true };
  }, 350);
});
onUnmounted(() => clearTimeout(timer));

const ERR: Record<string, string> = {
  ip_limit: tt("Bu internet bağlantısından yeterince misafir oyu verildi. Giriş yaparsan oy verebilirsin."),
  voted_as_member: tt("Bu bilgisayardan üye olarak oy verilmiş. Değiştirmek için giriş yap."),
  already_translated: tt("Bu oyunun çevirisi zaten hazır."),
};
async function vote(g: VoteGame) {
  if (busy.value || board.value?.mine === g.id) return;
  busy.value = g.id;
  note.value = null;
  const moved = !!board.value?.mine;
  try {
    board.value = await $fetch<VoteBoard>("/api/translate/votes", { method: "POST", body: { gameId: g.id }, headers: await headers(), retry: 0 });
    note.value = { text: tt(moved ? "{0} için oy verdin, önceki oy silindi." : "{0} için oy verdin.", [g.name]) };
    q.value = "";
  } catch (e: any) {
    note.value = { text: ERR[String(e?.data?.statusMessage || "")] || (e?.statusCode === 429 ? tt("Biraz yavaşla, bir dakika sonra tekrar dene.") : tt("Şu an olmadı, birazdan tekrar dene.")), bad: true };
  } finally {
    busy.value = 0;
  }
}
</script>

<template>
  <section class="tv" aria-labelledby="tv-title">
    <div class="tv__banner">
      <img class="tv__art" :src="ART" alt="" width="1920" height="1080" loading="lazy" />
      <header>
        <WavingFlagTr class="tv__flag" />
        <h2 id="tv-title">{{ tt("Türkçesini istediğin bir oyun var mı?") }}</h2>
        <p>{{ tt("Adını yaz, listeden seç. Sıradaki çeviride en çok istenenlere bakarız. Herkesin tek oyu var, istersen başka oyuna taşırsın.") }}</p>
      </header>

      <div class="tv__search">
        <v-icon icon="mdi-magnify" size="22" />
        <input v-model="q" type="search" autocomplete="off" maxlength="60" :placeholder="tt('Oyun adı yaz')" :aria-label="tt('Çevirisini istediğin oyunu ara')" />
        <v-progress-circular v-if="searching" indeterminate size="18" width="2" />
      </div>
      <ul v-if="hits.length" class="tv__hits">
        <li v-for="h in hits" :key="h.id">
          <button type="button" :disabled="h.ready || !!busy || board?.mine === h.id" @click="vote(h)">
            <img v-if="h.cover" :src="h.cover" alt="" loading="lazy" /><span v-else class="tv__nocover"><v-icon icon="mdi-gamepad-variant-outline" size="18" /></span>
            <b>{{ h.name }}<small v-if="h.year">{{ h.year }}</small></b>
            <em>{{ h.ready ? tt("Çevirisi hazır") : board?.mine === h.id ? tt("Oy verdin") : tt("Oy ver") }}</em>
          </button>
        </li>
      </ul>
      <p v-else-if="searched && !searching" class="tv__muted">{{ tt("Bu adla bir bilgisayar oyunu bulamadık. İngilizce adını dene.") }}</p>
      <p v-if="note" class="tv__note" :class="{ bad: note.bad }" role="status"><v-icon :icon="note.bad ? 'mdi-alert-circle-outline' : 'mdi-check-circle'" size="18" />{{ note.text }}</p>
      <p v-if="board && !board.total" class="tv__first"><v-icon icon="mdi-thumb-up-outline" size="17" />{{ tt("Henüz oy yok, ilk oyu sen ver.") }}</p>
    </div>

    <p v-if="failed" class="tv__muted">{{ tt("Oylar yüklenemedi.") }} <button type="button" class="tv__more" @click="load">{{ tt("Tekrar dene") }}</button></p>
    <ol v-else-if="!board" class="tv__list" aria-hidden="true"><li v-for="n in 3" :key="n" class="tv__sk" /></ol>
    <template v-else-if="board.total">
      <h3>{{ tt("En çok istenenler") }} <span>{{ tt("{0} oy", [board.total]) }}</span></h3>
      <ol class="tv__list">
        <li v-for="(g, i) in games" :key="g.id" :class="{ mine: board.mine === g.id }">
          <span class="tv__rank">{{ i + 1 }}</span>
          <img v-if="g.cover" :src="g.cover" alt="" width="44" height="59" loading="lazy" /><span v-else class="tv__nocover"><v-icon icon="mdi-gamepad-variant-outline" size="20" /></span>
          <div class="tv__name">
            <b>{{ g.name }}</b>
            <i aria-hidden="true"><u :style="{ width: `${(g.n / top) * 100}%` }" /></i>
          </div>
          <strong>{{ g.n }}<small>{{ tt("oy") }}</small></strong>
          <button type="button" :disabled="!!busy || board.mine === g.id" :aria-label="tt('{0}: ben de istiyorum', [g.name])" @click="vote(g)">
            <v-icon :icon="board.mine === g.id ? 'mdi-check' : 'mdi-thumb-up-outline'" size="17" /><span>{{ board.mine === g.id ? tt("Oy verdin") : tt("Ben de istiyorum") }}</span>
          </button>
        </li>
      </ol>
      <button v-if="board.games.length > FIRST" type="button" class="tv__more" :aria-expanded="all" @click="all = !all">{{ all ? tt("Daha az göster") : tt("Hepsini göster ({0})", [board.games.length]) }}</button>
      <p v-if="board.mine && mineName" class="tv__muted">{{ tt("Oy verdiğin oyun: {0}", [mineName]) }}</p>
    </template>
  </section>
</template>

<style scoped>
.tv { display: grid; gap: 1rem; }
/* Banner her temada koyu: yazı görselin karanlık yarısında durur */
.tv__banner { --dk: 100%; --ck: 100%; --tk: 100%; --ink: 255 255 255; --text: #fff; --muted: #c3cddc; --accent: #6ee7b7; position: relative; display: grid; align-content: center; gap: 1rem; min-height: clamp(19rem, 30vw, 24rem); padding: clamp(1.25rem, 3.5vw, 2.75rem); overflow: hidden; isolation: isolate; border-radius: 1.6rem; background: #05070d; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12), 0 30px 60px -34px rgb(0 0 0 / 0.8); color: #fff; }
.tv .tv__art { position: absolute; z-index: -2; top: 0; right: 0; width: min(100%, 60rem); height: 100%; max-height: 30rem; border-radius: 0; object-fit: cover; object-position: 100% 35%; -webkit-mask: linear-gradient(90deg, transparent, #000 35%) intersect, linear-gradient(180deg, #000 24rem, transparent 30rem); mask: linear-gradient(90deg, transparent, #000 35%) intersect, linear-gradient(180deg, #000 24rem, transparent 30rem); }
.tv__banner::before { content: ""; position: absolute; z-index: -1; inset: 0; background: linear-gradient(90deg, #05070d 20%, rgb(5 7 13 / 0.78) 52%, rgb(5 7 13 / 0.05) 78%); }
.tv__banner > :not(.tv__art) { width: min(100%, max(33rem, 46%)); }
.tv__flag { margin-bottom: 1.1rem; }
.tv h2 { margin: 0; font-size: clamp(1.55rem, 3.4vw, 2.35rem); font-weight: 900; letter-spacing: -0.025em; line-height: 1.15; text-wrap: balance; }
.tv header p { margin: 0.6rem 0 0; color: var(--muted); line-height: 1.6; }
.tv__first { display: flex; align-items: center; gap: 0.45rem; color: var(--muted); font-size: 0.9rem; font-weight: 650; }
.tv h3 { display: flex; align-items: baseline; justify-content: space-between; margin: 0.4rem 0 0; font-size: 1rem; font-weight: 800; }
.tv h3 span, .tv__muted { color: var(--muted); font-size: 0.88rem; font-weight: 600; }
.tv p { margin: 0; }
.tv__search { display: flex; align-items: center; gap: 0.7rem; padding: 0 1.1rem; border: 1px solid rgb(var(--ink) / 0.2); border-radius: 1rem; background: color-mix(in srgb, rgb(10 16 27 / 0.82) var(--dk), #fff); backdrop-filter: blur(8px); }
.tv__search:focus-within { border-color: var(--accent); }
.tv__search input { flex: 1; min-width: 0; height: 3.3rem; border: 0; outline: 0; background: transparent; color: var(--text); font: inherit; font-size: 1rem; font-weight: 600; }
.tv__hits, .tv__list { display: grid; gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
.tv__hits { grid-template-columns: minmax(0, 1fr); max-height: 21rem; overflow-y: auto; padding: 0.4rem; border-radius: 1rem; background: rgb(10 16 27 / 0.86); }
.tv__hits button { display: flex; align-items: center; gap: 0.8rem; width: 100%; padding: 0.55rem 0.9rem 0.55rem 0.55rem; border-radius: 0.9rem; background: rgb(var(--ink) / 0.06); text-align: left; }
.tv__hits button:hover:not(:disabled) { background: rgb(var(--ink) / 0.13); }
.tv__hits button:disabled { opacity: 0.6; }
.tv img, .tv__nocover { flex: none; width: 2.75rem; height: 3.7rem; border-radius: 0.5rem; object-fit: cover; }
.tv__nocover { display: grid; place-items: center; background: rgb(var(--ink) / 0.1); }
.tv__hits b { flex: 1; min-width: 0; font-size: 0.92rem; font-weight: 750; overflow-wrap: anywhere; }
.tv__hits small { display: block; color: var(--muted); font-size: 0.8rem; }
.tv__hits em { flex: none; color: var(--accent); font-size: 0.85rem; font-style: normal; font-weight: 800; }
.tv__list li { display: grid; grid-template-columns: 1.6rem auto minmax(0, 1fr) auto 11.5rem; align-items: center; gap: 0.9rem; padding: 0.6rem 0.9rem; border: 1px solid rgb(var(--ink) / 0.1); border-radius: 1rem; background: color-mix(in srgb, rgb(13 20 33 / 0.7) var(--dk), rgb(255 255 255 / 0.85)); }
.tv__list li.mine { border-color: var(--accent); }
.tv__rank { color: var(--muted); font-weight: 850; text-align: center; }
.tv__name b { display: block; font-weight: 800; overflow-wrap: anywhere; }
.tv__name i { display: block; height: 0.4rem; margin-top: 0.45rem; overflow: hidden; border-radius: 99px; background: rgb(var(--ink) / 0.1); }
.tv__name u { display: block; height: 100%; border-radius: inherit; background: var(--accent); transition: width 0.5s ease; }
.tv__list strong { font-size: 1.35rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.tv__list strong small { margin-left: 0.25rem; color: var(--muted); font-size: 0.8rem; font-weight: 700; }
.tv__list button { display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; min-height: 2.6rem; padding: 0 0.9rem; border: 1px solid rgb(var(--ink) / 0.22); border-radius: 99px; font-size: 0.86rem; font-weight: 750; }
.tv__list button:hover:not(:disabled) { border-color: var(--accent); }
.tv__list .mine button { border-color: transparent; color: var(--accent); }
.tv__list .tv__sk { height: 5rem; opacity: 0.5; }
.tv__note { display: flex; align-items: center; gap: 0.45rem; color: var(--accent); font-size: 0.92rem; font-weight: 700; }
.tv__note.bad { color: color-mix(in oklab, #fca5a5 var(--tk), #b91c1c); }
.tv__more { justify-self: start; font-weight: 750; text-decoration: underline; text-underline-offset: 3px; }
.tv button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 720px) {
  /* Dar ekranda görsel üstte, yazı altında */
  .tv__banner { align-content: end; padding-top: 11rem; }
  .tv .tv__art { width: 100%; height: 14rem; object-position: 82% 40%; -webkit-mask: linear-gradient(180deg, #000 55%, transparent); mask: linear-gradient(180deg, #000 55%, transparent); }
  .tv__banner::before { background: none; }
  .tv__banner > :not(.tv__art) { width: 100%; }
  .tv__list li { grid-template-columns: 1.2rem auto minmax(0, 1fr) auto; gap: 0.7rem; padding: 0.6rem 0.7rem; }
  .tv__list button { grid-column: 1 / -1; }
}
</style>
