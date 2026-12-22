<script setup lang="ts">
/**
 * Piksel Avı: günün görseli (herkese günde 1) ve arkadaş düellosu (2-6 kişi, 4 ve 6 kişide 2'li takımlar; 5 tur, sırayla;
 * açmak 7. seviye + ayda 10 hak).
 * ?duel=<id> ile açılırsa (bildirimden) o düellonun sırası açılır.
 */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import PixelBoard from "~/components/pixel/PixelBoard.vue";
import { DUEL_KINDS, DUEL_MAX_PLAYERS, DUEL_ROUNDS, duelTeams, PIXEL_MAX_TRIES, type DuelKind, type DuelSummary, type PixelMe, type PixelState } from "~/utils/pixel/pixelHunt";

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

onMounted(async () => {
  tick = setInterval(() => (now.value = Date.now()), 30_000);
  await refresh();
  const id = String(route.query.duel || "");
  if (id) void playDuel(id).catch(() => {});
});
onBeforeUnmount(() => clearInterval(tick));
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
        <PixelBoard v-if="playing.state" :key="playing.state.sid" :state="playing.state" :api="api" :token="token" @update="onDuelUpdate">
          <template #after>
            <button v-if="playing.duel.nextRound != null" type="button" class="pa__cta pa__cta--sm" @click="playDuel(playing.duel.id)">
              {{ L("Sonraki tur", "Next round") }}<v-icon icon="mdi-arrow-right" size="18" />
            </button>
            <p v-else class="pa__next">{{ playing.duel.status === "done" ? L("Düello bitti, sonuç aşağıda.", "Duel finished, see the result below.") : L("Sen bitirdin. Herkes oynayınca sonuç gelecek.", "You're done. The result arrives once everyone has played.") }}</p>
          </template>
        </PixelBoard>
        <p v-else class="pa__next">{{ L("Bu düelloda oynayacak tur kalmadı.", "No rounds left for you in this duel.") }}</p>
      </div>

      <div v-if="!me?.duels.length" class="pa__empty">
        <v-icon icon="mdi-sword-cross" size="32" />
        <p>{{ L("Henüz düellon yok.", "No duels yet.") }}</p>
      </div>
      <ul v-else class="pa__duels">
        <li v-for="d in me.duels" :key="d.id" class="pa__duel" :data-out="outcome(d) || d.status">
          <div class="pa__duel-top">
            <span class="pa__chip"><v-icon :icon="kindIcon(d.kind)" size="14" />{{ kindLabel(d.kind) }}</span>
            <span class="pa__chip">{{ d.teams ? L(`${d.players.length} kişi · 2'li takımlar`, `${d.players.length} players · teams of 2`) : L(`${d.players.length} kişi`, `${d.players.length} players`) }}</span>
            <span v-if="outcome(d)" class="pa__res" :data-k="outcome(d)">{{ outcome(d) === "win" ? L("Kazandın", "You won") : outcome(d) === "draw" ? L("Berabere", "Draw") : L(`${d.rank}. oldun`, `You placed ${d.rank}`) }}</span>
            <span v-else-if="d.status === 'expired'" class="pa__res">{{ L("Süresi doldu", "Expired") }}</span>
            <span v-else-if="d.nextRound == null" class="pa__res">{{ L("Diğerleri bekleniyor", "Waiting for others") }}</span>
            <button v-if="d.nextRound != null && d.status === 'open'" type="button" class="pa__cta pa__cta--sm" :disabled="opening === d.id" @click="playDuel(d.id)">
              {{ d.nextRound === 0 ? L("Oyna", "Play") : L(`Tur ${d.nextRound + 1}`, `Round ${d.nextRound + 1}`) }}
            </button>
          </div>
          <div class="pa__groups">
            <div v-for="g in groups(d)" :key="g.team" class="pa__group" :class="{ 'pa__group--me': g.mine }">
              <div v-for="p in g.players" :key="p.uid" class="pa__pl">
                <PanelUserAvatar :src="p.photo" :name="p.name" :size="28" />
                <span class="pa__pl-name">{{ p.uid === d.me ? L("Sen", "You") : p.name }}</span>
                <span class="pa__dots">
                  <i v-for="(s, i) in p.scores" :key="i" :class="s == null ? '' : s === -1 ? 'hid' : s > 0 ? 'ok' : 'bad'" />
                </span>
                <b>{{ p.total ?? "?" }}</b>
              </div>
              <div v-if="d.teams && g.total != null" class="pa__gt">{{ L("Takım", "Team") }} <b>{{ g.total }}</b></div>
            </div>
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
.pa { max-width: 980px; margin: 0 auto; padding: 1.5rem 1rem 3rem; --line: rgb(var(--v-theme-on-surface) / 0.1); --soft: rgb(var(--v-theme-on-surface) / 0.6); }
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

