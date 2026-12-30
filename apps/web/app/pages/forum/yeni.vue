<script setup lang="ts">
/** Forumda yeni konu (yalnızca üyeler) */
import GuideShell from "~/components/guide/GuideShell.vue";
import { FORUM_KIND_META, useForum } from "~/composables/forum/useForum";
import store from "~/store/store";
import { FORUM_KINDS, forumPath, isForumKind, type ForumGame, type ForumKind } from "~/utils/forum/forum";

definePageMeta({ layout: false });
useSeoMeta({ title: () => `${tt("Konu aç")} | npmrungame`, robots: "noindex, nofollow" });
const route = useRoute();
const { errorText } = useForum();
const { quizFetch } = useQuiz();
const { waitForAuth } = useAuthReady();
const _store = store();
const checked = ref(false);
const loggedIn = computed(() => !!_store.user?.uid);

const kind = ref<ForumKind>(isForumKind(route.query.tur) ? route.query.tur : "soru");
const meta = computed(() => FORUM_KIND_META[kind.value]);
const title = ref("");
const body = ref("");
const game = ref<ForumGame | null>(null);
const busy = ref(false);
const err = ref("");

/** Yarım kalan yazı bu tarayıcıda durur; gönderilince silinir */
const DRAFT = "npmrungame-forum-taslak";
onMounted(async () => {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT) || "null");
    if (d) {
      title.value = String(d.title || "");
      body.value = String(d.body || "");
      if (!route.query.tur && isForumKind(d.kind)) kind.value = d.kind;
      if (d.game?.id && d.game?.name) game.value = d.game;
    }
  } catch {
    // bozuk taslak: boş başla
  }
  await waitForAuth().catch(() => null);
  checked.value = true;
});
let sent = false;
watch([title, body, kind, game], () => {
  if (sent || !import.meta.client) return;
  try {
    if (title.value || body.value) localStorage.setItem(DRAFT, JSON.stringify({ title: title.value, body: body.value, kind: kind.value, game: game.value }));
    else localStorage.removeItem(DRAFT);
  } catch {
    // depolama kapalı: taslak tutulmaz
  }
});

const q = ref("");
const hits = ref<ForumGame[] | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
watch(q, (v) => {
  clearTimeout(timer);
  const term = v.trim();
  if (term.length < 2) {
    hits.value = null;
    return;
  }
  timer = setTimeout(async () => {
    const r = await quizFetch<ForumGame[]>(`/api/forum/games?q=${encodeURIComponent(term)}`).catch(() => []);
    if (q.value.trim() === term) hits.value = r;
  }, 350);
});
onUnmounted(() => clearTimeout(timer));
function pick(g: ForumGame) {
  game.value = g;
  q.value = "";
  hits.value = null;
}

const ready = computed(() => title.value.trim().length >= 8 && body.value.trim().length >= 20);
async function send() {
  if (busy.value || !ready.value) return;
  busy.value = true;
  err.value = "";
  try {
    const t = await quizFetch<{ id: number; title: string; status: string }>("/api/forum", { kind: kind.value, title: title.value, body: body.value, gameId: game.value?.id ?? null });
    sent = true;
    localStorage.removeItem(DRAFT);
    await navigateTo(forumPath(t));
  } catch (e) {
    err.value = errorText(e);
    busy.value = false;
  }
}
</script>

