<script setup lang="ts">
import { addDoc, serverTimestamp } from "firebase/firestore";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { usePsnAuth } from "~/composables/platforms/usePsnAuth";
import { namesLikelyMatch, normalizeGameName } from "~/utils/platforms/steamMatch";
import { useSuggestionDismissals } from "~/composables/panel/useSuggestionDismissals";
import { gamesCollection } from "~/utils/games/channelOwnerGames";
import store from "~/store/store";

type WishItem = {
  productId: string;
  name: string;
  platforms: string[];
  imageUrl: string | null;
  discountPct: number;
  basePrice: string | null;
  discountedPrice: string | null;
};

const props = defineProps<{
  /** Radar listesi — exclude */
  radarGames: any[];
}>();

const emit = defineEmits<{
  added: [];
}>();

const { $firestore } = useNuxtApp();
const { tx } = useAppLocale();
const _store = store();
const { linked: psnLinked, authBody, persistRefreshed } = usePsnAuth();
const dismissals = useSuggestionDismissals();

const loading = ref(false);
const addingId = ref<string | null>(null);
const addingAll = ref(false);
const errorMsg = ref("");
const suggestions = ref<WishItem[]>([]);
const dismissed = ref<Set<string>>(new Set());
const panelHidden = ref(false);
const hasLoaded = ref(false);
const coverGaveUp = ref<Record<string, boolean>>({});

function dismissKey(uid: string) {
  return `psn_wishlist_radar_dismissed_${uid}`;
}
function panelHiddenKey(uid: string) {
  return `psn_wishlist_radar_hidden_${uid}`;
}

function loadDismissed(uid: string) {
  try {
    const raw = localStorage.getItem(dismissKey(uid));
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    dismissed.value = new Set((arr || []).map(String).filter(Boolean));
  } catch {
    dismissed.value = new Set();
  }
}

function saveDismissed(uid: string) {
  localStorage.setItem(dismissKey(uid), JSON.stringify([...dismissed.value]));
}

/** Aynı oyun farklı productId ile gelse de gizli kalsın */
function nameKey(name: string) {
  return `name:${normalizeGameName(name)}`;
}

function isDismissed(item: WishItem) {
  return (
    dismissed.value.has(item.productId) ||
    dismissed.value.has(nameKey(item.name))
  );
}

/** Başka cihaz / PWA’da kaldırılanları hesaptan al, yerelleri hesaba yaz */
async function syncDismissed(uid: string) {
  const merged = await dismissals.merge("psn", dismissed.value);
  dismissed.value = new Set(merged);
  saveDismissed(uid);
}

function loadPanelHidden(uid: string) {
  try {
    panelHidden.value = localStorage.getItem(panelHiddenKey(uid)) === "1";
  } catch {
    panelHidden.value = false;
  }
}

function savePanelHidden(uid: string) {
  localStorage.setItem(panelHiddenKey(uid), panelHidden.value ? "1" : "0");
}

function matchesGame(g: any, item: WishItem) {
  const pid = String(g?.psnProductId || g?.productId || "").trim();
  if (pid && pid === item.productId) return true;
  if (g?.name && namesLikelyMatch(String(g.name), item.name)) return true;
  return false;
}

function alreadyListed(item: WishItem) {
  return props.radarGames.some((g) => matchesGame(g, item));
}

const visible = computed(() =>
  suggestions.value.filter((s) => !isDismissed(s) && !alreadyListed(s))
);

function toPayload(item: WishItem) {
  return {
    id: `psn_${item.productId}`,
    name: item.name,
    psnProductId: item.productId,
    cover_image: item.imageUrl,
    background_image: item.imageUrl,
    headerUrl: item.imageUrl,
    source: "psn_wishlist_suggest",
    released: null,
    platforms: (item.platforms || []).map((p) => ({
      platform: { name: p, slug: String(p).toLowerCase() },
    })),
    discountPct: item.discountPct || 0,
    createdAt: serverTimestamp(),
  };
}

async function persistOne(item: WishItem) {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) return false;
  if (alreadyListed(item)) {
    removeSuggestion(item.productId);
    return true;
  }
  const payload = toPayload(item);
  await addDoc(gamesCollection($firestore, uid, "upcoming_games"), payload);
  removeSuggestion(item.productId);
  return true;
}

async function addOne(item: WishItem) {
  if (addingId.value || addingAll.value) return;
  addingId.value = item.productId;
  errorMsg.value = "";
  try {
    await persistOne(item);
    emit("added");
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.psnWishSuggest.addFail");
  } finally {
    addingId.value = null;
  }
}

