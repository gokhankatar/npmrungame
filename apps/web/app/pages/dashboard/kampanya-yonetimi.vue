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
import { GIFT_ENDS_AT, REF_MIN_PLAYERS, type PublicGiftBoard } from "~/utils/referral/referral";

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
const loading = ref(true);
const failed = ref(false);
const busy = ref("");
const err = ref("");
const confirmFor = ref<{ action: "remove" | "restore"; uid: string; name: string } | null>(null);

const auth = async () => ({ Authorization: `Bearer ${String((await $auth?.currentUser?.getIdToken?.()) || "")}` });

async function load(p = page.value) {
  try {
    board.value = (await $fetch("/api/referral/admin", { query: { page: p }, headers: await auth(), retry: 0 })) as PublicGiftBoard;
    page.value = board.value.page;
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

async function run() {
  const c = confirmFor.value;
  if (!c || busy.value) return;
  busy.value = c.uid;
  err.value = "";
  try {
    await $fetch("/api/referral/admin", { method: "POST", body: { action: c.action, uid: c.uid }, headers: await auth(), retry: 0 });
    confirmFor.value = null;
    await load();
  } catch (e: any) {
    err.value = String(e?.data?.statusMessage || "") === "ended" ? L("Kampanya bitti, sıralama dondu.", "The campaign is over.") : L("Yapılamadı, yeniden dene.", "Couldn't do it, try again.");
  } finally {
    busy.value = "";
  }
}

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
          <span class="ky__xp">{{ fmt(r.xp) }} XP</span>
          <button v-if="!ended && r.uid" type="button" class="ky__btn ky__btn--bad" @click="confirmFor = { action: 'remove', uid: r.uid, name: r.name }">
            <v-icon icon="mdi-account-remove-outline" size="16" /> <span>{{ L("Ele", "Remove") }}</span>
          </button>
        </li>
      </ol>
      <nav v-if="board && board.pages > 1" class="ky__pager">
        <button type="button" :disabled="board.page <= 1" @click="load(board.page - 1)"><v-icon icon="mdi-chevron-left" size="18" /></button>
        <span>{{ board.page }} / {{ board.pages }}</span>
        <button type="button" :disabled="board.page >= board.pages" @click="load(board.page + 1)"><v-icon icon="mdi-chevron-right" size="18" /></button>
      </nav>
    </section>

    <section v-if="board?.removed?.length" class="ky__card">
      <h2 class="bad"><v-icon icon="mdi-account-cancel-outline" size="20" /> {{ L("Elenenler", "Removed") }}</h2>
      <ul class="ky__rows">
        <li v-for="x in board.removed" :key="x.uid">
          <PanelUserAvatar :src="x.photo" :name="x.name" :size="32" />
          <NuxtLink :to="`/oyuncu/${x.uid}`" class="ky__name ky__name--off">{{ x.name }}</NuxtLink>
          <span class="ky__lvl">{{ dt(x.at) }}</span>
          <button v-if="!ended" type="button" class="ky__btn" @click="confirmFor = { action: 'restore', uid: x.uid, name: x.name }">
            <v-icon icon="mdi-undo-variant" size="16" /> <span>{{ L("Geri al", "Undo") }}</span>
          </button>
        </li>
      </ul>
    </section>

    <v-dialog :model-value="!!confirmFor" max-width="440" @update:model-value="(v: boolean) => !v && (confirmFor = null)">
      <div v-if="confirmFor" class="ky__dlg">
        <h3>{{ confirmFor.action === "remove" ? L(`${confirmFor.name} elensin mi?`, `Remove ${confirmFor.name}?`) : L(`${confirmFor.name} geri alınsın mı?`, `Restore ${confirmFor.name}?`) }}</h3>
        <p>
          {{
            confirmFor.action === "remove"
              ? L("Sıralamadan çıkar ve kampanyaya yeniden katılamaz. İstersen sonra geri alabilirsin.", "They leave the standings and can't rejoin. You can undo it later.")
              : L("Eski puanıyla sıralamaya döner.", "They return with their previous score.")
          }}
        </p>
        <div>
          <button type="button" class="ky__btn" @click="confirmFor = null">{{ L("Vazgeç", "Cancel") }}</button>
          <button type="button" class="ky__btn" :class="confirmFor.action === 'remove' ? 'ky__btn--bad' : 'ky__btn--ok'" :disabled="!!busy" @click="run">
            <v-icon v-if="busy" icon="mdi-loading mdi-spin" size="16" />
            {{ confirmFor.action === "remove" ? L("Ele", "Remove") : L("Geri al", "Undo") }}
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
.ky__btn:disabled { opacity: 0.5; }
.ky__pager { display: flex; justify-content: center; align-items: center; gap: 0.8rem; margin-top: 0.8rem; font-weight: 800; }
.ky__pager button:disabled { opacity: 0.35; }
.ky__dlg { padding: 1.2rem; border-radius: 18px; background: #0f172a; color: #e2e8f0; border: 1px solid rgb(148 163 184 / 0.2); }
.ky__dlg h3 { margin: 0 0 0.5rem; font-size: 1.1rem; font-weight: 900; }
.ky__dlg p { margin: 0 0 1rem; font-size: 0.9rem; opacity: 0.8; }
.ky__dlg > div { display: flex; justify-content: flex-end; gap: 0.5rem; }
@media (max-width: 900px) { .ky__stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) {
  .ky__lvl { display: none; }
  .ky__btn span { display: none; }
  .adm-page { padding: 1rem 0.75rem 2rem; }
}
</style>
