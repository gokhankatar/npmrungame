<script setup lang="ts">
/**
 * Piksel Avı: günün görseli (herkese günde 1) ve arkadaş düellosu (2-6 kişi, 4 ve 6 kişide 2'li takımlar; 5 tur, sırayla;
 * açmak 7. seviye + ayda 10 hak).
 * ?duel=<id> ile açılırsa (bildirimden) o düellonun sırası açılır.
 * Düello anlık: rakip hamle yapınca WebSocket ("pixel.duel") haberiyle liste ve açık düello yenilenir; bağlantı yoksa yoklanır.
 */
import { liveReady, onLive, useLiveConnection } from "~/utils/live/liveSocket";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import PixelBoard from "~/components/pixel/PixelBoard.vue";
import { DUEL_KINDS, DUEL_MAX_PLAYERS, DUEL_ROUNDS, duelTeams, PIXEL_MAX_TRIES, type DuelKind, type DuelPlayer, type DuelSummary, type PixelMe, type PixelState } from "~/utils/pixel/pixelHunt";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
useSeoMeta({ title: () => `${L("Piksel Avı", "Pixel Hunt")} | npmrungame`, robots: "noindex, nofollow" });

const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();
async function token() {
  await waitForAuth();
  return String((await $auth?.currentUser?.getIdToken?.()) || "");
}
async function api<T>(url: string, body?: Record<string, unknown>): Promise<T> {
  return (await $fetch(url, { method: body ? "POST" : "GET", body, headers: { Authorization: `Bearer ${await token()}` }, retry: 0 })) as T;
}

const route = useRoute();
const tab = ref<"daily" | "duels">(route.query.duel ? "duels" : "daily");
const me = ref<PixelMe | null>(null);
const loading = ref(true);
const failed = ref(false);
const daily = ref<PixelState | null>(null);
const starting = ref(false);

