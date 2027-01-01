<script setup lang="ts">
/**
 * Oyun hediyesi, panel: senin durumun (katıldın mı, kaçıncısın), kodun ve paylaşımı.
 * Sıralamanın kendisi herkese açık sayfada: /oyun-hediyesi
 */
import { shareUrl } from "~/utils/site/siteSeo";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import { GIFT_ENDS_AT, GIFT_GAMES, REF_CAMPAIGN_CODE, REF_LEN, REF_MEMBER_CODE, REF_MIN_PLAYERS, giftRejectReason, normalizeRefCode, type GiftBoard } from "~/utils/referral/referral";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
useSeoMeta({ title: () => `${L("Oyun hediyesi", "Game giveaway")} | npmrungame`, robots: "noindex, nofollow" });

const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();

const board = ref<GiftBoard | null>(null);
const loading = ref(true);
const failed = ref(false);

async function load() {
  try {
    await waitForAuth();
    const token = String((await $auth?.currentUser?.getIdToken?.()) || "");
    board.value = (await $fetch("/api/referral/campaign", { headers: { Authorization: `Bearer ${token}` }, retry: 0 })) as GiftBoard;
    failed.value = false;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}


/* Zaten üye olanlar: üyelere özel kodu (REF_MEMBER_CODE) yazarak katılır */
const joinCode = ref("");
const joining = ref(false);
const joinErr = ref("");
const codeReady = computed(() => normalizeRefCode(joinCode.value).length === REF_LEN);
async function joinNow() {
  if (joining.value || !codeReady.value) return;
  joining.value = true;
  joinErr.value = "";
  try {
    const token = String((await $auth?.currentUser?.getIdToken?.()) || "");
    await $fetch("/api/referral/claim", { method: "POST", body: { code: normalizeRefCode(joinCode.value) }, headers: { Authorization: `Bearer ${token}` }, retry: 0 });
    await load();
  } catch (e: any) {
    const why = String(e?.data?.statusMessage || e?.statusMessage || "");
    joinErr.value =
      why === "bad_code" ? L("Bu kod geçerli değil, yukarıdaki kodu yaz.", "That code isn't valid, use the code above.")
      : why === "too_late" ? L(`Bu kod yeni üyeler için. Üye olarak ${REF_MEMBER_CODE} kodunu yaz.`, `That code is for new members. Use ${REF_MEMBER_CODE}.`)
      : why === "banned" ? L("Katılım isteğin daha önce incelendi ve onaylanmadı.", "Your request was reviewed and not approved.")
      : why === "ended" ? L("Kampanya bitti.", "The campaign is over.")
      : L("Katılamadın, biraz sonra yeniden dene.", "Couldn't join, try again in a moment.");
  } finally {
    joining.value = false;
  }
}

const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(async () => {
  await load();
  // Herkese açık sayfadaki "Katılmak istiyorum" buraya #katil ile gelir: kart yüklenince ona kay
  if (location.hash === "#katil") {
    await nextTick();
    document.getElementById("katil")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  timer = setInterval(() => (now.value = Date.now()), 1000);
});
onBeforeUnmount(() => timer && clearInterval(timer));
const ended = computed(() => !!board.value?.ended || now.value >= GIFT_ENDS_AT);
const parts = computed(() => {
  const s = Math.floor(Math.max(0, GIFT_ENDS_AT - now.value) / 1000);
  return [
    { v: Math.floor(s / 86400), l: L("gün", "days") },
    { v: Math.floor((s % 86400) / 3600), l: L("saat", "hrs") },
    { v: Math.floor((s % 3600) / 60), l: L("dk", "min") },
    { v: s % 60, l: L("sn", "sec") },
  ];
});

const count = computed(() => board.value?.count ?? 0);
const valid = computed(() => count.value >= REF_MIN_PLAYERS);
const pct = computed(() => Math.min(100, Math.round((count.value / REF_MIN_PLAYERS) * 100)));
const myXp = computed(() => {
  const b = board.value;
  if (!b?.me.rank) return null;
  return b.me.row ?? b.rows[b.me.rank - 1] ?? null;
});

const myCode = computed(() => board.value?.me.code || "");
const isCampaign = computed(() => myCode.value === REF_CAMPAIGN_CODE);
const link = (code: string) => shareUrl(`${location.origin}/auth/register?ref=${code}`);
const copied = ref("");
async function copy(what: string, key: string) {
  try {
    await navigator.clipboard.writeText(what);
    copied.value = key;
    setTimeout(() => copied.value === key && (copied.value = ""), 1800);
  } catch {
    /* pano izni yok */
  }
}
async function share(code: string) {
  const url = link(code);
  const text = L(`npmrungame'e katıl, kayıt kodum: ${code}`, `Join npmrungame with my invite code: ${code}`);
  if (navigator.share) await navigator.share({ title: "npmrungame", text, url }).catch(() => {});
  else await copy(url, "link");
}
const fmt = (n: number) => n.toLocaleString(en.value ? "en-US" : "tr-TR");
const top = computed(() => (board.value?.rows || []).slice(0, 5));
/** Bir üstteki oyuncuya kaç XP kaldı */
const gapUp = computed(() => {
  const b = board.value;
  const r = b?.me.rank;
  if (!b || !r || r < 2 || !myXp.value) return null;
  const above = b.rows[r - 2];
  return above ? Math.max(1, above.xp - myXp.value.xp + 1) : null;
});
const art = (u: string) => u.replace("t_screenshot_huge", "t_1080p");
</script>

<template>
  <div class="gh">
    <PanelPageTitle :text="L('Oyun hediyesi', 'Game giveaway')" />

    <div v-if="loading" class="gh__skel"><div v-for="n in 2" :key="n" /></div>
    <div v-else-if="failed || !board" class="gh__empty">
      <v-icon icon="mdi-alert-circle-outline" size="28" />
      <p>{{ L("Kampanya bilgisi alınamadı.", "Couldn't load the campaign.") }}</p>
      <button type="button" class="gh__btn" @click="(loading = true), load()">{{ L("Tekrar dene", "Try again") }}</button>
    </div>

    <template v-else>
      <!-- Banner: üç oyunun sahnesi, durum ve geri sayım -->
      <section class="gh__banner">
        <div class="gh__slices" aria-hidden="true">
          <div v-for="(g, i) in GIFT_GAMES" :key="g.name" class="gh__slice" :style="{ '--i': i }"><img :src="art(g.art)" alt="" /></div>
        </div>
        <div class="gh__shade" aria-hidden="true" />
        <div class="gh__banner-body">
          <div class="gh__banner-copy">
            <p class="gh__eyebrow"><v-icon icon="mdi-gift-outline" size="15" /> {{ L("Oyun hediyesi", "Game giveaway") }}</p>
            <h2 v-if="ended && board.winner">{{ L(`Kazanan: ${board.winner.name}`, `Winner: ${board.winner.name}`) }}</h2>
            <h2 v-else-if="ended">{{ L("Kampanya bitti", "The campaign is over") }}</h2>
            <h2 v-else-if="isCampaign">{{ L("Kampanya senin", "Your campaign") }}</h2>
            <h2 v-else-if="board.me.joined">{{ L("Yarıştasın", "You're in the race") }}</h2>
            <h2 v-else-if="board.me.pending">{{ L("İsteğin inceleniyor", "Your request is under review") }}</h2>
            <h2 v-else>{{ L("Sen de katıl, oyununu kazan", "Join and win your game") }}</h2>
            <div v-if="!ended" class="gh__clock">
              <template v-for="(p, i) in parts" :key="p.l">
                <span v-if="i" class="gh__clock-sep">:</span>
                <div><b>{{ String(p.v).padStart(2, "0") }}</b><small>{{ p.l }}</small></div>
              </template>
            </div>
          </div>
          <div v-if="board.me.joined && board.me.rank" class="gh__rankbox">
            <small>{{ L("Sıran", "Rank") }}</small>
            <b>#{{ board.me.rank }}</b>
            <span v-if="myXp">{{ fmt(myXp.xp) }} XP</span>
          </div>
        </div>
      </section>

      <div class="gh__grid">
        <!-- Katıl (üye) -->
        <!-- İstek incelemede -->
        <section v-if="board.me.pending && board.me.warned" class="gh__card gh__review gh__review--warn">
          <span class="gh__review-ic"><v-icon icon="mdi-link-variant-off" size="30" /></span>
          <h3>{{ L("Steam hesabın bağlı değil", "Steam isn't linked") }}</h3>
          <p>{{ L("Katılımının onaylanması için Steam hesabını bağlaman gerekiyor: kazanırsan oyununu Steam üzerinden hediye ediyoruz. PlayStation, Xbox, Epic Games ve Nintendo'yu da bağlarsan daha çok puan toplar, öne geçersin.", "To get approved, link your Steam account: if you win, your game is gifted through Steam. Linking PlayStation, Xbox, Epic Games and Nintendo too earns more XP and puts you ahead.") }}</p>
          <p class="gh__muted">{{ L("Bağladığın Steam hesabı sana ait olmalı; başka bir üyede de bağlı olan hesaplar kabul edilmez. Bağladıktan sonra bu sayfayı açman yeterli, isteğin kendiliğinden onaylanır.", "It must be your own Steam account; accounts linked by another member aren't accepted. Once linked, just open this page again and you'll be approved automatically.") }}</p>
          <NuxtLink to="/dashboard/account?tab=platforms" class="gh__warnBtn"><v-icon icon="mdi-steam" size="18" />{{ L("Steam hesabımı bağla", "Link my Steam") }}</NuxtLink>
        </section>
        <section v-else-if="board.me.pending" class="gh__card gh__review">
          <span class="gh__review-ic"><v-icon icon="mdi-shield-search" size="30" /></span>
          <h3>{{ L("Katılım isteğin alındı", "Request received") }}</h3>
          <p>{{ L("Hesabın moderatörlerimiz tarafından inceleniyor. Oldukça kısa bir süre içinde sana e-posta ve bildirimle cevap vereceğiz.", "Our moderators are reviewing your account. We'll get back to you by email and notification shortly.") }}</p>
          <p class="gh__muted">{{ L("Onaylanınca puanın isteği gönderdiğin andan sayılır; beklerken kazandığın rozet puanı kaybolmaz.", "Once approved, your score counts from when you sent the request, so nothing earned while waiting is lost.") }}</p>
        </section>

        <!-- İstek onaylanmadı -->
        <section v-else-if="board.me.joined && board.me.steam === false && !ended" class="gh__card gh__review gh__review--warn">
          <span class="gh__review-ic"><v-icon icon="mdi-steam" size="30" /></span>
          <h3>{{ L("Steam bağlantın kaldırılmış", "Your Steam link was removed") }}</h3>
          <p>{{ L("Sıralamada yerin duruyor ama kampanya bittiğinde Steam hesabın bağlı değilse kazanamazsın; hediye Steam'i bağlı sıradaki katılımcıya geçer.", "You keep your place, but if Steam isn't linked when the campaign ends you can't win; the prize passes to the next player with Steam linked.") }}</p>
          <NuxtLink to="/dashboard/account?tab=platforms" class="gh__warnBtn"><v-icon icon="mdi-steam" size="18" />{{ L("Steam hesabımı yeniden bağla", "Link my Steam again") }}</NuxtLink>
        </section>
        <section v-else-if="board.me.rejected && !board.me.joined" class="gh__card gh__review gh__review--no">
          <span class="gh__review-ic"><v-icon icon="mdi-account-cancel-outline" size="30" /></span>
          <h3>{{ L("Katılım isteğin onaylanmadı", "Your request wasn't approved") }}</h3>
          <p v-if="board.me.rejectReason" class="gh__reason">{{ en ? giftRejectReason(board.me.rejectReason).text.en : giftRejectReason(board.me.rejectReason).text.tr }}</p>
          <p>{{ L("Bu karar yalnızca bu kampanyayı kapsar; hesabın ve siteyi kullanman etkilenmez. Hatalı olduğunu düşünüyorsan sana gelen e-postayı yanıtlayabilirsin.", "This only applies to this campaign; your account isn't affected. If you think it's a mistake, reply to the email we sent.") }}</p>
        </section>

        <section v-else-if="!board.me.joined && !ended && !isCampaign" id="katil" class="gh__card gh__joincard">
          <h3><v-icon icon="mdi-flag-checkered" size="20" /> {{ L("Katılmak istiyorum", "I want to join") }}</h3>
          <ul class="gh__terms">
            <li class="gh__must"><v-icon icon="mdi-steam" size="16" /> <span>{{ L("Katılmak için Steam hesabını bağlaman şart: kazanırsan oyununu Steam üzerinden hediye ediyoruz. Bağladığın Steam hesabı sana ait olmalı; başka bir üyede de bağlı olan hesaplar kabul edilmez.", "Linking your Steam account is required: if you win, your game is gifted through Steam. It must be your own Steam account; accounts already linked by another member aren't accepted.") }}<small>{{ L("İpucu: PlayStation, Xbox, Epic Games ve Nintendo hesaplarını da bağlamak sana daha çok rozet puanı kazandırır, seni diğer katılımcıların önüne geçirir ve kazanma şansını büyük ölçüde artırır.", "Tip: linking PlayStation, Xbox, Epic Games and Nintendo too earns you more badge XP, puts you ahead of other players and greatly boosts your chances.") }}</small></span></li>
            <li class="gh__must"><v-icon icon="mdi-link-lock" size="16" /> {{ L("Kampanya boyunca bağladığın hesaplar bağlı kalmalı. Bir hesabın bağlantısını kaldırırsan rozet puanın düşer; Steam bağlantını kaldırırsan katılımın geçersiz sayılır ve hediye Steam'i bağlı sıradaki katılımcıya geçer.", "Keep your linked accounts linked for the whole campaign. Unlinking an account lowers your badge XP; unlinking Steam voids your entry and the prize passes to the next player with Steam linked.") }}</li>
            <li><v-icon icon="mdi-shield-search" size="16" /> {{ L("Steam hesabın bağlıysa isteğin anında onaylanır; değilse moderatörlerimiz inceleyip e-postayla döner.", "With Steam linked you're approved instantly; otherwise moderators review and reply by email.") }}</li>
            <li><v-icon icon="mdi-restart" size="16" /> {{ L("Katıldığın anda sıfırdan başlarsın; yalnızca bundan sonra kazandığın rozet puanı sayılır.", "You start from zero; only badge XP earned after joining counts.") }}</li>
            <li><v-icon icon="mdi-account-multiple-check" size="16" /> {{ L(`Kampanya en az ${REF_MIN_PLAYERS} katılımcıyla geçerli olur.`, `The campaign needs at least ${REF_MIN_PLAYERS} players.`) }}</li>
            <li><v-icon icon="mdi-trophy-outline" size="16" /> {{ L("Bitişte birinci olan 3 oyundan birini seçer; oyun çıktığı gün hediye edilir.", "First place at the end picks one of 3 games, gifted on release day.") }}</li>
            <li><v-icon icon="mdi-shield-alert-outline" size="16" /> {{ L("Sahte hesap ya da hileli puan katılımı geçersiz kılar.", "Fake accounts or cheated XP disqualify you.") }}</li>
          </ul>
          <div class="gh__member">
            <span>{{ L("Üyelere özel kod", "Members' code") }}</span>
            <button type="button" class="gh__member-code" :aria-label="L('Kodu kopyala', 'Copy code')" @click="copy(REF_MEMBER_CODE, 'member')">
              {{ REF_MEMBER_CODE }} <v-icon :icon="copied === 'member' ? 'mdi-check' : 'mdi-content-copy'" size="18" />
            </button>
          </div>
          <form class="gh__joinform" @submit.prevent="joinNow">
            <input v-model="joinCode" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" :maxlength="REF_LEN + 2" :placeholder="L('Kodu buraya yaz', 'Type the code here')" :aria-label="L('Katılım kodu', 'Join code')" @input="joinCode = normalizeRefCode(joinCode)" />
            <button type="submit" class="gh__joinbtn" :disabled="!codeReady || joining">
              <v-icon :icon="joining ? 'mdi-loading mdi-spin' : 'mdi-check-bold'" size="18" /> {{ L("Katıl", "Join") }}
            </button>
          </form>
          <small v-if="joinErr" class="gh__err">{{ joinErr }}</small>
        </section>

        <!-- Senin durumun (katılan) -->
        <section v-else-if="board.me.joined" class="gh__card">
          <h3><v-icon icon="mdi-chart-line-variant" size="20" /> {{ L("Senin durumun", "Your status") }}</h3>
          <div class="gh__tiles">
            <div><b>#{{ board.me.rank ?? "–" }}</b><span>{{ L("sıra", "rank") }}</span></div>
            <div><b>{{ fmt(myXp?.xp ?? 0) }}</b><span>{{ L("katıldıktan sonra XP", "XP since joining") }}</span></div>
            <div><b>{{ myXp?.level ?? "–" }}</b><span>{{ L("seviye", "level") }}</span></div>
          </div>
          <p class="gh__muted">
            <template v-if="board.me.rank === 1">{{ L("Zirvedesin! Rozet puanı topladıkça yerini korursun.", "You're on top! Keep earning badge XP to stay there.") }}</template>
            <template v-else-if="gapUp">{{ L(`Bir üst sıraya ${fmt(gapUp)} XP kaldı.`, `${fmt(gapUp)} XP to the next rank.`) }}</template>
            <template v-else>{{ L("Rozet puanı topladıkça yükselirsin.", "Earn badge XP to climb.") }}</template>
          </p>
          <NuxtLink to="/dashboard/rozetler" class="gh__btn gh__btn--ghost"><v-icon icon="mdi-medal-outline" size="17" /> {{ L("Rozet kazan", "Earn badges") }}</NuxtLink>
        </section>

        <!-- Site sahibi -->
        <section v-else-if="isCampaign" class="gh__card">
          <h3><v-icon icon="mdi-shield-account-outline" size="20" /> {{ L("Kampanya yönetimi", "Campaign admin") }}</h3>
          <p class="gh__muted">{{ L("Katılımcıları gör, hileli ya da sahte hesapları ele, istersen geri al.", "See players, remove fake or cheating accounts, undo if needed.") }}</p>
          <NuxtLink to="/dashboard/kampanya-yonetimi" class="gh__btn"><v-icon icon="mdi-account-group-outline" size="17" /> {{ L("Katılımcıları yönet", "Manage players") }}</NuxtLink>
        </section>

        <!-- Katılım + ilk 5 -->
        <section class="gh__card">
          <h3><v-icon icon="mdi-trophy-outline" size="20" /> {{ L("Sıralama", "Standings") }}</h3>
          <div class="gh__part">
            <span><b>{{ fmt(count) }}</b> {{ valid ? L("katılımcı", "players") : `/ ${REF_MIN_PLAYERS} ${L("katılımcı", "players")}` }}</span>
            <em v-if="valid"><v-icon icon="mdi-check-decagram" size="14" /> {{ L("Geçerli", "On") }}</em>
          </div>
          <div v-if="!valid" class="gh__bar"><i :style="{ width: `${pct}%` }" /></div>
          <ol v-if="top.length" class="gh__top" :class="{ pending: !valid }">
            <li v-for="(r, i) in top" :key="r.uid" :class="{ me: board.me.rank === i + 1 }">
              <span>{{ i + 1 }}</span>
              <PanelUserAvatar :src="r.photo" :name="r.name" :size="28" />
              <strong>{{ r.name }}</strong>
              <b>{{ fmt(r.xp) }} XP</b>
            </li>
          </ol>
          <p v-else class="gh__muted">{{ L("Henüz katılan yok. İlk sen ol!", "No one has joined yet. Be the first!") }}</p>
          <NuxtLink to="/oyun-hediyesi" class="gh__more">{{ L("Tüm sıralama", "Full standings") }} <v-icon icon="mdi-arrow-right" size="16" /></NuxtLink>
        </section>

        <!-- Kod -->
        <section class="gh__card">
          <h3><v-icon icon="mdi-ticket-percent-outline" size="20" /> {{ isCampaign ? L("Kampanya kodu", "Campaign code") : L("Davet kodun", "Your invite code") }}</h3>
          <button type="button" class="gh__code" :aria-label="L('Kodu kopyala', 'Copy code')" @click="copy(myCode, 'code')">
            <span>{{ myCode }}</span>
            <v-icon :icon="copied === 'code' ? 'mdi-check' : 'mdi-content-copy'" size="20" />
          </button>
          <p class="gh__muted">
            {{
              isCampaign
                ? L("Reklamlarda verdiğin herkese açık kod. Bu kodla gelenler kampanyaya katılır.", "The public code from your ads. Everyone who joins with it enters the campaign.")
                : L("Arkadaşın kayıt olurken bu kodu girerse kampanyaya katılır.", "If a friend enters this code when signing up, they join the campaign.")
            }}
          </p>
          <div class="gh__actions">
            <button type="button" class="gh__btn" @click="share(myCode)"><v-icon icon="mdi-share-variant" size="17" /> {{ L("Paylaş", "Share") }}</button>
            <button type="button" class="gh__btn gh__btn--ghost" @click="copy(link(myCode), 'link')">
              <v-icon :icon="copied === 'link' ? 'mdi-check' : 'mdi-link-variant'" size="17" /> {{ copied === "link" ? L("Kopyalandı", "Copied") : L("Bağlantıyı kopyala", "Copy link") }}
            </button>
          </div>
          <p class="gh__muted">{{ L(`Kodunla katılan: ${board.me.invited} kişi`, `Joined with your code: ${board.me.invited}`) }}</p>
        </section>

        <!-- Ödüller -->
        <section class="gh__card">
          <h3><v-icon icon="mdi-gift-outline" size="20" /> {{ L("Ödüller", "Prizes") }}</h3>
          <div class="gh__prizes">
            <figure v-for="g in GIFT_GAMES" :key="g.name">
              <img :src="g.cover" :alt="g.name" loading="lazy" />
              <figcaption>{{ g.name }}</figcaption>
            </figure>
          </div>
          <p class="gh__muted">{{ L("Kazanan birini seçer, oyun çıktığı gün hediye edilir.", "The winner picks one, gifted on release day.") }}</p>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.gh { display: flex; flex-direction: column; gap: 1.1rem; width: 100%; max-width: 1180px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
@media (max-width: 600px) { .gh { padding: 1rem 0.75rem 2rem; } }
.gh__skel { display: grid; gap: 0.8rem; }
.gh__skel div { height: 170px; border-radius: 20px; background: linear-gradient(90deg, rgb(148 163 184 / 0.08), rgb(148 163 184 / 0.16), rgb(148 163 184 / 0.08)); background-size: 300% 100%; animation: gh-shine 1.4s ease-in-out infinite; }
@keyframes gh-shine { from { background-position: 100% 0; } to { background-position: -50% 0; } }
.gh__empty { display: grid; justify-items: center; gap: 0.6rem; padding: 2.5rem 1rem; opacity: 0.85; }

/* Banner */
.gh__banner { position: relative; isolation: isolate; overflow: hidden; min-height: 260px; border-radius: 24px; border: 1px solid rgb(74 222 128 / 0.28); background: #05080f; box-shadow: 0 30px 70px -45px rgb(74 222 128 / 0.6); color: #f1f5f9; }
.gh__slices { position: absolute; inset: 0 -10%; z-index: -2; display: flex; }
.gh__slice { position: relative; flex: 1; overflow: hidden; transform: skewX(-14deg); border-right: 2px solid rgb(74 222 128 / 0.5); }
.gh__slice:last-child { border-right: 0; }
.gh__slice img { position: absolute; inset: 0 -30%; width: 160%; height: 100%; object-fit: cover; transform: skewX(14deg) scale(1.08); animation: gh-ken 26s ease-in-out infinite alternate; animation-delay: calc(var(--i) * -7s); }
@keyframes gh-ken { to { transform: skewX(14deg) scale(1.2) translateX(2%); } }
.gh__shade { position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, rgb(5 8 15 / 0.92) 0%, rgb(5 8 15 / 0.7) 45%, rgb(5 8 15 / 0.35) 100%), linear-gradient(0deg, rgb(5 8 15 / 0.6), transparent 60%); }
.gh__banner-body { display: flex; align-items: flex-end; justify-content: space-between; gap: 1.5rem; min-height: 260px; padding: 1.6rem 1.8rem; font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif; }
.gh__eyebrow { display: inline-flex; align-items: center; gap: 0.35rem; margin: 0 0 0.5rem; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: #4ade80; }
.gh__banner h2 { margin: 0 0 1rem; font-size: clamp(1.3rem, 2.6vw, 2rem); font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; line-height: 1.15; text-shadow: 0 4px 24px rgb(0 0 0 / 0.6); }
.gh__clock { display: flex; align-items: flex-start; gap: 0.5rem; }
.gh__clock > div { display: grid; justify-items: center; gap: 0.15rem; }
.gh__clock b { font-size: clamp(2rem, 4.4vw, 3.2rem); font-weight: 500; line-height: 1; letter-spacing: 0.05em; font-variant-numeric: tabular-nums; text-shadow: 0 0 18px rgb(255 255 255 / 0.3), 0 0 40px rgb(74 222 128 / 0.3); }
.gh__clock small { font-size: 0.62rem; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; opacity: 0.7; }
.gh__clock-sep { font-size: clamp(1.6rem, 3.4vw, 2.5rem); line-height: 1; opacity: 0.8; }
.gh__rankbox { display: grid; justify-items: center; gap: 0.1rem; padding: 0.9rem 1.3rem; border-radius: 18px; border: 1px solid rgb(74 222 128 / 0.45); background: rgb(5 8 15 / 0.55); backdrop-filter: blur(8px); box-shadow: 0 0 40px -12px rgb(74 222 128 / 0.8); }
.gh__rankbox small { font-size: 0.68rem; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; opacity: 0.7; }
.gh__rankbox b { font-size: 2.4rem; font-weight: 900; line-height: 1; color: #4ade80; }
.gh__rankbox span { font-size: 0.8rem; font-weight: 700; opacity: 0.85; }

/* Kartlar */
.gh__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; align-items: stretch; }
.gh__card { display: flex; flex-direction: column; gap: 0.75rem; padding: 1.15rem 1.25rem; border-radius: 20px; border: 1px solid rgb(148 163 184 / 0.16); background: radial-gradient(120% 90% at 0% 0%, rgb(74 222 128 / 0.06), transparent 55%), rgb(15 23 42 / 0.55); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.04); }
.gh__card h3 { display: flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 1rem; font-weight: 800; }
.gh__card h3 .v-icon { color: #4ade80; }
.gh__muted { margin: 0; font-size: 0.82rem; line-height: 1.5; opacity: 0.7; }
.gh__btn { display: inline-flex; align-items: center; gap: 0.35rem; width: fit-content; padding: 0.55rem 1rem; border-radius: 12px; font-size: 0.85rem; font-weight: 800; background: #4ade80; color: #04120a; text-decoration: none; }
.gh__btn--ghost { background: transparent; color: inherit; border: 1px solid rgb(148 163 184 / 0.3); }
.gh__err { color: #f87171; font-size: 0.8rem; }
.gh__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }

.gh__tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
.gh__tiles div { display: grid; gap: 0.1rem; padding: 0.7rem 0.8rem; border-radius: 14px; background: rgb(2 6 23 / 0.45); border: 1px solid rgb(148 163 184 / 0.12); }
.gh__tiles b { font-size: 1.35rem; font-weight: 900; color: #4ade80; font-variant-numeric: tabular-nums; }
.gh__tiles span { font-size: 0.72rem; opacity: 0.7; }

.gh__part { display: flex; align-items: center; gap: 0.5rem; font-size: 0.88rem; opacity: 0.9; }
.gh__part b { font-size: 1.4rem; font-weight: 900; }
.gh__part em { display: inline-flex; align-items: center; gap: 0.2rem; font-style: normal; font-size: 0.72rem; font-weight: 800; color: #4ade80; padding: 0.15rem 0.5rem; border-radius: 999px; background: rgb(74 222 128 / 0.12); }
.gh__bar { position: relative; height: 8px; border-radius: 999px; background: rgb(148 163 184 / 0.15); overflow: hidden; }
.gh__bar i { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: linear-gradient(90deg, #2dd4bf, #4ade80); }
.gh__top { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.3rem; }
.gh__top.pending { filter: grayscale(1); opacity: 0.65; }
.gh__top li { display: flex; align-items: center; gap: 0.6rem; padding: 0.35rem 0.5rem; border-radius: 11px; background: rgb(2 6 23 / 0.35); }
.gh__top li.me { background: rgb(74 222 128 / 0.12); outline: 1px solid rgb(74 222 128 / 0.4); }
.gh__top li > span { width: 20px; text-align: center; font-weight: 900; opacity: 0.7; }
.gh__top strong { flex: 1; min-width: 0; font-size: 0.86rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gh__top b { font-size: 0.82rem; color: #4ade80; font-variant-numeric: tabular-nums; }
.gh__more { display: inline-flex; align-items: center; gap: 0.25rem; width: fit-content; font-size: 0.84rem; font-weight: 800; color: #4ade80; text-decoration: none; }

.gh__code { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; padding: 0.7rem 1rem 0.7rem 1.1rem; border-radius: 16px; border: 1.5px dashed rgb(74 222 128 / 0.6); background: rgb(74 222 128 / 0.06); color: inherit; cursor: pointer; }
.gh__code span { font-size: 1.6rem; font-weight: 900; letter-spacing: 0.3em; }
.gh__code .v-icon { color: #4ade80; }

.gh__prizes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
.gh__prizes figure { margin: 0; display: grid; gap: 0.3rem; }
.gh__prizes img { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 12px; border: 1px solid rgb(74 222 128 / 0.2); box-shadow: 0 12px 30px -18px rgb(74 222 128 / 0.7); }
.gh__prizes figcaption { font-size: 0.72rem; font-weight: 700; line-height: 1.25; opacity: 0.85; }

.gh__review { grid-column: 1 / -1; align-items: center; text-align: center; padding: 1.8rem 1.4rem; border-color: rgb(96 165 250 / 0.35); background: radial-gradient(120% 100% at 50% 0%, rgb(96 165 250 / 0.14), transparent 60%), rgb(15 23 42 / 0.6); box-shadow: 0 20px 50px -30px rgb(96 165 250 / 0.7); }
.gh__review h3 { justify-content: center; font-size: 1.15rem; }
.gh__review p { margin: 0; max-width: 34rem; font-size: 0.9rem; line-height: 1.6; opacity: 0.85; }
.gh__review-ic { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 50%; color: #60a5fa; background: rgb(96 165 250 / 0.12); border: 1px dashed rgb(96 165 250 / 0.5); box-shadow: 0 0 36px -8px rgb(96 165 250 / 0.8); animation: gh-pulse 2.4s ease-in-out infinite; }
@keyframes gh-pulse { 50% { box-shadow: 0 0 52px -4px rgb(96 165 250 / 0.9); } }
.gh__review--no { border-color: rgb(248 113 113 / 0.3); background: radial-gradient(120% 100% at 50% 0%, rgb(248 113 113 / 0.1), transparent 60%), rgb(15 23 42 / 0.6); box-shadow: none; }
.gh__reason { padding: 0.7rem 0.9rem; border-radius: 12px; border-left: 3px solid #f87171; background: rgb(248 113 113 / 0.08); text-align: left; opacity: 1 !important; }
.gh__review--no .gh__review-ic { color: #f87171; background: rgb(248 113 113 / 0.1); border-color: rgb(248 113 113 / 0.45); box-shadow: none; animation: none; }
.gh__joincard { grid-column: 1 / -1; scroll-margin-top: 5rem; border-color: rgb(74 222 128 / 0.35); background: radial-gradient(120% 90% at 0% 0%, rgb(74 222 128 / 0.12), transparent 60%), rgb(15 23 42 / 0.6); box-shadow: 0 20px 50px -30px rgb(74 222 128 / 0.7); }
.gh__terms { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.45rem 1rem; }
.gh__terms li { display: flex; gap: 0.55rem; align-items: flex-start; font-size: 0.86rem; line-height: 1.5; opacity: 0.85; }
.gh__terms li.gh__must { opacity: 1; font-weight: 700; padding: 0.55rem 0.7rem; border-radius: 12px; border: 1px solid rgb(251 191 36 / 0.5); background: rgb(251 191 36 / 0.1); }
.gh__terms li.gh__must .v-icon { color: #fbbf24; }
.gh__terms li.gh__must small { display: block; margin-top: 0.3rem; font-weight: 600; opacity: 0.85; }
.gh__review--warn { border-color: rgb(251 191 36 / 0.55) !important; }
.gh__review--warn .gh__review-ic { color: #fbbf24; background: rgb(251 191 36 / 0.14); }
.gh__warnBtn { display: inline-flex; align-items: center; gap: 0.4rem; margin-top: 0.4rem; padding: 0.6rem 1.1rem; border-radius: 999px; font-weight: 800; background: #fbbf24; color: #1c1300; text-decoration: none; }
.gh__terms .v-icon { margin-top: 0.15rem; color: #4ade80; flex: none; }
.gh__member { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; }
.gh__member > span { font-size: 0.78rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.7; }
.gh__member-code { display: inline-flex; align-items: center; gap: 0.6rem; padding: 0.45rem 0.9rem; border-radius: 12px; font-size: 1.2rem; font-weight: 900; letter-spacing: 0.22em; color: inherit; border: 1.5px dashed rgb(74 222 128 / 0.6); background: rgb(74 222 128 / 0.06); cursor: pointer; }
.gh__member-code .v-icon { color: #4ade80; }
.gh__joinform { display: flex; gap: 0.6rem; max-width: 460px; }
.gh__joinform input { flex: 1; min-width: 0; height: 48px; padding: 0 1rem; border-radius: 12px; font-size: 1.1rem; font-weight: 800; letter-spacing: 0.2em; text-transform: uppercase; color: inherit; border: 1px solid rgb(148 163 184 / 0.3); background: rgb(2 6 23 / 0.5); outline: none; }
.gh__joinform input:focus { border-color: #4ade80; box-shadow: 0 0 0 3px rgb(74 222 128 / 0.18); }
.gh__joinform input::placeholder { letter-spacing: 0.02em; font-weight: 600; text-transform: none; opacity: 0.5; }
.gh__joinbtn { display: inline-flex; align-items: center; gap: 0.4rem; height: 48px; padding: 0 1.3rem; border-radius: 12px; font-weight: 800; color: #03140a; background: linear-gradient(135deg, #86efac, #4ade80 50%, #2dd4bf); box-shadow: 0 10px 28px -12px rgb(74 222 128 / 0.9); cursor: pointer; }
.gh__joinbtn:disabled { opacity: 0.45; cursor: default; box-shadow: none; }

@media (max-width: 900px) {
  .gh__grid { grid-template-columns: 1fr; }
  .gh__terms { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .gh__banner-body { flex-direction: column; align-items: flex-start; padding: 1.2rem; }
  .gh__slices { inset: 0 -40%; }
  .gh__rankbox { flex-direction: row; display: flex; align-items: baseline; gap: 0.6rem; padding: 0.6rem 1rem; }
  .gh__rankbox b { font-size: 1.6rem; }
  .gh__code span { font-size: 1.3rem; }
}
@media (prefers-reduced-motion: reduce) { .gh__slice img, .gh__skel div { animation: none; } }
/* Aydınlık tema */
:global(.panel-shell[data-theme="light"] .gh__card) { background: #fff; border-color: rgb(15 23 42 / 0.09); box-shadow: 0 8px 24px -16px rgb(15 23 42 / 0.25); }
:global(.panel-shell[data-theme="light"] .gh__tiles div),
:global(.panel-shell[data-theme="light"] .gh__top li) { background: rgb(15 23 42 / 0.035); border-color: rgb(15 23 42 / 0.08); }
:global(.panel-shell[data-theme="light"] .gh__review) { background: radial-gradient(120% 100% at 50% 0%, rgb(59 130 246 / 0.08), transparent 60%), #fff; }
:global(.panel-shell[data-theme="light"] .gh__review--no) { background: radial-gradient(120% 100% at 50% 0%, rgb(239 68 68 / 0.07), transparent 60%), #fff; }
:global(.panel-shell[data-theme="light"] .gh__joincard) { background: radial-gradient(120% 90% at 0% 0%, rgb(34 197 94 / 0.08), transparent 60%), #fff; }
:global(.panel-shell[data-theme="light"] .gh__joinform input) { background: #fff; border-color: rgb(15 23 42 / 0.18); }
</style>
