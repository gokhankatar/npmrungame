<script setup lang="ts">
/** Keşfet: "Oyuncuları keşfet". Sekme, arama ve platform adreste durur; ortak oyunları sunucu bakan kişiye göre hesaplar. */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import { withAuthNext } from "~/utils/auth/authNext";
import { GUEST_TABS, PLAYER_PLATFORMS, PLAYER_TABS, type PlayerCard, type PlayerPlatform, type PlayersPage, type PlayerTab } from "~/utils/social/playerDiscover";

export type PlayerModAction = "hide" | "unhide" | "report" | "clearReport" | "feature" | "unfeature" | "week" | "unweek";
const props = defineProps<{
  /** uid → şu an oynadığı oyun */
  live: Record<string, string>;
  canModerate: boolean;
  isOwner: boolean;
  modBusy: boolean;
  mod: { hiddenUids: string[]; reports: { uid: string }[]; featuredUid: string | null; weekScoreUid: string | null } | null;
  /** Arkadaşlık işlemi; başarılıysa true */
  friendAction: (uid: string, action: "add" | "accept" | "cancel") => Promise<boolean>;
  modAction: (uid: string, action: PlayerModAction) => Promise<void>;
}>();

const TABS: Record<PlayerTab, { label: string; icon: string; lead: string }> = {
  "sana-ozel": { label: tt("Sana özel"), icon: "mdi-star-four-points-outline", lead: tt("Seninle aynı oyunları oynayan oyuncular. Az kişide olan ortak oyunlar daha çok sayılır.") },
  ortak: { label: tt("Ortak oyunlar"), icon: "mdi-gamepad-variant-outline", lead: tt("Seninle en çok ortak oyunu olanlar, arkadaşların dahil.") },
  "en-iyiler": { label: tt("En başarılılar"), icon: "mdi-crown-outline", lead: tt("Kart puanı en yüksek oyuncular.") },
  yeni: { label: tt("Yeni üyeler"), icon: "mdi-account-clock-outline", lead: tt("Aramıza yeni katılanlar. Bir selam ver.") },
  "ortak-arayan": { label: tt("Arkadaş arayanlar"), icon: "mdi-bullhorn-outline", lead: tt("Birlikte oynayacak birini arayanlar. İlanlar 48 saat yayında kalır.") },
};
const PLATFORM: Record<PlayerPlatform, { label: string; icon: string }> = {
  steam: { label: "Steam", icon: "mdi-steam" },
  psn: { label: "PlayStation", icon: "mdi-sony-playstation" },
  xbox: { label: "Xbox", icon: "mdi-microsoft-xbox" },
};

const route = useRoute();
const router = useRouter();
const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();

const root = ref<HTMLElement | null>(null);
const me = ref<string | null>(null);
const tab = ref<PlayerTab>("en-iyiler");
const platform = ref<PlayerPlatform | "">("");
const search = ref("");
const list = ref<PlayerCard[]>([]);
const info = ref<Omit<PlayersPage, "players"> | null>(null);
const state = ref<"loading" | "ok" | "error">("loading");
const loadingMore = ref(false);
const busy = ref("");
const broken = reactive<Record<string, boolean>>({});

const tabs = computed(() => (me.value ? PLAYER_TABS : GUEST_TABS));
const term = computed(() => search.value.trim());

let run = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
async function load(more = false, quiet = false) {
  const id = ++run;
  clearTimeout(retry);
  const page = more ? (info.value?.page ?? -1) + 1 : 0;
  if (more) loadingMore.value = true;
  else if (!quiet) state.value = "loading";
  try {
    const token = me.value ? await $auth?.currentUser?.getIdToken?.() : "";
    const r = await $fetch<PlayersPage>("/api/discover/players", {
      query: { tab: tab.value, page, ...(term.value ? { q: term.value } : {}), ...(platform.value ? { platform: platform.value } : {}) },
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      retry: 1,
    });
    if (id !== run) return;
    const { players, ...rest } = r;
    // Sıralama iki sayfa arasında değişmiş olabilir: aynı oyuncu iki kez görünmesin
    const seen = new Set(more ? list.value.map((p) => p.uid) : []);
    list.value = more ? [...list.value, ...players.filter((p) => !seen.has(p.uid))] : players;
    info.value = rest;
    state.value = "ok";
    if (me.value && !rest.ready && !more) retry = setTimeout(() => void load(false, true), 8_000);
  } catch {
    if (id !== run) return;
    if (!more) state.value = "error";
  } finally {
    if (id === run) loadingMore.value = false;
  }
}

