<script setup lang="ts">
/**
 * Sırayla düello tahtası: aynı görsel herkese, sıra tek kişide (satranç gibi).
 * Tahmin ya da pas edince sıra karşıya geçer; her hamle anında iki ekranda da akışa düşer.
 * Süre dolunca sayfası açık olan biri `tick` ister, otomatik pası sunucu denetleyip yazar.
 * Saat sunucuya göre işler (`serverNow`): iki cihazın saati farklı olsa da geri sayım aynı.
 */
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import PixelGuessInput from "~/components/pixel/PixelGuessInput.vue";
import { DUEL_REVEAL_MS, DUEL_ROUNDS, DUEL_TURN_MS, PIXEL_MAX_TRIES, PIXEL_STEPS, type DuelMove, type DuelPlayer, type DuelSummary } from "~/utils/pixel/pixelHunt";

const props = defineProps<{ duel: DuelSummary; api: <T>(url: string, body?: Record<string, unknown>) => Promise<T>; token: () => Promise<string> }>();
const emit = defineEmits<{ update: [d: DuelSummary] }>();

const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const KIND = computed(() => {
  // Cevap gösterilirken biten turun türü
  const k = (revealing.value || !open.value ? last.value?.kind : props.duel.game?.kind) ?? props.duel.game?.kind ?? "game";
  return {
    game: { label: L("Oyun", "Game"), icon: "mdi-gamepad-variant-outline", tone: "#34d399" },
    film: { label: L("Film", "Movie"), icon: "mdi-movie-open-outline", tone: "#f87171" },
    series: { label: L("Dizi", "Series"), icon: "mdi-television-classic", tone: "#60a5fa" },
  }[k];
});

/* ---- saat ---- */
const skew = ref(0);
watch(() => props.duel.serverNow, (t) => (skew.value = t - Date.now()), { immediate: true });
const now = ref(Date.now());
const srv = computed(() => now.value + skew.value);
let clock: ReturnType<typeof setInterval> | undefined;
onMounted(() => (clock = setInterval(() => (now.value = Date.now()), 250)));
onBeforeUnmount(() => clearInterval(clock));

const g = computed(() => props.duel.game);
const open = computed(() => props.duel.status === "open" && !!g.value?.turn);
const last = computed(() => g.value?.rounds[g.value.rounds.length - 1] ?? null);
/** Tur az önce bitti: sonraki turun saati başlayana kadar cevap gösterilir */
const revealing = computed(() => open.value && !!last.value && !!g.value?.turnAt && srv.value < g.value.turnAt);
const myTurn = computed(() => open.value && g.value?.turn === props.duel.me && !revealing.value);
const left = computed(() => (g.value?.turnEndsAt ? Math.max(0, g.value.turnEndsAt - srv.value) : 0));
const secs = computed(() => Math.ceil(left.value / 1000));
const ring = computed(() => Math.min(1, left.value / DUEL_TURN_MS));
const revealLeft = computed(() => (g.value?.turnAt ? Math.max(0, Math.ceil((g.value.turnAt - srv.value) / 1000)) : 0));

const byUid = computed(() => new Map(props.duel.players.map((p) => [p.uid, p])));
const nameOf = (uid: string | null | undefined) => (!uid ? "" : uid === props.duel.me ? L("Sen", "You") : byUid.value.get(uid)?.name || L("Oyuncu", "Player"));
const turnPlayer = computed(() => (g.value?.turn ? byUid.value.get(g.value.turn) ?? null : null));
/** Takım düzeninde takım arkadaşının sırasında da "sıra bizde" */
const myTeam = computed(() => byUid.value.get(props.duel.me)?.team ?? 0);
const ourTurn = computed(() => open.value && !revealing.value && turnPlayer.value?.team === myTeam.value);

