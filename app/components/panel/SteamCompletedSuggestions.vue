<script setup lang="ts">
import { addDoc, getDocs, serverTimestamp } from "firebase/firestore";
import { useAppLocale } from "~/composables/useAppLocale";
import { shouldMirrorToThisYearList } from "~/utils/gameYear";
import { extractSteamAppId, namesLikelyMatch } from "~/utils/steamMatch";
import { gamesCollection } from "~/utils/channelOwnerGames";
import store from "~/store/store";

type Suggestion = {
  appId: number;
  name: string;
  completionPct: number;
  unlocked: number;
  total: number;
  isComplete: boolean;
  playtimeForeverMin: number;
  lastPlayed: number;
  storyAchievement: string | null;
  reasons: Array<"perfect" | "high_completion" | "story_achievement">;
  score: number;
  cover_image: string;
  background_image: string;
  headerUrl: string;
  coverUrls?: string[];
};

const props = withDefaults(
  defineProps<{
    /** Bu sayfadaki liste — eşleşme / exclude (Bitirdiklerim veya Bu yıl) */
    completedGames: any[];
    /** Hesap ayarı açık olsa bile otomatik ekleme (bu yıl sayfasında kapalı) */
    autoAddEnabled?: boolean;
    /** year: metin “bu yıla ekle”; completed: bitirdiklerime */
    variant?: "completed" | "year";
  }>(),
  {
    autoAddEnabled: true,
    variant: "completed",
  }
);

const emit = defineEmits<{
  added: [];
}>();

const { $firestore } = useNuxtApp();
const { tx } = useAppLocale();
const _store = store();

const loading = ref(false);
const addingId = ref<number | null>(null);
const addingAll = ref(false);
const errorMsg = ref("");
const suggestions = ref<Suggestion[]>([]);
const dismissed = ref<Set<number>>(new Set());
const panelHidden = ref(false);
const scanned = ref(0);
const autoRan = ref(false);
/** Firestore’daki bitirdiklerim + bu yıl (çift öneri / çift yazma engeli) */
const remoteCompleted = ref<any[]>([]);
const remoteYear = ref<any[]>([]);

const steamId = computed(() =>
  String(_store.user?.steamId || "").trim()
);
const steamLinked = computed(() => /^\d{17}$/.test(steamId.value));
const autoAdd = computed(
  () =>
    props.autoAddEnabled !== false &&
    Boolean(_store.user?.steamAutoAddCompleted)
);

const titleText = computed(() =>
  props.variant === "year"
    ? tx("panel.steamSuggest.titleYear")
    : tx("panel.steamSuggest.title")
);
const subtitleText = computed(() =>
  props.variant === "year"
    ? tx("panel.steamSuggest.subtitleYear")
    : tx("panel.steamSuggest.subtitle")
);
const addOneText = computed(() =>
  props.variant === "year"
    ? tx("panel.steamSuggest.addOneYear")
    : tx("panel.steamSuggest.addOne")
);
const addAllText = computed(() =>
  props.variant === "year"
    ? tx("panel.steamSuggest.addAllYear")
    : tx("panel.steamSuggest.addAll")
);

const visible = computed(() =>
  suggestions.value.filter(
    (s) => !dismissed.value.has(s.appId) && !alreadyCompleted(s)
  )
);

const coverFailIndex = ref<Record<number, number>>({});