function syncUrl() {
  const query = { ...route.query };
  delete query.oyuncular;
  delete query.ara;
  delete query.platform;
  if (tab.value !== tabs.value[0]) query.oyuncular = tab.value;
  if (term.value) query.ara = term.value;
  if (platform.value) query.platform = platform.value;
  void router.replace({ query, hash: route.hash });
}
function change() {
  syncUrl();
  void load();
}
function openTab(t: PlayerTab) {
  if (t === tab.value) return;
  tab.value = t;
  change();
}
function togglePlatform(p: PlayerPlatform) {
  platform.value = platform.value === p ? "" : p;
  change();
}
let typing: ReturnType<typeof setTimeout> | undefined;
let ready = false;
watch(term, () => {
  if (!ready) return;
  clearTimeout(typing);
  typing = setTimeout(change, 350);
});
function clearFilters() {
  platform.value = "";
  search.value = "";
  clearTimeout(typing);
  change();
}

onMounted(async () => {
  me.value = (await waitForAuth()) || null;
  const q = route.query;
  tab.value = tabs.value.find((t) => t === q.oyuncular) || tabs.value[0]!;
  platform.value = PLAYER_PLATFORMS.find((p) => p === q.platform) || "";
  search.value = typeof q.ara === "string" ? q.ara.slice(0, 40) : "";
  await nextTick();
  ready = true;
  await load();
  // Profilden geri dönüldüğünde ya da paylaşılan bağlantıda doğrudan oyunculara
  if (q.oyuncular || q.ara || q.platform) root.value?.scrollIntoView({ block: "start" });
});
onBeforeUnmount(() => {
  run++;
  clearTimeout(typing);
  clearTimeout(retry);
});

async function friend(p: PlayerCard, action: "add" | "accept" | "cancel") {
  if (busy.value) return;
  busy.value = p.uid;
  const ok = await props.friendAction(p.uid, action);
  if (ok) p.friend = action === "add" ? "pending_out" : action === "accept" ? "friends" : "none";
  busy.value = "";
}

const isHidden = (uid: string) => !!props.mod?.hiddenUids.includes(uid);
const isReported = (uid: string) => !!props.mod?.reports.some((r) => r.uid === uid);
function modItems(uid: string): { action: PlayerModAction; icon: string; label: string }[] {
  const out: { action: PlayerModAction; icon: string; label: string }[] = [
    isHidden(uid) ? { action: "unhide", icon: "mdi-eye-outline", label: tt("Göster") } : { action: "hide", icon: "mdi-eye-off-outline", label: tt("Gizle") },
  ];
  if (!isReported(uid)) out.push({ action: "report", icon: "mdi-flag-outline", label: tt("Bildir") });
  else if (props.isOwner) out.push({ action: "clearReport", icon: "mdi-flag-remove-outline", label: tt("Bildirimi temizle") });
  if (props.isOwner) {
    out.push(props.mod?.featuredUid === uid ? { action: "unfeature", icon: "mdi-pin-off-outline", label: tt("Pin kaldır") } : { action: "feature", icon: "mdi-pin-outline", label: tt("Öne çıkar") });
    out.push(props.mod?.weekScoreUid === uid ? { action: "unweek", icon: "mdi-star-off-outline", label: tt("Skor pin kaldır") } : { action: "week", icon: "mdi-star-outline", label: tt("Haftanın skoru") });
  }
  return out;
}

