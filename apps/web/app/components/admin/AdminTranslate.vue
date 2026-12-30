<script setup lang="ts">
/** Sunucu sayfası → Oyun çevirisi: bekleyen istekler ve kullananlar (yalnızca kanal sahibi) */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import { formatNotifTime } from "~/utils/social/notifTime";

type Base = { slug: string; game: string; uid: string };
type Overview = {
  requests: (Base & { atMs: number })[];
  users: (Base & { minutes: number; openedAtMs: number; lastUsedAtMs: number | null; patchAtMs: number | null })[];
  people: Record<string, { name: string; photo: string | null }>;
};
const { authGet, quizFetch } = useQuiz();
const data = ref<Overview | null>(null);
const failed = ref(false);
const busy = ref("");
const msg = ref("");
const now = ref(Date.now());

async function load() {
  failed.value = false;
  try {
    data.value = await authGet<Overview>("/api/admin/translate");
    now.value = Date.now();
  } catch {
    failed.value = true;
  }
}
onMounted(load);

const who = (uid: string) => data.value?.people[uid] ?? { name: tt("Oyuncu"), photo: null };
const ago = (ms: number) => formatNotifTime(ms, "tr", now.value);
const time = (m: number) => (m < 60 ? tt("{0} dk", [m]) : tt("{0} sa {1} dk", [Math.floor(m / 60), m % 60]));

async function decide(r: Base, approve: boolean) {
  if (busy.value) return;
  busy.value = `${r.slug}/${r.uid}`;
  msg.value = "";
  try {
    await quizFetch("/api/admin/translate", { slug: r.slug, uid: r.uid, approve });
    msg.value = tt(approve ? "{0} için açıldı, bildirimi gitti." : "{0} için reddedildi, bildirimi gitti.", [who(r.uid).name]);
    await load();
  } catch {
    msg.value = tt("Kaydedilemedi, tekrar dene.");
  } finally {
    busy.value = "";
  }
}
</script>

<template>
  <section id="ceviri" class="atr" aria-labelledby="atr-title">
    <header>
      <h2 id="atr-title"><v-icon icon="mdi-translate" size="18" />{{ tt("Oyun çevirisi") }}</h2>
      <span v-if="data" class="atr__pill" :data-on="data.requests.length > 0">{{ tt("{0} bekleyen istek", [data.requests.length]) }}</span>
    </header>
    <p v-if="msg" class="atr__msg" role="status">{{ msg }}</p>
    <p v-if="failed" class="atr__muted">{{ tt("Liste şu an alınamadı.") }} <button type="button" class="atr__link" @click="load">{{ tt("Tekrar dene") }}</button></p>
    <p v-else-if="!data" class="atr__muted">{{ tt("Yükleniyor…") }}</p>
    <template v-else>
      <ul v-if="data.requests.length" class="atr__list">
        <li v-for="r in data.requests" :key="`${r.slug}/${r.uid}`" class="atr__req">
          <DiscoverAvatar :src="who(r.uid).photo" :name="who(r.uid).name" class="atr__av" />
          <div class="atr__txt">
            <p><NuxtLink :to="`/oyuncu/${r.uid}`">{{ who(r.uid).name }}</NuxtLink> {{ tt("çeviriden faydalanmak istiyor") }}</p>
            <small>{{ r.game }} · {{ ago(r.atMs) }}</small>
          </div>
          <div class="atr__btns">
            <button type="button" class="atr__ok" :disabled="!!busy" @click="decide(r, true)">{{ tt("Onayla") }}</button>
            <button type="button" :disabled="!!busy" @click="decide(r, false)">{{ tt("Reddet") }}</button>
          </div>
        </li>
      </ul>
      <p v-else class="atr__muted">{{ tt("Bekleyen istek yok.") }}</p>

      <h3>{{ tt("Kullananlar") }}</h3>
      <ul v-if="data.users.length" class="atr__list">
        <li v-for="u in data.users" :key="`${u.slug}/${u.uid}`" class="atr__req">
          <DiscoverAvatar :src="who(u.uid).photo" :name="who(u.uid).name" class="atr__av" />
          <div class="atr__txt">
            <p><NuxtLink :to="`/oyuncu/${u.uid}`">{{ who(u.uid).name }}</NuxtLink></p>
            <small>{{ u.game }} · {{ u.lastUsedAtMs ? ago(u.lastUsedAtMs) : u.patchAtMs ? tt("uygulamayla oynamadı") : tt("henüz oynamadı") }}<template v-if="u.patchAtMs"> · {{ tt("yamayı indirdi: {0}", [ago(u.patchAtMs)]) }}</template></small>
          </div>
          <strong class="atr__time">{{ time(u.minutes) }}</strong>
        </li>
      </ul>
      <p v-else class="atr__muted">{{ tt("Henüz açan yok.") }}</p>
    </template>
  </section>
</template>

<style scoped>
.atr { display: grid; gap: 0.7rem; padding: 1rem 1.1rem; border-radius: 1.1rem; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.08); scroll-margin-top: 6rem; }
.atr header { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; flex-wrap: wrap; }
.atr h2 { display: flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 0.78rem; font-weight: 850; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.85; }
.atr h3 { margin: 0.4rem 0 0; font-size: 0.85rem; font-weight: 800; }
.atr p { margin: 0; }
.atr__pill { padding: 0.2rem 0.65rem; border-radius: 99px; background: rgb(255 255 255 / 0.08); font-size: 0.76rem; font-weight: 750; }
.atr__pill[data-on="true"] { background: #f59e0b; color: #1c1206; }
.atr__muted { opacity: 0.65; font-size: 0.86rem; }
.atr__msg { font-size: 0.86rem; font-weight: 650; }
.atr__link { text-decoration: underline; font-weight: 700; }
.atr__list { display: grid; margin: 0; padding: 0; list-style: none; }
.atr__req { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 0.8rem; padding: 0.65rem 0; border-top: 1px solid rgb(255 255 255 / 0.08); }
.atr__av { flex: none; width: 2.3rem; height: 2.3rem; border-radius: 50%; overflow: hidden; }
.atr__txt { flex: 1 1 11rem; min-width: 0; font-size: 0.9rem; }
.atr__txt a { font-weight: 800; color: inherit; }
.atr__txt small { opacity: 0.65; }
.atr__time { font-variant-numeric: tabular-nums; }
.atr__btns { display: flex; gap: 0.4rem; }
.atr__btns button { min-height: 2.5rem; padding: 0 1rem; border-radius: 99px; border: 1px solid rgb(255 255 255 / 0.2); font-size: 0.85rem; font-weight: 750; }
.atr__btns .atr__ok { border-color: transparent; background: #34d399; color: #04150e; }
.atr__btns button:disabled { opacity: 0.45; }
</style>
