<script setup lang="ts">
import { addDoc, getDocs, serverTimestamp } from "firebase/firestore";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { usePsnAuth } from "~/composables/platforms/usePsnAuth";
import { extractSteamAppId, namesLikelyMatch } from "~/utils/platforms/steamMatch";
import { gamesCollection } from "~/utils/games/channelOwnerGames";
import store from "~/store/store";

type Suggestion = {
  key: string;
  platform: "steam" | "psn";
  appId: number;
  npCommunicationId?: string;
  name: string;
  completionPct: number;
  unlocked: number;
  total: number;
  isComplete: boolean;
  hasPlatinum?: boolean;
  playtimeForeverMin: number;
  lastPlayed: number;
  /** Tahmini bitirme anı (unix sn), bilinmiyorsa 0 */
  finishedAt: number;
  storyAchievement: string | null;
  reasons: Array<"perfect" | "high_completion" | "story_achievement" | "main_time">;
  score: number;
  cover_image: string;
  background_image: string;
  headerUrl: string;
  coverUrls?: string[];
};

const props = withDefaults(
  defineProps<{
    /** Sayfadaki Bitirdiklerim listesi (önerilerden çıkarılır) */
    completedGames: any[];
    /** false: hesap ayarı açık olsa bile otomatik ekleme yapma */
    autoAddEnabled?: boolean;
  }>(),
  {
    autoAddEnabled: true,
  }
);

const emit = defineEmits<{
  added: [];
}>();

const { $firestore } = useNuxtApp();
const { tx } = useAppLocale();
const _store = store();
const { linked: psnLinked, authBody, persistRefreshed } = usePsnAuth();
const dismissals = useSuggestionDismissals();

const loading = ref(false);
const addingKey = ref<string | null>(null);
const addingAll = ref(false);
const errorMsg = ref("");
const suggestions = ref<Suggestion[]>([]);
const dismissed = ref<Set<string>>(new Set());
const panelHidden = ref(false);
const scanned = ref(0);
const autoRan = ref(false);
/** Firestore’daki bitirdiklerim + bu yıl (çift öneri / çift yazma engeli) */
const remoteCompleted = ref<any[]>([]);
const remoteYear = ref<any[]>([]);

const steamId = computed(() => String(_store.user?.steamId || "").trim());
const steamLinked = computed(() => /^\d{17}$/.test(steamId.value));
const anyPlatformLinked = computed(
  () => steamLinked.value || psnLinked.value
);

const autoAdd = computed(
  () =>
    props.autoAddEnabled !== false &&
    Boolean(_store.user?.steamAutoAddCompleted)
);

const titleText = computed(() => tx("panel.steamSuggest.title"));
const subtitleText = computed(() => tx("panel.steamSuggest.subtitle"));
const addOneText = computed(() => tx("panel.steamSuggest.addOne"));
const addAllText = computed(() => tx("panel.steamSuggest.addAll"));

const visible = computed(() =>
  suggestions.value.filter(
    (s) => !dismissed.value.has(s.key) && !alreadyCompleted(s)
  )
);

const coverFailIndex = ref<Record<string, number>>({});

function coverCandidates(s: Suggestion) {
  return [
    ...(s.coverUrls || []),
    s.cover_image,
    s.headerUrl,
    s.background_image,
    s.platform === "steam"
      ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appId}/library_600x900.jpg`
      : "",
    s.platform === "steam"
      ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appId}/header.jpg`
      : "",
  ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i) as string[];
}

function coverSrc(s: Suggestion) {
  const list = coverCandidates(s);
  const idx = coverFailIndex.value[s.key] || 0;
  return list[Math.min(idx, list.length - 1)] || "";
}

function onCoverError(s: Suggestion) {
  const list = coverCandidates(s);
  const cur = coverFailIndex.value[s.key] || 0;
  if (cur < list.length - 1) {
    coverFailIndex.value = { ...coverFailIndex.value, [s.key]: cur + 1 };
  }
}

function dismissKey(uid: string) {
  return `platform_completed_dismissed_${uid}`;
}

