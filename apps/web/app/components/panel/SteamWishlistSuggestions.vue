<script setup lang="ts">
import { addDoc, serverTimestamp } from "firebase/firestore";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { extractSteamAppId, namesLikelyMatch } from "~/utils/platforms/steamMatch";
import { gamesCollection } from "~/utils/games/channelOwnerGames";
import store from "~/store/store";
import { useSuggestionDismissals } from "~/composables/panel/useSuggestionDismissals";

type WishItem = {
  appId: number;
  name: string;
  priority: number;
  added: number;
  headerUrl: string;
  coverUrls?: string[];
  discountPct: number;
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
const dismissals = useSuggestionDismissals();

const loading = ref(false);
const addingId = ref<number | null>(null);
const addingAll = ref(false);
const errorMsg = ref("");
const suggestions = ref<WishItem[]>([]);
const dismissed = ref<Set<number>>(new Set());
const panelHidden = ref(false);
const hasLoaded = ref(false);

const steamId = computed(() => String(_store.user?.steamId || "").trim());
const steamLinked = computed(() => /^\d{17}$/.test(steamId.value));

const coverFailIndex = ref<Record<number, number>>({});
const coverGaveUp = ref<Record<number, boolean>>({});

function coverCandidates(s: WishItem) {
  return [
    ...(s.coverUrls || []),
    s.headerUrl,
    `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${s.appId}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appId}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appId}/capsule_616x353.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appId}/capsule_231x87.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appId}/library_hero.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appId}/library_600x900.jpg`,
  ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i) as string[];
}

function coverSrc(s: WishItem) {
  if (coverGaveUp.value[s.appId]) return "";
  const list = coverCandidates(s);
  if (!list.length) return "";
  const idx = coverFailIndex.value[s.appId] || 0;
  return list[Math.min(idx, list.length - 1)] || "";
}

function onCoverError(s: WishItem) {
  const list = coverCandidates(s);
  const cur = coverFailIndex.value[s.appId] || 0;
  if (cur < list.length - 1) {
    coverFailIndex.value = { ...coverFailIndex.value, [s.appId]: cur + 1 };
  } else {
    coverGaveUp.value = { ...coverGaveUp.value, [s.appId]: true };
  }
}

function dismissKey(uid: string) {
  return `steam_wishlist_radar_dismissed_${uid}`;
}
function panelHiddenKey(uid: string) {
  return `steam_wishlist_radar_hidden_${uid}`;
}

function loadDismissed(uid: string) {
  try {
    const raw = localStorage.getItem(dismissKey(uid));
    const arr = raw ? (JSON.parse(raw) as number[]) : [];
    dismissed.value = new Set((arr || []).map(Number).filter((n) => n > 0));
  } catch {
    dismissed.value = new Set();
  }
}

function saveDismissed(uid: string) {
  localStorage.setItem(dismissKey(uid), JSON.stringify([...dismissed.value]));
}

/** Başka cihaz / PWA’da kaldırılanları hesaptan al, yerelleri hesaba yaz */
async function syncDismissed(uid: string) {
  const merged = await dismissals.merge("steam", dismissed.value);
  dismissed.value = new Set(merged.map(Number).filter((n) => n > 0));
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
  const app = extractSteamAppId(g) || Number(g?.steamAppId || 0) || null;
  if (app && Number(app) === item.appId) return true;
  if (g?.name && namesLikelyMatch(String(g.name), item.name)) return true;
  return false;
}

function alreadyListed(item: WishItem) {
  return props.radarGames.some((g) => matchesGame(g, item));
}

const visible = computed(() =>
  suggestions.value.filter(
    (s) => !dismissed.value.has(s.appId) && !alreadyListed(s)
  )
);

function toPayload(item: WishItem) {
  const covers = coverCandidates(item);
  const header =
    item.headerUrl ||
    covers.find((u) => /\/header\.jpg/i.test(u)) ||
    covers[0] ||
    "";
  // TBA / duyuru oyunlarında library_600x900 çoğu zaman 404 — header önce
  const portrait =
    covers.find((u) => /library_600x900/i.test(u)) ||
    `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.appId}/library_600x900.jpg`;
  const best = header || portrait;
  return {
    id: `steam_${item.appId}`,
    name: item.name,
    steamAppId: item.appId,
    cover_image: best,
    background_image: header || best,
    headerUrl: header || best,
    coverUrls: covers,
    source: "steam_wishlist_suggest",
    released: null,
    priority: item.priority,
    discountPct: item.discountPct || 0,
    createdAt: serverTimestamp(),
  };
}

async function persistOne(item: WishItem) {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) return false;
  if (alreadyListed(item)) {
    removeSuggestion(item.appId);
    return true;
  }
  const payload = toPayload(item);
  await addDoc(gamesCollection($firestore, uid, "upcoming_games"), payload);
  removeSuggestion(item.appId);
  return true;
}

