<script setup lang="ts">
/**
 * Oyun hediyesi kampanyası, herkese açık sayfa (giriş gerekmez): geri sayım, ödül oyunları, katılım,
 * sayfalı canlı sıralama (rozet puanı), nasıl katılınır ve kurallar. Girişliysen kendi satırın vurgulanır.
 * Site sahibi sıralamada katılımcıyı eleyebilir ya da geri alabilir.
 */
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { GIFT_ENDS_AT, GIFT_GAMES, GIFT_PAGE_SIZE, REF_CAMPAIGN_CODE, REF_MEMBER_CODE, REF_MIN_PLAYERS, type GiftBoard, type PublicGiftBoard } from "~/utils/referral/referral";

definePageMeta({ layout: false });

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
useSeoMeta({
  title: () => L("Oyun hediyesi: kayıt koduyla gel, oyununu kazan | npmrungame", "Game giveaway: join with a code, win your game | npmrungame"),
  description: () =>
    L(
      "npmrungame'e NPMRUN koduyla kayıt ol, rozet puanı topla; 31 Ocak 2027'de zirvedeki oyuncu Metro 2039, Tomb Raider: Legacy of Atlantis ve Fable arasından birini kazanır.",
      "Sign up to npmrungame with code NPMRUN and earn badge XP; on 31 January 2027 the top player wins Metro 2039, Tomb Raider: Legacy of Atlantis or Fable."
    ),
});

const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();

/* ---------- Veri ---------- */
const real = ref<PublicGiftBoard | null>(null);
const loading = ref(true);
const failed = ref(false);
const page = ref(1);
const signedIn = ref(false);
const owner = ref(false);
const myRank = ref<number | null>(null);
const joined = ref(true);
const pendingMe = ref(false);
/** Giriş durumu öğrenilene kadar katıl/kayıt düğmeleri gösterilmez (yanlış düğme bir an görünmesin) */
const authChecked = ref(false);
const boardEl = ref<HTMLElement | null>(null);

async function load(p = page.value) {
  try {
    // Site sahibi: uid'li sıralama ve elenenler (eleme düğmeleri için)
    real.value = owner.value
      ? ((await $fetch("/api/referral/admin", { query: { page: p }, headers: await authHeader(), retry: 0 })) as PublicGiftBoard)
      : ((await $fetch("/api/referral/board", { query: { page: p }, retry: 0 })) as PublicGiftBoard);
    page.value = real.value.page;
    failed.value = false;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

const authHeader = async () => ({ Authorization: `Bearer ${String((await $auth?.currentUser?.getIdToken?.()) || "")}` });

async function loadMe() {
  const uid = await waitForAuth().catch(() => null);
  authChecked.value = true;
  if (!uid) return;
  signedIn.value = true;
  owner.value = isChannelOwner(uid);
  try {
    const token = String((await $auth?.currentUser?.getIdToken?.()) || "");
    const me = (await $fetch("/api/referral/campaign", { headers: { Authorization: `Bearer ${token}` }, retry: 0 })) as GiftBoard;
    myRank.value = me.me.rank;
    joined.value = me.me.joined;
    pendingMe.value = me.me.pending || me.me.rejected;
  } catch {
    /* sıralamada vurgu olmaz, sayfa yine çalışır */
  }
  if (owner.value) void load();
}

/* ---------- Site sahibi: katılımcı eleme / geri alma ---------- */
const modBusy = ref("");
const modErr = ref("");
async function moderate(action: "remove" | "restore", uid: string | undefined, name: string) {
  if (!uid || modBusy.value) return;
  const ask = action === "remove"
    ? L(`${name} kampanyadan elensin mi? Sıralamadan çıkar ve yeniden katılamaz. İstersen sonra geri alabilirsin.`, `Remove ${name} from the giveaway? They leave the board and can't rejoin. You can undo it later.`)
    : L(`${name} kampanyaya geri alınsın mı? Eski puanıyla sıralamaya döner.`, `Restore ${name}? They return with their previous score.`);
  if (!window.confirm(ask)) return;
  modBusy.value = uid;
  modErr.value = "";
  try {
    await $fetch("/api/referral/admin", { method: "POST", body: { action, uid }, headers: await authHeader(), retry: 0 });
    await load();
  } catch (e: any) {
    modErr.value = String(e?.data?.statusMessage || "") === "ended" ? L("Kampanya bitti, sıralama dondu.", "The campaign is over.") : L("Yapılamadı, yeniden dene.", "Couldn't do it, try again.");
  } finally {
    modBusy.value = "";
  }
}
const isAdmin = computed(() => owner.value && !ended.value);


/* Katıl: girişsizse kayıt ekranı (kod hazır), girişliyse panelde kodu yazarak katılır */
const joinTo = computed(() => (signedIn.value ? "/dashboard/oyun-hediyesi#katil" : joinUrl));
const showJoin = computed(() => authChecked.value && !ended.value && !owner.value && !(signedIn.value && (joined.value || pendingMe.value)));

const rules = computed<{ i: string; t: string; hot?: boolean; sub?: string }[]>(() => [
  { i: "mdi-steam", hot: true, t: L("Katılmak için Steam hesabını bağlaman şart: kazanırsan oyununu Steam üzerinden hediye ediyoruz. Bağladığın Steam hesabı sana ait olmalı; başka bir üyede de bağlı olan hesaplar kabul edilmez.", "Linking your Steam account is required: if you win, your game is gifted through Steam. It must be your own Steam account; accounts already linked by another member aren't accepted."), sub: L("İpucu: PlayStation, Xbox, Epic Games ve Nintendo hesaplarını da bağlamak sana daha çok rozet puanı kazandırır, seni diğer katılımcıların önüne geçirir ve kazanma şansını büyük ölçüde artırır.", "Tip: linking PlayStation, Xbox, Epic Games and Nintendo too earns you more badge XP, puts you ahead of other players and greatly boosts your chances.") },
  { i: "mdi-link-lock", hot: true, t: L("Kampanya boyunca bağladığın hesaplar bağlı kalmalı. Bir hesabın bağlantısını kaldırırsan rozet puanın düşer; Steam bağlantını kaldırırsan katılımın geçersiz sayılır ve hediye Steam'i bağlı sıradaki katılımcıya geçer.", "Keep your linked accounts linked for the whole campaign. Unlinking an account lowers your badge XP; unlinking Steam voids your entry and the prize passes to the next player with Steam linked.") },
  { i: "mdi-ticket-confirmation-outline", t: L("Yeni üyeler kodu hesap açtıktan sonra 7 gün içinde, bir kez girer. Zaten üyeysen tek tuşla katılırsın.", "New members enter the code once, within 7 days of signing up. Already a member? Join with one tap.") },
  { i: "mdi-shield-search", t: L("Her katılım isteğini moderatörlerimiz inceler; onaylanınca e-postayla haber veririz. Sahte hesap ve botlar alınmaz.", "Moderators review every entry and email you once approved. Fake accounts and bots are rejected.") },
  { i: "mdi-restart", t: L("Herkes katıldığı anda sıfırdan başlar: yalnızca katıldıktan sonra kazanılan rozet puanı sayılır.", "Everyone starts from zero: only badge XP earned after joining counts.") },
  { i: "mdi-account-multiple-check", t: L(`Kampanya en az ${REF_MIN_PLAYERS} katılımcıyla geçerli olur.`, `The campaign needs at least ${REF_MIN_PLAYERS} players.`) },
  { i: "mdi-snowflake", t: L(`Sıralama ${endText.value}'te dondurulur; eşitlikte önce katılan öne geçer.`, `Standings freeze on ${endText.value}; ties go to whoever joined first.`) },
  { i: "mdi-gift-outline", t: L("Kazanan 3 oyundan birini seçer; oyun çıktığı gün hediye edilir.", "The winner picks one of the 3 games; it's gifted on release day.") },
  { i: "mdi-shield-alert-outline", t: L("Sahte hesap ya da hileli puan tespit edilirse katılım geçersiz sayılır.", "Fake accounts or cheated XP disqualify the entry.") },
]);

const board = computed<PublicGiftBoard | null>(() => real.value);
const highlight = computed(() => myRank.value);

/* ---------- Sayfalama ---------- */
function go(p: number) {
  const b = board.value;
  if (!b || p < 1 || p > b.pages || p === b.page) return;
  page.value = p;
  void load(p);
  boardEl.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}
/** 1 … 4 5 6 … 12 */
const pageList = computed<(number | "…")[]>(() => {
  const b = board.value;
  if (!b || b.pages <= 1) return [];
  const out: (number | "…")[] = [];
  for (let i = 1; i <= b.pages; i++) {
    if (i === 1 || i === b.pages || Math.abs(i - b.page) <= 1) out.push(i);
    else if (out[out.length - 1] !== "…") out.push("…");
  }
  return out;
});
const myPage = computed(() => (highlight.value ? Math.ceil(highlight.value / GIFT_PAGE_SIZE) : 0));

/* ---------- Geri sayım ---------- */
const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | null = null;
let refresh: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  void load(1);
  void loadMe();
  timer = setInterval(() => (now.value = Date.now()), 1000);
  // Sıralama sunucuda dakikada bir tazelenir
  refresh = setInterval(() => !document.hidden && load(), 60_000);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  if (refresh) clearInterval(refresh);
});
const ended = computed(() => !!board.value?.ended || now.value >= (board.value?.endsAt ?? GIFT_ENDS_AT));
const parts = computed(() => {
  const s = Math.floor(Math.max(0, (board.value?.endsAt ?? GIFT_ENDS_AT) - now.value) / 1000);
  return [
    { v: Math.floor(s / 86400), l: L("gün", "days") },
    { v: Math.floor((s % 86400) / 3600), l: L("saat", "hours") },
    { v: Math.floor((s % 3600) / 60), l: L("dakika", "min") },
    { v: s % 60, l: L("saniye", "sec") },
  ];
});
const endText = computed(() =>
  new Date(GIFT_ENDS_AT).toLocaleString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" })
);