async function refresh() {
  try {
    me.value = await api<PixelMe>("/api/pixel/me");
    daily.value = me.value.daily;
    failed.value = false;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

async function startDaily() {
  if (starting.value) return;
  starting.value = true;
  try {
    daily.value = await api<PixelState>("/api/pixel/daily", {});
  } catch {
    failed.value = true;
  } finally {
    starting.value = false;
  }
}

/** Gece yarısına kalan süre (günün görseli yenilenir) */
const now = ref(Date.now());
let tick: ReturnType<typeof setInterval> | undefined;
const untilNext = computed(() => {
  const d = new Date(now.value);
  const ist = new Date(d.toLocaleString("en-US", { timeZone: "Europe/Istanbul" }));
  const left = Math.max(0, (24 * 3600 - (ist.getHours() * 3600 + ist.getMinutes() * 60 + ist.getSeconds())) * 1000);
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  return en.value ? `${h}h ${m}m` : `${h} sa ${m} dk`;
});

/* ---- düello ---- */
const playing = ref<{ duel: DuelSummary; state: PixelState | null } | null>(null);
const opening = ref("");

async function playDuel(id: string) {
  if (opening.value) return;
  opening.value = id;
  try {
    playing.value = await api<{ duel: DuelSummary; state: PixelState | null }>(`/api/pixel/duel/${id}`, {});
    await nextTick();
    document.querySelector(".pa__duel-play")?.scrollIntoView({ behavior: "smooth", block: "start" });
  } finally {
    opening.value = "";
  }
}
async function onDuelUpdate(s: PixelState) {
  if (!playing.value) return;
  playing.value = { ...playing.value, state: s };
  if (s.done) {
    playing.value = { ...playing.value, duel: await api<DuelSummary>(`/api/pixel/duel/${playing.value.duel.id}`) };
    void refresh();
  }
}

/** Bitince sıra ve sonuç etiketi */
function outcome(d: DuelSummary) {
  if (d.status !== "done" || d.rank == null) return null;
  const first = d.rank === 1;
  const tie = first && d.players.filter((p) => p.team !== myTeam(d)).some((p) => groupTotal(d, p.team) === groupTotal(d, myTeam(d)));
  return tie ? "draw" : first ? "win" : "lose";
}
const myTeam = (d: DuelSummary) => d.players.find((p) => p.uid === d.me)?.team ?? 0;
const groupTotal = (d: DuelSummary, team: number) => d.players.filter((p) => p.team === team).reduce((a, p) => a + (p.total ?? 0), 0);
/** Takım düzeninde ikili gruplar, değilse herkes tek başına */
const groups = (d: DuelSummary) => {
  const out = new Map<number, DuelSummary["players"]>();
  for (const p of d.players) out.set(p.team, [...(out.get(p.team) || []), p]);
  return [...out.entries()].map(([team, players]) => ({ team, players, total: d.status === "done" ? groupTotal(d, team) : null, mine: players.some((p) => p.uid === d.me) }));
};
/* ---- anlık takip ---- */
/** Son hamlesi bu kadar yeniyse "şu an oynuyor" */
const ACTIVE_MS = 2 * 60_000;
const POLL_MS = 6_000;
const isActive = (p: DuelPlayer) => !!p.live && !p.live.done && now.value - p.live.at < ACTIVE_MS;
/** Rakibin durumu (tahmin metni yok, yalnızca hangi turda kaçıncı denemede) */
function liveText(d: DuelSummary, p: DuelPlayer) {
  if (d.status === "done") return "";
  const played = p.scores.filter((x) => x != null).length;
  if (played >= DUEL_ROUNDS) return L("Bitirdi", "Finished");
  const l = p.live;
  if (!l) return played ? L(`${played}/${DUEL_ROUNDS} tur oynadı`, `${played}/${DUEL_ROUNDS} rounds played`) : L("Henüz başlamadı", "Not started yet");
  if (l.done) return L(`Tur ${l.round + 1} bitti`, `Round ${l.round + 1} done`);
  return L(`Tur ${l.round + 1} · ${(l.tries ?? 0) + 1}. tahmin`, `Round ${l.round + 1} · guess ${(l.tries ?? 0) + 1}`);
}
const others = (d: DuelSummary) => d.players.filter((p) => p.uid !== d.me);
/** Kartın sağ üstündeki tek satırlık durum */
function duelState(d: DuelSummary): { k: string; t: string } {
  const o = outcome(d);
  if (o === "win") return { k: "win", t: L("Kazandın", "You won") };
  if (o === "draw") return { k: "draw", t: L("Berabere", "Draw") };
  if (o === "lose") return { k: "lose", t: L(`${d.rank}. oldun`, `You placed ${d.rank}`) };
  if (d.status === "expired") return { k: "off", t: L("Süresi doldu", "Expired") };
  if (d.nextRound != null) return { k: "turn", t: L("Sıra sende", "Your turn") };
  if (others(d).some(isActive)) return { k: "live", t: L("Rakip şu an oynuyor", "Opponent is playing") };
  return { k: "wait", t: L("Rakip bekleniyor", "Waiting for opponent") };
}
/** Tur hücresi: grubun o turdaki puanı (takımda toplam) */
function roundClass(ps: DuelPlayer[], r: number) {
  const v = ps.map((p) => p.scores[r]);
  if (v.some((x) => x === -1)) return "hid";
  if (v.every((x) => x == null)) return "";
  const t = v.reduce<number>((a, x) => a + (x && x > 0 ? x : 0), 0);
  return t > 0 ? "ok" : "bad";
}
function roundText(ps: DuelPlayer[], r: number) {
  const v = ps.map((p) => p.scores[r]);
  if (v.some((x) => x === -1)) return "?";
  if (v.every((x) => x == null)) return String(r + 1);
  return String(v.reduce<number>((a, x) => a + (x && x > 0 ? x : 0), 0));
}

/** Haberler üst üste gelince tek okumada toplanır */
let syncTimer: ReturnType<typeof setTimeout> | undefined;
let syncing = false;
function liveSync(id?: string) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    if (syncing) return liveSync(id);
    syncing = true;
    try {
      const open = playing.value?.duel.id;
      const [, d] = await Promise.all([refresh(), open && (!id || id === open) ? api<DuelSummary>(`/api/pixel/duel/${open}`).catch(() => null) : null]);
      // Bu arada başka düello açıldıysa eskisinin cevabı yazılmaz
      if (d && playing.value?.duel.id === d.id) playing.value = { ...playing.value, duel: d };
    } finally {
      syncing = false;
    }
  }, 250);
}
const watching = computed(() => !!me.value?.duels.some((d) => d.status === "open"));
const kindLabel = (k: DuelKind) => ({ mix: L("Karışık", "Mixed"), game: L("Oyun", "Games"), film: L("Film", "Movies"), series: L("Dizi", "Series") })[k];
const kindIcon = (k: DuelKind) => ({ mix: "mdi-shuffle-variant", game: "mdi-gamepad-variant-outline", film: "mdi-movie-open-outline", series: "mdi-television-classic" })[k];

/* ---- davet ---- */
const inviteOpen = ref(false);
const friends = ref<{ uid: string; name: string; photo: string | null }[] | null>(null);
const inviteErr = ref("");
const inviting = ref(false);
/** Seçim sırası önemli: takımda ilk seçilen senin takım arkadaşın */
const chosen = ref<string[]>([]);
const duelKind = ref<DuelKind>("mix");
const teamsPreview = computed(() => duelTeams(chosen.value.length + 1));
function toggle(uid: string) {
  const i = chosen.value.indexOf(uid);
  if (i >= 0) chosen.value = chosen.value.filter((u) => u !== uid);
  else if (chosen.value.length < DUEL_MAX_PLAYERS - 1) chosen.value = [...chosen.value, uid];
}
/** Seçilen arkadaşın takımı (önizleme): 0 = seninle */
const previewTeam = (uid: string) => Math.floor((chosen.value.indexOf(uid) + 1) / 2);
async function openInvite() {
  inviteOpen.value = true;
  inviteErr.value = "";
  chosen.value = [];
  if (!friends.value) friends.value = await api<{ uid: string; name: string; photo: string | null }[]>("/api/pixel/friends").catch(() => []);
}
async function invite() {
  if (inviting.value || !chosen.value.length) return;
  inviting.value = true;
  inviteErr.value = "";
  try {
    const d = await api<DuelSummary>("/api/pixel/duel", { friends: chosen.value, kind: duelKind.value });
    inviteOpen.value = false;
    await refresh();
    await playDuel(d.id);
  } catch (e: any) {
    const m = e?.statusMessage || e?.data?.statusMessage;
    inviteErr.value = m === "no_rights" ? L("Bu ayki düello hakların bitti.", "No duels left this month.") : m === "level" ? L("Düello açmak için 7. seviye gerekiyor.", "You need level 7 to start duels.") : L("Düello açılamadı, tekrar dene.", "Couldn't start the duel, try again.");
  } finally {
    inviting.value = false;
  }
}

