<script setup lang="ts">
/**
 * "Uygulamayı puanla": 1–5 yıldız. Oyuncu başına tek kayıt (app_ratings/{uid}), sonradan değiştirilebilir.
 * Kanal sahibi ortalamayı görür. İlk puan "Yıldız Veren" rozetini kazandırır.
 */
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from "~/data/docs";
import store from "~/store/store";
import { refreshMyBadges } from "~/utils/badges/refreshBadges";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";

const STARS = [1, 2, 3, 4, 5];
const LABELS = ["Beğenmedim", "Eksikleri var", "İdare eder", "Beğendim", "Bayıldım"];

const { $db } = useNuxtApp();
const _store = store();
const uid = computed(() => String(_store.user?.uid || ""));
const isOwner = computed(() => isChannelOwner(uid.value));

const ready = ref(false);
const mine = ref(0);
const hover = ref(0);
const busy = ref(false);
const note = ref("");
const error = ref("");
const all = ref<number[]>([]);

const shown = computed(() => hover.value || mine.value);
const average = computed(() => (all.value.length ? all.value.reduce((s, n) => s + n, 0) / all.value.length : 0));
const share = (n: number) => (all.value.length ? (all.value.filter((x) => x === n).length / all.value.length) * 100 : 0);

async function load() {
  try {
    if (isOwner.value) {
      const snap = await getDocs(collection($db, "app_ratings"));
      all.value = snap.docs.map((d) => Number(d.data().stars)).filter((n) => n >= 1 && n <= 5);
    } else {
      mine.value = Number((await getDoc(doc($db, "app_ratings", uid.value))).data()?.stars) || 0;
    }
    ready.value = true;
  } catch {
    /* kart gizli kalır */
  }
}

async function rate(n: number) {
  if (busy.value || n === mine.value) return;
  const before = mine.value;
  busy.value = true;
  error.value = note.value = "";
  mine.value = n;
  try {
    await setDoc(doc($db, "app_ratings", uid.value), { uid: uid.value, stars: n, updatedAt: serverTimestamp() });
    note.value = before ? tt("Puanın güncellendi.") : tt("Teşekkürler! Puanın kaydedildi.");
    if (!before) void refreshMyBadges();
  } catch {
    mine.value = before;
    error.value = tt("Puanın kaydedilemedi, tekrar dener misin?");
  } finally {
    busy.value = false;
  }
}

watch(uid, (v) => v && load(), { immediate: true });
</script>

<template>
  <section v-if="ready" class="rate" :aria-label="tt('Uygulama puanı')">
    <template v-if="isOwner">
      <div class="rate__sum">
        <strong class="rate__avg">{{ all.length ? average.toFixed(1) : "—" }}</strong>
        <span class="rate__row" aria-hidden="true">
          <v-icon v-for="n in STARS" :key="n" :icon="average >= n - 0.25 ? 'mdi-star' : average >= n - 0.75 ? 'mdi-star-half-full' : 'mdi-star-outline'" size="18" class="rate__on" />
        </span>
        <small>{{ all.length ? tt("{0} oy", [all.length]) : tt("Henüz puan veren yok") }}</small>
      </div>
      <ul class="rate__bars">
        <li v-for="n in [...STARS].reverse()" :key="n">
          <span>{{ n }}</span>
          <i><b :style="{ width: `${share(n)}%` }" /></i>
          <span>{{ all.filter((x) => x === n).length }}</span>
        </li>
      </ul>
    </template>
    <template v-else>
      <div class="rate__text">
        <h2>{{ tt("npmrungame'i puanla") }}</h2>
        <p>{{ mine ? tt("Fikrin değişirse puanını istediğin zaman güncelleyebilirsin.") : tt("Uygulamayı nasıl buluyorsun? Puan ver, rozetini kap.") }}</p>
      </div>
      <div class="rate__pick">
        <div class="rate__row" role="radiogroup" :aria-label="tt('Uygulama puanı')" @mouseleave="hover = 0">
          <button
            v-for="n in STARS"
            :key="n"
            type="button"
            role="radio"
            :aria-checked="mine === n"
            :aria-label="tt('{0} yıldız', [n])"
            :disabled="busy"
            @mouseenter="hover = n"
            @click="rate(n)"
          >
            <v-icon :icon="shown >= n ? 'mdi-star' : 'mdi-star-outline'" size="32" :class="{ rate__on: shown >= n }" />
          </button>
        </div>
        <small :class="{ rate__err: error }" aria-live="polite">{{ error || note || (shown ? tt(LABELS[shown - 1]!) : tt("Yıldıza dokun")) }}</small>
      </div>
    </template>
  </section>
</template>

<style scoped>
.rate {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem 2rem;
  padding: 1.1rem 1.15rem;
  border-radius: 1rem;
  border: 1px solid rgba(251, 191, 36, 0.3);
  background:
    radial-gradient(120% 120% at 100% 0%, rgba(251, 191, 36, 0.12), transparent 55%),
    var(--panel-card, #0c1220);
}
.rate__text { flex: 1 1 16rem; }
.rate h2 { margin: 0; font-size: 1.02rem; font-weight: 800; color: var(--panel-text, #e8eef7); }
.rate p,
.rate small { margin: 0.25rem 0 0; font-size: 0.84rem; line-height: 1.4; color: var(--panel-muted, #94a3b8); }
.rate__pick { display: flex; flex-direction: column; align-items: center; min-width: 14rem; }
.rate__row { display: inline-flex; color: var(--panel-muted, #94a3b8); }
.rate__row button { padding: 0.3rem; border: 0; background: none; color: inherit; cursor: pointer; border-radius: 0.6rem; transition: transform 0.15s; }
.rate__row button:hover { transform: scale(1.14); }
.rate__row button:focus-visible { outline: 2px solid #f5b301; }
.rate__on { color: #f5b301; }
.rate .rate__err { color: #f87171; }
.rate__sum { display: flex; flex-direction: column; align-items: center; min-width: 8rem; }
.rate__avg { font-size: 2.2rem; line-height: 1.1; font-weight: 850; color: var(--panel-text, #e8eef7); }
.rate__bars { flex: 1 1 16rem; margin: 0; padding: 0; list-style: none; display: grid; gap: 0.3rem; }
.rate__bars li { display: grid; grid-template-columns: 1rem 1fr 2rem; align-items: center; gap: 0.6rem; font-size: 0.78rem; color: var(--panel-muted, #94a3b8); }
.rate__bars i { height: 0.45rem; border-radius: 1rem; overflow: hidden; background: color-mix(in srgb, var(--panel-muted, #94a3b8) 20%, transparent); }
.rate__bars b { display: block; height: 100%; border-radius: inherit; background: #f5b301; }
@media (max-width: 600px) { .rate__pick { width: 100%; } }
</style>