function coverCandidates(s: Suggestion) {
  return [
    ...(s.coverUrls || []),
    s.cover_image,
    s.headerUrl,
    s.background_image,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appId}/library_600x900.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appId}/header.jpg`,
  ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i) as string[];
}

function coverSrc(s: Suggestion) {
  const list = coverCandidates(s);
  const idx = coverFailIndex.value[s.appId] || 0;
  return list[Math.min(idx, list.length - 1)] || "";
}

function onCoverError(s: Suggestion) {
  const list = coverCandidates(s);
  const cur = coverFailIndex.value[s.appId] || 0;
  if (cur < list.length - 1) {
    coverFailIndex.value = { ...coverFailIndex.value, [s.appId]: cur + 1 };
  }
}

function dismissKey(uid: string) {
  return `steam_completed_dismissed_${uid}`;
}

function panelHiddenKey(uid: string) {
  return `steam_completed_panel_hidden_${uid}`;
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
  localStorage.setItem(
    dismissKey(uid),
    JSON.stringify([...dismissed.value])
  );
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

function gameMatchesSuggestion(g: any, s: Suggestion) {
  const app = extractSteamAppId(g) || Number(g?.steamAppId || 0) || null;
  if (app && Number(app) === s.appId) return true;
  if (g?.name && namesLikelyMatch(String(g.name), s.name)) return true;
  return false;
}

function inList(list: any[], s: Suggestion) {
  return list.some((g) => gameMatchesSuggestion(g, s));
}

/** completed: her iki liste; year: sadece bu yıl — bitirdiklerimde olup yılda olmayanlar da önerilir */
function excludeGamesForSuggest() {
  if (props.variant === "year") {
    return [...props.completedGames, ...remoteYear.value];
  }
  return [
    ...props.completedGames,
    ...remoteCompleted.value,
    ...remoteYear.value,
  ];
}

function alreadyCompleted(s: Suggestion) {
  return excludeGamesForSuggest().some((g) => gameMatchesSuggestion(g, s));
}

function excludeAppIds() {
  const ids = new Set<number>();
  for (const g of excludeGamesForSuggest()) {
    const app = extractSteamAppId(g) || Number(g?.steamAppId || 0) || 0;
    if (app > 0) ids.add(app);
  }
  for (const id of dismissed.value) ids.add(id);
  return [...ids];
}

async function loadLinkedLists(uid: string) {
  if (!$firestore) {
    remoteCompleted.value = [];
    remoteYear.value = [];
    return;
  }
  try {
    const [completedSnap, yearSnap] = await Promise.all([
      getDocs(gamesCollection($firestore, uid, "completed_games")),
      getDocs(gamesCollection($firestore, uid, "target_2026_games")),
    ]);
    remoteCompleted.value = completedSnap.docs.map((d) => d.data());
    remoteYear.value = yearSnap.docs.map((d) => d.data());
  } catch {
    remoteCompleted.value = [];
    remoteYear.value = [];
  }
}

function reasonLabel(s: Suggestion) {
  if (s.reasons.includes("perfect")) {
    return tx("panel.steamSuggest.reasonPerfect").replace(
      "{pct}",
      String(s.completionPct)
    );
  }
  if (s.reasons.includes("high_completion")) {
    return tx("panel.steamSuggest.reasonHigh").replace(
      "{pct}",
      String(s.completionPct)
    );
  }
  return tx("panel.steamSuggest.reasonStory").replace(
    "{name}",
    s.storyAchievement || "—"
  );
}

function toPayload(s: Suggestion) {
  return {
    id: `steam_${s.appId}`,
    name: s.name,
    steamAppId: s.appId,
    cover_image: s.cover_image,
    background_image: s.background_image,
    headerUrl: s.headerUrl,
    source: "steam_completed_suggest",
    playtime: Math.round(s.playtimeForeverMin / 60) || null,
    metacritic: null,
    released: null,
    platforms: [{ platform: { name: "PC", slug: "pc" } }],
    genres: [],
    steamCompletionPct: s.completionPct,
    steamSuggestReasons: s.reasons,
    createdAt: serverTimestamp(),
    completed_at: new Date().toISOString().slice(0, 10),
  };
}

async function persistSuggestion(s: Suggestion) {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) return false;
  if (alreadyCompleted(s)) {
    removeSuggestion(s.appId);
    return true;
  }

  const payload = toPayload(s);
  const hasCompleted = inList(remoteCompleted.value, s);
  const hasYear = inList(remoteYear.value, s);

  if (props.variant === "year") {
    // Sadece Ekle ile: önce bu yıl, yoksa bitirdiklerim
    if (!hasYear) {
      await addDoc(
        gamesCollection($firestore, uid, "target_2026_games"),
        payload
      );
      remoteYear.value = [...remoteYear.value, payload];
    }
    if (!hasCompleted) {
      await addDoc(
        gamesCollection($firestore, uid, "completed_games"),
        payload
      );
      remoteCompleted.value = [...remoteCompleted.value, payload];
    }
  } else {
    if (!hasCompleted) {
      await addDoc(
        gamesCollection($firestore, uid, "completed_games"),
        payload
      );
      remoteCompleted.value = [...remoteCompleted.value, payload];
    }
    if (shouldMirrorToThisYearList() && !hasYear) {
      await addDoc(
        gamesCollection($firestore, uid, "target_2026_games"),
        payload
      );
      remoteYear.value = [...remoteYear.value, payload];
    }
  }
  removeSuggestion(s.appId);
  return true;
}

async function addOne(s: Suggestion) {
  if (addingId.value || addingAll.value) return;
  addingId.value = s.appId;
  errorMsg.value = "";
  try {
    await persistSuggestion(s);
    emit("added");
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.steamSuggest.addFail");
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
        const ok = await persistSuggestion(s);
        if (ok) any = true;
      } catch (e: any) {
        errorMsg.value = e?.message || tx("panel.steamSuggest.addFail");
        break;
      }
    }
    if (any) emit("added");
  } finally {
    addingAll.value = false;
  }
}

/** Kalıcı kaldır — elle bitirdiklerime eklenene kadar bir daha önerme */
function removeSuggestion(appId: number) {
  const uid = _store.user?.uid;
  dismissed.value.add(appId);
  suggestions.value = suggestions.value.filter((s) => s.appId !== appId);
  if (uid) saveDismissed(uid);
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

const hasLoaded = ref(false);

async function loadSuggestions() {
  if (!steamLinked.value || loading.value) return;
  const uid = _store.user?.uid;
  if (!uid) return;

  loading.value = true;
  errorMsg.value = "";
  loadDismissed(uid);
  loadPanelHidden(uid);
  await loadLinkedLists(uid);

  try {
    const res = await $fetch<{
      success?: boolean;
      message?: string;
      data?: { scanned?: number; suggestions?: Suggestion[] };
    }>("/api/steam/completed-suggestions", {
      query: {
        steamId: steamId.value,
        excludeAppIds: excludeAppIds().join(","),
        limit: 12,
        scan: 36,
      },
    });

    scanned.value = res?.data?.scanned || 0;
    const rows = (res?.data?.suggestions || []).filter(
      (s) => !dismissed.value.has(s.appId) && !alreadyCompleted(s)
    );
    suggestions.value = rows;

    if (!res?.success && res?.message) {
      errorMsg.value = res.message;
    }

    // Varsayılan kapalı; açıksa sessizce ekle (panel gizliyse ekleme)
    if (
      !panelHidden.value &&
      autoAdd.value &&
      rows.length &&
      !autoRan.value
    ) {
      autoRan.value = true;
      await addAllVisible();
    }
  } catch (e: any) {
    errorMsg.value =
      e?.data?.message || e?.message || tx("panel.steamSuggest.loadFail");
    suggestions.value = [];
  } finally {
    loading.value = false;
    hasLoaded.value = true;
  }
}

async function rescanFresh() {
  await loadSuggestions();
}

const suggestCount = computed(() => visible.value.length);
const showReveal = computed(
  () => panelHidden.value && suggestCount.value > 0
);

watch(
  () => [steamLinked.value, props.completedGames.length] as const,
  () => {
    if (!steamLinked.value) return;
    const uid = _store.user?.uid;
    if (uid) loadPanelHidden(uid);
    // Gizli olsa da sayı için tara
    loadSuggestions();
  },
  { immediate: true }
);
</script>

<template>
  <div v-if="steamLinked" class="scs-wrap">
    <button
      v-if="showReveal"
      type="button"
      class="scs-reveal"
      @click="showPanel"
    >
      <v-icon icon="mdi-steam" size="18" />
      <span>
        {{ tx("panel.steamSuggest.showAgain") }}
        <em>({{ suggestCount }})</em>
      </span>
      <v-icon icon="mdi-eye-outline" size="18" />
    </button>

    <section v-else class="scs">
      <header class="scs__head">
        <div class="scs__title">
          <v-icon icon="mdi-steam" size="20" />
          <div>
            <strong>{{ titleText }}</strong>
            <p>{{ subtitleText }}</p>
          </div>
        </div>
        <div class="scs__actions">
          <button
            type="button"
            class="scs__btn scs__btn--ghost"
            :disabled="addingAll || !!addingId"
            @click="hidePanel"
          >
            <v-icon icon="mdi-eye-off-outline" size="16" />
            {{ tx("panel.steamSuggest.hide") }}
          </button>
          <button
            v-if="visible.length"
            type="button"
            class="scs__btn scs__btn--primary"
            :disabled="addingAll || !!addingId"
            @click="addAllVisible"
          >
            {{
              addingAll
                ? tx("panel.steamSuggest.adding")
                : addAllText
            }}
          </button>
          <button
            type="button"
            class="scs__btn scs__btn--ghost"
            :disabled="loading"
            :title="tx('panel.steamSuggest.refresh')"
            @click="rescanFresh"
          >
            <v-icon icon="mdi-refresh" size="18" />
          </button>
        </div>
      </header>

      <p v-if="errorMsg" class="scs__err">{{ errorMsg }}</p>

      <div v-if="loading && !visible.length" class="scs__loading">
        <v-progress-circular indeterminate size="22" width="2" color="#66c0f4" />
        <span>{{ tx("panel.steamSuggest.scanning") }}</span>
      </div>

      <ul v-else-if="visible.length" class="scs__list">
        <li v-for="s in visible" :key="s.appId" class="scs__item">
          <img
            :src="coverSrc(s)"
            :alt="s.name"
            class="scs__cover"
            loading="lazy"
            @error="onCoverError(s)"
          />
          <div class="scs__meta">
            <strong>{{ s.name }}</strong>
            <span>{{ reasonLabel(s) }}</span>
            <small>
              {{ s.unlocked }}/{{ s.total }} · %{{ s.completionPct }}
              <template v-if="s.playtimeForeverMin">
                · {{ Math.round(s.playtimeForeverMin / 60) }}s
              </template>
            </small>
          </div>
          <div class="scs__item-actions">
            <button
              type="button"
              class="scs__btn scs__btn--primary"
              :disabled="addingAll || addingId === s.appId"
              @click="addOne(s)"
            >
              {{
                addingId === s.appId
                  ? tx("panel.steamSuggest.adding")
                  : addOneText
              }}
            </button>
            <button
              type="button"
              class="scs__btn scs__btn--danger"
              :disabled="addingAll || addingId === s.appId"
              :title="tx('panel.steamSuggest.removeHint')"
              @click="removeSuggestion(s.appId)"
            >
              {{ tx("panel.steamSuggest.remove") }}
            </button>
          </div>
        </li>
      </ul>

      <div v-else-if="hasLoaded" class="scs__empty">
        <p>{{ tx("panel.steamSuggest.empty") }}</p>
        <button
          type="button"
          class="scs__btn scs__btn--primary"
          :disabled="loading"
          @click="rescanFresh"
        >
          <v-icon icon="mdi-refresh" size="16" />
          {{ tx("panel.steamSuggest.rescan") }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.scs-wrap {
  margin: 0 0 1.1rem;
}

.scs-reveal {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(102, 192, 244, 0.32);
  background: rgba(102, 192, 244, 0.1);
  color: #c7e8f8;
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.scs-reveal:hover {
  background: rgba(102, 192, 244, 0.18);
  border-color: rgba(102, 192, 244, 0.5);
}

.scs-reveal em {
  font-style: normal;
  font-weight: 850;
  color: #9ad8f5;
  margin-left: 0.15rem;
}

.scs {
  padding: 0.95rem 1rem;
  border-radius: 1rem;
  border: 1px solid rgba(102, 192, 244, 0.28);
  background:
    radial-gradient(
      ellipse 80% 90% at 0% 0%,
      rgba(102, 192, 244, 0.12),
      transparent 55%
    ),
    rgba(12, 18, 32, 0.72);
}

.scs__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.scs__title {
  display: flex;
  gap: 0.65rem;
  align-items: flex-start;
  color: #66c0f4;
}

.scs__title strong {
  display: block;
  color: #e8eef7;
  font-size: 0.95rem;
  font-weight: 800;
}

.scs__title p {
  margin: 0.2rem 0 0;
  color: #94a3b8;
  font-size: 0.8rem;
  line-height: 1.4;
  max-width: 36rem;
}

.scs__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
}

.scs__btn {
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

.scs__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.scs__btn--primary {
  background: rgba(105, 240, 174, 0.16);
  border-color: rgba(105, 240, 174, 0.35);
  color: #b9f6ca;
}

.scs__btn--ghost {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.1);
  color: #cbd5e1;
}

.scs__btn--danger {
  background: rgba(239, 154, 154, 0.1);
  border-color: rgba(239, 154, 154, 0.32);
  color: #ef9a9a;
}

.scs__btn--danger:hover {
  background: rgba(239, 154, 154, 0.18);
}

.scs__icon-btn {
  display: inline-flex;
  width: 2rem;
  height: 2rem;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 0.55rem;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
}

.scs__icon-btn:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
}

.scs__err {
  margin: 0.65rem 0 0;
  color: #ef9a9a;
  font-size: 0.82rem;
  font-weight: 650;
}

.scs__loading {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-top: 0.75rem;
  color: #94a3b8;
  font-size: 0.84rem;
}

.scs__empty {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 0.75rem;
  padding: 0.75rem 0.85rem;
  border-radius: 0.85rem;
  border: 1px dashed rgba(102, 192, 244, 0.28);
  background: rgba(102, 192, 244, 0.05);
}

.scs__empty p {
  margin: 0;
  color: #94a3b8;
  font-size: 0.84rem;
  font-weight: 650;
  line-height: 1.4;
}

.scs__list {
  list-style: none;
  margin: 0.85rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.55rem;
}

.scs__item {
  display: grid;
  grid-template-columns: 2.6rem 1fr auto;
  gap: 0.7rem;
  align-items: center;
  padding: 0.55rem 0.6rem;
  border-radius: 0.85rem;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
}

.scs__cover {
  width: 2.6rem;
  height: 3.5rem;
  object-fit: cover;
  border-radius: 0.4rem;
  background: #0a0f18;
}

.scs__meta {
  min-width: 0;
}

.scs__meta strong {
  display: block;
  font-size: 0.88rem;
  font-weight: 800;
  color: #e8eef7;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scs__meta span {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.78rem;
  color: #a5b4c8;
  line-height: 1.35;
}

.scs__meta small {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.72rem;
  color: #64748b;
}

.scs__item-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

@media (max-width: 640px) {
  .scs__item {
    grid-template-columns: 2.6rem 1fr;
  }

  .scs__item-actions {
    grid-column: 1 / -1;
    justify-content: flex-end;
  }
}
</style>