/* ---------- Geri sayım sesi: dosya varsa düğme çıkar; ziyaretçi açarsa her saniye çalar ---------- */
const TICK_SRC = "/media/campaign/countdown-tick.wav";
const SOUND_KEY = "npmrungame.giftTick";
const tickReady = ref(false);
const soundOn = ref(false);
let tick: HTMLAudioElement | null = null;
onMounted(async () => {
  const ok = await fetch(TICK_SRC, { method: "HEAD" }).then((r) => r.ok && (r.headers.get("content-type") || "").startsWith("audio")).catch(() => false);
  if (!ok) return;
  tick = new Audio(TICK_SRC);
  tick.preload = "auto";
  tick.volume = 0.6;
  tickReady.value = true;
  try {
    // Varsayılan açık (yalnızca kapatan için kapalı). Masaüstü uygulaması hemen çalar; tarayıcı ilk tıklamaya
    // ya da tuşa kadar ses çaldırmaz, sonraki saniyeden itibaren kendiliğinden duyulur.
    soundOn.value = localStorage.getItem(SOUND_KEY) !== "0";
  } catch {
    /* depolama kapalı */
  }
});
function toggleSound() {
  soundOn.value = !soundOn.value;
  try {
    localStorage.setItem(SOUND_KEY, soundOn.value ? "1" : "0");
  } catch {
    /* depolama kapalı */
  }
  if (soundOn.value) playTick();
}
function playTick() {
  if (!tick || !soundOn.value || document.hidden || ended.value) return;
  tick.currentTime = 0;
  void tick.play().catch(() => {});
}
watch(() => parts.value[3]?.v, playTick);
onBeforeUnmount(() => tick?.pause());

const count = computed(() => board.value?.count ?? 0);
const valid = computed(() => count.value >= REF_MIN_PLAYERS);
const pct = computed(() => Math.min(100, Math.round((count.value / REF_MIN_PLAYERS) * 100)));
const left = computed(() => Math.max(0, REF_MIN_PLAYERS - count.value));

const copied = ref(false);
async function copyCode() {
  try {
    await navigator.clipboard.writeText(REF_CAMPAIGN_CODE);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1800);
  } catch {
    /* pano izni yok */
  }
}
const joinUrl = `/auth/register?ref=${REF_CAMPAIGN_CODE}`;
const dateOf = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric" });
const fmt = (n: number) => n.toLocaleString(en.value ? "en-US" : "tr-TR");
</script>