let offs: (() => void)[] = [];
let poll: ReturnType<typeof setInterval> | undefined;
onMounted(async () => {
  tick = setInterval(() => (now.value = Date.now()), 15_000);
  offs = [useLiveConnection(), onLive("pixel.duel", (m) => liveSync(String(m.id || ""))), onLive("ready", () => liveSync())];
  // Bağlantı yokken (ya da kurulamadıysa) açık düello varsa yokla
  poll = setInterval(() => {
    if (!liveReady.value && watching.value && document.visibilityState === "visible") liveSync();
  }, POLL_MS);
  await refresh();
  const id = String(route.query.duel || "");
  if (id) void playDuel(id).catch(() => {});
});
onBeforeUnmount(() => {
  clearInterval(tick);
  clearInterval(poll);
  clearTimeout(syncTimer);
  offs.forEach((f) => f());
});
</script>

<template>
  <div class="pa">
    <header class="pa__head">
      <PanelPageTitle :text="L('Piksel Avı', 'Pixel Hunt')" />
      <p class="pa__lead">{{ L("Pikselli görseldeki oyunu, filmi ya da diziyi bul. Her yanlış tahminde görsel biraz daha netleşir.", "Name the game, movie or series behind the pixels. Every miss makes the picture a little sharper.") }}</p>
    </header>

    <div class="pa__tabs" role="tablist">
      <button type="button" role="tab" :aria-selected="tab === 'daily'" :class="{ on: tab === 'daily' }" @click="tab = 'daily'">
        <v-icon icon="mdi-calendar-star" size="18" />{{ L("Günün görseli", "Daily picture") }}
      </button>
      <button type="button" role="tab" :aria-selected="tab === 'duels'" :class="{ on: tab === 'duels' }" @click="tab = 'duels'">
        <v-icon icon="mdi-sword-cross" size="18" />{{ L("Düellolar", "Duels") }}
        <b v-if="me?.duels.filter((d) => d.nextRound != null).length" class="pa__badge">{{ me.duels.filter((d) => d.nextRound != null).length }}</b>
      </button>
    </div>

    <div v-if="loading" class="pa__skel"><i /><i /></div>
    <div v-else-if="failed && !me" class="pa__empty">
      <v-icon icon="mdi-alert-circle-outline" size="32" />
      <p>{{ L("Şu an yüklenemedi.", "Couldn't load right now.") }}</p>
      <button type="button" class="pa__cta" @click="(loading = true), refresh()">{{ L("Tekrar dene", "Try again") }}</button>
    </div>

    <!-- Günün görseli -->
    <section v-else-if="tab === 'daily'" class="pa__panel">
      <div v-if="!daily" class="pa__intro">
        <div class="pa__intro-art" aria-hidden="true">
          <span v-for="i in 48" :key="i" :style="{ '--d': `${(i * 37) % 11 / 10}s`, '--o': ((i * 53) % 10) / 10 }" />
        </div>
        <div>
          <h2>{{ L("Bugünün görseli hazır", "Today's picture is ready") }}</h2>
          <ul class="pa__rules">
            <li><v-icon icon="mdi-numeric-6-circle-outline" size="18" />{{ L(`${PIXEL_MAX_TRIES} tahmin hakkın var; ilk denemede bilirsen ${PIXEL_MAX_TRIES} puan.`, `${PIXEL_MAX_TRIES} guesses; get it first try for ${PIXEL_MAX_TRIES} points.`) }}</li>
            <li><v-icon icon="mdi-blur-off" size="18" />{{ L("Her yanlışta görsel netleşir, puan bir azalır.", "Each miss sharpens the picture and costs a point.") }}</li>
            <li><v-icon icon="mdi-earth" size="18" />{{ L("Herkes aynı görseli oynar, gece yarısı yenilenir.", "Everyone gets the same picture; it changes at midnight.") }}</li>
          </ul>
          <button type="button" class="pa__cta" :disabled="starting" @click="startDaily">
            <v-icon icon="mdi-play" size="20" />{{ L("Oynamaya başla", "Start playing") }}
          </button>
        </div>
      </div>
      <template v-else>
        <PixelBoard :state="daily" :api="api" :token="token" @update="daily = $event">
          <template #after>
            <p class="pa__next"><v-icon icon="mdi-timer-sand" size="16" />{{ L(`Yeni görsel ${untilNext} sonra`, `Next picture in ${untilNext}`) }}</p>
            <button v-if="me?.duel.allowed" type="button" class="pa__ghost" @click="tab = 'duels'">
              <v-icon icon="mdi-sword-cross" size="16" />{{ L("Bir arkadaşınla düello yap", "Duel a friend") }}
            </button>
          </template>
        </PixelBoard>
      </template>
    </section>

    <!-- Düellolar -->
    <section v-else class="pa__panel">
      <div class="pa__duelbar">
        <div v-if="me?.duel.allowed" class="pa__quota">
          <strong>{{ me.duel.left }}</strong><span>/ {{ me.duel.limit }}</span>
          <small>{{ L("bu ayki düello hakkın", "duels left this month") }}</small>
        </div>
        <div v-else class="pa__lock">
          <v-icon icon="mdi-lock-outline" size="22" />
          <div>
            <strong>{{ L(`Düello açmak ${me?.duel.need}. seviyede`, `Starting duels unlocks at level ${me?.duel.need}`) }}</strong>
            <small>{{ L(`Şu an ${me?.level}. seviyedesin. Arkadaşların seni davet ederse yine oynayabilirsin.`, `You're level ${me?.level}. You can still play when a friend invites you.`) }}</small>
          </div>
        </div>
        <button v-if="me?.duel.allowed" type="button" class="pa__cta" :disabled="!me.duel.left" @click="openInvite">
          <v-icon icon="mdi-account-plus-outline" size="20" />{{ L("Arkadaşını davet et", "Invite a friend") }}
        </button>
      </div>

      <div v-if="playing" class="pa__duel-play">
        <div class="pa__duel-head">
          <span class="pa__dh-t"><v-icon :icon="kindIcon(playing.duel.kind)" size="16" />{{ L("Düello", "Duel") }} · {{ playing.duel.players.filter((p) => p.uid !== playing!.duel.me).map((p) => p.name).join(", ") }}</span>
          <span v-if="playing.state" class="pa__round">{{ L("Tur", "Round") }} {{ (playing.state.round ?? 0) + 1 }} / {{ DUEL_ROUNDS }}</span>
          <button type="button" class="pa__x" :aria-label="L('Kapat', 'Close')" @click="playing = null"><v-icon icon="mdi-close" size="18" /></button>
        </div>
        <div v-if="playing.duel.status === 'done'" class="pa__final" :data-k="outcome(playing.duel)">
          <v-icon :icon="outcome(playing.duel) === 'win' ? 'mdi-trophy' : outcome(playing.duel) === 'draw' ? 'mdi-handshake-outline' : 'mdi-flag-checkered'" size="22" />
          <strong>{{ outcome(playing.duel) === "win" ? L("Düelloyu kazandın!", "You won the duel!") : outcome(playing.duel) === "draw" ? L("Berabere bitti", "It's a draw") : L(`Düello bitti: ${playing.duel.rank}. oldun`, `Duel over: you placed ${playing.duel.rank}`) }}</strong>
        </div>
        <ul v-else class="pa__live" :aria-label="L('Rakipler', 'Opponents')">
          <li v-for="p in others(playing.duel)" :key="p.uid" :class="{ on: isActive(p) }">
            <PanelUserAvatar :src="p.photo" :name="p.name" :size="26" />
            <span class="pa__live-t"><b>{{ p.name }}</b><small><i v-if="isActive(p)" class="pa__pulse" />{{ liveText(playing.duel, p) }}</small></span>
          </li>
        </ul>
        <PixelBoard v-if="playing.state" :key="playing.state.sid" :state="playing.state" :api="api" :token="token" @update="onDuelUpdate">
          <template #after>
            <button v-if="playing.duel.nextRound != null" type="button" class="pa__cta pa__cta--sm" @click="playDuel(playing.duel.id)">
              {{ L("Sonraki tur", "Next round") }}<v-icon icon="mdi-arrow-right" size="18" />
            </button>
            <p v-else class="pa__next">{{ playing.duel.status === "done" ? L("Düello bitti, sonuç aşağıda.", "Duel finished, see the result below.") : L("Sen bitirdin. Herkes oynayınca sonuç gelecek.", "You're done. The result arrives once everyone has played.") }}</p>
          </template>
        </PixelBoard>
        <div v-else-if="playing.duel.status !== 'done'" class="pa__wait">
          <v-icon icon="mdi-timer-sand" size="22" />
          <div>
            <strong>{{ L("Sen 5 turu bitirdin", "You've played all 5 rounds") }}</strong>
            <small>{{ L("Rakiplerin oynadıkça burada canlı görürsün; herkes bitirince sonuç kendiliğinden açılır.", "Watch your opponents live here; the result opens by itself once everyone is done.") }}</small>
          </div>
        </div>
      </div>

      <div v-if="!me?.duels.length" class="pa__empty">
        <v-icon icon="mdi-sword-cross" size="32" />
        <p>{{ L("Henüz düellon yok.", "No duels yet.") }}</p>
      </div>
      <ul v-else class="pa__duels">
        <li v-for="d in me.duels" :key="d.id" class="pa__duel" :data-out="outcome(d) || d.status" :class="{ 'pa__duel--turn': d.nextRound != null && d.status === 'open', 'pa__duel--open': playing?.duel.id === d.id }">
          <div class="pa__duel-top">
            <span class="pa__chip"><v-icon :icon="kindIcon(d.kind)" size="14" />{{ kindLabel(d.kind) }}</span>
            <span class="pa__chip"><v-icon icon="mdi-account-multiple-outline" size="14" />{{ d.teams ? L(`${d.players.length} kişi · 2'li takım`, `${d.players.length} · teams of 2`) : L(`${d.players.length} kişi`, `${d.players.length} players`) }}</span>
            <span class="pa__state" :data-k="duelState(d).k"><i v-if="duelState(d).k === 'live'" class="pa__pulse" />{{ duelState(d).t }}</span>
          </div>

          <div class="pa__sides" :class="{ 'pa__sides--two': groups(d).length === 2 }">
            <template v-for="(g, gi) in groups(d)" :key="g.team">
              <span v-if="gi > 0 && groups(d).length === 2" class="pa__vs" aria-hidden="true">VS</span>
              <div class="pa__side" :class="{ 'pa__side--me': g.mine, 'pa__side--win': d.status === 'done' && g.total === Math.max(...groups(d).map((x) => x.total ?? 0)) }">
                <div v-for="p in g.players" :key="p.uid" class="pa__pl">
                  <PanelUserAvatar :src="p.photo" :name="p.name" :size="34" />
                  <span class="pa__pl-name">
                    {{ p.uid === d.me ? L("Sen", "You") : p.name }}
                    <small v-if="p.uid !== d.me && liveText(d, p)" :class="{ on: isActive(p) }"><i v-if="isActive(p)" class="pa__pulse" />{{ liveText(d, p) }}</small>
                    <small v-else-if="p.uid === d.me && d.status === 'open'">{{ d.nextRound == null ? L("5 turu bitirdin", "All 5 rounds done") : L(`${d.nextRound}/${DUEL_ROUNDS} tur`, `${d.nextRound}/${DUEL_ROUNDS} rounds`) }}</small>
                  </span>
                  <b class="pa__total">{{ p.total ?? "?" }}</b>
                </div>
                <div class="pa__track" :aria-label="L('Tur puanları', 'Round scores')">
                  <span v-for="r in DUEL_ROUNDS" :key="r" :class="roundClass(g.players, r - 1)" :title="L(`Tur ${r}`, `Round ${r}`)">{{ roundText(g.players, r - 1) }}</span>
                </div>
                <div v-if="d.teams && g.total != null" class="pa__gt">{{ L("Takım toplamı", "Team total") }} <b>{{ g.total }}</b></div>
              </div>
            </template>
          </div>

          <div v-if="d.nextRound != null && d.status === 'open'" class="pa__duel-foot">
            <span>{{ d.nextRound === 0 ? L("Düello seni bekliyor", "The duel is waiting for you") : L(`Sıradaki: Tur ${d.nextRound + 1} / ${DUEL_ROUNDS}`, `Next: round ${d.nextRound + 1} / ${DUEL_ROUNDS}`) }}</span>
            <button type="button" class="pa__cta pa__cta--sm" :disabled="opening === d.id" @click="playDuel(d.id)">
              <v-icon icon="mdi-play" size="18" />{{ d.nextRound === 0 ? L("Oyna", "Play") : L("Devam et", "Continue") }}
            </button>
          </div>
        </li>
      </ul>
    </section>

    <v-dialog v-model="inviteOpen" max-width="460" scrollable>
      <div class="pa__dlg">
        <h3>{{ L("Düello kur", "Set up a duel") }}</h3>
        <p>{{ L("1-5 arkadaş seç. Herkes aynı 5 görseli oynar. 4 ya da 6 kişide 2'li takımlar kurulur; ilk seçtiğin senin takım arkadaşın olur. Bir hak harcanır.", "Pick 1-5 friends. Everyone plays the same 5 pictures. With 4 or 6 players you play in teams of 2; your first pick is your teammate. Uses one duel.") }}</p>

        <span class="pa__lbl">{{ L("Alan", "Category") }}</span>
        <div class="pa__kinds">
          <button v-for="k in DUEL_KINDS" :key="k" type="button" :class="{ on: duelKind === k }" @click="duelKind = k">
            <v-icon :icon="kindIcon(k)" size="16" />{{ kindLabel(k) }}
          </button>
        </div>

        <span class="pa__lbl">{{ L("Oyuncular", "Players") }} <small>{{ chosen.length + 1 }} / {{ DUEL_MAX_PLAYERS }}</small></span>
        <div v-if="!friends" class="pa__skel pa__skel--sm"><i /></div>
        <p v-else-if="!friends.length" class="pa__next">{{ L("Önce arkadaş eklemelisin.", "Add some friends first.") }}</p>
        <ul v-else class="pa__friends">
          <li v-for="f in friends" :key="f.uid">
            <button type="button" :class="{ on: chosen.includes(f.uid) }" :disabled="!chosen.includes(f.uid) && chosen.length >= DUEL_MAX_PLAYERS - 1" @click="toggle(f.uid)">
              <PanelUserAvatar :src="f.photo" :name="f.name" :size="32" /><span class="pa__fname">{{ f.name }}</span>
              <span v-if="chosen.includes(f.uid) && teamsPreview" class="pa__team" :data-t="previewTeam(f.uid)">{{ previewTeam(f.uid) === 0 ? L("Takımın", "Your team") : L(`Takım ${previewTeam(f.uid) + 1}`, `Team ${previewTeam(f.uid) + 1}`) }}</span>
              <v-icon :icon="chosen.includes(f.uid) ? 'mdi-checkbox-marked-circle' : 'mdi-checkbox-blank-circle-outline'" size="20" />
            </button>
          </li>
        </ul>
        <p v-if="chosen.length" class="pa__next">{{ teamsPreview ? L(`${(chosen.length + 1) / 2} takım, ikişer kişi`, `${(chosen.length + 1) / 2} teams of two`) : L("Herkes kendi adına yarışır", "Everyone plays for themselves") }}</p>
        <p v-if="inviteErr" class="pa__err">{{ inviteErr }}</p>
        <button type="button" class="pa__cta pa__dlg-go" :disabled="inviting || !chosen.length" @click="invite">
          <v-progress-circular v-if="inviting" indeterminate size="18" width="2" />
          <v-icon v-else icon="mdi-sword-cross" size="18" />{{ L("Düelloyu başlat", "Start the duel") }}
        </button>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.pa { max-width: 980px; margin: 0 auto; padding: 1.5rem 1rem 3rem; --line: rgb(148 163 184 / 0.2); --soft: rgb(var(--v-theme-on-surface) / 0.6); }