/* ---- görseller ---- */
/** Çerçeve görselin kendi oranında: afiş ya da kapak kırpılmadan tam görünür */
const ar = ref("3 / 4");
function onImg(e: Event) {
  const i = e.target as HTMLImageElement;
  if (i.naturalWidth && i.naturalHeight) ar.value = `${i.naturalWidth} / ${i.naturalHeight}`;
}
async function blob(url: string) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await props.token()}` } });
  if (!res.ok) throw new Error(String(res.status));
  return URL.createObjectURL(await res.blob());
}
const img = ref("");
const imgLoading = ref(true);
const revealImg = ref("");
const urls: string[] = [];
const keep = (u: string) => (urls.push(u), urls.length > 12 && URL.revokeObjectURL(urls.shift()!), u);
watch(
  () => (open.value ? `${props.duel.id}:${g.value!.round}:${g.value!.step}` : ""),
  async (key) => {
    if (!key) return;
    imgLoading.value = true;
    try {
      img.value = keep(await blob(`/api/pixel/image?duel=${props.duel.id}&s=${encodeURIComponent(key)}`));
    } catch {
      /* bir sonraki hamlede yeniden denenir */
    } finally {
      imgLoading.value = false;
    }
  },
  { immediate: true }
);
/** Biten turun tam görseli (cevap gösterilirken ve düello bitince özet için) */
const doneImgs = ref<Record<number, string>>({});
async function roundImg(r: number) {
  if (doneImgs.value[r]) return;
  try {
    doneImgs.value = { ...doneImgs.value, [r]: keep(await blob(`/api/pixel/image?duel=${props.duel.id}&round=${r}`)) };
  } catch {
    /* özet görselsiz kalır */
  }
}
watch(
  () => [g.value?.rounds.length ?? 0, props.duel.status] as const,
  ([n, status]) => {
    if (n > 0 && (revealing.value || status === "done")) void roundImg(n - 1);
    if (status === "done") for (let r = 0; r < n; r++) void roundImg(r);
  },
  { immediate: true }
);
watch(revealing, (v) => v && last.value && g.value && void roundImg(g.value.rounds.length - 1));
watch(() => (g.value ? doneImgs.value[g.value.rounds.length - 1] : ""), (u) => (revealImg.value = u || ""));
onBeforeUnmount(() => urls.forEach((u) => URL.revokeObjectURL(u)));

/* ---- hamle ---- */
const box = ref<InstanceType<typeof PixelGuessInput> | null>(null);
const busy = ref(false);
const err = ref("");
const shake = ref(0);
async function move(body: Record<string, unknown>) {
  if (busy.value || !myTurn.value) return;
  busy.value = true;
  err.value = "";
  try {
    const d = await props.api<DuelSummary>(`/api/pixel/duel/${props.duel.id}/move`, body);
    box.value?.clear();
    emit("update", d);
  } catch (e: any) {
    const m = e?.statusMessage || e?.data?.statusMessage;
    err.value =
      m === "not_your_turn" ? L("Sıra karşıya geçti.", "It's no longer your turn.")
      : m === "round_starting" ? L("Tur başlıyor, bir saniye.", "The round is starting.")
      : e?.statusCode === 429 ? L("Biraz yavaş, birkaç saniye bekle.", "Slow down a little.")
      : L("Gönderilemedi, tekrar dene.", "Couldn't send, try again.");
    if (m === "not_your_turn") void props.api<DuelSummary>(`/api/pixel/duel/${props.duel.id}`).then((d) => emit("update", d)).catch(() => {});
  } finally {
    busy.value = false;
  }
}

/* ---- süre dolunca otomatik pas ---- */
let ticked = "";
watch(left, (ms) => {
  if (!open.value || revealing.value || ms > 0 || !g.value) return;
  const key = `${g.value.round}:${g.value.step}:${g.value.turnAt}`;
  if (ticked === key) return;
  ticked = key;
  // Küçük pay: hamlesi yoldaysa önce o yetişsin
  setTimeout(() => {
    if (g.value && `${g.value.round}:${g.value.step}:${g.value.turnAt}` === key) {
      void props.api<DuelSummary>(`/api/pixel/duel/${props.duel.id}/tick`, {}).then((d) => emit("update", d)).catch(() => {});
    }
  }, 800);
});

/* ---- sıra sana gelince ---- */
watch(myTurn, (v, was) => {
  if (!v || was) return;
  if (import.meta.client) navigator.vibrate?.(60);
  setTimeout(() => box.value?.focus(), 50);
});
// Yanlış tahmin görselin sallanmasıyla belli olsun
watch(
  () => g.value?.moves.length ?? 0,
  (n, o) => {
    const m = g.value?.moves[n - 1];
    if (n > (o ?? 0) && m?.kind === "guess" && !m.ok) shake.value++;
  }
);

/* ---- akış ---- */
type Line = { key: string; icon: string; tone: "bad" | "pass" | "ok" | "time"; who: string; text: string; me: boolean };
function lineOf(m: DuelMove, i: number, r: number): Line {
  const who = nameOf(m.uid);
  const me = m.uid === props.duel.me;
  if (m.kind === "pass") return { key: `${r}-${i}`, icon: "mdi-debug-step-over", tone: "pass", who, text: L("pas geçti", me ? "passed" : "passed"), me };
  if (m.kind === "timeout") return { key: `${r}-${i}`, icon: "mdi-timer-off-outline", tone: "time", who, text: L("süreyi doldurdu, otomatik pas", "ran out of time, auto-pass"), me };
  if (m.ok) return { key: `${r}-${i}`, icon: "mdi-check-bold", tone: "ok", who, text: L(`bildi: ${m.text}`, `got it: ${m.text}`), me };
  return { key: `${r}-${i}`, icon: "mdi-close-thick", tone: "bad", who, text: L(`tahmin etti: ${m.text} · yanlış`, `guessed ${m.text} · wrong`), me };
}
/** Açık turun hamleleri (en yeni üstte); cevap gösterilirken biten turunki */
const feed = computed(() => {
  if (!g.value) return [];
  if (revealing.value && last.value) return last.value.moves.map((m, i) => lineOf(m, i, g.value!.round - 1)).reverse();
  return g.value.moves.map((m, i) => lineOf(m, i, g.value!.round)).reverse();
});

/* ---- skor ---- */
const sides = computed(() => {
  const out = new Map<number, DuelPlayer[]>();
  for (const p of props.duel.players) out.set(p.team, [...(out.get(p.team) || []), p]);
  return [...out.entries()].map(([team, players]) => ({
    team,
    players,
    total: players.reduce((a, p) => a + p.total, 0),
    mine: team === myTeam.value,
    turn: open.value && !revealing.value && players.some((p) => p.uid === g.value?.turn),
  }));
});
const best = computed(() => Math.max(...sides.value.map((s) => s.total)));
/** Tur hücresi: tarafın aldığı puan; açık tur işaretli */
function cell(ps: DuelPlayer[], r: number) {
  const won = ps.find((p) => (p.scores[r] ?? 0) > 0);
  if (won) return { cls: "ok", text: `+${won.scores[r]}` };
  if (ps.some((p) => p.scores[r] != null)) return { cls: "bad", text: "–" };
  if (open.value && g.value?.round === r) return { cls: "now", text: String(r + 1) };
  return { cls: "", text: String(r + 1) };
}

const outcome = computed(() => {
  if (props.duel.status !== "done" || props.duel.rank == null) return null;
  const mine = sides.value.find((s) => s.mine)?.total ?? 0;
  if (props.duel.rank === 1 && sides.value.some((s) => !s.mine && s.total === mine)) return "draw";
  return props.duel.rank === 1 ? "win" : "lose";
});
</script>

<template>
  <div class="pdb" :style="{ '--tone': KIND.tone }">
    <!-- Sıra şeridi -->
    <div v-if="open" class="pdb__turn" :data-k="revealing ? 'reveal' : myTurn ? 'me' : ourTurn ? 'team' : 'them'" aria-live="polite">
      <template v-if="revealing">
        <v-icon icon="mdi-flag-checkered" size="22" />
        <div class="pdb__turn-t">
          <strong>{{ last?.winner ? L(`${nameOf(last.winner)} bildi! +${last.points} puan`, `${nameOf(last.winner)} got it! +${last.points}`) : L("Bu turu kimse bilemedi", "Nobody got this one") }}</strong>
          <small>{{ L(`Tur ${(g?.round ?? 0) + 1} ${revealLeft} sn sonra başlıyor`, `Round ${(g?.round ?? 0) + 1} starts in ${revealLeft}s`) }}</small>
        </div>
      </template>
      <template v-else>
        <PanelUserAvatar v-if="turnPlayer" :src="turnPlayer.photo" :name="turnPlayer.name" :size="40" class="pdb__turn-av" />
        <div class="pdb__turn-t">
          <strong>{{ myTurn ? L("Sıra sende!", "Your turn!") : L(`Sıradaki: ${nameOf(g?.turn)}`, `${nameOf(g?.turn)}'s turn`) }}</strong>
          <small>{{ myTurn ? L(`Şimdi bilirsen +${g?.points} puan`, `Get it now for +${g?.points}`) : ourTurn ? L("Takım arkadaşın tahmin ediyor", "Your teammate is guessing") : L("Rakibin düşünüyor…", "Your opponent is thinking…") }}</small>
        </div>
        <div class="pdb__clock" :class="{ low: secs <= 10 }" :style="{ '--p': ring }" role="timer" :aria-label="L(`${secs} saniye`, `${secs} seconds`)">
          <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5" /><circle cx="18" cy="18" r="15.5" class="pdb__clock-bar" /></svg>
          <b>{{ secs }}</b>
        </div>
      </template>
    </div>
    <div v-else-if="duel.status === 'done'" class="pdb__final" :data-k="outcome">
      <v-icon :icon="outcome === 'win' ? 'mdi-trophy' : outcome === 'draw' ? 'mdi-handshake-outline' : 'mdi-flag-checkered'" size="24" />
      <strong>{{ outcome === "win" ? L("Düelloyu kazandın!", "You won the duel!") : outcome === "draw" ? L("Berabere bitti", "It's a draw") : L(`Düello bitti: ${duel.rank}. oldun`, `Duel over: you placed ${duel.rank}`) }}</strong>
    </div>
    <div v-else class="pdb__final" data-k="off">
      <v-icon icon="mdi-timer-sand-complete" size="22" />
      <strong>{{ L("Bu düellonun süresi doldu", "This duel has expired") }}</strong>
    </div>

    <div class="pdb__grid">
      <!-- Görsel -->
      <div class="pdb__art">
        <div :key="shake" class="pdb__frame" :style="{ aspectRatio: ar }" :class="{ 'pdb__frame--shake': shake > 0, 'pdb__frame--win': revealing && !!last?.winner }">
          <img v-if="revealing && revealImg" :src="revealImg" alt="" class="pdb__img" draggable="false" @load="onImg" />
          <img v-else-if="open && img" :src="img" alt="" class="pdb__img pdb__img--px" draggable="false" @load="onImg" />
          <img v-else-if="!open && last && doneImgs[(g?.rounds.length ?? 1) - 1]" :src="doneImgs[(g?.rounds.length ?? 1) - 1]" alt="" class="pdb__img" draggable="false" @load="onImg" />
          <span v-if="open && imgLoading && !revealing" class="pdb__spin"><v-progress-circular indeterminate size="28" width="3" /></span>
          <span class="pdb__chip pdb__chip--l"><v-icon :icon="KIND.icon" size="14" />{{ KIND.label }}</span>
          <span v-if="open" class="pdb__chip pdb__chip--r">{{ L("Tur", "Round") }} {{ Math.min((g?.round ?? 0) + (revealing ? 0 : 1), DUEL_ROUNDS) }}/{{ DUEL_ROUNDS }}</span>
          <div v-if="revealing && last" class="pdb__answer">
            <small>{{ L("Cevap", "Answer") }}</small>
            <b>{{ last.answer.name }}<i v-if="last.answer.year"> ({{ last.answer.year }})</i></b>
          </div>
          <div v-else-if="open" class="pdb__meter" :aria-label="L('Netlik', 'Clarity')">
            <i v-for="k in PIXEL_STEPS.length" :key="k" :class="{ on: k <= (g?.step ?? 0) + 1 }" />
          </div>
        </div>
      </div>

      <div class="pdb__side">
        <!-- Skor -->
        <div class="pdb__score" :class="{ 'pdb__score--two': sides.length === 2 }">
          <template v-for="(s, si) in sides" :key="s.team">
            <span v-if="si > 0 && sides.length === 2" class="pdb__vs" aria-hidden="true">VS</span>
            <div class="pdb__team" :class="{ 'is-me': s.mine, 'is-turn': s.turn, 'is-best': duel.status === 'done' && s.total === best }">
              <div class="pdb__team-top">
                <span class="pdb__avs">
                  <PanelUserAvatar v-for="p in s.players" :key="p.uid" :src="p.photo" :name="p.name" :size="30" :class="{ 'is-turn': open && !revealing && p.uid === g?.turn }" />
                </span>
                <span class="pdb__names">{{ s.players.map((p) => nameOf(p.uid)).join(" & ") }}</span>
                <b class="pdb__total">{{ s.total }}</b>
              </div>
              <div class="pdb__track">
                <span v-for="r in DUEL_ROUNDS" :key="r" :class="cell(s.players, r - 1).cls">{{ cell(s.players, r - 1).text }}</span>
              </div>
            </div>
          </template>
        </div>

        <!-- Tahmin -->
        <div v-if="open" class="pdb__guess">
          <PixelGuessInput
            v-if="g?.kind"
            ref="box"
            :kind="g.kind"
            :api="api"
            :busy="busy"
            :disabled="!myTurn"
            :placeholder="myTurn ? L(`${KIND.label} adını yaz…`, `Type the ${KIND.label.toLowerCase()} name…`) : revealing ? L('Yeni tur başlıyor…', 'New round starting…') : L(`Sıra ${nameOf(g?.turn)}, bekle…`, `Waiting for ${nameOf(g?.turn)}…`)"
            @guess="(x) => move(x)"
            @skip="move({ skip: true })"
          />
          <p v-if="err" class="pdb__err">{{ err }}</p>
          <p class="pdb__rule"><v-icon icon="mdi-information-outline" size="14" />{{ L(`Her yanlış ya da pas görseli netleştirir ve puanı bir düşürür. ${PIXEL_MAX_TRIES} hamlede kimse bilemezse tur boş geçer.`, `Every miss or pass sharpens the picture and drops the prize by one. If nobody gets it in ${PIXEL_MAX_TRIES} moves, the round is void.`) }}</p>
        </div>

        <!-- Akış -->
        <ol v-if="feed.length" class="pdb__feed" :aria-label="L('Hamleler', 'Moves')">
          <TransitionGroup name="pdb-line">
            <li v-for="(l, i) in feed" :key="l.key" :data-t="l.tone" :class="{ fresh: i === 0 && !revealing }">
              <v-icon :icon="l.icon" size="16" />
              <span><b>{{ l.who }}</b> {{ l.text }}</span>
            </li>
          </TransitionGroup>
        </ol>
        <p v-else-if="open && !revealing" class="pdb__empty">{{ L("Bu turda henüz hamle yok. İlk tahmin en çok puanı getirir.", "No moves yet this round. The first guess is worth the most.") }}</p>

        <!-- Düello özeti -->
        <ul v-if="duel.status !== 'open' && g?.rounds.length" class="pdb__recap">
          <li v-for="(r, i) in g.rounds" :key="i">
            <img v-if="doneImgs[i]" :src="doneImgs[i]" alt="" />
            <span v-else class="pdb__recap-ph" />
            <div>
              <b>{{ r.answer.name }}</b>
              <small>{{ r.winner ? L(`${nameOf(r.winner)} bildi · +${r.points}`, `${nameOf(r.winner)} got it · +${r.points}`) : L("Kimse bilemedi", "Nobody got it") }}</small>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pdb { --line: rgb(148 163 184 / 0.22); --soft: rgb(var(--v-theme-on-surface) / 0.62); display: grid; gap: 1rem; }