function panelHiddenKey(uid: string) {
  return `platform_completed_panel_hidden_${uid}`;
}

function migrateLegacyDismissed(uid: string) {
  try {
    const legacy = localStorage.getItem(`steam_completed_dismissed_${uid}`);
    if (!legacy) return;
    const arr = JSON.parse(legacy) as number[];
    for (const id of arr || []) {
      if (Number(id) > 0) dismissed.value.add(`steam_${id}`);
    }
  } catch {
    /* ignore */
  }
}

function loadDismissed(uid: string) {
  try {
    const raw = localStorage.getItem(dismissKey(uid));
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    dismissed.value = new Set(
      (arr || []).map(String).filter((s) => Boolean(s))
    );
    migrateLegacyDismissed(uid);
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
    const next = localStorage.getItem(panelHiddenKey(uid));
    if (next != null) {
      panelHidden.value = next === "1";
      return;
    }
    panelHidden.value =
      localStorage.getItem(`steam_completed_panel_hidden_${uid}`) === "1";
  } catch {
    panelHidden.value = false;
  }
}

function savePanelHidden(uid: string) {
  localStorage.setItem(panelHiddenKey(uid), panelHidden.value ? "1" : "0");
}

function gameMatchesSuggestion(g: any, s: Suggestion) {
  if (s.platform === "steam") {
    const app = extractSteamAppId(g) || Number(g?.steamAppId || 0) || null;
    if (app && Number(app) === s.appId) return true;
  }
  if (s.platform === "psn") {
    const np =
      String(g?.npCommunicationId || g?.psnNpCommunicationId || "").trim();
    if (np && s.npCommunicationId && np === s.npCommunicationId) return true;
  }
  if (g?.name && namesLikelyMatch(String(g.name), s.name)) return true;
  return false;
}

function inList(list: any[], s: Suggestion) {
  return list.some((g) => gameMatchesSuggestion(g, s));
}

/** Bitirdiklerim ya da Bu yıl listesinde olan oyun önerilmez */
function excludeGamesForSuggest() {
  return [
    ...props.completedGames,
    ...remoteCompleted.value,
    ...remoteYear.value,
  ];
}

function alreadyCompleted(s: Suggestion) {
  return excludeGamesForSuggest().some((g) => gameMatchesSuggestion(g, s));
}

function excludeSteamAppIds() {
  const ids = new Set<number>();
  for (const g of excludeGamesForSuggest()) {
    const app = extractSteamAppId(g) || Number(g?.steamAppId || 0) || 0;
    if (app > 0) ids.add(app);
  }
  for (const key of dismissed.value) {
    if (key.startsWith("steam_")) {
      const n = Number(key.slice(6));
      if (n > 0) ids.add(n);
    }
  }
  return [...ids];
}

function excludePsnIds() {
  const ids = new Set<string>();
  for (const g of excludeGamesForSuggest()) {
    const np = String(
      g?.npCommunicationId || g?.psnNpCommunicationId || ""
    ).trim();
    if (np) ids.add(np);
  }
  for (const key of dismissed.value) {
    if (key.startsWith("psn_")) ids.add(key.slice(4));
  }
  return [...ids];
}

function excludeNames() {
  return excludeGamesForSuggest()
    .map((g) => String(g?.name || "").trim())
    .filter(Boolean);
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
  if (s.platform === "psn" && s.hasPlatinum) {
    return tx("panel.steamSuggest.reasonPlatinum");
  }
  if (s.reasons.includes("perfect")) {
    return tx(
      s.platform === "psn"
        ? "panel.steamSuggest.reasonPerfectPsn"
        : "panel.steamSuggest.reasonPerfect"
    ).replace("{pct}", String(s.completionPct));
  }
  if (s.reasons.includes("high_completion")) {
    return tx(
      s.platform === "psn"
        ? "panel.steamSuggest.reasonHighPsn"
        : "panel.steamSuggest.reasonHigh"
    ).replace("{pct}", String(s.completionPct));
  }
  if (s.reasons.includes("main_time")) return tx("panel.steamSuggest.reasonTime");
  return tx("panel.steamSuggest.reasonStory").replace(
    "{name}",
    s.storyAchievement || "—"
  );
}