function joined(ms: number | null) {
  if (!ms) return "";
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days < 1) return tt("Bugün katıldı");
  if (days < 30) return tt("{0} gün önce katıldı", [days]);
  return tt("{0} tarihinde katıldı", [new Date(ms).toLocaleDateString(dateLocale(), { day: "numeric", month: "long", year: "numeric" })]);
}
/** Kartın "neden bu oyuncu" satırı; söyleyecek gerçek bir şey yoksa boş */
function reason(p: PlayerCard): { icon: string; text: string; soft?: boolean } | null {
  if (p.post) return { icon: "mdi-bullhorn-outline", text: tt("{0} için ortak arıyor", [p.post.game]) };
  if (tab.value === "yeni" && p.joinedMs) return { icon: "mdi-account-clock-outline", text: joined(p.joinedMs), soft: true };
  if (p.common) return { icon: "mdi-gamepad-variant-outline", text: tt("{0} ortak oyun", [p.common]) };
  return null;
}
const showConnect = computed(() => !!me.value && state.value === "ok" && !!info.value?.ready && !info.value.comparable && (tab.value === "sana-ozel" || tab.value === "ortak"));
const filtered = computed(() => !!term.value || !!platform.value);
</script>

<template>
  <section id="oyuncular" ref="root" class="dpl" aria-labelledby="dpl-title">
    <header class="dpl__head">
      <div>
        <h2 id="dpl-title">{{ tt("Oyuncuları keşfet") }}</h2>
        <p>{{ TABS[tab].lead }}</p>
      </div>
      <div class="dpl__tools">
        <label class="dpl__search">
          <v-icon icon="mdi-magnify" size="19" aria-hidden="true" />
          <input v-model="search" type="search" maxlength="40" autocomplete="off" enterkeyhint="search" :placeholder="tt('Kullanıcı adıyla ara')" :aria-label="tt('Kullanıcı adıyla ara')" />
          <button v-if="search" type="button" :aria-label="tt('Aramayı temizle')" @click="search = ''"><v-icon icon="mdi-close" size="17" /></button>
        </label>
        <div class="dpl__plats" role="group" :aria-label="tt('Platforma göre süz')">
          <button v-for="p in PLAYER_PLATFORMS" :key="p" type="button" :aria-pressed="platform === p" :aria-label="PLATFORM[p].label" :title="PLATFORM[p].label" @click="togglePlatform(p)">
            <v-icon :icon="PLATFORM[p].icon" size="19" />
          </button>
        </div>
      </div>
    </header>

    <div class="dpl__tabs" role="group" :aria-label="tt('Oyuncu grupları')">
      <button v-for="t in tabs" :key="t" type="button" :aria-pressed="tab === t" @click="openTab(t)">
        <v-icon :icon="TABS[t].icon" size="17" aria-hidden="true" />{{ TABS[t].label }}
      </button>
    </div>

    <NuxtLink v-if="!me && state !== 'loading'" :to="withAuthNext('/auth/login', '/kesfet')" class="dpl__note">
      <v-icon icon="mdi-gamepad-variant-outline" size="20" aria-hidden="true" />
      <span>{{ tt("Giriş yap, seninle aynı oyunları oynayanları gösterelim.") }}</span>
      <b>{{ tt("Giriş yap") }}</b>
    </NuxtLink>
    <NuxtLink v-else-if="showConnect" to="/dashboard/account" class="dpl__note">
      <v-icon icon="mdi-gamepad-variant-outline" size="20" aria-hidden="true" />
      <span>{{ tt("Karşılaştıracak oyunun yok. Bir platform bağla, ortak oyunların çıksın.") }}</span>
      <b>{{ tt("Hesabını bağla") }}</b>
    </NuxtLink>
    <NuxtLink v-else-if="tab === 'ortak-arayan'" to="/#land-buddy" class="dpl__note">
      <v-icon icon="mdi-bullhorn-outline" size="20" aria-hidden="true" />
      <span>{{ tt("Sen de birini mi arıyorsun? İlanını bırak, burada görün.") }}</span>
      <b>{{ tt("İlan ver") }}</b>
    </NuxtLink>

    <div v-if="state === 'loading'" class="dpl__grid" role="status" :aria-label="tt('Oyuncular yükleniyor')">
      <div v-for="n in 4" :key="n" class="dpl__card dpl__card--skel" aria-hidden="true"><i /><b /><b /><b /><span /></div>
    </div>

    <div v-else-if="state === 'error'" class="dpl__empty" role="alert">
      <strong>{{ tt("Oyuncular yüklenemedi") }}</strong>
      <button type="button" class="dpl__btn" @click="load()">{{ tt("Tekrar dene") }}</button>
    </div>

    <div v-else-if="!list.length" class="dpl__empty">
      <template v-if="filtered">
        <strong>{{ tt("Aramana uyan oyuncu yok") }}</strong>
        <button type="button" class="dpl__btn" @click="clearFilters">{{ tt("Aramayı temizle") }}</button>
      </template>
      <template v-else>
        <strong>{{ tab === "ortak-arayan" ? tt("Şu an yayında ilan yok") : tab === "ortak" ? tt("Henüz ortak oyunun olan kimse yok") : tt("Başka oyuncu yok") }}</strong>
        <span v-if="tab === 'ortak'">{{ tt("Yeni üyeler katıldıkça burası dolar.") }}</span>
      </template>
    </div>

    <template v-else>
      <ul class="dpl__grid">
        <li v-for="p in list" :key="p.uid" class="dpl__card" :class="{ 'dpl__card--off': isHidden(p.uid) }">
          <div class="dpl__banner k-dark" aria-hidden="true">
            <span v-for="src in p.banner.filter((x) => !broken[x])" :key="src"><img :src="src" alt="" loading="lazy" decoding="async" @error="broken[src] = true" /></span>
          </div>
          <span v-if="p.score != null" class="dpl__score" :title="tt('Kart puanı')"><b>{{ p.score }}</b>{{ tt("puan") }}</span>

          <div class="dpl__who">
            <DiscoverAvatar :src="p.photo" :name="p.name" class="dpl__av" />
            <div>
              <h3><NuxtLink :to="`/oyuncu/${p.uid}`" class="dpl__link">{{ p.name }}</NuxtLink></h3>
              <span v-if="p.username !== p.name">@{{ p.username }}</span>
            </div>
          </div>

          <p v-if="live[p.uid]" class="dpl__live"><i aria-hidden="true" /><span>{{ tt("{0} oynuyor", [live[p.uid]!]) }}</span></p>
          <p class="dpl__meta">
            <span v-for="x in p.platforms" :key="x" :title="PLATFORM[x].label"><v-icon :icon="PLATFORM[x].icon" size="18" aria-hidden="true" /><span class="sr-only">{{ PLATFORM[x].label }}</span></span>
            <span v-if="reason(p)" class="dpl__why" :class="{ 'dpl__why--soft': reason(p)!.soft }">
              <v-icon :icon="reason(p)!.icon" size="16" aria-hidden="true" />{{ reason(p)!.text }}
              <v-icon v-if="p.post?.mic" icon="mdi-microphone" size="16" :title="tt('Mikrofonu var')" />
            </span>
          </p>
          <p v-if="p.post?.note" class="dpl__quote">{{ p.post.note }}</p>

          <p v-if="p.platinum || p.level" class="dpl__stats">
            <span v-if="p.platinum" class="dpl__chip dpl__chip--plat" :title="tt('PlayStation platinleri ve %100 bitirilen oyunlar')"><v-icon icon="mdi-trophy" size="16" aria-hidden="true" />{{ tt("{0} platin", [p.platinum]) }}</span>
            <span v-if="p.level" class="dpl__chip dpl__chip--lv"><v-icon icon="mdi-medal" size="16" aria-hidden="true" />{{ tt("Seviye") }} {{ p.level }}</span>
          </p>

          <div class="dpl__games">
            <template v-if="p.games.length">
              <span>{{ p.common ? tt("Ortak oyunlarınız") : tt("Oyunlarından") }}</span>
              <ul>
                <li v-for="g in p.games" :key="g.id" :title="g.name">
                  <img v-if="g.image && !broken[g.id]" :src="g.image" :alt="g.name" loading="lazy" decoding="async" @error="broken[g.id] = true" />
                  <small v-else>{{ g.name }}</small>
                </li>
              </ul>
            </template>
            <span v-else>{{ tt("Oyunları görünmüyor") }}</span>
          </div>

          <div class="dpl__act">
            <NuxtLink v-if="p.friend === 'friends'" :to="`/dashboard/messages?with=${p.uid}`" class="dpl__btn dpl__btn--msg"><v-icon icon="mdi-message-text-outline" size="17" aria-hidden="true" />{{ tt("Mesaj gönder") }}</NuxtLink>
            <button v-else-if="p.friend === 'pending_in'" type="button" class="dpl__btn dpl__btn--ok" :disabled="busy === p.uid" @click="friend(p, 'accept')"><v-icon icon="mdi-check" size="17" aria-hidden="true" />{{ tt("İsteği kabul et") }}</button>
            <button v-else-if="p.friend === 'pending_out'" type="button" class="dpl__btn" :disabled="busy === p.uid" :title="tt('İsteği geri al')" @click="friend(p, 'cancel')">{{ tt("İstek gönderildi") }}</button>
            <button v-else type="button" class="dpl__btn dpl__btn--ok" :disabled="busy === p.uid" @click="friend(p, 'add')"><v-icon icon="mdi-account-plus-outline" size="17" aria-hidden="true" />{{ tt("Arkadaş ekle") }}</button>
            <v-menu v-if="canModerate" location="top end">
              <template #activator="{ props: menu }">
                <button type="button" class="dpl__more" v-bind="menu" :aria-label="tt('{0} için yönetim', [p.name])"><v-icon icon="mdi-dots-vertical" size="20" /></button>
              </template>
              <v-list density="compact">
                <v-list-item v-for="m in modItems(p.uid)" :key="m.action" :prepend-icon="m.icon" :title="m.label" :disabled="modBusy" @click="modAction(p.uid, m.action)" />
              </v-list>
            </v-menu>
          </div>
        </li>
      </ul>
      <button v-if="info?.more" type="button" class="dpl__btn dpl__next" :disabled="loadingMore" @click="load(true)">{{ loadingMore ? tt("Yükleniyor…") : tt("Daha fazla oyuncu") }}</button>
    </template>
  </section>