async function addOne(item: WishItem) {
  if (addingId.value || addingAll.value) return;
  addingId.value = item.appId;
  errorMsg.value = "";
  try {
    await persistOne(item);
    emit("added");
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.steamWishSuggest.addFail");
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
        errorMsg.value = e?.message || tx("panel.steamWishSuggest.addFail");
        break;
      }
    }
    if (any) emit("added");
  } finally {
    addingAll.value = false;
  }
}

function removeSuggestion(appId: number) {
  const uid = _store.user?.uid;
  dismissed.value.add(appId);
  suggestions.value = suggestions.value.filter((s) => s.appId !== appId);
  if (uid) saveDismissed(uid);
  void dismissals.push("steam", [appId]);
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
  if (!steamLinked.value || loading.value) return;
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
    }>("/api/steam/wishlist", { query: { steamId: steamId.value } });
    await syncDismissed(uid);

    const items = (res?.data?.items || []).filter(
      (s) =>
        s?.appId > 0 &&
        s?.name &&
        !dismissed.value.has(s.appId) &&
        !alreadyListed(s)
    );
    suggestions.value = items.slice(0, 16);
    coverFailIndex.value = {};
    coverGaveUp.value = {};

    if (!res?.success && res?.message && !items.length) {
      errorMsg.value = res.message;
    }
  } catch (e: any) {
    errorMsg.value =
      e?.data?.message || e?.message || tx("panel.steamWishSuggest.loadFail");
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
    steamLinked.value &&
    (loading.value ||
      visible.value.length > 0 ||
      showReveal.value ||
      (!!errorMsg.value && hasLoaded.value))
);

watch(
  () => [steamLinked.value, props.radarGames.length] as const,
  () => {
    if (!steamLinked.value) return;
    const uid = _store.user?.uid;
    if (uid) loadPanelHidden(uid);
    loadSuggestions();
  },
  { immediate: true }
);
</script>

<template>
  <div v-if="showPanelShell" class="sws-wrap">
    <button
      v-if="showReveal"
      type="button"
      class="sws-reveal"
      @click="showPanel"
    >
      <v-icon icon="mdi-steam" size="18" />
      <span>
        {{ tx("panel.steamWishSuggest.showAgain") }}
        <em>({{ suggestCount }})</em>
      </span>
      <v-icon icon="mdi-eye-outline" size="18" />
    </button>

    <section v-else class="sws">
      <header class="sws__head">
        <div class="sws__title">
          <v-icon icon="mdi-playlist-plus" size="20" />
          <div>
            <strong>{{ tx("panel.steamWishSuggest.title") }}</strong>
            <p>{{ tx("panel.steamWishSuggest.subtitle") }}</p>
          </div>
        </div>
        <div class="sws__actions">
          <button
            type="button"
            class="sws__btn sws__btn--ghost"
            :disabled="addingAll || !!addingId"
            @click="hidePanel"
          >
            <v-icon icon="mdi-eye-off-outline" size="16" />
            {{ tx("panel.steamWishSuggest.hide") }}
          </button>
          <button
            v-if="visible.length"
            type="button"
            class="sws__btn sws__btn--primary"
            :disabled="addingAll || !!addingId"
            @click="addAllVisible"
          >
            {{
              addingAll
                ? tx("panel.steamWishSuggest.adding")
                : tx("panel.steamWishSuggest.addAll")
            }}
          </button>
          <button
            type="button"
            class="sws__btn sws__btn--ghost"
            :disabled="loading"
            @click="loadSuggestions"
          >
            <v-icon icon="mdi-refresh" size="18" />
          </button>
        </div>
      </header>

      <p v-if="errorMsg" class="sws__err">{{ errorMsg }}</p>

      <div v-if="loading && !visible.length" class="sws__loading">
        <v-progress-circular indeterminate size="22" width="2" color="#66c0f4" />
        <span>{{ tx("panel.steamWishSuggest.scanning") }}</span>
      </div>

      <ul v-else-if="visible.length" class="sws__list">
        <li v-for="s in visible" :key="s.appId" class="sws__item">
          <div class="sws__cover-wrap" aria-hidden="true">
            <img
              v-if="coverSrc(s)"
              :src="coverSrc(s)"
              :alt="s.name"
              class="sws__cover"
              loading="lazy"
              @error="onCoverError(s)"
            />
            <span v-else class="sws__cover-ph">
              <v-icon icon="mdi-gamepad-variant-outline" size="22" />
            </span>
          </div>
          <div class="sws__meta">
            <strong>{{ s.name }}</strong>
            <span>{{ tx("panel.steamWishSuggest.fromWishlist") }}</span>
            <small v-if="s.discountPct > 0">-{{ pctText(s.discountPct) }}</small>
          </div>
          <div class="sws__item-actions">
            <button
              type="button"
              class="sws__btn sws__btn--primary"
              :disabled="addingAll || addingId === s.appId"
              @click="addOne(s)"
            >
              {{
                addingId === s.appId
                  ? tx("panel.steamWishSuggest.adding")
                  : tx("panel.steamWishSuggest.addOne")
              }}
            </button>
            <button
              type="button"
              class="sws__btn sws__btn--danger"
              :disabled="addingAll || addingId === s.appId"
              @click="removeSuggestion(s.appId)"
            >
              {{ tx("panel.steamWishSuggest.remove") }}
            </button>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.sws-wrap {
  margin: 0 0 1.1rem;
}