/** Bitirme günü (YYYY-AA-GG); tarih bilinmiyorsa bugün */
function finishedDate(s: Suggestion) {
  return new Date(s.finishedAt ? s.finishedAt * 1000 : Date.now()).toISOString().slice(0, 10);
}

/** Yalnızca bu yıl bitirildiği bilinen oyun "Bu yıl bitirdiklerim"e de yazılır */
function finishedThisYear(s: Suggestion) {
  return s.finishedAt > 0 && new Date(s.finishedAt * 1000).getFullYear() === new Date().getFullYear();
}

function toPayload(s: Suggestion) {
  if (s.platform === "psn") {
    return {
      id: `psn_${s.npCommunicationId}`,
      name: s.name,
      npCommunicationId: s.npCommunicationId,
      cover_image: s.cover_image,
      background_image: s.background_image,
      headerUrl: s.headerUrl,
      source: "psn_completed_suggest",
      playtime: null,
      metacritic: null,
      released: null,
      platforms: [{ platform: { name: "PlayStation", slug: "playstation" } }],
      genres: [],
      psnCompletionPct: s.completionPct,
      psnHasPlatinum: Boolean(s.hasPlatinum),
      psnSuggestReasons: s.reasons,
      createdAt: serverTimestamp(),
      completed_at: finishedDate(s),
    };
  }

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
    completed_at: finishedDate(s),
  };
}

async function persistSuggestion(s: Suggestion) {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) return false;
  if (alreadyCompleted(s)) {
    removeSuggestion(s.key);
    return true;
  }

  const payload = toPayload(s);
  const hasCompleted = inList(remoteCompleted.value, s);
  const hasYear = inList(remoteYear.value, s);

  if (!hasCompleted) {
    await addDoc(
      gamesCollection($firestore, uid, "completed_games"),
      payload
    );
    remoteCompleted.value = [...remoteCompleted.value, payload];
  }
  if (finishedThisYear(s) && !hasYear) {
    await addDoc(
      gamesCollection($firestore, uid, "target_2026_games"),
      payload
    );
    remoteYear.value = [...remoteYear.value, payload];
  }
  removeSuggestion(s.key);
  return true;
}

async function addOne(s: Suggestion) {
  if (addingKey.value || addingAll.value) return;
  addingKey.value = s.key;
  errorMsg.value = "";
  try {
    await persistSuggestion(s);
    emit("added");
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.steamSuggest.addFail");
  } finally {
    addingKey.value = null;
  }
}