</template>

<style scoped>
.dpl {
  --mint: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  --tint: color-mix(in srgb, rgb(52 211 153 / 0.16) var(--gk), rgb(37 99 235 / 0.1));
  --tint2: color-mix(in srgb, rgb(52 211 153 / 0.26) var(--gk), rgb(37 99 235 / 0.18));
  --edge: color-mix(in srgb, rgb(52 211 153 / 0.45) var(--gk), rgb(37 99 235 / 0.4));
  --soft: color-mix(in oklab, #a3afc0 var(--tk), #0b1220);
  margin-top: 2.15rem;
  scroll-margin-top: 5rem;
}
.dpl :where(ul, dl, p, h2, h3) { margin: 0; padding: 0; list-style: none; }
.dpl :where(button) { font: inherit; cursor: pointer; }
.dpl :is(button, a, input):focus-visible { outline: 2px solid var(--mint); outline-offset: 2px; }

.dpl__head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 0.9rem 1.5rem; }
.dpl__head > div:first-child { flex: 1 1 20rem; min-width: 0; }
.dpl__head h2 { font-size: 1.5rem; font-weight: 850; letter-spacing: -0.03em; line-height: 1.2; }
.dpl__head p { margin-top: 0.3rem; color: var(--soft); font-size: 0.88rem; line-height: 1.45; }