.sws-reveal {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(102, 192, 244, 0.32);
  background: rgba(102, 192, 244, 0.1);
  color: color-mix(in oklab, #c7e8f8 var(--tn), #0f172a);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
}

.sws-reveal em {
  font-style: normal;
  font-weight: 850;
  color: color-mix(in oklab, #9ad8f5 var(--ck), #056a8b);
  margin-left: 0.15rem;
}

.sws {
  padding: 0.95rem 1rem;
  border-radius: 1rem;
  border: 1px solid rgba(102, 192, 244, 0.28);
  background:
    radial-gradient(
      ellipse 80% 90% at 0% 0%,
      rgba(102, 192, 244, 0.12),
      transparent 55%
    ),
    color-mix(in srgb, rgba(12, 18, 32, 0.72) var(--dk), rgb(255 255 255 / 0.72));
}

.sws__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.sws__title {
  display: flex;
  gap: 0.65rem;
  align-items: flex-start;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.sws__title strong {
  display: block;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.95rem;
  font-weight: 800;
}

.sws__title p {
  margin: 0.2rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.8rem;
  line-height: 1.4;
  max-width: 36rem;
}

.sws__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
}

.sws__btn {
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

.sws__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.sws__btn--primary {
  background: color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
}

.sws__btn--ghost {
  background: rgb(var(--ink) / 0.04);
  border-color: rgb(var(--ink) / 0.1);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.sws__btn--danger {
  background: rgba(239, 154, 154, 0.1);
  border-color: rgba(239, 154, 154, 0.32);
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
}

.sws__err {
  margin: 0.65rem 0 0;
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  font-size: 0.82rem;
}

.sws__loading,
.sws__empty {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
  margin-top: 0.85rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.85rem;
}

.sws__list {
  list-style: none;
  margin: 0.85rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.sws__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0.65rem;
  border-radius: 0.75rem;
  background: rgb(var(--ink) / 0.03);
  border: 1px solid rgb(var(--ink) / 0.06);
}

.sws__cover-wrap {
  width: 7.5rem;
  height: 3.5rem;
  flex-shrink: 0;
  border-radius: 0.45rem;
  overflow: hidden;
  background: rgb(var(--ink) / 0.04);
}

.sws__cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.sws__cover-ph {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.sws__meta {
  flex: 1;
  min-width: 10rem;
}

.sws__meta strong {
  display: block;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.88rem;
}

.sws__meta span,
.sws__meta small {
  display: block;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.75rem;
  margin-top: 0.15rem;
}

.sws__item-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
</style>