.pa__lead { margin: 0.35rem 0 0; color: var(--soft); font-size: 0.92rem; }
.pa__tabs { display: flex; gap: 0.4rem; margin: 1.2rem 0; padding: 0.3rem; width: fit-content; border-radius: 14px; border: 1px solid var(--line); }
.pa__tabs button { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.55rem 1rem; border-radius: 10px; font-weight: 800; font-size: 0.9rem; color: var(--soft); transition: background 0.2s, color 0.2s; }
.pa__tabs button.on { color: #04140c; background: linear-gradient(135deg, #34d399, #22d3ee); }
.pa__badge { min-width: 1.2rem; padding: 0 0.35rem; border-radius: 999px; font-size: 0.7rem; color: #fff; background: #f43f5e; }

.pa__panel { display: grid; gap: 1.2rem; }
.pa__intro { display: grid; grid-template-columns: 220px 1fr; gap: 1.6rem; align-items: center; padding: 1.4rem; border-radius: 20px; border: 1px solid var(--line); background: linear-gradient(135deg, rgb(52 211 153 / 0.08), transparent 60%); }
.pa__intro h2 { margin: 0 0 0.6rem; font-size: 1.3rem; font-weight: 900; }
.pa__intro-art { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; aspect-ratio: 3 / 4; padding: 6px; border-radius: 16px; background: rgb(var(--v-theme-on-surface) / 0.05); }
.pa__intro-art span { border-radius: 4px; background: linear-gradient(135deg, #34d399, #22d3ee 60%, #a78bfa); opacity: calc(0.15 + var(--o) * 0.6); animation: pa-px 2.4s ease-in-out var(--d) infinite alternate; }
.pa__rules { display: grid; gap: 0.45rem; margin: 0 0 1.1rem; padding: 0; list-style: none; font-size: 0.9rem; color: var(--soft); }
.pa__rules li { display: flex; gap: 0.5rem; align-items: flex-start; }
.pa__rules .v-icon { color: #34d399; margin-top: 1px; }

.pa__cta { display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem; height: 2.8rem; padding: 0 1.3rem; border-radius: 12px; font-weight: 900; color: #04140c; background: linear-gradient(135deg, #34d399, #22d3ee); transition: filter 0.2s, opacity 0.2s; }
.pa__cta:hover:not(:disabled) { filter: brightness(1.1); }
.pa__cta:disabled { opacity: 0.45; cursor: not-allowed; }
.pa__cta--sm { height: 2.3rem; padding: 0 0.95rem; font-size: 0.85rem; }
.pa__ghost { display: inline-flex; align-items: center; gap: 0.35rem; margin-top: 0.6rem; padding: 0.45rem 0.85rem; border-radius: 999px; border: 1px solid var(--line); font-weight: 700; font-size: 0.82rem; color: inherit; }
.pa__next { display: flex; align-items: center; gap: 0.35rem; margin: 0.7rem 0 0; font-size: 0.84rem; color: var(--soft); }

.pa__duelbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; padding: 1rem 1.2rem; border-radius: 18px; border: 1px solid var(--line); background: linear-gradient(135deg, rgb(167 139 250 / 0.1), transparent 60%); }
.pa__quota { display: flex; align-items: baseline; gap: 0.35rem; flex-wrap: wrap; }
.pa__quota strong { font-size: 2rem; font-weight: 900; color: #a78bfa; line-height: 1; }
.pa__quota span { font-weight: 800; color: var(--soft); }
.pa__quota small { width: 100%; color: var(--soft); }
.pa__lock { display: flex; gap: 0.75rem; align-items: center; }
.pa__lock .v-icon { color: #fbbf24; }
.pa__lock div { display: grid; gap: 0.15rem; }
.pa__lock small { color: var(--soft); }

.pa__duel-play { padding: 1.1rem; border-radius: 20px; border: 1px solid rgb(167 139 250 / 0.35); background: rgb(148 163 184 / 0.12); scroll-margin-top: 5rem; }
.pa__duel-head { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 1rem; font-weight: 900; }
.pa__round { padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.75rem; color: #a78bfa; background: rgb(167 139 250 / 0.14); }
.pa__x { margin-left: auto; display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 999px; color: inherit; }
.pa__x:hover { background: rgb(148 163 184 / 0.18); }

.pa__duels { display: grid; gap: 0.7rem; margin: 0; padding: 0; list-style: none; }
.pa__duel { display: grid; gap: 0.9rem; padding: 1rem 1.1rem; border-radius: 18px; border: 1px solid var(--line); background: rgb(148 163 184 / 0.04); transition: border-color 0.25s; }
.pa__duel--turn { border-color: rgb(52 211 153 / 0.4); background: linear-gradient(135deg, rgb(52 211 153 / 0.07), transparent 55%); }
.pa__duel--open { border-color: rgb(167 139 250 / 0.5); }
.pa__duel[data-out="win"] { border-color: rgb(251 191 36 / 0.35); background: linear-gradient(135deg, rgb(251 191 36 / 0.08), transparent 55%); }
.pa__duel[data-out="lose"] { background: linear-gradient(135deg, rgb(248 113 113 / 0.06), transparent 55%); }
.pa__duel-top { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
.pa__state { margin-left: auto; display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.25rem 0.7rem; border-radius: 999px; font-size: 0.76rem; font-weight: 800; color: var(--soft); background: rgb(148 163 184 / 0.16); white-space: nowrap; }
.pa__state[data-k="turn"] { color: #04140c; background: linear-gradient(135deg, #34d399, #22d3ee); }
.pa__state[data-k="live"] { color: #34d399; background: rgb(52 211 153 / 0.12); }
.pa__state[data-k="win"] { color: #fbbf24; background: rgb(251 191 36 / 0.14); }
.pa__state[data-k="lose"] { color: #f87171; background: rgb(248 113 113 / 0.12); }
.pa__state[data-k="draw"] { color: #38bdf8; background: rgb(56 189 248 / 0.12); }
.pa__sides { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 0.6rem; align-items: stretch; }
.pa__sides--two { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); }
.pa__vs { align-self: center; font-size: 0.78rem; font-weight: 900; letter-spacing: 0.08em; color: var(--soft); }
.pa__side { display: grid; gap: 0.55rem; align-content: start; padding: 0.7rem 0.8rem; border-radius: 14px; border: 1px solid var(--line); background: rgb(148 163 184 / 0.05); }
.pa__side--me { border-color: rgb(52 211 153 / 0.3); }
.pa__side--win { box-shadow: inset 0 0 0 1px rgb(251 191 36 / 0.45); }
.pa__pl { display: flex; align-items: center; gap: 0.55rem; min-width: 0; }
.pa__total { min-width: 1.6rem; text-align: right; font-size: 1.25rem; font-weight: 900; }
.pa__track { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
.pa__track span { display: grid; place-items: center; height: 1.5rem; border-radius: 7px; font-size: 0.72rem; font-weight: 800; color: rgb(var(--v-theme-on-surface) / 0.35); background: rgb(148 163 184 / 0.16); }
.pa__track span.ok { color: #04140c; background: #34d399; }
.pa__track span.bad { color: #fff; background: rgb(248 113 113 / 0.75); }
.pa__track span.hid { color: #fff; background: rgb(167 139 250 / 0.55); }
.pa__gt { display: flex; justify-content: space-between; padding-top: 0.4rem; border-top: 1px solid var(--line); font-size: 0.78rem; color: var(--soft); }
.pa__duel-foot { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; flex-wrap: wrap; padding-top: 0.2rem; font-size: 0.86rem; font-weight: 700; color: var(--soft); }
.pa__wait { display: flex; align-items: center; gap: 0.75rem; padding: 0.9rem 1rem; border-radius: 14px; color: #a78bfa; background: rgb(167 139 250 / 0.08); border: 1px dashed rgb(167 139 250 / 0.35); }
.pa__wait div { display: grid; gap: 0.15rem; }
.pa__wait strong { color: rgb(var(--v-theme-on-surface)); font-size: 0.92rem; }
.pa__wait small { color: var(--soft); font-size: 0.8rem; }
.pa__chip { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; color: var(--soft); background: rgb(148 163 184 / 0.16); }
.pa__pl-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.86rem; font-weight: 700; }
.pa__pl-name small { display: flex; align-items: center; gap: 0.3rem; font-size: 0.72rem; font-weight: 600; color: var(--soft); }
.pa__pl-name small.on { color: #34d399; }
.pa__live { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0 0 0.9rem; padding: 0; list-style: none; }
.pa__live li { display: flex; align-items: center; gap: 0.5rem; min-width: 0; padding: 0.4rem 0.75rem 0.4rem 0.4rem; border-radius: 999px; border: 1px solid var(--line); transition: border-color 0.3s, background 0.3s; }
.pa__live li.on { border-color: rgb(52 211 153 / 0.45); background: rgb(52 211 153 / 0.07); }
.pa__live-t { display: grid; min-width: 0; line-height: 1.2; }
.pa__live-t b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.82rem; }
.pa__live-t small { display: flex; align-items: center; gap: 0.3rem; font-size: 0.72rem; color: var(--soft); }
.pa__live li.on small { color: #34d399; }
.pa__pulse { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #34d399; animation: pa-pulse 1.4s ease-in-out infinite; }
@keyframes pa-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.35; transform: scale(0.7); } }
@media (prefers-reduced-motion: reduce) { .pa__pulse { animation: none; } }
.pa__final { display: flex; align-items: center; gap: 0.6rem; margin: 0 0 0.9rem; padding: 0.75rem 1rem; border-radius: 14px; font-size: 0.95rem; border: 1px solid rgb(148 163 184 / 0.3); background: rgb(148 163 184 / 0.08); }
.pa__final[data-k="win"] { color: #fbbf24; border-color: rgb(251 191 36 / 0.45); background: rgb(251 191 36 / 0.1); }
.pa__final[data-k="draw"] { color: #38bdf8; border-color: rgb(56 189 248 / 0.4); background: rgb(56 189 248 / 0.08); }
.pa__gt b { color: rgb(var(--v-theme-on-surface)); }
.pa__res { font-size: 0.82rem; font-weight: 800; color: var(--soft); white-space: nowrap; }
.pa__res[data-k="win"] { color: #34d399; }
.pa__res[data-k="lose"] { color: #f87171; }
.pa__dh-t { display: inline-flex; align-items: center; gap: 0.35rem; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.pa__empty { display: grid; justify-items: center; gap: 0.5rem; padding: 2.5rem 1rem; text-align: center; color: var(--soft); border-radius: 18px; border: 1px dashed var(--line); }
.pa__empty p { margin: 0; }
.pa__skel { display: grid; grid-template-columns: 220px 1fr; gap: 1.2rem; }
.pa__skel i { height: 290px; border-radius: 18px; background: linear-gradient(90deg, rgb(148 163 184 / 0.15), rgb(var(--v-theme-on-surface) / 0.1), rgb(148 163 184 / 0.15)); background-size: 200% 100%; animation: pa-sh 1.3s linear infinite; }
.pa__skel--sm { grid-template-columns: 1fr; }
.pa__skel--sm i { height: 3rem; }

.pa__dlg { max-height: 88vh; overflow: auto; padding: 1.3rem; border-radius: 20px; border: 1px solid var(--line, rgb(255 255 255 / 0.1)); background: rgb(var(--v-theme-surface)); }
.pa__dlg h3 { margin: 0; font-size: 1.1rem; font-weight: 900; }
.pa__dlg > p { margin: 0.35rem 0 1rem; font-size: 0.86rem; color: rgb(var(--v-theme-on-surface) / 0.6); }
.pa__friends { display: grid; gap: 0.35rem; max-height: 22rem; overflow: auto; margin: 0; padding: 0; list-style: none; }
.pa__friends button { display: flex; align-items: center; gap: 0.65rem; width: 100%; padding: 0.5rem 0.7rem; border-radius: 12px; font-weight: 700; color: inherit; text-align: left; }
.pa__friends .pa__fname { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pa__friends button:hover:not(:disabled) { background: rgb(167 139 250 / 0.12); }
.pa__friends button.on { background: rgb(167 139 250 / 0.16); }
.pa__friends button.on > .v-icon { color: #a78bfa; }
.pa__friends button:disabled { opacity: 0.4; }
.pa__team { padding: 0.1rem 0.5rem; border-radius: 999px; font-size: 0.7rem; font-weight: 800; color: #04140c; background: #34d399; }
.pa__team[data-t="1"] { background: #fbbf24; }
.pa__team[data-t="2"] { background: #60a5fa; }
.pa__lbl { display: flex; align-items: baseline; gap: 0.4rem; margin: 0.4rem 0 0.45rem; font-size: 0.75rem; font-weight: 900; letter-spacing: 0.06em; text-transform: uppercase; color: rgb(var(--v-theme-on-surface) / 0.55); }
.pa__lbl small { font-weight: 700; letter-spacing: 0; }
.pa__kinds { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.35rem; margin-bottom: 0.6rem; }
.pa__kinds button { display: inline-flex; align-items: center; justify-content: center; gap: 0.3rem; padding: 0.5rem 0.3rem; border-radius: 10px; border: 1px solid rgb(var(--v-theme-on-surface) / 0.12); font-size: 0.8rem; font-weight: 800; color: inherit; }
.pa__kinds button.on { color: #04140c; border-color: transparent; background: linear-gradient(135deg, #34d399, #22d3ee); }
.pa__dlg-go { width: 100%; margin-top: 0.9rem; }
.pa__err { margin: 0.6rem 0 0; color: #f87171; font-size: 0.84rem; }

@keyframes pa-px { to { opacity: calc(0.25 + (1 - var(--o)) * 0.65); } }
@keyframes pa-sh { to { background-position: -200% 0; } }
@media (max-width: 720px) {
  .pa { padding: 1rem 0.75rem 2rem; }
  .pa__tabs { width: 100%; }
  .pa__tabs button { flex: 1; justify-content: center; padding: 0.55rem 0.5rem; font-size: 0.84rem; }
  .pa__intro { grid-template-columns: 1fr; padding: 1rem; }
  .pa__intro-art { max-width: 160px; margin: 0 auto; }
  .pa__skel { grid-template-columns: 1fr; }
  .pa__sides, .pa__sides--two { grid-template-columns: 1fr; }
  .pa__vs { justify-self: center; margin: -0.2rem 0; }
  .pa__duel-foot .pa__cta { width: 100%; }
  .pa__kinds { grid-template-columns: repeat(2, 1fr); }
  .pa__duelbar .pa__cta { width: 100%; }
}
@media (prefers-reduced-motion: reduce) { .pa__intro-art span, .pa__skel i { animation: none; } }
</style>