<template>
  <GuideShell>
    <div class="fy">
      <header class="fy__banner" :style="{ '--tone': meta.tone }">
        <Transition name="fy-art"><img :key="kind" :src="meta.art.replace('{s}', 't_1080p')" alt="" width="1920" height="1080" /></Transition>
        <NuxtLink to="/forum" class="fy__back">{{ tt("Foruma dön") }}<v-icon icon="mdi-arrow-right" size="18" /></NuxtLink>
        <div>
          <h1>{{ tt("Konu aç") }}</h1>
          <p><v-icon :icon="meta.icon" size="19" />{{ tt(meta.label) }}</p>
        </div>
        <img v-if="game?.cover" class="fy__cover" :src="game.cover" :alt="game.name" width="96" height="128" />
      </header>

      <div v-if="!checked" class="fy__card fy__wait" aria-hidden="true"><i /><i /><i /></div>
      <div v-else-if="!loggedIn" class="fy__card fy__login">
        <v-icon icon="mdi-account-plus-outline" size="36" />
        <p>{{ tt("Forumu herkes okur, yazmak için üye olman yeterli.") }}</p>
        <div>
          <NuxtLink to="/auth/register?next=/forum/yeni" class="fy__send">{{ tt("Ücretsiz üye ol") }}</NuxtLink>
          <NuxtLink to="/auth/login?next=/forum/yeni" class="fy__ghost">{{ tt("Giriş yap") }}</NuxtLink>
        </div>
      </div>
      <form v-else class="fy__card" @submit.prevent="send">
        <fieldset>
          <legend>{{ tt("Ne hakkında?") }}</legend>
          <div class="fy__kinds">
            <label v-for="k in FORUM_KINDS" :key="k" :class="{ on: kind === k }" :style="{ '--tone': FORUM_KIND_META[k].tone }">
              <input v-model="kind" type="radio" name="tur" :value="k" />
              <v-icon :icon="FORUM_KIND_META[k].icon" size="22" />
              <span><b>{{ tt(FORUM_KIND_META[k].label) }}</b><small>{{ tt(FORUM_KIND_META[k].hint) }}</small></span>
            </label>
          </div>
        </fieldset>

        <div class="fy__field">
          <label for="fy-game">{{ tt("Oyun (istersen)") }}</label>
          <div v-if="game" class="fy__picked">
            <img v-if="game.cover" :src="game.cover" alt="" width="36" height="48" />
            <b>{{ game.name }}</b>
            <button type="button" :aria-label="tt('Oyunu kaldır')" @click="game = null"><v-icon icon="mdi-close" size="20" /></button>
          </div>
          <template v-else>
            <input id="fy-game" v-model="q" type="search" maxlength="60" autocomplete="off" :placeholder="tt('Oyun adı yaz')" @keydown.enter.prevent />
            <ul v-if="hits" class="fy__hits">
              <li v-for="g in hits" :key="g.id">
                <button type="button" @click="pick(g)"><img v-if="g.cover" :src="g.cover" alt="" width="30" height="40" loading="lazy" /><span>{{ g.name }}<small v-if="g.year">{{ g.year }}</small></span></button>
              </li>
              <li v-if="!hits.length" class="fy__none">{{ tt("Oyun bulunamadı.") }}</li>
            </ul>
          </template>
        </div>

        <div class="fy__field">
          <label for="fy-title">{{ tt("Başlık") }}</label>
          <input id="fy-title" v-model="title" maxlength="140" autocomplete="off" :placeholder="tt('Sorunu tek cümlede anlat')" />
        </div>
        <div class="fy__field">
          <label for="fy-body">{{ tt("Yazın") }}</label>
          <textarea id="fy-body" v-model="body" rows="9" maxlength="10000" />
          <small>{{ tt("Hikâyeyi bozacak kısmı || işaretleri arasına yaz, kapalı görünsün: ||katil uşak||") }}</small>
        </div>

        <p v-if="err" class="fy__err" role="alert">{{ err }}</p>
        <button type="submit" class="fy__send" :disabled="!ready || busy">{{ busy ? tt("Gönderiliyor…") : tt("Yayınla") }}</button>
      </form>
    </div>
  </GuideShell>
</template>