async function addAllVisible() {
  if (addingAll.value || addingId.value || !visible.value.length) return;
  addingAll.value = true;
  errorMsg.value = "";
  let any = false;
  try {
    for (const s of [...visible.value]) {
      try {
        const ok = await persistOne(s);
        if (ok) any = true;
      } catch (e: any) {
        errorMsg.value = e?.message || tx("panel.psnWishSuggest.addFail");
        break;
      }
    }
    if (any) emit("added");
  } finally {
    addingAll.value = false;
  }
}

function removeSuggestion(productId: string) {
  const uid = _store.user?.uid;
  const item = suggestions.value.find((s) => s.productId === productId);
  const keys = [productId, ...(item ? [nameKey(item.name)] : [])];
  for (const k of keys) dismissed.value.add(k);
  suggestions.value = suggestions.value.filter(
    (s) => s.productId !== productId
  );
  if (uid) saveDismissed(uid);
  void dismissals.push("psn", keys);
}

function hidePanel() {
  const uid = _store.user?.uid;
  panelHidden.value = true;
  if (uid) savePanelHidden(uid);
}

function showPanel() {
  const uid = _store.user?.uid;
  panelHidden.value = false;
  if (uid) savePanelHidden(uid);
  loadSuggestions();
}

async function loadSuggestions() {
  if (!psnLinked.value || loading.value) return;
  if (!authBody().accessToken) return;
  const uid = _store.user?.uid;
  if (!uid) return;

  loading.value = true;
  errorMsg.value = "";
  loadDismissed(uid);
  loadPanelHidden(uid);
  try {
    const res = await $fetch<{
      success?: boolean;
      message?: string;
      data?: { items?: WishItem[] };
      refreshedToken?: any;
    }>("/api/psn/wishlist", {
      method: "POST",
      body: { ...authBody(), limit: 24 },
    });
    await persistRefreshed(res.refreshedToken);
    await syncDismissed(uid);

    const items = (res?.data?.items || []).filter(
      (s) =>
        s?.productId &&
        s?.name &&
        !isDismissed(s) &&
        !alreadyListed(s)
    );
    suggestions.value = items.slice(0, 16);
    coverGaveUp.value = {};

    if (!res?.success && res?.message && !items.length) {
      errorMsg.value = res.message;
    }
  } catch (e: any) {
    errorMsg.value =
      e?.data?.message || e?.message || tx("panel.psnWishSuggest.loadFail");
    suggestions.value = [];
  } finally {
    loading.value = false;
    hasLoaded.value = true;
  }
}

const suggestCount = computed(() => visible.value.length);
const showReveal = computed(
  () => panelHidden.value && suggestCount.value > 0
);
/** Öneri yoksa boş “istek listesi yok” kartını gösterme */
const showPanelShell = computed(
  () =>
    psnLinked.value &&
    (loading.value ||
      visible.value.length > 0 ||
      showReveal.value ||
      (!!errorMsg.value && hasLoaded.value))
);

watch(
  () => [psnLinked.value, props.radarGames.length] as const,
  () => {
    if (!psnLinked.value) return;
    const uid = _store.user?.uid;
    if (uid) loadPanelHidden(uid);
    loadSuggestions();
  },
  { immediate: true }
);
</script>

