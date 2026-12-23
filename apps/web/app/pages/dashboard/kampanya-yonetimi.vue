<script setup lang="ts">
/**
 * Kampanya yönetimi (yalnızca site sahibi): oyun hediyesi katılımcıları sayfa sayfa; katılımcıyı ele ya da elemeyi geri al.
 * Elenen yeniden katılamaz; geri alınınca eski puanıyla döner. Kampanya bitince sıralama donar, işlem kapanır.
 */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { GIFT_ENDS_AT, GIFT_REJECT_REASONS, REF_MIN_PLAYERS, giftRejectReason, type GiftRejectReasonId, type PendingEntrant, type PublicGiftBoard } from "~/utils/referral/referral";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { tx, locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const { $auth } = useNuxtApp() as any;
useSeoMeta({ title: () => `${tx("panel.services.gift")} | npmrungame`, robots: "noindex, nofollow" });

const board = ref<PublicGiftBoard | null>(null);
const page = ref(1);
const pendPage = ref(1);
const loading = ref(true);
const failed = ref(false);
const busy = ref("");
const err = ref("");
type Act = "approve" | "reject" | "remove" | "restore" | "warn";
const confirmFor = ref<{ action: Act; uids: string[]; name: string } | null>(null);
const picked = ref<string[]>([]);
const pending = computed(() => board.value?.pending || []);
const allPicked = computed(() => pending.value.length > 0 && picked.value.length === pending.value.length);
function togglePick(uid: string) {
  picked.value = picked.value.includes(uid) ? picked.value.filter((x) => x !== uid) : [...picked.value, uid];
}
function pickAll() {
  picked.value = allPicked.value ? [] : pending.value.map((p) => p.uid);
}
const reason = ref<GiftRejectReasonId>("terms");
/** Ret penceresinde önerilen gerekçe: isteğin takıldığı kontrole göre */
function suggestReason(uids: string[]): GiftRejectReasonId {
  const p = pending.value.find((x) => x.uid === uids[0]);
  if (!p) return "terms";
  if (p.disposable || p.flags.includes("disposable")) return "disposable_email";
  if (p.flags.includes("same_platform")) return "duplicate";
  if (p.flags.includes("burst")) return "automated";
  if (p.warnedAt || p.flags.includes("no_steam")) return "no_steam";
  if (!p.platforms.length) return "no_activity";
  if (p.burst >= 3) return "automated";
  return "unverified";
}
const ask = (action: Act, uids: string[], name: string) => {
  if (action === "reject") reason.value = suggestReason(uids);
  confirmFor.value = { action, uids, name };
};
/** Hesap yaşı: "3 gün" / "5 saat" */
function age(ms: number) {
  if (!ms) return "–";
  const h = Math.max(0, (Date.now() - ms) / 3_600_000);
  if (h < 1) return L("1 saatten az", "under 1h");
  if (h < 48) return L(`${Math.floor(h)} saat`, `${Math.floor(h)}h`);
  return L(`${Math.floor(h / 24)} gün`, `${Math.floor(h / 24)}d`);
}
/** Basit risk işareti: şüpheli e-posta, platform yok, yeni hesap, aynı anda çok istek */
function risks(p: PendingEntrant) {
  const out: string[] = [];
  if (p.disposable) out.push(L("Tek kullanımlık e-posta", "Disposable email"));
  if (!p.platforms.length) out.push(L("Platform bağlı değil", "No platform linked"));
  else if (p.flags.includes("no_steam")) out.push(L("Steam bağlı değil (hediye için şart)", "Steam not linked (required for the gift)"));
  if (p.createdAt && Date.now() - p.createdAt < 3_600_000) out.push(L("1 saatten yeni hesap", "Account under 1h old"));
  if (p.burst >= 3) out.push(L(`Aynı 10 dakikada ${p.burst} istek daha`, `${p.burst} more requests within 10 min`));
  if (p.flags.includes("same_platform")) out.push(L("Bağlı oyun hesabı başka bir katılımcıda da var", "Linked game account also used by another player"));
  if (p.flags.includes("check_failed")) out.push(L("Otomatik kontrol yapılamadı", "Automatic check failed"));
  return out;
}

const auth = async () => ({ Authorization: `Bearer ${String((await $auth?.currentUser?.getIdToken?.()) || "")}` });

async function load(p = page.value, pp = pendPage.value) {
  try {
    board.value = (await $fetch("/api/referral/admin", { query: { page: p, pending: pp }, headers: await auth(), retry: 0 })) as PublicGiftBoard;
    page.value = board.value.page;
    pendPage.value = board.value.pendingPage || 1;
    picked.value = picked.value.filter((x) => board.value?.pending?.some((q) => q.uid === x));
    failed.value = false;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (!roleCaps.owner.value) void router.replace("/dashboard");
    else void load(1);
  },
  { immediate: true }
);

const ended = computed(() => !!board.value?.ended || Date.now() >= GIFT_ENDS_AT);

async function run(direct?: { action: Act; uids: string[] }) {
  const c = direct || confirmFor.value;
  if (!c || busy.value) return;
  busy.value = c.uids.length > 1 ? "bulk" : c.uids[0]!;
  err.value = "";
  try {
    const who = c.uids.length > 1 ? { uids: c.uids } : { uid: c.uids[0] };
    const body = { action: c.action, ...who, ...(c.action === "reject" ? { reason: reason.value } : {}) };
    const r = (await $fetch("/api/referral/admin", { method: "POST", body, headers: await auth(), retry: 0 })) as { failed?: string[] };
    if (r?.failed?.length) err.value = L(`${r.failed.length} kişide yapılamadı.`, `Failed for ${r.failed.length}.`);
    confirmFor.value = null;
    picked.value = picked.value.filter((x) => !c.uids.includes(x));
    await load();
  } catch (e: any) {
    err.value = String(e?.data?.statusMessage || "") === "ended" ? L("Kampanya bitti, sıralama dondu.", "The campaign is over.") : L("Yapılamadı, yeniden dene.", "Couldn't do it, try again.");
  } finally {
    busy.value = "";
  }
}

const dlgTitle = computed(() => {
  const c = confirmFor.value;
  if (!c) return "";
  return {
    approve: L(`${c.name} onaylansın mı?`, `Approve ${c.name}?`),
    warn: L(`${c.name} uyarılsın mı?`, `Warn ${c.name}?`),
    reject: L(`${c.name} reddedilsin mi?`, `Reject ${c.name}?`),
    remove: L(`${c.name} elensin mi?`, `Remove ${c.name}?`),
    restore: L(`${c.name} geri alınsın mı?`, `Restore ${c.name}?`),
  }[c.action];
});
const dlgText = computed(() => {
  const c = confirmFor.value;
  if (!c) return "";
  return {
    approve: L("Sıralamaya girer; puanı isteği gönderdiği andan sayılır. Onay e-postası ve bildirimi gider.", "They join the standings, scored from their request. An approval email and notification go out."),
    warn: L("Üyeye e-posta ve bildirim gider: \"Steam hesabın bağlı değil; kazanırsan oyun Steam'den hediye edileceği için bağlaman şart, hesap sana ait olmalı.\" İstek beklemede kalır; Steam'i bağlayıp kampanya sayfasını açınca kendiliğinden onaylanır.", "The member gets an email and notification: link their own Steam account (the gift is sent via Steam). The request stays pending and is approved automatically once they link one and open the campaign page."),
    reject: L("Bir gerekçe seç; seçtiğin metin ret e-postasında üyeye iletilir. Yeniden istek gönderemez, istersen sonra geri alabilirsin.", "Pick a reason; its text goes to the member in the rejection email. They can't request again; you can undo later."),
    remove: L("Sıralamadan çıkar ve kampanyaya yeniden katılamaz. İstersen sonra geri alabilirsin.", "They leave the standings and can't rejoin. You can undo it later."),
    restore: L("Onaylı olarak, eski puanıyla sıralamaya döner.", "They return approved, with their previous score."),
  }[c.action];
});
const dlgOk = computed(() => ({ approve: L("Onayla", "Approve"), warn: L("Uyar", "Warn"), reject: L("Reddet", "Reject"), remove: L("Ele", "Remove"), restore: L("Geri al", "Undo") })[confirmFor.value?.action || "approve"]);

const daysLeft = computed(() => Math.max(0, Math.ceil((GIFT_ENDS_AT - Date.now()) / 86_400_000)));
const fmt = (n: number) => n.toLocaleString(en.value ? "en-US" : "tr-TR");
const dt = (ms: number) => new Date(ms).toLocaleString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
</script>

<template>
  <div class="adm-page ky">
    <header class="adm-page__head ky__head">
      <div>
        <PanelPageTitle :text="tx('panel.services.gift')" />
        <p class="adm-page__lead">{{ tx("panel.services.giftDesc") }}</p>
      </div>
      <NuxtLink to="/oyun-hediyesi" class="ky__open"><v-icon icon="mdi-open-in-new" size="16" /> {{ L("Kampanya sayfası", "Campaign page") }}</NuxtLink>
    </header>

    <div class="ky__stats">
      <div class="ky__stat" style="--t: #4ade80">
        <span class="ky__stat-ic"><v-icon icon="mdi-account-group-outline" size="22" /></span>
        <div><b>{{ fmt(board?.count ?? 0) }}</b><small>{{ L("katılımcı", "players") }}</small></div>
      </div>
      <div class="ky__stat" style="--t: #f87171">
        <span class="ky__stat-ic"><v-icon icon="mdi-account-cancel-outline" size="22" /></span>
        <div><b>{{ fmt(board?.removed?.length ?? 0) }}</b><small>{{ L("elenen", "removed") }}</small></div>
      </div>
      <div class="ky__stat" :style="{ '--t': (board?.count ?? 0) >= REF_MIN_PLAYERS ? '#4ade80' : '#fbbf24' }">
        <span class="ky__stat-ic"><v-icon :icon="(board?.count ?? 0) >= REF_MIN_PLAYERS ? 'mdi-check-decagram' : 'mdi-timer-sand'" size="22" /></span>
        <div>
          <b>{{ (board?.count ?? 0) >= REF_MIN_PLAYERS ? L("Geçerli", "On") : `${board?.count ?? 0}/${REF_MIN_PLAYERS}` }}</b>
          <small>{{ (board?.count ?? 0) >= REF_MIN_PLAYERS ? L("kampanya geçerli", "campaign is on") : L(`${REF_MIN_PLAYERS} katılımcı gerekiyor`, `${REF_MIN_PLAYERS} players needed`) }}</small>
          <i v-if="(board?.count ?? 0) < REF_MIN_PLAYERS" class="ky__mini"><em :style="{ width: `${Math.min(100, ((board?.count ?? 0) / REF_MIN_PLAYERS) * 100)}%` }" /></i>
        </div>
      </div>
      <div class="ky__stat" style="--t: #60a5fa">
        <span class="ky__stat-ic"><v-icon icon="mdi-calendar-clock" size="22" /></span>
        <div><b>{{ daysLeft }}</b><small>{{ L("gün kaldı", "days left") }}</small></div>
      </div>
    </div>

    <p v-if="ended" class="ky__note"><v-icon icon="mdi-snowflake" size="16" /> {{ L("Kampanya bitti, sıralama donduruldu. Eleme kapalı.", "The campaign is over and frozen. Removal is closed.") }}</p>
    <p v-if="err" class="ky__err">{{ err }}</p>

    <!-- Onay bekleyenler -->
    <section class="ky__card ky__card--pend">
      <header class="ky__pend-head">
        <h2><v-icon icon="mdi-shield-search" size="20" /> {{ L("Onay bekleyenler", "Waiting for approval") }} <span class="ky__badge">{{ board?.pendingCount ?? pending.length }}</span></h2>
        <div v-if="pending.length > 1 && !ended" class="ky__bulk">
          <button type="button" class="ky__btn" @click="pickAll">
            <v-icon :icon="allPicked ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'" size="16" /> {{ (board?.pendingPages ?? 1) > 1 ? L("Bu sayfayı seç", "Select page") : L("Tümünü seç", "Select all") }}
          </button>
          <template v-if="picked.length">
            <button type="button" class="ky__btn ky__btn--ok" :disabled="!!busy" @click="ask('approve', picked, L(`${picked.length} kişi`, `${picked.length} people`))"><v-icon icon="mdi-check-bold" size="16" /> {{ L(`Onayla (${picked.length})`, `Approve (${picked.length})`) }}</button>
            <button type="button" class="ky__btn ky__btn--warn" :disabled="!!busy" @click="ask('warn', picked, L(`${picked.length} kişi`, `${picked.length} people`))"><v-icon icon="mdi-bell-alert-outline" size="16" /> {{ L(`Uyar (${picked.length})`, `Warn (${picked.length})`) }}</button>
            <button type="button" class="ky__btn ky__btn--bad" :disabled="!!busy" @click="ask('reject', picked, L(`${picked.length} kişi`, `${picked.length} people`))"><v-icon icon="mdi-close-thick" size="16" /> {{ L(`Reddet (${picked.length})`, `Reject (${picked.length})`) }}</button>
          </template>
        </div>
      </header>
      <p v-if="!pending.length" class="ky__muted ky__ok"><v-icon icon="mdi-check-circle-outline" size="18" /> {{ L("Bekleyen istek yok.", "No pending requests.") }}</p>
      <div v-else class="ky__pend">
        <article v-for="p in pending" :key="p.uid" class="ky__req" :class="{ on: picked.includes(p.uid) }">
          <div class="ky__req-top ky__req-col">
            <button v-if="pending.length > 1 && !ended" type="button" class="ky__pick" :aria-pressed="picked.includes(p.uid)" :aria-label="L('Seç', 'Select')" @click="togglePick(p.uid)">
              <v-icon :icon="picked.includes(p.uid) ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'" size="20" />
            </button>
            <PanelUserAvatar :src="p.photo" :name="p.name" :size="40" />
            <div class="ky__req-who">
              <NuxtLink :to="`/dashboard/players/${p.uid}`" class="ky__name">{{ p.name }}</NuxtLink>
              <small>@{{ p.username || "–" }}</small>
              <small class="ky__mail" :title="p.email"><v-icon icon="mdi-email-outline" size="13" /> {{ p.email || L("e-posta yok", "no email") }}</small>
            </div>
          </div>
          <div class="ky__req-col ky__req-mid">
          <dl class="ky__facts">
            <div><dt>{{ L("Hesap yaşı", "Account age") }}</dt><dd>{{ age(p.createdAt) }}</dd></div>
            <div><dt>{{ L("İstek", "Requested") }}</dt><dd>{{ dt(p.at) }}</dd></div>
            <div><dt>{{ L("Kod", "Code") }}</dt><dd>{{ p.code }}</dd></div>
            <div><dt>{{ L("Rozet", "Badges") }}</dt><dd>{{ p.badges }} · {{ L("Sv.", "Lv.") }} {{ p.level }}</dd></div>
          </dl>
          <div class="ky__plats">
            <span v-for="x in p.platforms" :key="x" class="ky__chip ky__chip--ok">{{ x }}</span>
            <span v-if="!p.platforms.length" class="ky__chip">{{ L("Platform yok", "No platform") }}</span>
            <span v-if="p.warnedAt" class="ky__chip ky__chip--warn"><v-icon icon="mdi-bell-check-outline" size="13" /> {{ L(`Uyarıldı · ${age(p.warnedAt)} önce`, `Warned · ${age(p.warnedAt)} ago`) }}</span>
          </div>
          </div>
          <ul v-if="risks(p).length" class="ky__risks ky__req-col">
            <li v-for="r in risks(p)" :key="r"><v-icon icon="mdi-alert-outline" size="14" /> {{ r }}</li>
          </ul>
          <p v-else class="ky__clean ky__req-col"><v-icon icon="mdi-shield-check-outline" size="14" /> {{ L("Risk işareti yok", "No risk signs") }}</p>
          <div v-if="!ended" class="ky__req-acts">
            <button type="button" class="ky__btn ky__btn--bad" :disabled="!!busy" @click="ask('reject', [p.uid], p.name)"><v-icon icon="mdi-close-thick" size="16" /> {{ L("Reddet", "Reject") }}</button>
            <button type="button" class="ky__btn ky__btn--warn" :disabled="!!busy" @click="ask('warn', [p.uid], p.name)"><v-icon icon="mdi-bell-alert-outline" size="16" /> {{ p.warnedAt ? L("Tekrar uyar", "Warn again") : L("Uyar", "Warn") }}</button>
            <button type="button" class="ky__btn ky__btn--ok" :disabled="!!busy" @click="run({ action: 'approve', uids: [p.uid] })">
              <v-icon :icon="busy === p.uid ? 'mdi-loading mdi-spin' : 'mdi-check-bold'" size="16" /> {{ L("Onayla", "Approve") }}
            </button>
          </div>
        </article>
      </div>
      <nav v-if="(board?.pendingPages ?? 1) > 1" class="ky__pager">
        <button type="button" :disabled="pendPage <= 1" :aria-label="L('Önceki', 'Previous')" @click="load(page, pendPage - 1)"><v-icon icon="mdi-chevron-left" size="18" /></button>
        <span>{{ pendPage }} / {{ board?.pendingPages }}</span>
        <button type="button" :disabled="pendPage >= (board?.pendingPages ?? 1)" :aria-label="L('Sonraki', 'Next')" @click="load(page, pendPage + 1)"><v-icon icon="mdi-chevron-right" size="18" /></button>
      </nav>
    </section>

    <section class="ky__card">
      <h2><v-icon icon="mdi-trophy-outline" size="20" /> {{ L("Sıralama", "Standings") }}</h2>
      <div v-if="loading" class="ky__muted">{{ L("Yükleniyor…", "Loading…") }}</div>
      <div v-else-if="failed" class="ky__muted">{{ L("Liste alınamadı.", "Couldn't load.") }} <button type="button" class="ky__link" @click="load()">{{ L("Tekrar dene", "Retry") }}</button></div>
      <div v-else-if="!board?.rows.length" class="ky__empty">
        <span class="ky__empty-ic"><v-icon icon="mdi-account-group-outline" size="34" /></span>
        <strong>{{ L("Henüz katılan yok", "No players yet") }}</strong>
        <p>{{ L("Kodla kayıt olan ya da panelden katılan üyeler burada sıralanır. Hileli ya da sahte hesapları buradan eleyebilirsin.", "Players who join with a code show up here. You can remove fake or cheating accounts from this list.") }}</p>
        <NuxtLink to="/oyun-hediyesi" class="ky__open"><v-icon icon="mdi-open-in-new" size="16" /> {{ L("Kampanya sayfasını aç", "Open the campaign page") }}</NuxtLink>
      </div>
      <ol v-else class="ky__rows">
        <li v-for="r in board.rows" :key="r.rank">
          <span class="ky__rank">{{ r.rank }}</span>
          <PanelUserAvatar :src="r.photo" :name="r.name" :size="32" />
          <NuxtLink v-if="r.uid" :to="`/oyuncu/${r.uid}`" class="ky__name">{{ r.name }}</NuxtLink>
          <span v-else class="ky__name">{{ r.name }}</span>
          <span class="ky__lvl">{{ L("Sv.", "Lv.") }} {{ r.level }}</span>
          <span v-if="r.steam === false" class="ky__chip ky__chip--warn" :title="L('Steam bağlantısını kaldırmış: bitişte kazanamaz, hediye sıradakine geçer', 'Unlinked Steam: cannot win, the prize passes to the next player')"><v-icon icon="mdi-steam" size="13" /> {{ L("Steam yok", "No Steam") }}</span>
          <span class="ky__xp">{{ fmt(r.xp) }} XP</span>
          <button v-if="!ended && r.uid" type="button" class="ky__btn ky__btn--bad" @click="ask('remove', [r.uid], r.name)">
            <v-icon icon="mdi-account-remove-outline" size="16" /> <span>{{ L("Ele", "Remove") }}</span>
          </button>
        </li>
      </ol>
      <nav v-if="board && board.pages > 1" class="ky__pager">
        <button type="button" :disabled="board.page <= 1" @click="load(board.page - 1, pendPage)"><v-icon icon="mdi-chevron-left" size="18" /></button>
        <span>{{ board.page }} / {{ board.pages }}</span>
        <button type="button" :disabled="board.page >= board.pages" @click="load(board.page + 1, pendPage)"><v-icon icon="mdi-chevron-right" size="18" /></button>
      </nav>
    </section>

    <section v-if="board?.removed?.length" class="ky__card">
      <h2 class="bad"><v-icon icon="mdi-account-cancel-outline" size="20" /> {{ L("Elenenler ve reddedilenler", "Removed and rejected") }}</h2>
      <ul class="ky__rows">
        <li v-for="x in board.removed" :key="x.uid">
          <PanelUserAvatar :src="x.photo" :name="x.name" :size="32" />
          <NuxtLink :to="`/oyuncu/${x.uid}`" class="ky__name ky__name--off">{{ x.name }}</NuxtLink>
          <span class="ky__chip" :class="{ 'ky__chip--bad': x.reason === 'rejected' }">{{ x.reason === "rejected" ? (x.rejectReason ? L(`reddedildi · ${giftRejectReason(x.rejectReason).label.tr}`, `rejected · ${giftRejectReason(x.rejectReason).label.en}`) : L("reddedildi", "rejected")) : L("elendi", "removed") }}</span>
          <span class="ky__lvl">{{ dt(x.at) }}</span>
          <button v-if="!ended" type="button" class="ky__btn" @click="ask('restore', [x.uid], x.name)">
            <v-icon icon="mdi-undo-variant" size="16" /> <span>{{ L("Geri al", "Undo") }}</span>
          </button>
        </li>
      </ul>
    </section>

    <v-dialog :model-value="!!confirmFor" :max-width="confirmFor?.action === 'reject' ? 620 : 440" @update:model-value="(v: boolean) => !v && (confirmFor = null)">
      <div v-if="confirmFor" class="ky__dlg">
        <h3>{{ dlgTitle }}</h3>
        <p>{{ dlgText }}</p>
        <div v-if="confirmFor.action === 'reject'" class="ky__reasons" role="radiogroup" :aria-label="L('Ret gerekçesi', 'Rejection reason')">
          <button v-for="r in GIFT_REJECT_REASONS" :key="r.id" type="button" role="radio" class="ky__reason" :aria-checked="reason === r.id" @click="reason = r.id">
            <v-icon :icon="reason === r.id ? 'mdi-radiobox-marked' : 'mdi-radiobox-blank'" size="18" />
            <span>{{ en ? r.label.en : r.label.tr }}</span>
          </button>
        </div>
        <blockquote v-if="confirmFor.action === 'reject'" class="ky__mailprev">
          <small><v-icon icon="mdi-email-outline" size="14" /> {{ L("E-postada gidecek gerekçe", "Reason in the email") }}</small>
          {{ giftRejectReason(reason).text.tr }}
        </blockquote>
        <div class="ky__dlg-acts">
          <button type="button" class="ky__btn" @click="confirmFor = null">{{ L("Vazgeç", "Cancel") }}</button>
          <button type="button" class="ky__btn" :class="confirmFor.action === 'remove' || confirmFor.action === 'reject' ? 'ky__btn--bad' : 'ky__btn--ok'" :disabled="!!busy" @click="run()">
            <v-icon v-if="busy" icon="mdi-loading mdi-spin" size="16" />
            {{ dlgOk }}
          </button>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.adm-page { max-width: 1180px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
.adm-page__lead { margin-top: 0.35rem; color: rgb(var(--v-theme-on-surface) / 0.62); font-size: 0.92rem; }
.ky { display: flex; flex-direction: column; gap: 1rem; }
.ky__head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 0.8rem; }
.ky__stat { position: relative; overflow: hidden; display: flex; align-items: center; gap: 0.85rem; padding: 1rem 1.1rem; border-radius: 18px; border: 1px solid color-mix(in oklab, var(--t) 28%, transparent); background: radial-gradient(120% 120% at 0% 0%, color-mix(in oklab, var(--t) 14%, transparent), transparent 60%), rgb(15 23 42 / 0.55); box-shadow: 0 18px 40px -30px var(--t); }
.ky__stat-ic { flex: none; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 14px; color: var(--t); background: color-mix(in oklab, var(--t) 14%, transparent); border: 1px solid color-mix(in oklab, var(--t) 35%, transparent); }
.ky__stat > div { display: grid; gap: 0.1rem; min-width: 0; flex: 1; }
.ky__stat b { font-size: 1.5rem; font-weight: 900; line-height: 1.1; }
.ky__stat small { font-size: 0.76rem; opacity: 0.7; }
.ky__mini { display: block; height: 5px; margin-top: 0.35rem; border-radius: 999px; background: rgb(148 163 184 / 0.18); overflow: hidden; }
.ky__mini em { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #fbbf24, #4ade80); }
.ky__empty { display: grid; justify-items: center; gap: 0.5rem; padding: 2.2rem 1rem 1.8rem; text-align: center; }
.ky__empty-ic { display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%; color: #4ade80; background: radial-gradient(circle, rgb(74 222 128 / 0.18), rgb(74 222 128 / 0.04)); border: 1px dashed rgb(74 222 128 / 0.45); box-shadow: 0 0 40px -10px rgb(74 222 128 / 0.7); }
.ky__empty strong { margin-top: 0.3rem; font-size: 1.1rem; font-weight: 900; }
.ky__empty p { margin: 0 0 0.4rem; max-width: 30rem; font-size: 0.88rem; line-height: 1.55; opacity: 0.7; }
.ky__stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.8rem; }
.ky__open { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.55rem 0.9rem; border-radius: 12px; font-size: 0.85rem; font-weight: 800; color: #4ade80; text-decoration: none; background: rgb(74 222 128 / 0.1); }
.ky__note { display: flex; align-items: center; gap: 0.4rem; margin: 0; font-size: 0.85rem; color: #93c5fd; }
.ky__err { margin: 0; font-size: 0.85rem; color: #f87171; }
.ky__card--pend { border-color: rgb(96 165 250 / 0.3); background: radial-gradient(120% 80% at 0% 0%, rgb(96 165 250 / 0.1), transparent 55%), rgb(15 23 42 / 0.55); }
.ky__pend-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.6rem; margin-bottom: 0.8rem; }
.ky__pend-head h2 { margin: 0 !important; }
.ky__badge { display: inline-grid; place-items: center; min-width: 1.6rem; height: 1.6rem; padding: 0 0.45rem; border-radius: 999px; font-size: 0.78rem; background: rgb(96 165 250 / 0.18); color: #93c5fd; }
.ky__bulk { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.ky__ok { display: flex; align-items: center; gap: 0.4rem; color: #4ade80; opacity: 0.85; }
.ky__pend { display: grid; grid-template-columns: 1fr; gap: 0.7rem; }
.ky__req { display: grid; gap: 0.65rem; align-content: start; padding: 0.95rem 1rem; border-radius: 16px; border: 1px solid rgb(148 163 184 / 0.18); background: rgb(2 6 23 / 0.45); transition: border-color 0.2s, box-shadow 0.2s; }
.ky__req.on { border-color: rgb(74 222 128 / 0.55); box-shadow: 0 0 0 1px rgb(74 222 128 / 0.25); }
.ky__req-top { display: flex; align-items: center; gap: 0.65rem; }
.ky__pick { color: #94a3b8; }
.ky__pick[aria-pressed="true"] { color: #4ade80; }
.ky__req-who { display: grid; min-width: 0; flex: 1; }
.ky__req-who small { font-size: 0.74rem; opacity: 0.65; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ky__req-who .ky__mail { display: flex; align-items: flex-start; gap: 0.25rem; white-space: normal; overflow-wrap: anywhere; opacity: 0.8; }
.ky__req-who .ky__mail .v-icon { margin-top: 0.1rem; }
.ky__facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.35rem 0.8rem; margin: 0; }
.ky__facts div { display: grid; }
.ky__facts dt { font-size: 0.68rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.55; }
.ky__facts dd { margin: 0; font-size: 0.85rem; font-weight: 700; }
.ky__plats { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.ky__chip { padding: 0.15rem 0.55rem; border-radius: 999px; font-size: 0.72rem; font-weight: 800; background: rgb(148 163 184 / 0.14); white-space: nowrap; }
.ky__chip--ok { color: #4ade80; background: rgb(74 222 128 / 0.12); }
.ky__chip--bad { color: #f87171; background: rgb(248 113 113 / 0.12); }
.ky__risks { list-style: none; margin: 0; padding: 0.45rem 0.6rem; display: grid; gap: 0.2rem; border-radius: 10px; background: rgb(148 163 184 / 0.08); }
.ky__risks li { display: flex; align-items: center; gap: 0.3rem; font-size: 0.76rem; font-weight: 700; color: #fbbf24; }
.ky__req-acts { display: flex; justify-content: flex-end; gap: 0.4rem; }
.ky__card { padding: 1rem 1.1rem; border-radius: 20px; border: 1px solid rgb(148 163 184 / 0.16); background: rgb(15 23 42 / 0.55); }
.ky__card h2 { display: flex; align-items: center; gap: 0.4rem; margin: 0 0 0.8rem; font-size: 1.05rem; font-weight: 900; }
.ky__card h2.bad { color: #f87171; }
.ky__muted { padding: 1rem 0; font-size: 0.9rem; opacity: 0.7; }
.ky__link { color: #4ade80; font-weight: 800; }
.ky__rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.35rem; }
.ky__rows li { display: flex; align-items: center; gap: 0.7rem; padding: 0.45rem 0.6rem; border-radius: 12px; background: rgb(2 6 23 / 0.35); }
.ky__rank { width: 28px; text-align: center; font-weight: 900; opacity: 0.7; }
.ky__name { flex: 1; min-width: 0; font-weight: 700; color: inherit; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ky__name:hover { color: #4ade80; }
.ky__name--off { text-decoration: line-through; opacity: 0.7; }
.ky__lvl { font-size: 0.8rem; opacity: 0.65; white-space: nowrap; }
.ky__xp { min-width: 80px; text-align: right; font-weight: 800; color: #4ade80; font-variant-numeric: tabular-nums; }
.ky__btn { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.4rem 0.75rem; border-radius: 10px; font-size: 0.8rem; font-weight: 800; border: 1px solid rgb(148 163 184 / 0.25); color: inherit; }
.ky__btn--bad { color: #f87171; border-color: rgb(248 113 113 / 0.35); background: rgb(248 113 113 / 0.08); }
.ky__btn--ok { color: #4ade80; border-color: rgb(74 222 128 / 0.35); background: rgb(74 222 128 / 0.08); }
.ky__btn--warn { color: #fbbf24; border-color: rgb(251 191 36 / 0.4); background: rgb(251 191 36 / 0.08); }
.ky__chip--warn { display: inline-flex; align-items: center; gap: 0.25rem; color: #fbbf24; border-color: rgb(251 191 36 / 0.4) !important; }
.ky__btn:disabled { opacity: 0.5; }
.ky__pager { display: flex; justify-content: center; align-items: center; gap: 0.8rem; margin-top: 0.8rem; font-weight: 800; }
.ky__pager button:disabled { opacity: 0.35; }
.ky__dlg { padding: 1.2rem; border-radius: 18px; background: #0f172a; color: #e2e8f0; border: 1px solid rgb(148 163 184 / 0.2); }
.ky__dlg h3 { margin: 0 0 0.5rem; font-size: 1.1rem; font-weight: 900; }
.ky__dlg p { margin: 0 0 1rem; font-size: 0.9rem; opacity: 0.8; }
.ky__dlg-acts { display: flex; justify-content: flex-end; gap: 0.5rem; }
.ky__reasons { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4rem; margin-bottom: 0.8rem; }
.ky__reason { display: flex; align-items: center; gap: 0.45rem; padding: 0.55rem 0.7rem; border-radius: 12px; text-align: left; font-size: 0.85rem; font-weight: 700; border: 1px solid rgb(148 163 184 / 0.2); background: rgb(2 6 23 / 0.4); color: #cbd5e1; transition: border-color 0.15s, background 0.15s; }
.ky__reason[aria-checked="true"] { color: #fecaca; border-color: rgb(248 113 113 / 0.55); background: rgb(248 113 113 / 0.1); }
.ky__mailprev { display: grid; gap: 0.3rem; margin: 0 0 1rem; padding: 0.7rem 0.85rem; border-left: 3px solid #f87171; border-radius: 10px; background: rgb(248 113 113 / 0.06); font-size: 0.85rem; line-height: 1.55; color: #e2e8f0; }
.ky__mailprev small { display: flex; align-items: center; gap: 0.3rem; font-size: 0.7rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: #fca5a5; }
.ky__clean { display: flex; align-items: center; gap: 0.3rem; margin: 0; font-size: 0.76rem; font-weight: 700; color: #4ade80; }
.ky__req-mid { display: grid; gap: 0.55rem; }
@media (min-width: 1000px) {
  .ky__req { grid-template-columns: minmax(250px, 1.25fr) minmax(300px, 1.6fr) minmax(200px, 1fr) auto; align-items: center; gap: 1.1rem; }
  .ky__facts { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .ky__req-acts { flex-direction: column; }
}

/* Aydınlık tema */
:global(.panel-shell[data-theme="light"] .ky__stat),
:global(.panel-shell[data-theme="light"] .ky__card) { background: #fff; border-color: rgb(15 23 42 / 0.09); box-shadow: 0 8px 24px -16px rgb(15 23 42 / 0.25); }
:global(.panel-shell[data-theme="light"] .ky__stat) { background: radial-gradient(120% 120% at 0% 0%, color-mix(in oklab, var(--t) 12%, transparent), transparent 60%), #fff; }
:global(.panel-shell[data-theme="light"] .ky__card--pend) { background: radial-gradient(120% 80% at 0% 0%, rgb(59 130 246 / 0.07), transparent 55%), #fff; }
:global(.panel-shell[data-theme="light"] .ky__req),
:global(.panel-shell[data-theme="light"] .ky__rows li) { background: rgb(15 23 42 / 0.025); border-color: rgb(15 23 42 / 0.09); }
:global(.panel-shell[data-theme="light"] .ky__req.on) { border-color: rgb(22 163 74 / 0.55); box-shadow: 0 0 0 1px rgb(22 163 74 / 0.2); }
:global(.panel-shell[data-theme="light"] .ky__chip) { background: rgb(15 23 42 / 0.06); }
:global(.panel-shell[data-theme="light"] .ky__chip--ok),
:global(.panel-shell[data-theme="light"] .ky__open),
:global(.panel-shell[data-theme="light"] .ky__xp),
:global(.panel-shell[data-theme="light"] .ky__link),
:global(.panel-shell[data-theme="light"] .ky__clean),
:global(.panel-shell[data-theme="light"] .ky__ok),
:global(.panel-shell[data-theme="light"] .ky__btn--ok) { color: #15803d; }
:global(.panel-shell[data-theme="light"] .ky__btn--warn), :global(.panel-shell[data-theme="light"] .ky__chip--warn) { color: #b45309; }
:global(.panel-shell[data-theme="light"] .ky__chip--bad),
:global(.panel-shell[data-theme="light"] .ky__btn--bad),
:global(.panel-shell[data-theme="light"] .ky__card h2.bad),
:global(.panel-shell[data-theme="light"] .ky__err) { color: #dc2626; }
:global(.panel-shell[data-theme="light"] .ky__risks) { background: rgb(15 23 42 / 0.04); }
:global(.panel-shell[data-theme="light"] .ky__risks li) { color: #b45309; }
:global(.panel-shell[data-theme="light"] .ky__badge) { color: #1d4ed8; background: rgb(59 130 246 / 0.12); }
:global(.panel-shell[data-theme="light"] .ky__btn) { border-color: rgb(15 23 42 / 0.15); }
:global(.panel-shell[data-theme="light"] .ky__empty-ic) { color: #16a34a; box-shadow: none; }
@media (max-width: 900px) { .ky__stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) {
  .ky__lvl { display: none; }
  .ky__btn span { display: none; }
  .ky__reasons { grid-template-columns: 1fr; }
  .adm-page { padding: 1rem 0.75rem 2rem; }
}
</style>