.pdb__turn { display: flex; align-items: center; gap: 0.85rem; padding: 0.8rem 1rem; border-radius: 16px; border: 1px solid var(--line); background: rgb(148 163 184 / 0.08); transition: background 0.3s, border-color 0.3s; }
.pdb__turn[data-k="me"] { border-color: rgb(52 211 153 / 0.55); background: linear-gradient(120deg, rgb(52 211 153 / 0.2), rgb(34 211 238 / 0.08)); animation: pdb-glow 1.6s ease-in-out infinite; }
.pdb__turn[data-k="team"] { border-color: rgb(52 211 153 / 0.35); background: rgb(52 211 153 / 0.08); }
.pdb__turn[data-k="them"] { border-color: rgb(167 139 250 / 0.35); background: rgb(167 139 250 / 0.08); }
.pdb__turn[data-k="reveal"] { border-color: rgb(251 191 36 / 0.45); background: rgb(251 191 36 / 0.1); color: #fbbf24; }
.pdb__turn-t { flex: 1; min-width: 0; display: grid; gap: 0.1rem; }
.pdb__turn-t strong { font-size: 1.05rem; font-weight: 900; color: rgb(var(--v-theme-on-surface)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pdb__turn-t small { font-size: 0.8rem; color: var(--soft); }
.pdb__clock { position: relative; flex: none; width: 3rem; height: 3rem; display: grid; place-items: center; }
.pdb__clock svg { position: absolute; inset: 0; transform: rotate(-90deg); }
.pdb__clock circle { fill: none; stroke: rgb(148 163 184 / 0.25); stroke-width: 3; }
.pdb__clock .pdb__clock-bar { stroke: #34d399; stroke-linecap: round; stroke-dasharray: 97.4; stroke-dashoffset: calc(97.4 * (1 - var(--p))); transition: stroke-dashoffset 0.25s linear, stroke 0.3s; }
.pdb__clock b { font-size: 0.95rem; font-weight: 900; }
.pdb__clock.low .pdb__clock-bar { stroke: #f87171; }
.pdb__clock.low b { color: #f87171; }

.pdb__final { display: flex; align-items: center; gap: 0.6rem; padding: 0.85rem 1rem; border-radius: 16px; font-size: 1rem; border: 1px solid var(--line); background: rgb(148 163 184 / 0.08); }
.pdb__final[data-k="win"] { color: #fbbf24; border-color: rgb(251 191 36 / 0.45); background: linear-gradient(120deg, rgb(251 191 36 / 0.16), transparent); }
.pdb__final[data-k="draw"] { color: #38bdf8; border-color: rgb(56 189 248 / 0.4); background: rgb(56 189 248 / 0.08); }
.pdb__final[data-k="lose"] { color: #f87171; border-color: rgb(248 113 113 / 0.35); background: rgb(248 113 113 / 0.07); }

.pdb__grid { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 1.3rem; align-items: start; }
.pdb__frame { position: relative; aspect-ratio: 3 / 4; max-height: 70vh; margin-inline: auto; border-radius: 18px; overflow: hidden; border: 1px solid var(--line); background: rgb(148 163 184 / 0.1); box-shadow: 0 24px 50px -28px color-mix(in srgb, var(--tone) 70%, transparent); transition: box-shadow 0.4s, border-color 0.4s; }
.pdb__frame--win { border-color: rgb(251 191 36 / 0.7); box-shadow: 0 0 0 3px rgb(251 191 36 / 0.25), 0 24px 50px -24px rgb(251 191 36 / 0.6); }
.pdb__frame--shake { animation: pdb-shake 0.4s; }
.pdb__img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; animation: pdb-in 0.35s ease; }
.pdb__img--px { image-rendering: pixelated; }
.pdb__spin { position: absolute; inset: 0; display: grid; place-items: center; background: rgb(0 0 0 / 0.25); }
.pdb__chip { position: absolute; top: 0.6rem; display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.25rem 0.6rem; border-radius: 999px; font-size: 0.72rem; font-weight: 800; color: #fff; background: rgb(0 0 0 / 0.55); backdrop-filter: blur(6px); }
.pdb__chip--l { left: 0.6rem; }
.pdb__chip--l .v-icon { color: var(--tone); }
.pdb__chip--r { right: 0.6rem; }
.pdb__meter { position: absolute; left: 0.7rem; right: 0.7rem; bottom: 0.7rem; display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; padding: 5px; border-radius: 999px; background: rgb(0 0 0 / 0.5); backdrop-filter: blur(6px); }
.pdb__meter i { height: 5px; border-radius: 999px; background: rgb(255 255 255 / 0.2); transition: background 0.3s; }
.pdb__meter i.on { background: var(--tone); }
.pdb__answer { position: absolute; left: 0; right: 0; bottom: 0; display: grid; gap: 0.1rem; padding: 2.2rem 0.9rem 0.9rem; color: #fff; background: linear-gradient(transparent, rgb(0 0 0 / 0.85)); animation: pdb-up 0.4s ease; }
.pdb__answer small { font-size: 0.68rem; font-weight: 900; letter-spacing: 0.1em; text-transform: uppercase; color: #fbbf24; }
.pdb__answer b { font-size: 1.1rem; font-weight: 900; line-height: 1.25; }
.pdb__answer i { font-style: normal; font-weight: 600; opacity: 0.75; }

.pdb__side { display: grid; gap: 0.9rem; min-width: 0; }
.pdb__score { display: grid; gap: 0.5rem; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
.pdb__score--two { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; }
.pdb__vs { font-size: 0.75rem; font-weight: 900; letter-spacing: 0.08em; color: var(--soft); }
.pdb__team { display: grid; gap: 0.5rem; padding: 0.65rem 0.75rem; border-radius: 14px; border: 1px solid var(--line); background: rgb(148 163 184 / 0.06); transition: border-color 0.3s, box-shadow 0.3s; }
.pdb__team.is-me { border-color: rgb(52 211 153 / 0.35); }
.pdb__team.is-turn { box-shadow: 0 0 0 2px rgb(52 211 153 / 0.45); }
.pdb__team.is-best { box-shadow: inset 0 0 0 1px rgb(251 191 36 / 0.55); }
.pdb__team-top { display: flex; align-items: center; gap: 0.5rem; min-width: 0; }
.pdb__avs { display: flex; flex: none; }
.pdb__avs > * + * { margin-left: -0.55rem; }
.pdb__avs :deep(.is-turn) { box-shadow: 0 0 0 2px #34d399; border-radius: 50%; }
.pdb__names { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.86rem; font-weight: 800; }
.pdb__total { font-size: 1.35rem; font-weight: 900; }
.pdb__track { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
.pdb__track span { display: grid; place-items: center; height: 1.45rem; border-radius: 7px; font-size: 0.72rem; font-weight: 800; color: rgb(var(--v-theme-on-surface) / 0.4); background: rgb(148 163 184 / 0.16); }
.pdb__track span.ok { color: #04140c; background: #34d399; }
.pdb__track span.bad { color: rgb(var(--v-theme-on-surface) / 0.55); background: rgb(148 163 184 / 0.24); }
.pdb__track span.now { color: #04140c; background: #fbbf24; }

.pdb__err { margin: 0.45rem 0 0; font-size: 0.82rem; color: #f87171; }
.pdb__rule { display: flex; gap: 0.35rem; align-items: flex-start; margin: 0.55rem 0 0; font-size: 0.76rem; color: var(--soft); }
.pdb__rule .v-icon { margin-top: 1px; }

.pdb__feed { position: relative; display: grid; gap: 0.35rem; margin: 0; padding: 0; list-style: none; max-height: 15rem; overflow: auto; }
.pdb__feed li { display: flex; align-items: flex-start; gap: 0.5rem; padding: 0.5rem 0.7rem; border-radius: 12px; border: 1px solid var(--line); font-size: 0.86rem; }
.pdb__feed li span { min-width: 0; overflow-wrap: anywhere; }
.pdb__feed li .v-icon { flex: none; margin-top: 2px; }
.pdb__feed li[data-t="bad"] .v-icon { color: #f87171; }
.pdb__feed li[data-t="pass"] { border-style: dashed; }
.pdb__feed li[data-t="pass"] .v-icon { color: #a78bfa; }
.pdb__feed li[data-t="time"] .v-icon { color: #fbbf24; }
.pdb__feed li[data-t="ok"] { border-color: rgb(52 211 153 / 0.5); background: rgb(52 211 153 / 0.1); }
.pdb__feed li[data-t="ok"] .v-icon { color: #34d399; }
.pdb__feed li.fresh { border-color: color-mix(in srgb, var(--tone) 55%, transparent); background: color-mix(in srgb, var(--tone) 8%, transparent); }
.pdb-line-enter-active { transition: opacity 0.35s, transform 0.35s; }
.pdb-line-enter-from { opacity: 0; transform: translateY(-8px); }
.pdb__empty { margin: 0; padding: 0.7rem 0.8rem; border-radius: 12px; border: 1px dashed var(--line); font-size: 0.84rem; color: var(--soft); }

.pdb__recap { display: grid; gap: 0.4rem; margin: 0; padding: 0; list-style: none; }
.pdb__recap li { display: flex; align-items: center; gap: 0.65rem; padding: 0.4rem; border-radius: 12px; border: 1px solid var(--line); }
.pdb__recap img, .pdb__recap-ph { flex: none; width: 2.4rem; height: 3.2rem; border-radius: 8px; object-fit: cover; background: rgb(148 163 184 / 0.16); }
.pdb__recap div { display: grid; min-width: 0; }
.pdb__recap b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.88rem; }
.pdb__recap small { font-size: 0.76rem; color: var(--soft); }

@keyframes pdb-shake { 20% { transform: translateX(-6px); } 40% { transform: translateX(6px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(3px); } }
@keyframes pdb-in { from { opacity: 0.4; filter: blur(2px); } }
@keyframes pdb-up { from { opacity: 0; transform: translateY(10px); } }
@keyframes pdb-glow { 50% { box-shadow: 0 0 0 4px rgb(52 211 153 / 0.12); } }
@media (max-width: 720px) {
  .pdb__grid { grid-template-columns: 1fr; gap: 0.9rem; }
  .pdb__art { width: 100%; max-width: 230px; margin: 0 auto; }
  .pdb__score--two { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 0.35rem; }
  .pdb__score--two .pdb__names { display: none; }
  .pdb__team { padding: 0.55rem; }
  .pdb__turn { position: sticky; top: 4.2rem; z-index: 3; backdrop-filter: blur(10px); background-color: rgb(var(--v-theme-surface) / 0.88); }
  .pdb__feed { max-height: 11rem; }
}
@media (prefers-reduced-motion: reduce) { .pdb__frame--shake, .pdb__img, .pdb__turn[data-k="me"], .pdb__answer { animation: none; } }
</style>