.dpl__tools { display: flex; gap: 0.5rem; flex: 0 1 25rem; min-width: 0; }
.dpl__search, .dpl__plats { display: flex; align-items: center; min-height: 2.75rem; border: 1px solid var(--disc-line); border-radius: 0.8rem; background: var(--disc-card); }
.dpl__search { flex: 1; min-width: 0; gap: 0.45rem; padding: 0 0.3rem 0 0.75rem; color: var(--soft); }
.dpl__search:focus-within { border-color: var(--mint); }
.dpl__search input { flex: 1; min-width: 0; height: 2.6rem; border: 0; outline: 0 !important; background: none; color: var(--disc-ink); font: inherit; font-size: 0.9rem; font-weight: 600; }
.dpl__search input::placeholder { color: var(--soft); opacity: 1; }
.dpl__search input::-webkit-search-cancel-button { display: none; }
.dpl__search button { display: grid; place-items: center; width: 2.2rem; height: 2.2rem; border: 0; background: none; color: inherit; }
.dpl__plats { padding: 0 0.2rem; }
.dpl__plats button { display: grid; place-items: center; width: 2.75rem; height: 2.4rem; border: 0; border-radius: 0.6rem; background: none; color: var(--soft); }
.dpl__plats button:hover { color: var(--disc-ink); }
.dpl__plats button[aria-pressed="true"] { background: var(--tint); color: var(--mint); }

