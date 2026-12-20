<script setup lang="ts">
import { addDoc, getDocs, serverTimestamp } from "firebase/firestore";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { resolveGameCardImage } from "~/composables/data/handleData";
import {
  CHANNEL_OWNER_UID,
  gamesCollection,
  isChannelOwner,
} from "~/utils/games/channelOwnerGames";
import {
  formatReleaseDate,
  getCountdownHeadline,
  parseReleaseDate,
  resolveGameReleaseIso,
} from "~/utils/games/upcomingGames";
import store from "~/store/store";
import { logPanelActivity } from "~/utils/panel/panelActivity";

function sortByRelease(list: any[]) {
  return [...list].sort((a, b) => {
    const ia = resolveGameReleaseIso(a);
    const ib = resolveGameReleaseIso(b);
    if (!ia && !ib) return 0;
    if (!ia) return 1;
    if (!ib) return -1;
    return parseReleaseDate(ia).getTime() - parseReleaseDate(ib).getTime();
  });
}

const props = defineProps<{
  /** Kullanıcı radar listesi boş mu? */
  empty: boolean;
  loadingUserList?: boolean;
}>();

const emit = defineEmits<{
  added: [];
}>();

const { $firestore } = useNuxtApp();
const { tx } = useAppLocale();
const _store = store();

const loading = ref(false);
const addingId = ref<string | null>(null);
const addingAll = ref(false);
const errorMsg = ref("");
const suggestions = ref<any[]>([]);
const dismissed = ref(false);

const uid = computed(() => String(_store.user?.uid || "").trim());
const show = computed(
  () =>
    props.empty &&
    !props.loadingUserList &&
    !!uid.value &&
    !isChannelOwner(uid.value) &&
    !dismissed.value
);

function dismissKey(id: string) {
  return `owner_radar_suggest_hide_${id}`;
}

function loadDismissed() {
  if (!uid.value || !import.meta.client) return;
  try {
    dismissed.value = localStorage.getItem(dismissKey(uid.value)) === "1";
  } catch {
    dismissed.value = false;
  }
}

function hideBanner() {
  dismissed.value = true;
  if (uid.value && import.meta.client) {
    localStorage.setItem(dismissKey(uid.value), "1");
  }
}

function cover(g: any) {
  return resolveGameCardImage(g) || g?.background_image || g?.cover_image || "";
}

function releaseLabel(g: any) {
  const iso = resolveGameReleaseIso(g);
  if (!iso) return "TBA";
  return formatReleaseDate(iso);
}

function daysLeft(g: any) {
  const iso = resolveGameReleaseIso(g);
  if (!iso) return null;
  const h = getCountdownHeadline(iso);
  return `${h.value} ${h.unit}`;
}

function toPayload(g: any) {
  const { firestoreId: _id, ...rest } = g;
  return {
    ...rest,
    source: "owner_radar_suggest",
    createdAt: serverTimestamp(),
  };
}

async function loadOwnerRadar() {
  if (!$firestore || !show.value) return;
  loading.value = true;
  errorMsg.value = "";
  try {
    const snap = await getDocs(
      gamesCollection($firestore, CHANNEL_OWNER_UID, "upcoming_games")
    );
    const list = snap.docs.map((d) => ({
      firestoreId: d.id,
      ...d.data(),
    }));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const upcoming = list.filter((g) => {
      const iso = resolveGameReleaseIso(g);
      if (!iso) return true;
      const t = parseReleaseDate(iso);
      t.setHours(0, 0, 0, 0);
      return t.getTime() >= today.getTime();
    });
    const sorted = sortByRelease(upcoming.length ? upcoming : list);
    suggestions.value = sorted.slice(0, 3);
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.ownerRadar.loadFail");
    suggestions.value = [];
  } finally {
    loading.value = false;
  }
}

async function addOne(g: any) {
  if (!uid.value || !$firestore || addingId.value || addingAll.value) return;
  const key = String(g.firestoreId || g.id || g.name);
  addingId.value = key;
  errorMsg.value = "";
  try {
    await addDoc(
      gamesCollection($firestore, uid.value, "upcoming_games"),
      toPayload(g)
    );
    await logPanelActivity($firestore, uid.value, {
      type: "radar_add",
      title: "Radara eklendi",
      gameName: g.name,
      cover: resolveGameCardImage(g) || null,
      isPublic: Boolean(_store.user?.activityPublic),
    });
    suggestions.value = suggestions.value.filter(
      (x) => String(x.firestoreId || x.id || x.name) !== key
    );
    emit("added");
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.ownerRadar.addFail");
  } finally {
    addingId.value = null;
  }
}

async function addAll() {
  if (!uid.value || !$firestore || addingAll.value || !suggestions.value.length)
    return;
  addingAll.value = true;
  errorMsg.value = "";
  try {
    const isPublic = Boolean(_store.user?.activityPublic);
    for (const g of [...suggestions.value]) {
      await addDoc(
        gamesCollection($firestore, uid.value, "upcoming_games"),
        toPayload(g)
      );
      await logPanelActivity($firestore, uid.value, {
        type: "radar_add",
        title: "Radara eklendi",
        gameName: g.name,
        cover: resolveGameCardImage(g) || null,
        isPublic,
      });
    }
    suggestions.value = [];
    emit("added");
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.ownerRadar.addFail");
  } finally {
    addingAll.value = false;
  }
}