<template>
  <div class="og">
    <div class="og__glow" aria-hidden="true" />

    <!-- Banner: üç oyunun sahnesi üstünde başlık, kod ve dev geri sayım -->
    <div class="og__banner">
      <div class="og__banner-bg" aria-hidden="true">
        <div class="og__slices">
          <div v-for="(g, i) in GIFT_GAMES" :key="g.name" class="og__slice" :style="{ '--i': i }">
            <img :src="g.art.replace('t_screenshot_huge', 't_1080p')" alt="" />
          </div>
        </div>
        <div class="og__banner-shade" />
      </div>
      <div class="og__banner-body">
        <section class="og__hero">
          <div class="og__hero-copy">
            <h1>{{ L("Kayıt koduyla gel,", "Join with a code,") }} <span>{{ L("oyununu kazan", "win your game") }}</span></h1>
            <p class="og__lead">{{ L("Rozet puanı en yüksek olan, 3 oyundan birini kazanır.", "Most badge XP wins one of the 3 games.") }}</p>
          </div>
        </section>

        <!-- Geri sayım (tam genişlik) / sonuç -->
        <section v-if="!ended" class="og__timer" :aria-label="L('Bitişe kalan süre', 'Time left')">
          <button
            v-if="tickReady"
            type="button"
            class="og__sound"
            :aria-pressed="soundOn"
            :aria-label="soundOn ? L('Geri sayım sesini kapat', 'Mute countdown') : L('Geri sayım sesini aç', 'Unmute countdown')"
            @click="toggleSound"
          >
            <v-icon :icon="soundOn ? 'mdi-volume-high' : 'mdi-volume-off'" size="20" />
          </button>
          <div class="og__timer-grid">
            <template v-for="(p, i) in parts" :key="p.l">
              <span v-if="i" class="og__sep" aria-hidden="true">:</span>
              <div class="og__unit">
                <div class="og__digits">
                  <Transition name="og-tick" mode="out-in">
                    <strong :key="p.v">{{ String(p.v).padStart(2, "0") }}</strong>
                  </Transition>
                </div>
                <span>{{ p.l }}</span>
              </div>
            </template>
          </div>
        </section>
        <section v-else-if="board?.winner" class="og__result og__result--won">
          <v-icon icon="mdi-crown" size="44" />
          <div>
            <small>{{ L("Kampanya bitti · kazanan", "Campaign over · winner") }}</small>
            <strong>{{ board.winner.name }}</strong>
            <span>{{ L("Seviye", "Level") }} {{ board.winner.level }} · {{ fmt(board.winner.xp) }} XP</span>
          </div>
        </section>
        <section v-else class="og__result">
          <v-icon icon="mdi-timer-sand" size="36" />
          <div>
            <small>{{ L("Kampanya bitti", "Campaign over") }}</small>
            <strong>{{ L(`${REF_MIN_PLAYERS} katılımcıya ulaşılamadı`, `Didn't reach ${REF_MIN_PLAYERS} players`) }}</strong>
            <span>{{ L(`${count} kişi katıldı, bu yüzden hediye verilmeyecek.`, `${count} joined, so no gift this time.`) }}</span>
          </div>
        </section>


        <!-- Katılım: sağ altta sade; 15'e ulaşana kadar küçük ilerleme çubuğuyla -->
        <div class="og__count">
          <span><v-icon icon="mdi-account-group-outline" size="18" /> {{ fmt(count) }}{{ valid ? "" : ` / ${REF_MIN_PLAYERS}` }} {{ L("katılımcı", "players") }}</span>
          <div v-if="!valid" class="og__bar og__bar--mini">
            <i :style="{ width: `${pct}%` }" />
            <b v-for="n in REF_MIN_PLAYERS - 1" :key="n" :style="{ left: `${(n / REF_MIN_PLAYERS) * 100}%` }" />
          </div>
        </div>
        <a href="#detay" class="og__scroll" :aria-label="L('Ayrıntılara in', 'Scroll to details')">
          <span>{{ L("Ayrıntılar", "Details") }}</span>
          <v-icon icon="mdi-chevron-down" size="26" />
        </a>
      </div>
    </div>


    <header class="og__nav">
      <NuxtLink to="/" class="og__brand" aria-label="npmrungame">
        <img src="/media/brand/oyuntakip-logo.png" alt="" width="36" height="36" />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="og__links pnm-desktop">
        <NuxtLink to="/kesfet">{{ L("Keşfet", "Discover") }}</NuxtLink>
        <NuxtLink to="/rehber">{{ L("Rehberler", "Guides") }}</NuxtLink>
        <NuxtLink to="/dashboard">{{ L("Panel", "Dashboard") }}</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main id="detay" class="og__main">

      <!-- Kod -->
      <section class="og__join">
        <button type="button" class="og__code" :class="{ done: copied }" :aria-label="L('Kodu kopyala', 'Copy code')" @click="copyCode">
          <strong>{{ REF_CAMPAIGN_CODE }}</strong>
          <v-icon :icon="copied ? 'mdi-check' : 'mdi-content-copy'" size="20" />
        </button>
        <NuxtLink v-if="showJoin" :to="joinTo" class="og__cta-btn"><v-icon icon="mdi-flag-checkered" size="20" /> {{ L("Katılmak istiyorum", "I want to join") }}</NuxtLink>
        <NuxtLink v-else-if="signedIn && pendingMe && !joined && !owner" to="/dashboard/oyun-hediyesi" class="og__joined og__joined--wait"><v-icon icon="mdi-shield-search" size="18" /> {{ L("İsteğin inceleniyor", "Request under review") }}</NuxtLink>
        <NuxtLink v-else-if="signedIn && joined && !owner" to="/dashboard/oyun-hediyesi" class="og__joined"><v-icon icon="mdi-check-decagram" size="18" /> {{ myRank ? L(`Yarıştasın · ${myRank}. sıra`, `You're in · rank ${myRank}`) : L("Yarıştasın", "You're in") }}</NuxtLink>
      </section>

      <!-- Oyunlar -->
      <section class="og__games" :aria-label="L('Ödül oyunları', 'Prize games')">
        <article v-for="g in GIFT_GAMES" :key="g.name" class="og__game">
          <img :src="g.cover" :alt="g.name" loading="lazy" />
          <div>
            <strong>{{ g.name }}</strong>
            <span>{{ L("Çıkış", "Release") }}: {{ dateOf(g.release) }}</span>
          </div>
        </article>
      </section>

      <!-- Nasıl katılınır -->
      <section class="og__steps">
        <div>
          <em class="og__step-no" aria-hidden="true">01</em>
          <span class="og__step-ic"><v-icon icon="mdi-ticket-confirmation-outline" size="22" /></span>
          <strong>{{ L("Katıl", "Join") }}</strong>
          <p>{{ L(`Kayıt olurken "Kayıt kodum var" deyip ${REF_CAMPAIGN_CODE} yaz, Steam hesabını bağla. Zaten üyeysen tek tuşla katıl.`, `Enter ${REF_CAMPAIGN_CODE} when signing up and link your Steam account. Already a member? Join with one tap.`) }}</p>
        </div>
        <div>
          <em class="og__step-no" aria-hidden="true">02</em>
          <span class="og__step-ic"><v-icon icon="mdi-medal-outline" size="22" /></span>
          <strong>{{ L("Rozet puanı topla", "Earn badge XP") }}</strong>
          <p>{{ L("Platform hesaplarını bağla, masaüstü uygulamasını kur, quiz çöz, Piksel Avı oyna, arkadaş ekle.", "Link your platforms, install the desktop app, solve quizzes, play Pixel Hunt, add friends.") }}</p>
        </div>
        <div>
          <em class="og__step-no" aria-hidden="true">03</em>
          <span class="og__step-ic"><v-icon icon="mdi-trophy-outline" size="22" /></span>
          <strong>{{ L("Zirvede bitir", "Finish on top") }}</strong>
          <p>{{ L(`${endText}'te birinci olan 3 oyundan birini seçer.`, `Whoever is first on ${endText} picks one of the 3 games.`) }}</p>
        </div>
      </section>

      <!-- Sıralama -->
      <section ref="boardEl" class="og__board" :class="{ 'og__board--pending': !valid && !loading }">
        <header>
          <h2><v-icon icon="mdi-trophy-outline" size="22" /> {{ ended ? L("Son sıralama", "Final standings") : L("Canlı sıralama", "Live standings") }}</h2>
          <small>{{ ended ? L("bitiş anında donduruldu", "frozen at the deadline") : L("rozet puanına göre, dakikada bir güncellenir", "by badge XP, refreshed every minute") }}</small>
          <button v-if="highlight && myPage && board && myPage !== board.page && myPage <= board.pages" type="button" class="og__jump" @click="go(myPage)">
            {{ L(`Sıram: ${highlight}`, `My rank: ${highlight}`) }} <v-icon icon="mdi-arrow-down" size="15" />
          </button>
        </header>
        <p v-if="!valid && !loading && board?.rows.length" class="og__pending">
          <v-icon icon="mdi-lock-outline" size="16" />
          {{ L(`Sıralama ${REF_MIN_PLAYERS} katılımcıyla geçerli olur, ${left} kişi daha gerekiyor.`, `Standings count from ${REF_MIN_PLAYERS} players, ${left} more needed.`) }}
        </p>

        <div v-if="loading" class="og__skel">
          <div v-for="n in 6" :key="n" />
        </div>
        <div v-else-if="failed" class="og__none">
          <p>{{ L("Sıralama alınamadı.", "Couldn't load the standings.") }}</p>
          <button type="button" class="og__btn og__btn--ghost" @click="load()">{{ L("Tekrar dene", "Try again") }}</button>
        </div>
        <div v-else-if="!board?.rows.length" class="og__empty">
          <span class="og__empty-ic"><v-icon icon="mdi-account-group-outline" size="34" /></span>
          <strong>{{ L("Sıralama seni bekliyor", "The board is waiting for you") }}</strong>
          <p>{{ L("Henüz kimse katılmadı. İlk katılan sen ol, zirvede başla.", "No one has joined yet. Be the first and start on top.") }}</p>
          <NuxtLink v-if="showJoin" :to="joinTo" class="og__cta-btn og__cta-btn--sm"><v-icon icon="mdi-flag-checkered" size="18" /> {{ L("Katılmak istiyorum", "I want to join") }}</NuxtLink>
        </div>
        <template v-else>
          <ol class="og__rows" :class="{ 'og__rows--admin': isAdmin }" :start="board.rows[0]?.rank">
            <li v-for="r in board.rows" :key="r.rank" :class="{ top: r.rank === 1, podium: r.rank <= 3, me: r.rank === highlight }">
              <span class="og__rank">
                <v-icon v-if="r.rank === 1" icon="mdi-crown" size="20" />
                <template v-else>{{ r.rank }}</template>
              </span>
              <PanelUserAvatar :src="r.photo" :name="r.name" :size="36" />
              <span class="og__name">{{ r.name }}<em v-if="r.rank === highlight">{{ L("sen", "you") }}</em></span>
              <span class="og__lvl">{{ L("Sv.", "Lv.") }} {{ r.level }}</span>
              <span class="og__xp">{{ fmt(r.xp) }} XP</span>
              <button v-if="isAdmin" type="button" class="og__mod" :disabled="!!modBusy" :title="L('Ele', 'Remove')" :aria-label="L(`${r.name} adlı katılımcıyı ele`, `Remove ${r.name}`)" @click="moderate('remove', r.uid, r.name)">
                <v-icon :icon="modBusy === r.uid ? 'mdi-loading mdi-spin' : 'mdi-account-remove-outline'" size="18" />
              </button>
            </li>
          </ol>

          <nav v-if="board.pages > 1" class="og__pager" :aria-label="L('Sayfalar', 'Pages')">
            <button type="button" :disabled="board.page <= 1" :aria-label="L('Önceki sayfa', 'Previous page')" @click="go(board.page - 1)"><v-icon icon="mdi-chevron-left" size="20" /></button>
            <template v-for="(p, i) in pageList" :key="i">
              <span v-if="p === '…'" class="og__dots">…</span>
              <button v-else type="button" :class="{ on: p === board.page }" :aria-current="p === board.page ? 'page' : undefined" @click="go(p)">{{ p }}</button>
            </template>
            <button type="button" :disabled="board.page >= board.pages" :aria-label="L('Sonraki sayfa', 'Next page')" @click="go(board.page + 1)"><v-icon icon="mdi-chevron-right" size="20" /></button>
          </nav>
          <p class="og__muted">
            {{ L(`${fmt(count)} katılımcı · ${(board.page - 1) * board.per + 1}–${(board.page - 1) * board.per + board.rows.length} arası gösteriliyor`, `${fmt(count)} players · showing ${(board.page - 1) * board.per + 1}–${(board.page - 1) * board.per + board.rows.length}`) }}
          </p>
        </template>

        <!-- Site sahibi: elenenler -->
        <p v-if="isAdmin && modErr" class="og__err">{{ modErr }}</p>
        <div v-if="isAdmin && board?.removed?.length" class="og__removed">
          <h3><v-icon icon="mdi-account-cancel-outline" size="18" /> {{ L("Elenenler", "Removed") }} <small>{{ board.removed.length }}</small></h3>
          <ul>
            <li v-for="x in board.removed" :key="x.uid">
              <PanelUserAvatar :src="x.photo" :name="x.name" :size="28" />
              <span>{{ x.name }}</span>
              <button type="button" :disabled="!!modBusy" @click="moderate('restore', x.uid, x.name)">
                <v-icon :icon="modBusy === x.uid ? 'mdi-loading mdi-spin' : 'mdi-undo-variant'" size="16" /> {{ L("Geri al", "Undo") }}
              </button>
            </li>
          </ul>
        </div>
      </section>

      <!-- Kurallar -->
      <section class="og__rules">
        <h2><v-icon icon="mdi-information-outline" size="20" /> {{ L("Kurallar", "Rules") }}</h2>
        <ul>
          <li v-for="r in rules" :key="r.i" :class="{ hot: r.hot }"><span><v-icon :icon="r.i" size="20" /></span><p>{{ r.t }}<small v-if="r.sub">{{ r.sub }}</small></p></li>
        </ul>
      </section>
    </main>
  </div>