.dpl__tabs { display: flex; gap: 0.45rem; margin: 1rem 0; padding: 2px; overflow-x: auto; scrollbar-width: none; }
.dpl__tabs::-webkit-scrollbar { display: none; }
.dpl__tabs button { display: inline-flex; align-items: center; gap: 0.4rem; flex: none; min-height: 2.75rem; padding: 0 0.95rem; border: 1px solid var(--disc-line); border-radius: 0.75rem; background: var(--disc-card); color: var(--soft); font-size: 0.86rem; font-weight: 700; white-space: nowrap; transition: color 0.15s, border-color 0.15s, background 0.15s; }
.dpl__tabs button:hover { color: var(--disc-ink); }
.dpl__tabs button[aria-pressed="true"] { border-color: var(--edge); background: var(--tint); color: var(--mint); }

.dpl__note { display: flex; align-items: center; gap: 0.7rem; margin-bottom: 1rem; padding: 0.7rem 1rem; border-radius: 0.8rem; background: var(--tint); color: var(--disc-ink); font-size: 0.88rem; line-height: 1.4; text-decoration: none; }
.dpl__note > .v-icon, .dpl__note b { color: var(--mint); }
.dpl__note span { flex: 1; }
.dpl__note b { white-space: nowrap; }
.dpl__note:hover b { text-decoration: underline; }

.dpl__grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; }
@media (max-width: 1180px) { .dpl__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 900px) { .dpl__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 580px) { .dpl__grid { grid-template-columns: minmax(0, 1fr); } }