.pa__duel-play { padding: 1.1rem; border-radius: 20px; border: 1px solid rgb(167 139 250 / 0.35); background: rgb(var(--v-theme-on-surface) / 0.02); scroll-margin-top: 5rem; }
.pa__duel-head { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 1rem; font-weight: 900; }
.pa__round { padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.75rem; color: #a78bfa; background: rgb(167 139 250 / 0.14); }
.pa__x { margin-left: auto; display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 999px; color: inherit; }
.pa__x:hover { background: rgb(var(--v-theme-on-surface) / 0.08); }

.pa__duels { display: grid; gap: 0.7rem; margin: 0; padding: 0; list-style: none; }
.pa__duel { display: grid; gap: 0.75rem; padding: 0.9rem 1rem; border-radius: 16px; border: 1px solid var(--line); }
.pa__duel[data-out="win"] { background: linear-gradient(90deg, rgb(52 211 153 / 0.1), transparent 60%); }
.pa__duel[data-out="lose"] { background: linear-gradient(90deg, rgb(248 113 113 / 0.08), transparent 60%); }
.pa__duel-top { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
.pa__duel-top .pa__res, .pa__duel-top .pa__cta { margin-left: auto; }
.pa__chip { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; color: var(--soft); background: rgb(var(--v-theme-on-surface) / 0.06); }
.pa__groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.5rem; }
.pa__group { display: grid; gap: 0.35rem; padding: 0.55rem 0.65rem; border-radius: 12px; background: rgb(var(--v-theme-on-surface) / 0.03); border: 1px solid transparent; }
.pa__group--me { border-color: rgb(52 211 153 / 0.3); }
.pa__pl { display: flex; align-items: center; gap: 0.5rem; min-width: 0; }
.pa__pl-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.86rem; font-weight: 700; }
.pa__pl b { min-width: 1.4rem; text-align: right; font-weight: 900; }
.pa__gt { display: flex; justify-content: space-between; padding-top: 0.3rem; border-top: 1px solid var(--line); font-size: 0.78rem; color: var(--soft); }
.pa__gt b { color: rgb(var(--v-theme-on-surface)); }
.pa__dots { display: flex; gap: 3px; }
.pa__dots i { width: 12px; height: 5px; border-radius: 999px; background: rgb(var(--v-theme-on-surface) / 0.12); }
.pa__dots i.ok { background: #34d399; }
.pa__dots i.bad { background: #f87171; }
.pa__dots i.hid { background: rgb(167 139 250 / 0.7); }
.pa__res { font-size: 0.82rem; font-weight: 800; color: var(--soft); white-space: nowrap; }
.pa__res[data-k="win"] { color: #34d399; }
.pa__res[data-k="lose"] { color: #f87171; }
.pa__dh-t { display: inline-flex; align-items: center; gap: 0.35rem; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.pa__empty { display: grid; justify-items: center; gap: 0.5rem; padding: 2.5rem 1rem; text-align: center; color: var(--soft); border-radius: 18px; border: 1px dashed var(--line); }
.pa__empty p { margin: 0; }
.pa__skel { display: grid; grid-template-columns: 220px 1fr; gap: 1.2rem; }
.pa__skel i { height: 290px; border-radius: 18px; background: linear-gradient(90deg, rgb(var(--v-theme-on-surface) / 0.05), rgb(var(--v-theme-on-surface) / 0.1), rgb(var(--v-theme-on-surface) / 0.05)); background-size: 200% 100%; animation: pa-sh 1.3s linear infinite; }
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
  .pa__groups { grid-template-columns: 1fr; }
  .pa__kinds { grid-template-columns: repeat(2, 1fr); }
  .pa__duelbar .pa__cta { width: 100%; }
}
@media (prefers-reduced-motion: reduce) { .pa__intro-art span, .pa__skel i { animation: none; } }
</style>