<style scoped>
.fy { max-width: 62rem; margin: 0.75rem auto 0; }
/* Yazılar her temada koyu görselin üstünde beyaz */
.fy__banner { position: relative; display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; min-height: clamp(12rem, 26vw, 17.5rem); padding: clamp(1.1rem, 3vw, 1.9rem); overflow: hidden; isolation: isolate; border-radius: 1.5rem; background: #101828; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12), 0 30px 60px -36px color-mix(in srgb, var(--tone) 70%, #000); color: #fff; }
.fy__banner > img:not(.fy__cover) { position: absolute; z-index: -2; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 40%; }
.fy__banner::before { content: ""; position: absolute; z-index: -1; inset: 0; background: linear-gradient(90deg, rgb(6 10 18 / 0.86), rgb(6 10 18 / 0.25) 65%), linear-gradient(0deg, color-mix(in srgb, var(--tone) 30%, rgb(6 10 18 / 0.6)), transparent 65%); }
.fy__banner h1 { margin: 0; font-size: clamp(2rem, 5vw, 3.1rem); font-weight: 900; letter-spacing: -0.035em; line-height: 1.1; }
.fy__banner p { display: flex; align-items: center; gap: 0.45rem; margin: 0.45rem 0 0; font-weight: 750; }
.fy__banner p .v-icon { color: var(--tone); }
.fy__cover { flex: none; width: clamp(4rem, 9vw, 6rem); height: auto; border-radius: 0.8rem; box-shadow: 0 18px 36px -12px rgb(0 0 0 / 0.9); }
.fy__back { position: absolute; top: clamp(0.9rem, 2.4vw, 1.4rem); right: clamp(0.9rem, 2.4vw, 1.4rem); display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.75rem; padding: 0 1.05rem; border: 1px solid rgb(255 255 255 / 0.24); border-radius: 0.8rem; background: rgb(6 10 18 / 0.66); color: #fff; font-size: 0.9rem; font-weight: 750; text-decoration: none; }
.fy__back:hover { border-color: var(--tone); }
.fy-art-enter-active, .fy-art-leave-active { transition: opacity 0.45s; }
.fy-art-enter-from, .fy-art-leave-to { opacity: 0; }
.fy__banner + * { margin-top: 1rem; }
.fy__card { display: grid; gap: 1.25rem; padding: clamp(1rem, 3vw, 1.6rem); border: 1px solid rgb(var(--ink) / 0.11); border-radius: 1.4rem; background: color-mix(in srgb, rgb(13 18 30 / 0.82) var(--dk), rgb(255 255 255 / 0.92)); }
.fy fieldset { margin: 0; padding: 0; border: 0; }
.fy legend, .fy__field > label { display: block; margin-bottom: 0.5rem; font-size: 0.92rem; font-weight: 800; }
.fy__kinds { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.55rem; }
.fy__kinds label { position: relative; display: flex; align-items: center; gap: 0.7rem; min-height: 4rem; padding: 0.7rem 0.9rem; border: 1px solid rgb(var(--ink) / 0.13); border-radius: 1rem; background: rgb(var(--ink) / 0.035); cursor: pointer; }
.fy__kinds label.on { border-color: var(--tone); background: color-mix(in srgb, var(--tone) 16%, transparent); }
.fy__kinds label:focus-within { outline: 2px solid var(--tone); outline-offset: 2px; }
.fy__kinds input { position: absolute; opacity: 0; pointer-events: none; }
.fy__kinds :deep(.v-icon) { flex: none; color: color-mix(in oklab, var(--tone) var(--ck), #0f172a); }
.fy__kinds b { display: block; font-size: 0.93rem; line-height: 1.25; }
.fy small { color: color-mix(in oklab, #a8b5c8 var(--tk), #334155); font-size: 0.8rem; }
.fy__field { position: relative; }
.fy__field input, .fy__field textarea { width: 100%; padding: 0.8rem 0.95rem; border: 1px solid rgb(var(--ink) / 0.16); border-radius: 0.9rem; outline: 0; background: rgb(var(--ink) / 0.045); color: inherit; font: inherit; }
.fy__field input:focus, .fy__field textarea:focus { border-color: #34d399; }
.fy__field textarea { display: block; min-height: 11rem; margin-bottom: 0.4rem; line-height: 1.6; resize: vertical; }
.fy__hits { position: absolute; z-index: 5; right: 0; left: 0; display: grid; gap: 0.15rem; max-height: 19rem; margin: 0.35rem 0 0; padding: 0.4rem; overflow-y: auto; border: 1px solid rgb(var(--ink) / 0.16); border-radius: 0.95rem; background: color-mix(in srgb, #0f1524 var(--dk), #fff); box-shadow: 0 24px 48px -20px rgb(0 0 0 / 0.6); list-style: none; }
.fy__hits button { display: flex; align-items: center; gap: 0.7rem; width: 100%; min-height: 2.9rem; padding: 0.3rem 0.5rem; border-radius: 0.7rem; font-weight: 700; text-align: left; }
.fy__hits button:hover, .fy__hits button:focus-visible { background: rgb(var(--ink) / 0.08); }
.fy__hits img, .fy__picked img { flex: none; object-fit: cover; border-radius: 0.35rem; }
.fy__hits small { margin-left: 0.5rem; }
.fy__none { padding: 0.7rem; font-size: 0.9rem; }
.fy__picked { display: flex; align-items: center; gap: 0.75rem; padding: 0.5rem 0.5rem 0.5rem 0.7rem; border: 1px solid rgb(var(--ink) / 0.16); border-radius: 0.9rem; }
.fy__picked b { flex: 1; min-width: 0; }
.fy__picked button { display: grid; place-items: center; width: 2.75rem; height: 2.75rem; }
.fy__send { display: inline-flex; align-items: center; justify-content: center; justify-self: end; min-height: 3rem; padding: 0 1.6rem; border-radius: 0.8rem; background: linear-gradient(135deg, #6ee7b7, #34d399); color: #04150e; font-weight: 850; text-decoration: none; }
.fy__send:disabled { opacity: 0.45; }
.fy__ghost { display: inline-flex; align-items: center; min-height: 3rem; padding: 0 1.4rem; border: 1px solid rgb(var(--ink) / 0.2); border-radius: 0.8rem; color: inherit; font-weight: 750; text-decoration: none; }
.fy__err { margin: 0; color: color-mix(in oklab, #fda4af var(--ck), #9f1239); font-weight: 700; }
.fy__login { justify-items: center; padding-block: 2.5rem; text-align: center; }
.fy__login p { margin: 0; }
.fy__login div { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.6rem; }
.fy__wait i { height: 3.2rem; border-radius: 0.9rem; background: rgb(var(--ink) / 0.07); animation: fy-wait 1.2s ease-in-out infinite alternate; }
@keyframes fy-wait { to { opacity: 0.4; } }
@media (max-width: 560px) { .fy__kinds { grid-template-columns: 1fr; } .fy__send { width: 100%; } .fy__login .fy__send { width: auto; } }
</style>