.dpl__card { position: relative; display: flex; flex-direction: column; gap: 0.7rem; padding: 0 0.95rem 0.95rem; overflow: hidden; border: 1px solid var(--disc-line); border-radius: 1rem; background: color-mix(in srgb, #0d1622 var(--dk), #fff); transition: border-color 0.15s, transform 0.15s; }
.dpl__card:hover { border-color: var(--edge); transform: translateY(-2px); }
.dpl__card--off { opacity: 0.6; border-style: dashed; }
.dpl__banner { position: relative; height: 6.5rem; margin: 0 -0.95rem; overflow: hidden; background: linear-gradient(120deg, #0f3b30, #0a1526 70%); }
.dpl__banner span { display: block; height: 100%; }
.dpl__banner span + span { display: none; }
/* Geniş ekranda profildeki gibi eğik paneller: en çok oynadığı geniş ve renkli, üzerine gelince hepsi açılır */
@media (min-width: 901px) {
  .dpl__banner { display: flex; gap: 3px; padding: 0 1rem; }
  .dpl__banner span, .dpl__banner span + span { position: relative; display: block; flex: 1 1 0; min-width: 0; overflow: hidden; transform: skewX(-12deg); transition: flex-grow 0.5s cubic-bezier(0.22, 1, 0.36, 1); }
  .dpl__banner span:first-child { flex-grow: 2.4; margin-left: -2.2rem; }
  .dpl__banner span:last-child { margin-right: -2.2rem; }
  .dpl__banner span img { position: absolute; inset: 0 -1rem; width: calc(100% + 2rem); transform: skewX(12deg); transition: filter 0.5s ease; }
  .dpl__banner span + span img { filter: grayscale(0.7) brightness(0.55); }
  .dpl__card:hover .dpl__banner span { flex-grow: 1.4; }
  .dpl__card:hover .dpl__banner span + span img { filter: none; }
}
.dpl__banner img { width: 100%; height: 100%; object-fit: cover; }
.dpl__score { position: absolute; top: 0.6rem; right: 0.6rem; display: grid; justify-items: center; padding: 0.3rem 0.55rem 0.35rem; border-radius: 0.6rem; background: rgb(4 9 16 / 0.86); color: #c3cedc; font-size: 0.68rem; font-weight: 700; line-height: 1; }
.dpl__score b { margin-bottom: 0.15rem; color: #6ee7b7; font-size: 1.15rem; font-weight: 850; font-variant-numeric: tabular-nums; }

.dpl__who { display: flex; align-items: flex-end; gap: 0.7rem; margin-top: -2.1rem; min-width: 0; }
.dpl__who > div { min-width: 0; min-height: 4.1rem; padding-top: 1.7rem; }
.dpl__av { position: relative; width: 3.5rem; height: 3.5rem; border: 3px solid color-mix(in srgb, #0d1622 var(--dk), #fff); background-color: color-mix(in srgb, #1b2a3a var(--dk), #d8f3e7); font-size: 1.2rem; }
.dpl__who h3 { overflow: hidden; font-size: 1rem; font-weight: 800; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
.dpl__who div > span { display: block; overflow: hidden; color: var(--soft); font-size: 0.78rem; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.dpl__link { color: inherit; text-decoration: none; }
/* Kartın tamamı profile gider; düğmeler bunun üstünde kalır */
.dpl__link::after { content: ""; position: absolute; inset: 0; z-index: 1; border-radius: 1rem; }
.dpl .dpl__link:focus-visible { outline: 0; }
.dpl__link:focus-visible::after { outline: 2px solid var(--mint); outline-offset: -3px; }

.dpl__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; min-height: 1.9rem; color: var(--soft); }
.dpl__live { display: flex; align-items: center; gap: 0.4rem; min-width: 0; color: var(--mint); font-size: 0.82rem; font-weight: 700; }
.dpl__live span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dpl__live i { flex: none; width: 0.45rem; height: 0.45rem; border-radius: 50%; background: #34d399; }
.dpl__why { display: inline-flex; align-items: center; gap: 0.35rem; min-width: 0; padding: 0.25rem 0.65rem; border: 1px solid var(--edge); border-radius: 0.55rem; color: var(--mint); font-size: 0.8rem; font-weight: 750; line-height: 1.35; overflow-wrap: anywhere; }
.dpl__why--soft { border-color: var(--disc-line); color: var(--soft); }
.dpl__quote { color: var(--disc-ink); font-size: 0.84rem; line-height: 1.45; overflow-wrap: anywhere; }

.dpl__stats { display: flex; flex-wrap: wrap; gap: 0.45rem; }
.dpl__chip { position: relative; display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.35rem 0.7rem; overflow: hidden; border-radius: 0.55rem; font-size: 0.82rem; font-weight: 800; line-height: 1.3; font-variant-numeric: tabular-nums; }
.dpl__chip--plat { background: linear-gradient(120deg, #e0f2fe, #a5c9ee 55%, #dbeafe); color: #0c2d57; }
.dpl__chip--lv { background: linear-gradient(120deg, #fde68a, #f5b83d 55%, #fdeba8); color: #4a2f00; }
/* Metal üstünden geçen parlaklık */
.dpl__chip::after { content: ""; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 30%, rgb(255 255 255 / 0.9) 50%, transparent 70%); transform: translateX(-110%); animation: dpl-shine 3.6s ease-in-out infinite; }
.dpl__chip--lv::after { animation-delay: 0.35s; }
@keyframes dpl-shine { 45%, 100% { transform: translateX(110%); } }
.dpl__games > span { color: var(--soft); font-size: 0.78rem; font-weight: 600; }

.dpl__games { margin-top: auto; padding-top: 0.7rem; border-top: 1px solid var(--disc-line); }
.dpl__games ul { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.4rem; margin-top: 0.4rem; }
.dpl__games li { display: grid; place-items: center; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 0.45rem; background: rgb(148 163 184 / 0.14); }
.dpl__games img { width: 100%; height: 100%; object-fit: cover; }
.dpl__games small { display: -webkit-box; padding: 0.2rem; overflow: hidden; font-size: 0.68rem; font-weight: 700; line-height: 1.2; text-align: center; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }

.dpl__act { position: relative; z-index: 2; display: flex; gap: 0.4rem; }
.dpl__btn { display: inline-flex; flex: 1; align-items: center; justify-content: center; gap: 0.4rem; min-height: 2.75rem; padding: 0 0.9rem; border: 1px solid var(--disc-line); border-radius: 0.7rem; background: rgb(148 163 184 / 0.1); color: var(--disc-ink); font-size: 0.86rem; font-weight: 750; text-decoration: none; transition: background 0.15s; }
.dpl__btn:disabled { opacity: 0.55; cursor: progress; }
.dpl__btn--ok { border-color: var(--edge); background: var(--tint); color: var(--mint); }
.dpl__btn--ok:hover:not(:disabled) { background: var(--tint2); }
.dpl__btn--msg { border-color: rgb(96 165 250 / 0.4); background: rgb(59 130 246 / 0.16); color: color-mix(in oklab, #a5cdfd var(--ck), #1f5695); }
.dpl__btn--msg:hover { background: rgb(59 130 246 / 0.26); }
.dpl__more { display: grid; flex: none; place-items: center; width: 2.75rem; border: 1px solid var(--disc-line); border-radius: 0.7rem; background: none; color: var(--soft); }
.dpl__next { display: flex; width: min(100%, 18rem); margin: 1.25rem auto 0; }

.dpl__empty { display: grid; justify-items: center; gap: 0.6rem; padding: 2.5rem 1rem; border: 1px dashed var(--disc-line); border-radius: 1rem; color: var(--soft); font-size: 0.88rem; text-align: center; }
.dpl__empty strong { color: var(--disc-ink); font-size: 1rem; }

.dpl__card--skel { min-height: 26rem; }
.dpl__card--skel > * { display: block; border-radius: 0.5rem; background: rgb(148 163 184 / 0.14); animation: dpl-pulse 1.2s ease-in-out infinite alternate; }
.dpl__card--skel i { height: 6rem; margin: 0 -0.95rem; border-radius: 0; }
.dpl__card--skel b { height: 1.1rem; }
.dpl__card--skel b:nth-of-type(1) { width: 60%; }
.dpl__card--skel b:nth-of-type(2) { height: 2.3rem; }
.dpl__card--skel span { height: 2.75rem; margin-top: auto; }
@keyframes dpl-pulse { to { opacity: 0.45; } }

@media (max-width: 580px) {
  .dpl__tools { flex: 1 1 100%; }
  .dpl__plats button { width: 2.6rem; }
  .dpl__tabs { margin-inline: -1rem; padding-inline: 1rem; }
}
@media (prefers-reduced-motion: reduce) {
  .dpl__card, .dpl__card--skel > *, .dpl__chip::after, .dpl__banner span, .dpl__banner img { transition: none !important; animation: none; }
  .dpl__card:hover { transform: none; }
}
</style>