watch(
  () => [show.value, props.empty] as const,
  ([ok]) => {
    loadDismissed();
    if (ok && !dismissed.value) loadOwnerRadar();
  },
  { immediate: true }
);
</script>

<template>
  <section v-if="show" class="ors">
    <header class="ors__head">
      <div class="ors__title">
        <v-icon icon="mdi-radar" size="22" />
        <div>
          <strong>{{ tx("panel.ownerRadar.title") }}</strong>
          <p>{{ tx("panel.ownerRadar.subtitle") }}</p>
        </div>
      </div>
      <div class="ors__actions">
        <button
          v-if="suggestions.length"
          type="button"
          class="ors__btn ors__btn--primary"
          :disabled="addingAll || !!addingId"
          @click="addAll"
        >
          {{
            addingAll
              ? tx("panel.ownerRadar.adding")
              : tx("panel.ownerRadar.addAll")
          }}
        </button>
        <button type="button" class="ors__btn ors__btn--ghost" @click="hideBanner">
          {{ tx("panel.ownerRadar.hide") }}
        </button>
      </div>
    </header>

    <p v-if="errorMsg" class="ors__err">{{ errorMsg }}</p>

    <div v-if="loading" class="ors__loading">
      <v-progress-circular indeterminate size="22" width="2" color="#69f0ae" />
      <span>{{ tx("panel.ownerRadar.loading") }}</span>
    </div>

    <ul v-else-if="suggestions.length" class="ors__list">
      <li v-for="g in suggestions" :key="g.firestoreId || g.id || g.name" class="ors__card">
        <div class="ors__art">
          <img
            v-if="cover(g)"
            :src="cover(g)"
            :alt="g.name"
            loading="lazy"
          />
          <span v-else class="ors__ph">
            <v-icon icon="mdi-gamepad-variant-outline" size="28" />
          </span>
        </div>
        <div class="ors__meta">
          <strong>{{ g.name }}</strong>
          <span>{{ releaseLabel(g) }}</span>
          <em v-if="daysLeft(g)">{{ daysLeft(g) }}</em>
        </div>
        <button
          type="button"
          class="ors__btn ors__btn--primary"
          :disabled="addingAll || addingId === String(g.firestoreId || g.id || g.name)"
          @click="addOne(g)"
        >
          {{
            addingId === String(g.firestoreId || g.id || g.name)
              ? tx("panel.ownerRadar.adding")
              : tx("panel.ownerRadar.addOne")
          }}
        </button>
      </li>
    </ul>

    <p v-else-if="!loading" class="ors__empty">
      {{ tx("panel.ownerRadar.empty") }}
    </p>
  </section>
</template>

<style scoped>
.ors {
  margin: 0 0 1.15rem;
  padding: 1rem 1.05rem 1.1rem;
  border-radius: 1.05rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.28) var(--gk), rgb(37 99 235 / 0.28));
  background:
    radial-gradient(
      ellipse 70% 80% at 100% 0%,
      color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12)),
      transparent 55%
    ),
    radial-gradient(
      ellipse 50% 60% at 0% 100%,
      rgba(102, 192, 244, 0.08),
      transparent 50%
    ),
    color-mix(in srgb, rgba(10, 16, 28, 0.85) var(--dk), rgb(255 255 255 / 0.85));
}

.ors__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.ors__title {
  display: flex;
  gap: 0.7rem;
  align-items: flex-start;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.ors__title strong {
  display: block;
  color: color-mix(in oklab, #eef7f1 var(--tn), #0f172a);
  font-size: 1rem;
  font-weight: 850;
  letter-spacing: -0.02em;
}

.ors__title p {
  margin: 0.25rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.82rem;
  line-height: 1.45;
  max-width: 34rem;
}

.ors__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.ors__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.15rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid transparent;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 750;
  cursor: pointer;
}

.ors__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.ors__btn--primary {
  background: color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.4) var(--gk), rgb(37 99 235 / 0.4));
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
}

.ors__btn--ghost {
  background: rgb(var(--ink) / 0.04);
  border-color: rgb(var(--ink) / 0.1);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.ors__err {
  margin: 0.65rem 0 0;
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  font-size: 0.82rem;
}

.ors__loading,
.ors__empty {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin: 0.9rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.85rem;
}

.ors__list {
  list-style: none;
  margin: 0.95rem 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.7rem;
}

@media (max-width: 900px) {
  .ors__list {
    grid-template-columns: 1fr;
  }
}

.ors__card {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.65rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.ors__art {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 0.65rem;
  overflow: hidden;
  background: rgb(var(--shade) / calc(0.35 * var(--sh)));
}

.ors__art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.ors__ph {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.ors__meta strong {
  display: block;
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
  font-size: 0.92rem;
  font-weight: 800;
  line-height: 1.25;
}

.ors__meta span {
  display: block;
  margin-top: 0.25rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.75rem;
}

.ors__meta em {
  display: block;
  margin-top: 0.2rem;
  font-style: normal;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 0.78rem;
  font-weight: 750;
}

.ors__card .ors__btn {
  width: 100%;
  margin-top: auto;
}
</style>
