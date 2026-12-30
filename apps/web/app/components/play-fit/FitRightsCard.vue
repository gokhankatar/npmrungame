<script setup lang="ts">
/** Yönetim > oyuncu detayı: kalan analiz hakkı ve ek hak verme (yalnızca kanal sahibi) */
import { useFitRights } from "~/composables/admin/fitRights";
import type { FitAdminRow } from "~/utils/play-fit/playFit";

const props = defineProps<{ uid: string }>();
const { load, setBonus } = useFitRights();
const row = ref<FitAdminRow | null>(null);
const busy = ref(false);
const msg = ref("");
const failed = ref(false);
const MAX = 1000; // sunucudaki FIT_MAX_BONUS
const amount = ref<number | string>(5);
const n = computed(() => Math.floor(Number(amount.value)) || 0);
const canGive = computed(() => !!row.value && n.value > 0 && row.value.bonus + n.value <= MAX);

async function refresh() {
  failed.value = false;
  const uid = props.uid;
  try {
    const r = (await load(uid))[uid] || null;
    if (uid === props.uid) {
      row.value = r;
      failed.value = !r;
    }
  } catch {
    if (uid === props.uid) failed.value = true;
  }
}
watch(
  () => props.uid,
  () => {
    row.value = null;
    msg.value = "";
    void refresh();
  },
  { immediate: true }
);

async function give(n: number) {
  if (!row.value || busy.value) return;
  const was = row.value.bonus;
  const bonus = Math.max(0, was + n);
  if (bonus === was) return;
  busy.value = true;
  msg.value = "";
  try {
    row.value = await setBonus(props.uid, bonus, was);
    msg.value = bonus > was ? tt("{0} jeton gönderildi, bildirimi gitti.", [bonus - was]) : tt(`{0} ek jeton geri alındı.`, [was - bonus]);
  } catch (e: any) {
    const changed = e?.data?.statusMessage === "bonus_changed";
    await refresh();
    msg.value = changed ? tt("Jeton sayısı bu arada değişmiş, güncel hâli yüklendi.") : tt("Değişiklik onaylanamadı. Yukarıdaki sayıyı kontrol edip tekrar dene.");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="frc" aria-labelledby="frc-title">
    <div class="frc__copy">
      <h2 id="frc-title">{{ tt("Jeton") }}</h2>
      <p v-if="row">
        {{ row.used }} {{ tt("analiz yaptı.") }} {{ row.badges }} {{ tt("rozetten 30 günde") }} {{ row.base }} {{ tt("jeton") }}<template v-if="row.bonus">{{ tt(", senden") }} {{ row.bonus }} {{ tt("ek jeton") }}</template><template v-if="row.links">{{ tt(", hesap bağlamadan") }} {{ row.links }} {{ tt("jeton") }}</template>.
      </p>
      <p v-else-if="failed">{{ tt("Jetonlar yüklenemedi.") }} <button type="button" class="frc__link" @click="refresh">{{ tt("Tekrar dene") }}</button></p>
      <p v-else>{{ tt("Yükleniyor…") }}</p>
      <p v-if="msg" class="frc__msg" role="status">{{ msg }}</p>
    </div>
    <template v-if="row">
      <div v-if="row.unlimited" class="frc__left"><strong>∞</strong><span>{{ tt("Sınırsız") }}</span></div>
      <div v-else class="frc__left"><strong>{{ row.left }}</strong><span>/ {{ row.allowance }} {{ tt("kaldı") }}</span></div>
      <div class="frc__btns">
        <button v-for="q in [5, 10, 50]" :key="q" type="button" :aria-pressed="n === q" @click="amount = q">{{ q }}</button>
        <input v-model="amount" type="number" inputmode="numeric" min="1" :max="MAX" :aria-label="tt('Jeton sayısı')" @keydown.enter="canGive && give(n)" />
        <button type="button" class="add" :disabled="busy || !canGive" @click="give(n)">{{ tt("Gönder") }}</button>
        <button type="button" :disabled="busy || !row.bonus || n < 1" :title="tt('Verdiğin ek jetonlardan bu kadarını geri al')" @click="give(-n)">{{ tt("Geri al") }}</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.frc { display: flex; flex-wrap: wrap; align-items: center; gap: 0.9rem 1.5rem; margin-bottom: 1rem; padding: 1rem 1.1rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.2)); border-radius: 1rem; background: var(--panel-card); }
.frc__copy { flex: 1 1 15rem; min-width: 0; }
.frc h2 { margin: 0; font-size: 1rem; font-weight: 800; }
.frc p { margin: 0.25rem 0 0; color: var(--panel-muted, #94a3b8); font-size: 0.86rem; line-height: 1.5; }
.frc .frc__msg { color: color-mix(in oklab, #10b981 var(--gk), var(--gt)); font-weight: 600; }
.frc__link { color: inherit; font-weight: 700; text-decoration: underline; }
.frc__left { display: flex; align-items: baseline; gap: 0.35rem; }
.frc__left strong { font-size: 1.9rem; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; }
.frc__left span { color: var(--panel-muted, #94a3b8); font-size: 0.86rem; }
.frc__btns { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.frc__btns input { width: 5.2rem; min-height: 2.6rem; padding: 0 0.7rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.35)); border-radius: 99px; background: transparent; color: inherit; font-weight: 700; text-align: center; }
.frc__btns [aria-pressed="true"] { border-color: color-mix(in oklab, #10b981 var(--gk), var(--gt)); }
.frc__btns button { padding: 0 0.85rem; min-width: 2.9rem; min-height: 2.6rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.35)); border-radius: 99px; font-weight: 800; }
.frc__btns .add { border-color: transparent; background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); color: color-mix(in srgb, #04150e var(--gk), #fff); }
.frc__btns button:hover:not(:disabled) { filter: brightness(1.12); }
.frc__btns button:disabled { opacity: 0.4; }
</style>