</template>

<style scoped>
.og {
  --acc: color-mix(in oklab, #4ade80 var(--gk), var(--gt));
  --soft: color-mix(in oklab, #b6c2d2 var(--tk), #334155);
  --card: color-mix(in oklab, rgb(15 23 42 / 0.62) var(--dk), rgb(255 255 255 / 0.85));
  --line: color-mix(in oklab, rgb(148 163 184 / 0.18) var(--dk), rgb(15 23 42 / 0.12));
  position: relative;
  min-height: 100vh;
  overflow: hidden;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}
.og__glow { position: absolute; inset: 0 0 auto; height: 44rem; pointer-events: none; background: radial-gradient(50% 60% at 15% 10%, rgb(74 222 128 / 0.16), transparent 70%), radial-gradient(45% 60% at 90% 20%, rgb(167 139 250 / 0.16), transparent 70%); }
.og__nav, .og__main { position: relative; max-width: 74rem; margin: 0 auto; padding: 1rem 1.25rem; }
.og__nav, .og__brand, .og__links { display: flex; align-items: center; }
.og__nav { justify-content: space-between; }
.og__brand { gap: 0.65rem; color: inherit; font-weight: 800; text-decoration: none; }
.og__brand img { border-radius: 50%; }
.og__links { gap: 1.4rem; }
.og__links a { color: var(--soft); font-size: 0.9rem; font-weight: 700; text-decoration: none; }
.og__links a:hover { color: var(--acc); }
.og__main { display: flex; flex-direction: column; gap: 1.4rem; padding-bottom: 4rem; }


.og__banner { position: relative; isolation: isolate; overflow: hidden; min-height: 100vh; min-height: 100svh; display: flex; }
.og__banner + .og__nav { position: absolute; top: 0; left: 0; right: 0; z-index: 5; color: #f1f5f9; }
.og__banner + .og__nav .og__links a { color: #e2e8f0; text-shadow: 0 1px 8px rgb(0 0 0 / 0.6); }
.og__banner-bg { position: absolute; inset: 0; z-index: -1; background: #05080f; }
.og__slices { position: absolute; inset: 0 -8%; display: flex; }
.og__slice { position: relative; flex: 1; overflow: hidden; transform: skewX(-14deg); border-right: 3px solid rgb(74 222 128 / 0.55); box-shadow: 0 0 30px rgb(74 222 128 / 0.35); }
.og__slice:last-child { border-right: 0; }
.og__slice img { position: absolute; inset: 0 -30%; width: 160%; height: 100%; object-fit: cover; transform: skewX(14deg) scale(1.08); animation: og-ken 26s ease-in-out infinite alternate; animation-delay: calc(var(--i) * -7s); }
@keyframes og-ken { from { transform: skewX(14deg) scale(1.08) translateX(-2%); } to { transform: skewX(14deg) scale(1.22) translateX(2%); } }
.og__banner-shade { position: absolute; inset: 0; background:
  radial-gradient(60% 55% at 50% 52%, rgb(5 8 15 / 0.55), transparent 100%),
  linear-gradient(180deg, rgb(5 8 15 / 0.7) 0%, rgb(5 8 15 / 0.45) 30%, rgb(5 8 15 / 0.6) 70%, var(--og-bg, #070b14) 100%),
  radial-gradient(120% 90% at 50% 50%, transparent 55%, rgb(0 0 0 / 0.7) 100%); }
.og__banner-shade::after { content: ""; position: absolute; inset: 0; background-image: linear-gradient(rgb(255 255 255 / 0.035) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.035) 1px, transparent 1px); background-size: 4px 4px; mix-blend-mode: overlay; }
.og__banner-body { position: relative; flex: 1; display: flex; flex-direction: column; justify-content: center; gap: clamp(1rem, 3.5vh, 2.4rem); padding: 5.5rem clamp(1rem, 4vw, 3rem) 6.5rem; color: #f1f5f9; }
.og__banner .og__timer-grid { max-width: none; }
/* Sinema fragmanı gibi: beyaz, geniş aralıklı, ince glow */
.og__banner { font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif; }
.og__banner .og__hero h1 { font-size: clamp(1.4rem, 3.4vw, 3rem); font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; line-height: 1.2; }
.og__banner .og__lead { font-size: clamp(0.85rem, 1.2vw, 1.05rem); letter-spacing: 0.04em; }
.og__banner .og__timer-grid { align-items: start; grid-template-columns: repeat(7, auto); justify-content: center; column-gap: clamp(0.3rem, 1.4vw, 1.6rem); }
.og__banner .og__digits strong { font-size: min(10.5vw, 26vh); font-weight: 500; letter-spacing: 0.06em; margin-right: -0.06em; background: none; color: #f8fafc; -webkit-text-fill-color: #f8fafc; filter: none; text-shadow: 0 0 22px rgb(255 255 255 / 0.35), 0 0 60px rgb(74 222 128 / 0.35); }
.og__banner .og__sep { margin-top: 0; align-self: start; line-height: 1; font-size: min(8vw, 20vh); font-weight: 500; color: #f8fafc; text-shadow: 0 0 22px rgb(255 255 255 / 0.3); animation: none; }
.og__banner .og__unit > span { font-size: clamp(0.72rem, 1.4vw, 1.15rem); font-weight: 700; letter-spacing: 0.22em; color: #cbd5e1; }
.og__banner .og-tick-enter-active { transition: opacity 0.35s ease, filter 0.35s ease, transform 0.35s ease; }
.og__banner .og-tick-leave-active { transition: opacity 0.12s ease; }
.og__banner .og-tick-enter-from { opacity: 0; filter: blur(10px); transform: scale(1.08); }
.og__banner .og-tick-leave-to { opacity: 0; transform: none; }
.og__scroll { position: absolute; left: 50%; bottom: 1.2rem; transform: translateX(-50%); display: grid; justify-items: center; gap: 0.1rem; color: #e2e8f0; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.18em; text-transform: uppercase; text-decoration: none; opacity: 0.85; animation: og-bob 1.8s ease-in-out infinite; }
.og__count { position: absolute; right: clamp(0.8rem, 2vw, 1.6rem); bottom: 1.35rem; display: grid; justify-items: end; gap: 0.45rem; font-size: 0.85rem; font-weight: 700; letter-spacing: 0.04em; color: rgb(203 213 225 / 0.6); font-variant-numeric: tabular-nums; }
.og__count > span { display: inline-flex; align-items: center; gap: 0.4rem; }
.og__bar--mini { width: clamp(120px, 14vw, 180px); height: 6px; opacity: 0.85; }
.og__scroll:hover { opacity: 1; color: var(--acc); }
@keyframes og-bob { 50% { transform: translate(-50%, 6px); } }
.og__err { width: 100%; text-align: center; color: #f87171; font-size: 0.82rem; }
.og__join { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.8rem; }
.og__banner .og__lead, .og__banner .og__unit > span { color: #cbd5e1; }
.og__banner h1 { text-shadow: 0 4px 30px rgb(0 0 0 / 0.6); }
.og__banner .og__code { background: rgb(5 8 15 / 0.55); backdrop-filter: blur(6px); }
.og__banner .og__code small { color: #cbd5e1; }
.og__banner .og__timer { position: static; }
.og__banner .og__sound { position: absolute; top: auto; right: auto; left: clamp(0.8rem, 2vw, 1.6rem); bottom: 1.1rem; margin: 0; width: 36px; height: 36px; border: 0; background: none; color: rgb(203 213 225 / 0.55); }
.og__banner .og__sound:hover { color: rgb(226 232 240 / 0.9); }
.og__banner .og__sound[aria-pressed="true"] { color: rgb(226 232 240 / 0.85); border: 0; }
.og__banner .og__bar { background: rgb(255 255 255 / 0.14); }
.og__hero { text-align: center; }
.og__eyebrow { margin: 0 0 0.5rem; font-size: 0.75rem; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: var(--acc); }
.og__hero h1 { margin: 0 0 0.9rem; font-size: clamp(2rem, 5vw, 4rem); font-weight: 900; line-height: 1.05; letter-spacing: -0.02em; }
.og__hero h1 span { color: var(--acc); }
.og__lead { margin: 0 auto 1.3rem; max-width: 46rem; font-size: 1rem; line-height: 1.65; color: var(--soft); }
.og__cta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.8rem; }
.og__code { display: inline-flex; align-items: center; gap: 0.9rem; height: 56px; padding: 0 1.1rem 0 1.3rem; border-radius: 14px; border: 1.5px dashed color-mix(in oklab, var(--acc) 60%, transparent); background: rgb(74 222 128 / 0.06); color: inherit; cursor: pointer; transition: border-color 0.2s, background 0.2s, box-shadow 0.2s; }
.og__code:hover { background: rgb(74 222 128 / 0.1); box-shadow: 0 0 28px -8px rgb(74 222 128 / 0.6); }
.og__code.done { border-style: solid; border-color: var(--acc); }
.og__code strong { font-size: 1.45rem; font-weight: 900; letter-spacing: 0.24em; margin-right: -0.24em; }
.og__code .v-icon { color: var(--acc); opacity: 0.85; }
/* Premium katıl düğmesi: degrade, parıltı, üstünden geçen ışık */
.og__cta-btn { position: relative; isolation: isolate; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; gap: 0.55rem; height: 56px; padding: 0 1.7rem; border-radius: 14px; font-size: 1.02rem; font-weight: 800; letter-spacing: 0.01em; text-decoration: none; color: #03140a; background: linear-gradient(135deg, #86efac 0%, #4ade80 45%, #2dd4bf 100%); box-shadow: 0 0 0 1px rgb(134 239 172 / 0.6) inset, 0 12px 34px -10px rgb(74 222 128 / 0.85), 0 0 60px -18px rgb(45 212 191 / 0.9); transition: transform 0.2s ease, box-shadow 0.2s ease; }
.og__cta-btn::after { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(110deg, transparent 30%, rgb(255 255 255 / 0.55) 48%, transparent 66%) -150% 0 / 220% 100% no-repeat; animation: og-shine 3.2s ease-in-out infinite; }
@keyframes og-shine { 0%, 55% { background-position: -150% 0; } 100% { background-position: 150% 0; } }
.og__cta-btn:hover { transform: translateY(-2px); box-shadow: 0 0 0 1px rgb(187 247 208 / 0.8) inset, 0 16px 40px -10px rgb(74 222 128 / 0.95), 0 0 80px -16px rgb(45 212 191 / 1); }
.og__cta-btn--sm { height: 48px; padding: 0 1.3rem; font-size: 0.95rem; }
.og__joined--wait { color: #93c5fd !important; border-color: rgb(96 165 250 / 0.4) !important; background: rgb(96 165 250 / 0.08) !important; }
.og__joined { display: inline-flex; align-items: center; gap: 0.45rem; height: 56px; padding: 0 1.3rem; border-radius: 14px; font-weight: 800; text-decoration: none; color: #4ade80; border: 1px solid rgb(74 222 128 / 0.4); background: rgb(74 222 128 / 0.08); }
.og__btn { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.85rem 1.3rem; border-radius: 14px; font-weight: 800; font-size: 0.95rem; text-decoration: none; background: #4ade80; color: #04120a; box-shadow: 0 10px 30px -12px rgb(74 222 128 / 0.8); }
.og__btn:hover { filter: brightness(1.06); }
button.og__btn { border: 0; cursor: pointer; }
.og__btn--ghost { background: transparent; color: inherit; border: 1px solid var(--line); box-shadow: none; }

.og__timer { position: relative; padding: 0.5rem 0 0.4rem; }
.og__sound { position: absolute; top: 0; right: 0; z-index: 1; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; color: var(--soft); border: 1px solid var(--line); transition: color 0.15s, border-color 0.15s; }
.og__sound[aria-pressed="true"] { color: var(--acc); border-color: color-mix(in oklab, var(--acc) 60%, transparent); }
.og__timer-grid { position: relative; display: grid; grid-template-columns: 1fr auto 1fr auto 1fr auto 1fr; align-items: start; gap: clamp(0.2rem, 1vw, 0.8rem); max-width: 60rem; margin: 0 auto; }
.og__unit { display: grid; justify-items: center; gap: 0.5rem; }
.og__digits { width: 100%; display: grid; place-items: center; }
.og__digits strong { display: block; font-size: clamp(3rem, 12vw, 9rem); font-weight: 900; line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; background: linear-gradient(180deg, #ecfdf5 10%, #4ade80 75%, #2dd4bf); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 18px rgb(74 222 128 / 0.35)); }
.og__unit > span { font-size: clamp(0.65rem, 1.2vw, 0.85rem); font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: var(--soft); }
.og__sep { align-self: center; margin-top: -2rem; font-size: clamp(1.8rem, 5vw, 4.5rem); font-weight: 900; color: color-mix(in oklab, var(--acc) 70%, transparent); animation: og-blink 1s steps(2, start) infinite; }
@keyframes og-blink { to { opacity: 0.25; } }
.og-tick-enter-active, .og-tick-leave-active { transition: transform 0.28s ease, opacity 0.28s ease; }
.og-tick-enter-from { transform: translateY(-25%); opacity: 0; }
.og-tick-leave-to { transform: translateY(25%); opacity: 0; }

.og__result { display: flex; align-items: center; justify-content: center; gap: 1.2rem; padding: 1.8rem; border-radius: 26px; border: 1px solid var(--line); background: var(--card); text-align: left; }
.og__result div { display: grid; gap: 0.2rem; }
.og__result small { font-size: 0.78rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: var(--soft); }
.og__result strong { font-size: clamp(1.5rem, 4vw, 2.6rem); font-weight: 900; line-height: 1.1; }
.og__result span { font-size: 0.92rem; color: var(--soft); }
.og__result--won { border-color: rgb(250 204 21 / 0.6); background: linear-gradient(135deg, rgb(250 204 21 / 0.16), transparent 60%), var(--card); }
.og__result--won .v-icon { color: #facc15; }

.og__bar { position: relative; height: 14px; border-radius: 999px; background: rgb(148 163 184 / 0.18); overflow: hidden; }
.og__bar i { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: linear-gradient(90deg, #2dd4bf, #4ade80); transition: width 0.6s ease; }
.og__bar b { position: absolute; top: 0; bottom: 0; width: 2px; background: color-mix(in oklab, rgb(2 6 23 / 0.6) var(--dk), rgb(255 255 255 / 0.8)); }
.og__bar.full b { display: none; }
.og__bar.full i { box-shadow: 0 0 18px rgb(74 222 128 / 0.6); }

.og__games { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
.og__game { position: relative; overflow: hidden; height: clamp(220px, 26vw, 340px); border-radius: 20px; border: 1px solid rgb(74 222 128 / 0.18); background: #0b1120; box-shadow: 0 18px 50px -30px rgb(74 222 128 / 0.55); transition: transform 0.35s ease, box-shadow 0.35s ease, border-color 0.35s ease; }
.og__game:hover { transform: translateY(-4px); border-color: rgb(74 222 128 / 0.55); box-shadow: 0 0 0 1px rgb(74 222 128 / 0.25), 0 24px 60px -24px rgb(74 222 128 / 0.75); }
.og__game::after { content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: inherit; background: linear-gradient(120deg, transparent 35%, rgb(255 255 255 / 0.12) 50%, transparent 65%) -200% 0 / 250% 100% no-repeat; transition: background-position 0.9s ease; }
.og__game:hover::after { background-position: 200% 0; }
.og__game img { width: 100%; height: 100%; object-fit: cover; object-position: center top; transition: transform 0.5s ease; }
.og__game:hover img { transform: scale(1.04); }
.og__game div { position: absolute; inset: auto 0 0 0; display: grid; gap: 0.15rem; padding: 2.4rem 1rem 0.95rem; color: #fff; background: linear-gradient(transparent, rgb(2 6 23 / 0.92)); }
.og__game strong { font-size: 1.02rem; font-weight: 800; line-height: 1.25; }
.og__game span { font-size: 0.8rem; opacity: 0.78; }

.og__steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
.og__steps > div { position: relative; overflow: hidden; display: grid; align-content: start; gap: 0.35rem; padding: 1.3rem 1.3rem 1.4rem; border-radius: 20px; border: 1px solid rgb(74 222 128 / 0.16); background: radial-gradient(120% 80% at 0% 0%, rgb(74 222 128 / 0.12), transparent 55%), var(--card); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.05), 0 20px 50px -34px rgb(74 222 128 / 0.6); transition: border-color 0.3s, box-shadow 0.3s, transform 0.3s; }
.og__steps > div:hover { transform: translateY(-3px); border-color: rgb(74 222 128 / 0.45); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.06), 0 24px 60px -26px rgb(74 222 128 / 0.75); }
.og__step-no { position: absolute; top: 0.4rem; right: 0.9rem; font-style: normal; font-size: 3.6rem; font-weight: 900; line-height: 1; letter-spacing: -0.04em; color: transparent; -webkit-text-stroke: 1px rgb(74 222 128 / 0.28); pointer-events: none; }
.og__step-ic { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 14px; color: #4ade80; background: rgb(74 222 128 / 0.12); border: 1px solid rgb(74 222 128 / 0.3); box-shadow: 0 0 24px -6px rgb(74 222 128 / 0.6); }
.og__steps strong { font-size: 1rem; font-weight: 800; margin-top: 0.3rem; }
.og__steps p { margin: 0; font-size: 0.86rem; line-height: 1.55; color: var(--soft); }

.og__board, .og__rules { padding: 1.3rem 1.4rem; border-radius: 22px; border: 1px solid var(--line); background: var(--card); scroll-margin-top: 1rem; }
.og__board header { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.7rem; margin-bottom: 1rem; }
.og__board h2, .og__rules h2 { display: inline-flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 1.2rem; font-weight: 900; }
.og__board header small { font-size: 0.78rem; color: var(--soft); }
.og__jump { margin-left: auto; display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.35rem 0.8rem; border-radius: 999px; font-size: 0.8rem; font-weight: 800; color: var(--acc); border: 1px solid color-mix(in oklab, var(--acc) 55%, transparent); }
.og__rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.4rem; }
.og__rows li { display: grid; grid-template-columns: 38px 36px minmax(0, 1fr) auto 96px; align-items: center; gap: 0.8rem; padding: 0.5rem 0.9rem; border-radius: 14px; border: 1px solid transparent; background: color-mix(in oklab, rgb(2 6 23 / 0.4) var(--dk), rgb(15 23 42 / 0.04)); }
.og__rows li.podium .og__rank { color: #facc15; }
.og__rows li.top { border-color: rgb(250 204 21 / 0.5); background: linear-gradient(90deg, rgb(250 204 21 / 0.14), transparent); }
.og__rows li.me { border-color: color-mix(in oklab, var(--acc) 70%, transparent); background: rgb(74 222 128 / 0.1); }
.og__rank { text-align: center; font-weight: 900; font-variant-numeric: tabular-nums; color: var(--soft); }
.og__name { display: flex; align-items: center; gap: 0.45rem; min-width: 0; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.og__name em { flex: none; font-style: normal; font-size: 0.68rem; font-weight: 800; text-transform: uppercase; padding: 0.1rem 0.45rem; border-radius: 999px; color: #04120a; background: #4ade80; }
.og__lvl { font-size: 0.8rem; color: var(--soft); }
.og__rows--admin li { grid-template-columns: 38px 36px minmax(0, 1fr) auto 96px 34px; }
.og__mod { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; color: rgb(248 113 113 / 0.75); transition: background 0.15s, color 0.15s; }
.og__mod:hover:not(:disabled) { color: #f87171; background: rgb(248 113 113 / 0.12); }
.og__removed { margin-top: 1.2rem; padding-top: 1rem; border-top: 1px dashed var(--line); }
.og__removed h3 { display: flex; align-items: center; gap: 0.4rem; margin: 0 0 0.6rem; font-size: 0.92rem; font-weight: 800; color: #f87171; }
.og__removed h3 small { font-size: 0.75rem; color: var(--soft); }
.og__removed ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.4rem; }
.og__removed li { display: flex; align-items: center; gap: 0.6rem; padding: 0.4rem 0.6rem; border-radius: 12px; background: rgb(248 113 113 / 0.05); }
.og__removed li span { flex: 1; min-width: 0; font-size: 0.88rem; text-decoration: line-through; color: var(--soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.og__removed button { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.3rem 0.7rem; border-radius: 9px; font-size: 0.78rem; font-weight: 800; color: var(--acc); background: rgb(74 222 128 / 0.1); }
.og__xp { text-align: right; font-weight: 800; color: var(--acc); font-variant-numeric: tabular-nums; }
.og__pager { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 0.35rem; margin-top: 1.1rem; }
.og__pager button { min-width: 38px; height: 38px; padding: 0 0.6rem; display: grid; place-items: center; border-radius: 11px; font-weight: 800; font-size: 0.88rem; border: 1px solid var(--line); }
.og__pager button.on { background: #4ade80; color: #04120a; border-color: #4ade80; }
.og__pager button:disabled { opacity: 0.35; cursor: default; }
.og__dots { padding: 0 0.2rem; color: var(--soft); }
.og__muted { margin: 0.8rem 0 0; text-align: center; font-size: 0.8rem; color: var(--soft); }
.og__none { display: grid; justify-items: center; gap: 0.6rem; margin: 0; padding: 1.6rem 0; text-align: center; color: var(--soft); }
.og__skel { display: grid; gap: 0.4rem; }
.og__skel div { height: 52px; border-radius: 14px; background: linear-gradient(90deg, rgb(148 163 184 / 0.08), rgb(148 163 184 / 0.17), rgb(148 163 184 / 0.08)); background-size: 300% 100%; animation: og-shine 1.4s ease-in-out infinite; }
@keyframes og-shine { from { background-position: 100% 0; } to { background-position: -50% 0; } }
.og__pending { display: flex; align-items: center; gap: 0.4rem; margin: -0.3rem 0 0.9rem; padding: 0.55rem 0.8rem; border-radius: 12px; font-size: 0.84rem; font-weight: 700; color: var(--soft); background: rgb(148 163 184 / 0.1); border: 1px dashed rgb(148 163 184 / 0.35); }
.og__board--pending .og__rows,
.og__board--pending .og__pager { filter: grayscale(1); opacity: 0.6; transition: filter 0.4s ease, opacity 0.4s ease; }
.og__board--pending .og__rows:hover { opacity: 0.8; }
.og__rules ul { list-style: none; margin: 1rem 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.7rem; }
.og__rules li { display: flex; align-items: flex-start; gap: 0.8rem; padding: 0.85rem 0.95rem; border-radius: 16px; border: 1px solid var(--line); background: rgb(255 255 255 / 0.02); transition: border-color 0.25s, background 0.25s; }
.og__rules li:hover { border-color: rgb(74 222 128 / 0.35); background: rgb(74 222 128 / 0.04); }
.og__rules li span { flex: none; display: grid; place-items: center; width: 38px; height: 38px; border-radius: 12px; color: #4ade80; background: rgb(74 222 128 / 0.1); }
.og__rules li p { margin: 0; align-self: center; font-size: 0.88rem; line-height: 1.55; color: var(--soft); }
.og__rules li.hot { grid-column: 1 / -1; border-color: rgb(251 191 36 / 0.55); background: linear-gradient(90deg, rgb(251 191 36 / 0.12), rgb(251 191 36 / 0.03)); }
.og__rules li.hot span { color: #fbbf24; background: rgb(251 191 36 / 0.16); }
.og__rules li.hot p { color: inherit; font-weight: 700; font-size: 0.95rem; }
.og__rules li.hot small { display: block; margin-top: 0.45rem; font-size: 0.84rem; font-weight: 600; color: #fde68a; }
.og__empty { display: grid; justify-items: center; gap: 0.55rem; padding: 2rem 1rem 1.6rem; text-align: center; }
.og__empty-ic { display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%; color: #4ade80; background: radial-gradient(circle, rgb(74 222 128 / 0.18), rgb(74 222 128 / 0.04)); border: 1px dashed rgb(74 222 128 / 0.45); box-shadow: 0 0 40px -10px rgb(74 222 128 / 0.7); animation: og-pulse 2.6s ease-in-out infinite; }
@keyframes og-pulse { 50% { box-shadow: 0 0 56px -6px rgb(74 222 128 / 0.85); } }
.og__empty strong { margin-top: 0.4rem; font-size: 1.15rem; font-weight: 900; }
.og__empty p { margin: 0 0 0.5rem; max-width: 28rem; font-size: 0.9rem; line-height: 1.55; color: var(--soft); }
.og__board, .og__rules { box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.04), 0 24px 60px -40px rgb(74 222 128 / 0.45); }

@media (max-width: 900px) {
  .og__steps { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .og__games { gap: 0.5rem; }
  .og__game { height: 190px; border-radius: 14px; }
  .og__game div { padding: 1.6rem 0.55rem 0.6rem; }
  .og__game strong { font-size: 0.78rem; }
  .og__game span { font-size: 0.66rem; }
  .og__code strong { font-size: 1.2rem; }
  .og__rows li { grid-template-columns: 28px 32px minmax(0, 1fr) auto; gap: 0.55rem; padding: 0.45rem 0.6rem; }
  .og__rows--admin li { grid-template-columns: 28px 32px minmax(0, 1fr) auto 30px; }
  .og__lvl { display: none; }
  .og__board, .og__rules { padding: 1rem; }
  .og__rules ul { grid-template-columns: 1fr; }
  .og__join { flex-direction: column; align-items: stretch; }
  .og__code { justify-content: center; }
  .og__jump { margin-left: 0; }
  .og__slices { inset: 0 -30%; }
  .og__count { right: 50%; transform: translateX(50%); bottom: 4.4rem; justify-items: center; }
  .og__bar--mini { width: 180px; }
  .og__banner .og__digits strong { font-size: 11.5vw; letter-spacing: 0.04em; margin-right: -0.04em; }
  .og__banner .og__timer-grid { grid-template-columns: 1fr auto 1fr auto 1fr auto 1fr; gap: 0.15rem; }
  .og__banner .og__sep { display: block; font-size: 8vw; }
  .og__banner .og__unit > span { font-size: 0.6rem; letter-spacing: 0.14em; }
  .og__timer-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .og__sep { display: none; }
  .og__result { flex-direction: column; text-align: center; }
}
@media (prefers-reduced-motion: reduce) { .og__slice img, .og__scroll, .og__empty-ic, .og__cta-btn::after { animation: none; } .og__sep { animation: none; } .og-tick-enter-active, .og-tick-leave-active { transition: none; } .og__skel div { animation: none; } .og__game img { transition: none; } }
</style>