async function addAllVisible() {
  if (addingAll.value || addingKey.value || !visible.value.length) return;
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
function removeSuggestion(key: string) {
  const uid = _store.user?.uid;
  dismissed.value.add(key);
  suggestions.value = suggestions.value.filter((s) => s.key !== key);
  if (uid) saveDismissed(uid);
  void dismissals.push("completed", [key]);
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

function normalizeSteamRow(row: any): Suggestion | null {
  const appId = Number(row?.appId || 0);
  if (!appId) return null;
  return {
    key: `steam_${appId}`,
    platform: "steam",
    appId,
    name: String(row.name || ""),
    completionPct: Number(row.completionPct || 0),
    unlocked: Number(row.unlocked || 0),
    total: Number(row.total || 0),
    isComplete: Boolean(row.isComplete),
    playtimeForeverMin: Number(row.playtimeForeverMin || 0),
    lastPlayed: Number(row.lastPlayed || 0),
    finishedAt: Number(row.finishedAt || row.lastPlayed || 0),
    storyAchievement: row.storyAchievement || null,
    reasons: row.reasons || [],
    score: Number(row.score || 0),
    cover_image: row.cover_image || "",
    background_image: row.background_image || "",
    headerUrl: row.headerUrl || "",
    coverUrls: row.coverUrls || [],
  };
}

function normalizePsnRow(row: any): Suggestion | null {
  const np = String(row?.npCommunicationId || "").trim();
  if (!np) return null;
  return {
    key: `psn_${np}`,
    platform: "psn",
    appId: 0,
    npCommunicationId: np,
    name: String(row.name || ""),
    completionPct: Number(row.completionPct || 0),
    unlocked: Number(row.unlocked || 0),
    total: Number(row.total || 0),
    isComplete: Boolean(row.isComplete),
    hasPlatinum: Boolean(row.hasPlatinum),
    playtimeForeverMin: 0,
    lastPlayed: Number(row.lastPlayed || 0),
    finishedAt: Number(row.finishedAt || row.lastPlayed || 0),
    storyAchievement: row.storyAchievement || null,
    reasons: row.reasons || [],
    score: Number(row.score || 0),
    cover_image: row.cover_image || "",
    background_image: row.background_image || "",
    headerUrl: row.headerUrl || "",
    coverUrls: row.coverUrls || [],
  };
}

async function loadSuggestions() {
  if (!anyPlatformLinked.value || loading.value) return;
  const uid = _store.user?.uid;
  if (!uid) return;

  loading.value = true;
  errorMsg.value = "";
  loadDismissed(uid);
  loadPanelHidden(uid);
  // "Kaldır" hesaba yazılır; başka cihazda ya da tarayıcıda kaldırılanlar da burada elenir
  const [removed] = await Promise.all([dismissals.merge("completed", dismissed.value), loadLinkedLists(uid)]);
  for (const k of removed) dismissed.value.add(k);
  saveDismissed(uid);

  try {
    const tasks: Promise<void>[] = [];
    let steamRows: Suggestion[] = [];
    let psnRows: Suggestion[] = [];
    let steamScanned = 0;
    let psnScanned = 0;
    const errors: string[] = [];

    if (steamLinked.value) {
      tasks.push(
        (async () => {
          try {
            const res = await $fetch<{
              success?: boolean;
              message?: string;
              data?: { scanned?: number; suggestions?: any[] };
            }>("/api/steam/completed-suggestions", {
              query: {
                steamId: steamId.value,
                excludeAppIds: excludeSteamAppIds().join(","),
                limit: 12,
                scan: 36,
              },
            });
            steamScanned = res?.data?.scanned || 0;
            steamRows = (res?.data?.suggestions || [])
              .map(normalizeSteamRow)
              .filter(Boolean) as Suggestion[];
            if (!res?.success && res?.message) errors.push(res.message);
          } catch (e: any) {
            errors.push(
              e?.data?.message ||
                e?.message ||
                tx("panel.steamSuggest.loadFail")
            );
          }
        })()
      );
    }

    if (psnLinked.value && authBody().accessToken) {
      tasks.push(
        (async () => {
          try {
            const res = await $fetch<{
              success?: boolean;
              message?: string;
              data?: { scanned?: number; suggestions?: any[] };
              refreshedToken?: any;
            }>("/api/psn/completed-suggestions", {
              method: "POST",
              body: {
                ...authBody(),
                excludeIds: excludePsnIds(),
                excludeNames: excludeNames(),
                limit: 12,
                scan: 60,
              },
            });
            await persistRefreshed(res.refreshedToken);
            psnScanned = res?.data?.scanned || 0;
            psnRows = (res?.data?.suggestions || [])
              .map(normalizePsnRow)
              .filter(Boolean) as Suggestion[];
          } catch (e: any) {
            errors.push(
              e?.data?.message ||
                e?.message ||
                tx("panel.steamSuggest.loadFailPsn")
            );
          }
        })()
      );
    }

    await Promise.all(tasks);

    scanned.value = steamScanned + psnScanned;

    const merged = [...steamRows, ...psnRows]
      .filter((s) => !dismissed.value.has(s.key) && !alreadyCompleted(s))
      // Aynı isimli Steam+PSN çiftini tek satırda tut (yüksek skor)
      .reduce((acc, row) => {
        const dup = acc.find((x) => namesLikelyMatch(x.name, row.name));
        if (!dup) {
          acc.push(row);
          return acc;
        }
        if (row.score > dup.score) {
          const i = acc.indexOf(dup);
          acc[i] = row;
        }
        return acc;
      }, [] as Suggestion[])
      .sort((a, b) => b.score - a.score || b.lastPlayed - a.lastPlayed);

    suggestions.value = merged;
    if (errors.length && !merged.length) {
      errorMsg.value = errors[0] || "";
    }

    // Sadece Steam otomatik ekleme ayarı — PSN her zaman onay ister
    const steamAutoRows = merged.filter((s) => s.platform === "steam");
    if (
      !panelHidden.value &&
      autoAdd.value &&
      steamAutoRows.length &&
      !autoRan.value
    ) {
      autoRan.value = true;
      const keep = [...suggestions.value];
      suggestions.value = steamAutoRows;
      await addAllVisible();
      suggestions.value = keep.filter(
        (s) => s.platform === "psn" && !dismissed.value.has(s.key)
      );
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
/** Öneri yoksa kartı hiç gösterme (boş “öneri yok” paneli kalkar) */
const showPanelShell = computed(
  () =>
    anyPlatformLinked.value &&
    (loading.value ||
      visible.value.length > 0 ||
      showReveal.value ||
      (!!errorMsg.value && hasLoaded.value))
);

watch(
  () =>
    [
      steamLinked.value,
      psnLinked.value,
      props.completedGames.length,
    ] as const,
  () => {
    if (!anyPlatformLinked.value) return;
    const uid = _store.user?.uid;
    if (uid) loadPanelHidden(uid);
    loadSuggestions();
  },
  { immediate: true }
);
</script>

<template>
  <div v-if="showPanelShell" class="scs-wrap">
    <button
      v-if="showReveal"
      type="button"
      class="scs-reveal"
      @click="showPanel"
    >
      <v-icon icon="mdi-trophy-outline" size="18" />
      <span>
        {{ tx("panel.steamSuggest.showAgain") }}
        <em>({{ suggestCount }})</em>
      </span>
      <v-icon icon="mdi-eye-outline" size="18" />
    </button>

    <section v-else class="scs">
      <header class="scs__head">
        <div class="scs__title">
          <v-icon icon="mdi-trophy-variant-outline" size="20" />
          <div>
            <strong>{{ titleText }}</strong>
            <p>{{ subtitleText }}</p>
          </div>
        </div>
        <div class="scs__actions">
          <button
            v-if="visible.length"
            type="button"
            class="scs__btn scs__btn--ghost"
            :disabled="addingAll || !!addingKey"
            @click="hidePanel"
          >
            <v-icon icon="mdi-eye-off-outline" size="16" />
            {{ tx("panel.steamSuggest.hide") }}
          </button>
          <button
            v-if="visible.length"
            type="button"
            class="scs__btn scs__btn--primary"
            :disabled="addingAll || !!addingKey"
            @click="addAllVisible"
          >
            {{ addingAll ? tx("panel.steamSuggest.adding") : addAllText }}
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
        <v-progress-circular
          indeterminate
          size="22"
          width="2"
          color="#66c0f4"
        />
        <span>{{ tx("panel.steamSuggest.scanning") }}</span>
      </div>

      <ul v-else-if="visible.length" class="scs__list">
        <li v-for="s in visible" :key="s.key" class="scs__item">
          <img
            :src="coverSrc(s)"
            :alt="s.name"
            class="scs__cover"
            loading="lazy"
            @error="onCoverError(s)"
          />
          <div class="scs__meta">
            <strong>
              <v-icon
                :icon="
                  s.platform === 'psn' ? 'mdi-sony-playstation' : 'mdi-steam'
                "
                size="14"
                class="scs__plat"
              />
              {{ s.name }}
            </strong>
            <span>{{ reasonLabel(s) }}</span>
            <small>
              {{ s.unlocked }}/{{ s.total }} · {{ pctText(s.completionPct) }}
              <template v-if="s.playtimeForeverMin">
                · {{ Math.round(s.playtimeForeverMin / 60) }}s
              </template>
              <template v-if="s.hasPlatinum"> · platinum</template>
            </small>
          </div>
          <div class="scs__item-actions">
            <button
              type="button"
              class="scs__btn scs__btn--primary"
              :disabled="addingAll || addingKey === s.key"
              @click="addOne(s)"
            >
              {{
                addingKey === s.key
                  ? tx("panel.steamSuggest.adding")
                  : addOneText
              }}
            </button>
            <button
              type="button"
              class="scs__btn scs__btn--danger"
              :disabled="addingAll || addingKey === s.key"
              :title="tx('panel.steamSuggest.removeHint')"
              @click="removeSuggestion(s.key)"
            >
              {{ tx("panel.steamSuggest.remove") }}
            </button>
          </div>
        </li>
      </ul>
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
  color: color-mix(in oklab, #c7e8f8 var(--tn), #0f172a);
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
  color: color-mix(in oklab, #9ad8f5 var(--ck), #056a8b);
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
    color-mix(in srgb, rgba(12, 18, 32, 0.72) var(--dk), rgb(255 255 255 / 0.72));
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
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.scs__title strong {
  display: block;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.95rem;
  font-weight: 800;
}

.scs__title p {
  margin: 0.2rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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
  background: color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
}

.scs__btn--ghost {
  background: rgb(var(--ink) / 0.04);
  border-color: rgb(var(--ink) / 0.1);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.scs__btn--danger {
  background: rgba(239, 154, 154, 0.1);
  border-color: rgba(239, 154, 154, 0.32);
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
}

.scs__btn--danger:hover {
  background: rgba(239, 154, 154, 0.18);
}

.scs__err {
  margin: 0.65rem 0 0;
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  font-size: 0.82rem;
  font-weight: 650;
}

.scs__loading {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-top: 0.75rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.scs__cover {
  width: 2.6rem;
  height: 3.5rem;
  object-fit: cover;
  border-radius: 0.4rem;
  background: color-mix(in srgb, #0a0f18 var(--dk), #fff);
}

.scs__meta {
  min-width: 0;
}

.scs__meta strong {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.88rem;
  font-weight: 800;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scs__plat {
  flex-shrink: 0;
  opacity: 0.85;
}

.scs__meta span {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.78rem;
  color: color-mix(in oklab, #a5b4c8 var(--tk), #0b1220);
  line-height: 1.35;
}

.scs__meta small {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.72rem;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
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

/* Açık tema */
.panel-shell[data-theme="light"] .scs {
  border-color: rgb(3 105 161 / 0.3);
  background: var(--panel-card);
}
.panel-shell[data-theme="light"] .scs__title,
.panel-shell[data-theme="light"] .scs-reveal,
.panel-shell[data-theme="light"] .scs-reveal em {
  color: #075985;
}
.panel-shell[data-theme="light"] .scs-reveal {
  border-color: rgb(3 105 161 / 0.4);
  background: rgb(3 105 161 / 0.1);
}
.panel-shell[data-theme="light"] .scs__title strong,
.panel-shell[data-theme="light"] .scs__meta strong {
  color: var(--panel-text, #0f172a);
}
.panel-shell[data-theme="light"] .scs__title p,
.panel-shell[data-theme="light"] .scs__meta span,
.panel-shell[data-theme="light"] .scs__meta small,
.panel-shell[data-theme="light"] .scs__loading {
  color: #475569;
}
.panel-shell[data-theme="light"] .scs__item {
  border-color: rgb(15 23 42 / 0.12);
  background: rgb(255 255 255 / 0.35);
}
.panel-shell[data-theme="light"] .scs__btn--ghost {
  border-color: rgb(15 23 42 / 0.2);
  background: rgb(255 255 255 / 0.4);
  color: #334155;
}
.panel-shell[data-theme="light"] .scs__btn--primary {
  border-color: #2563eb;
  background: #2563eb;
  color: #fff;
}
.panel-shell[data-theme="light"] .scs__btn--danger {
  border-color: rgb(185 28 28 / 0.45);
  background: rgb(185 28 28 / 0.08);
  color: #b91c1c;
}
.panel-shell[data-theme="light"] .scs__err {
  color: #b91c1c;
}
</style>