<template>
  <div v-if="showPanelShell" class="pws-wrap">
    <button
      v-if="showReveal"
      type="button"
      class="pws-reveal"
      @click="showPanel"
    >
      <v-icon icon="mdi-sony-playstation" size="18" />
      <span>
        {{ tx("panel.psnWishSuggest.showAgain") }}
        <em>({{ suggestCount }})</em>
      </span>
      <v-icon icon="mdi-eye-outline" size="18" />
    </button>

    <section v-else class="pws">
      <header class="pws__head">
        <div class="pws__title">
          <v-icon icon="mdi-sony-playstation" size="20" />
          <div>
            <strong>{{ tx("panel.psnWishSuggest.title") }}</strong>
            <p>{{ tx("panel.psnWishSuggest.subtitle") }}</p>
          </div>
        </div>
        <div class="pws__actions">
          <button
            type="button"
            class="pws__btn pws__btn--ghost"
            :disabled="addingAll || !!addingId"
            @click="hidePanel"
          >
            <v-icon icon="mdi-eye-off-outline" size="16" />
            {{ tx("panel.psnWishSuggest.hide") }}
          </button>
          <button
            v-if="visible.length"
            type="button"
            class="pws__btn pws__btn--primary"
            :disabled="addingAll || !!addingId"
            @click="addAllVisible"
          >
            {{
              addingAll
                ? tx("panel.psnWishSuggest.adding")
                : tx("panel.psnWishSuggest.addAll")
            }}
          </button>
          <button
            type="button"
            class="pws__btn pws__btn--ghost"
            :disabled="loading"
            @click="loadSuggestions"
          >
            <v-icon icon="mdi-refresh" size="18" />
          </button>
        </div>
      </header>

      <p v-if="errorMsg" class="pws__err">{{ errorMsg }}</p>

      <div v-if="loading && !visible.length" class="pws__loading">
        <v-progress-circular
          indeterminate
          size="22"
          width="2"
          color="#0070d1"
        />
        <span>{{ tx("panel.psnWishSuggest.scanning") }}</span>
      </div>

      <ul v-else-if="visible.length" class="pws__list">
        <li v-for="s in visible" :key="s.productId" class="pws__item">
          <div class="pws__cover-wrap" aria-hidden="true">
            <img
              v-if="s.imageUrl && !coverGaveUp[s.productId]"
              :src="s.imageUrl"
              :alt="s.name"
              class="pws__cover"
              loading="lazy"
              @error="coverGaveUp = { ...coverGaveUp, [s.productId]: true }"
            />
            <span v-else class="pws__cover-ph">
              <v-icon icon="mdi-sony-playstation" size="22" />
            </span>
          </div>
          <div class="pws__meta">
            <strong>{{ s.name }}</strong>
            <span>{{ tx("panel.psnWishSuggest.fromWishlist") }}</span>
            <small v-if="s.platforms?.length">
              {{ s.platforms.join(" · ") }}
            </small>
            <small v-if="s.discountPct > 0">-{{ s.discountPct }}%</small>
          </div>
          <div class="pws__item-actions">
            <button
              type="button"
              class="pws__btn pws__btn--primary"
              :disabled="addingAll || addingId === s.productId"
              @click="addOne(s)"
            >
              {{
                addingId === s.productId
                  ? tx("panel.psnWishSuggest.adding")
                  : tx("panel.psnWishSuggest.addOne")
              }}
            </button>
            <button
              type="button"
              class="pws__btn pws__btn--danger"
              :disabled="addingAll || addingId === s.productId"
              @click="removeSuggestion(s.productId)"
            >
              {{ tx("panel.psnWishSuggest.remove") }}
            </button>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.pws-wrap {
  margin: 0 0 1.1rem;
}

.pws-reveal {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(0, 112, 209, 0.4);
  background: rgba(0, 112, 209, 0.12);
  color: color-mix(in oklab, #c7e0f8 var(--tn), #0f172a);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
}

.pws-reveal em {
  font-style: normal;
  font-weight: 850;
  color: color-mix(in oklab, #9ec5f0 var(--ck), #316397);
  margin-left: 0.15rem;
}

.pws {
  padding: 0.95rem 1rem;
  border-radius: 1rem;
  border: 1px solid rgba(0, 112, 209, 0.35);
  background:
    radial-gradient(
      ellipse 80% 90% at 0% 0%,
      rgba(0, 112, 209, 0.14),
      transparent 55%
    ),
    color-mix(in srgb, rgba(12, 18, 32, 0.72) var(--dk), rgb(255 255 255 / 0.72));
}

.pws__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.pws__title {
  display: flex;
  gap: 0.65rem;
  align-items: flex-start;
  color: color-mix(in oklab, #4ea1e8 var(--ck), #0464a4);
}

.pws__title strong {
  display: block;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.95rem;
  font-weight: 800;
}

.pws__title p {
  margin: 0.2rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.8rem;
  line-height: 1.4;
  max-width: 36rem;
}

.pws__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
}

.pws__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.1rem;
  padding: 0.35rem 0.75rem;
  border-radius: 0.7rem;
  border: 1px solid transparent;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
}

.pws__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.pws__btn--primary {
  background: color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
}

.pws__btn--ghost {
  background: rgb(var(--ink) / 0.04);
  border-color: rgb(var(--ink) / 0.1);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.pws__btn--danger {
  background: rgba(239, 154, 154, 0.1);
  border-color: rgba(239, 154, 154, 0.32);
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
}

.pws__err {
  margin: 0.65rem 0 0;
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  font-size: 0.82rem;
}

.pws__loading,
.pws__empty {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
  margin-top: 0.85rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.85rem;
}

.pws__list {
  list-style: none;
  margin: 0.85rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.pws__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0.65rem;
  border-radius: 0.75rem;
  background: rgb(var(--ink) / 0.03);
  border: 1px solid rgb(var(--ink) / 0.06);
}

.pws__cover-wrap {
  width: 3.5rem;
  height: 3.5rem;
  flex-shrink: 0;
  border-radius: 0.45rem;
  overflow: hidden;
  background: rgb(var(--ink) / 0.04);
}

.pws__cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.pws__cover-ph {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.pws__meta {
  flex: 1;
  min-width: 10rem;
}

.pws__meta strong {
  display: block;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.88rem;
}

.pws__meta span,
.pws__meta small {
  display: block;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.75rem;
  margin-top: 0.15rem;
}

.pws__item-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
</style>
