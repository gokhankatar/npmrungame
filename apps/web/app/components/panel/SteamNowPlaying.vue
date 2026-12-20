<script setup lang="ts">
import { sharedFetch } from "~/utils/common/sharedFetch";
import { getDocs, serverTimestamp } from "firebase/firestore";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { resolveGameCardImage } from "~/composables/data/handleData";
import { gamesCollection } from "~/utils/games/channelOwnerGames";
import { addListOnce, listHasGame, loadList } from "~/utils/games/listDupes";
import { getGameTimestampMs } from "~/utils/games/gameYear";
import { logPanelActivity } from "~/utils/panel/panelActivity";
import { extractSteamAppId, namesLikelyMatch } from "~/utils/platforms/steamMatch";
import { enrichSteamCoversFromStore } from "~/utils/platforms/steamCover";
import store from "~/store/store";

type RecentGame = {
  appId: number;
  name: string;
  playtime2WeeksMin: number;
  playtimeForeverMin: number;
  headerUrl: string;
  coverUrls?: string[];
};

type DisplayRecent = {
  key: string;
  name: string;
  appId: number | null;
  playtime2WeeksMin: number;
  headerUrl: string;
  coverUrls?: string[];
  listCover: string;
  source: "steam" | "list" | "completed";
  raw?: any;
};

const props = defineProps<{
  /** Steam canlı yoksa tek elle eklenen “şu an oynuyorum” oyunu (full banner) */
  fallbackGame?: any | null;
  /** Şu an oynadıklarım listesi — son 5’i Steam + liste ile tamamla */
  listGames?: any[];
  /** "Son oynadıklarım" şeridini gizle */
  hideRecent?: boolean;
}>();

const emit = defineEmits<{
  openFallback: [game: any];
  openListGame: [game: any];
  notes: [game: any];
  complete: [game: any];
  remove: [game: any];
  addedToPlaying: [];
}>();

const { tx } = useAppLocale();
const _store = store();
const { $firestore } = useNuxtApp();

const loading = ref(false);
const errorMsg = ref("");
const addingPlayingKey = ref<string | null>(null);
const nowPlaying = ref<{
  name: string;
  appId: number | null;
} | null>(null);
const recent = ref<RecentGame[]>([]);
/** Bitirdiklerim — Steam recent azsa son 5’i doldurmak için */
const completedRecent = ref<any[]>([]);

const steamId = computed(() => String(_store.user?.steamId || "").trim());
const steamLinked = computed(() => /^\d{17}$/.test(steamId.value));

const coverFailIndex = ref<Record<string, number>>({});

function coverCandidates(
  appId: number | null,
  urls?: string[],
  header?: string,
  listCover?: string,
  portrait = false
) {
  const steam = (path: string) =>
    appId
      ? [
          `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/${path}`,
          `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/${path}`,
        ]
      : [];

  if (portrait) {
    // Dikey kapak (PSN / Steam library) — yatay header sonda fallback
    return [
      listCover || "",
      ...steam("library_600x900.jpg"),
      ...steam("library_capsule.jpg"),
      ...(urls || []),
      header || "",
      ...steam("header.jpg"),
      ...steam("capsule_616x353.jpg"),
    ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i) as string[];
  }

  // Store/hash + capsule önce; klasik header.jpg yeni oyunlarda sık 404
  return [
    header || "",
    ...(urls || []),
    ...steam("capsule_616x353.jpg"),
    ...steam("library_hero.jpg"),
    ...steam("header.jpg"),
    listCover || "",
  ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i) as string[];
}

function coverSrc(
  key: string,
  appId: number | null,
  urls?: string[],
  header?: string,
  listCover?: string,
  portrait = false
) {
  const list = coverCandidates(appId, urls, header, listCover, portrait);
  if (!list.length) return "";
  const idx = coverFailIndex.value[key] || 0;
  return list[Math.min(idx, list.length - 1)] || "";
}

function onCoverError(
  key: string,
  appId: number | null,
  urls?: string[],
  header?: string,
  listCover?: string,
  portrait = false
) {
  const list = coverCandidates(appId, urls, header, listCover, portrait);
  const cur = coverFailIndex.value[key] || 0;
  if (cur < list.length - 1) {
    coverFailIndex.value = { ...coverFailIndex.value, [key]: cur + 1 };
  }
}

function formatHours(min: number) {
  if (!min) return "";
  const h = Math.round(min / 60);
  if (h < 1) return `${min} dk`;
  return `${h} sa`;
}

function normName(name: string) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9ğüşıöç]+/gi, " ")
    .trim();
}

function listAppId(g: any): number | null {
  const n = Number(g?.steamAppId || g?.appId || 0);
  return n > 0 ? n : null;
}

const nowCover = computed(() => {
  const id = nowPlaying.value?.appId;
  if (!id) return { urls: undefined as string[] | undefined, header: "" };
  const hit = recent.value.find((g) => g.appId === id);
  return {
    urls: hit?.coverUrls,
    header: hit?.headerUrl || "",
  };
});

const RECENT_SLOT_COUNT = 5;

/** Steam recent + şu an listesi → her zaman en fazla 5 */
const recentDisplay = computed(() => {
  const out: DisplayRecent[] = [];
  const seen = new Set<string>();

  // Sadece Steam’de anlık oynananı recent’ten çıkar (banner listedeki oyun recent’e girebilir → 5’e tamamlama)
  const skipName = normName(nowPlaying.value?.name || "");
  const skipId = nowPlaying.value?.appId || null;

  function mark(appId: number | null, name: string) {
    if (appId) seen.add(`id:${appId}`);
    const n = normName(name);
    if (n) seen.add(`n:${n}`);
  }

  function isSeen(appId: number | null, name: string) {
    if (appId && seen.has(`id:${appId}`)) return true;
    const n = normName(name);
    return Boolean(n && seen.has(`n:${n}`));
  }

  function isLiveNow(appId: number | null, name: string) {
    if (skipId && appId && appId === skipId) return true;
    const n = normName(name);
    return Boolean(skipName && n && n === skipName);
  }

  for (const g of recent.value) {
    if (out.length >= RECENT_SLOT_COUNT) break;
    if (isLiveNow(g.appId, g.name) || isSeen(g.appId, g.name)) continue;
    out.push({
      key: `steam-${g.appId}`,
      name: g.name,
      appId: g.appId,
      playtime2WeeksMin: g.playtime2WeeksMin || 0,
      headerUrl: g.headerUrl || "",
      coverUrls: g.coverUrls,
      listCover: "",
      source: "steam",
    });
    mark(g.appId, g.name);
  }

  for (const g of props.listGames || []) {
    if (out.length >= RECENT_SLOT_COUNT) break;
    const name = String(g?.name || "").trim();
    if (!name) continue;
    const appId = listAppId(g);
    if (isLiveNow(appId, name) || isSeen(appId, name)) continue;
    out.push({
      key: `list-${g.firestoreId || g.id || name}`,
      name,
      appId,
      playtime2WeeksMin: 0,
      headerUrl: "",
      coverUrls: [],
      listCover: resolveGameCardImage(g) || "",
      source: "list",
      raw: g,
    });
    mark(appId, name);
  }

  // Steam + şu an listesi yetmezse bitirdiklerinden tamamla
  for (const g of completedRecent.value) {
    if (out.length >= RECENT_SLOT_COUNT) break;
    const name = String(g?.name || "").trim();
    if (!name) continue;
    const appId = listAppId(g);
    if (isLiveNow(appId, name) || isSeen(appId, name)) continue;
    out.push({
      key: `done-${g.firestoreId || g.id || name}`,
      name,
      appId,
      playtime2WeeksMin: 0,
      headerUrl: "",
      coverUrls: [],
      listCover: resolveGameCardImage(g) || "",
      source: "completed",
      raw: g,
    });
    mark(appId, name);
  }

  return out;
});

const heroMode = computed<"steam" | "fallback" | null>(() => {
  if (nowPlaying.value) return "steam";
  if (props.fallbackGame) return "fallback";
  return null;
});

const fallbackCover = computed(() =>
  props.fallbackGame ? resolveGameCardImage(props.fallbackGame) || "" : ""
);

const showRecent = computed(
  () => !props.hideRecent && (loading.value || recentDisplay.value.length > 0)
);

const showPanel = computed(
  () =>
    heroMode.value !== null ||
    showRecent.value ||
    (steamLinked.value && (loading.value || errorMsg.value))
);

async function loadCompletedFill() {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) {
    completedRecent.value = [];
    return;
  }
  try {
    const snap = await getDocs(
      gamesCollection($firestore, uid, "completed_games")
    );
    completedRecent.value = snap.docs
      .map((d) => ({ firestoreId: d.id, ...d.data() }))
      .sort(
        (a, b) => (getGameTimestampMs(b) ?? 0) - (getGameTimestampMs(a) ?? 0)
      )
      .slice(0, RECENT_SLOT_COUNT + 3);
  } catch {
    completedRecent.value = [];
  }
}

/** force: "Yenile" butonu — paylaşılan Steam özetini atla */
async function load(force = false) {
  if (!steamLinked.value) {
    nowPlaying.value = null;
    recent.value = [];
    await loadCompletedFill();
    return;
  }
  loading.value = true;
  errorMsg.value = "";
  coverFailIndex.value = {};

  try {
    const [sumRes, recentRes] = await Promise.all([
      sharedFetch<{
        data?: {
          gameextrainfo?: string;
          gameid?: string;
        } | null;
      }>("/api/steam/player-summary", {
        query: { steamId: steamId.value },
      }, { force }),
      $fetch<{
        data?: { games?: RecentGame[] };
      }>("/api/steam/recently-played", {
        query: { steamId: steamId.value },
      }),
      loadCompletedFill(),
    ]);

    recent.value = recentRes?.data?.games || [];
    // Yeni oyunlar: klasik header.jpg 404 — store hash’li kapakları öne al
    await enrichSteamCoversFromStore(recent.value as any);

    const info = String(sumRes?.data?.gameextrainfo || "").trim();
    let gid = Number(sumRes?.data?.gameid || 0) || null;
    if (info && !gid) {
      const hit = recent.value.find(
        (g) => g.name.toLowerCase() === info.toLowerCase()
      );
      if (hit) gid = hit.appId;
    }
    nowPlaying.value = info
      ? { name: info, appId: gid && gid > 0 ? gid : null }
      : null;

    // Canlı oyun recent’te yoksa / kapaksızsa store hash kapağı çek (header.jpg 404 önle)
    const liveId = nowPlaying.value?.appId;
    if (liveId) {
      const hit = recent.value.find((g) => g.appId === liveId);
      if (!hit?.headerUrl && !(hit?.coverUrls && hit.coverUrls.length)) {
        try {
          const res = await $fetch<{
            success: boolean;
            data: Record<string, string>;
          }>("/api/steam/store-images", {
            query: { appIds: String(liveId) },
          });
          const storeUrl = res?.data?.[String(liveId)];
          if (storeUrl) {
            if (hit) {
              hit.headerUrl = storeUrl;
              hit.coverUrls = [storeUrl, ...(hit.coverUrls || [])];
            } else {
              recent.value = [
                {
                  appId: liveId,
                  name: info,
                  playtime2WeeksMin: 0,
                  playtimeForeverMin: 0,
                  headerUrl: storeUrl,
                  coverUrls: [storeUrl],
                },
                ...recent.value,
              ];
            }
          }
        } catch {
          /* sessiz */
        }
      }
    }
  } catch (e: any) {
    errorMsg.value =
      e?.data?.message || e?.message || tx("panel.steamNow.loadFail");
    nowPlaying.value = null;
    recent.value = [];
  } finally {
    loading.value = false;
  }
}

function alreadyInPlaying(name: string, appId: number | null) {
  return (props.listGames || []).some((g) => {
    const gApp = extractSteamAppId(g) || Number(g?.steamAppId || 0) || null;
    if (appId && gApp && Number(gApp) === appId) return true;
    if (g?.name && namesLikelyMatch(String(g.name), name)) return true;
    return false;
  });
}

const canAddLive = computed(() => {
  const n = nowPlaying.value;
  if (!n?.name) return false;
  return !alreadyInPlaying(n.name, n.appId);
});

async function addSteamToPlaying(opts: {
  key: string;
  name: string;
  appId: number | null;
  headerUrl?: string;
  coverUrls?: string[];
}) {
  const uid = _store.user?.uid;
  if (!uid || !$firestore || addingPlayingKey.value) return;
  if (alreadyInPlaying(opts.name, opts.appId)) return;
  // Bitirdiklerimde olan oyun tekrar "şu an oynadıklarım"a girmesin
  try {
    const done = await loadList($firestore, uid, "completed_games");
    if (listHasGame(done, { name: opts.name, steamAppId: opts.appId })) {
      errorMsg.value = tx("panel.steamNow.alreadyCompleted");
      return;
    }
  } catch {
    /* okuma hatası eklemeyi engellemesin */
  }

  addingPlayingKey.value = opts.key;
  errorMsg.value = "";
  try {
    const cover =
      opts.headerUrl ||
      opts.coverUrls?.[0] ||
      (opts.appId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${opts.appId}/header.jpg`
        : "");
    const payload = {
      id: opts.appId ? `steam_${opts.appId}` : undefined,
      name: opts.name,
      steamAppId: opts.appId || null,
      cover_image: cover,
      background_image: cover,
      headerUrl: cover,
      source: "steam_now_playing",
      createdAt: serverTimestamp(),
    };
    // Sabit kimlikle "yoksa yaz": cron aynı oyunu aynı anda eklese de çift kayıt olmaz
    const wrote = await addListOnce($firestore, uid, "current_games", payload, payload);
    if (!wrote) {
      emit("addedToPlaying");
      return;
    }
    await logPanelActivity($firestore, uid, {
      type: "playing_add",
      title: "Şu an oynadıklarıma eklendi",
      gameName: opts.name,
      cover,
      isPublic: Boolean(_store.user?.activityPublic),
    });
    emit("addedToPlaying");
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.steamNow.addFail");
  } finally {
    addingPlayingKey.value = null;
  }
}

watch(
  steamLinked,
  () => {
    load();
  },
  { immediate: true }
);
</script>

<template>
  <div v-if="showPanel" class="snp">
    <!-- Hero: Steam canlı veya tek elle eklenen oyun -->
    <article
      v-if="heroMode === 'steam' && nowPlaying"
      class="snp-hero snp-hero--live k-dark"
    >
      <div class="snp-hero__media">
        <img
          v-if="
            coverSrc('now', nowPlaying.appId, nowCover.urls, nowCover.header)
          "
          :src="
            coverSrc('now', nowPlaying.appId, nowCover.urls, nowCover.header)
          "
          :alt="nowPlaying.name"
          @error="
            onCoverError('now', nowPlaying.appId, nowCover.urls, nowCover.header)
          "
        />
        <div v-else class="snp-hero__ph">
          <v-icon icon="mdi-controller" size="48" />
        </div>
        <div class="snp-hero__veil" />
      </div>
      <div class="snp-hero__body">
        <p class="snp-hero__eyebrow">
          <span class="snp-hero__dot" />
          {{ tx("panel.steamNow.playingNow") }}
        </p>
        <h2 class="snp-hero__title">{{ nowPlaying.name }}</h2>
        <p class="snp-hero__sub">{{ tx("panel.steamNow.live") }}</p>
        <div class="snp-hero__cta-row">
          <button
            v-if="canAddLive"
            type="button"
            class="snp-hero__link snp-hero__link--add"
            :disabled="addingPlayingKey === 'live'"
            @click.stop="
              addSteamToPlaying({
                key: 'live',
                name: nowPlaying.name,
                appId: nowPlaying.appId,
                headerUrl: nowCover.header,
                coverUrls: nowCover.urls,
              })
            "
          >
            <v-icon icon="mdi-playlist-plus" size="16" />
            {{
              addingPlayingKey === "live"
                ? tx("panel.steamNow.adding")
                : tx("panel.steamNow.addPlaying")
            }}
          </button>
          <a
            v-if="nowPlaying.appId"
            class="snp-hero__link"
            :href="`https://store.steampowered.com/app/${nowPlaying.appId}`"
            target="_blank"
            rel="noopener noreferrer"
            @click.stop
          >
            Steam
            <v-icon icon="mdi-open-in-new" size="16" />
          </a>
        </div>
      </div>
    </article>

    <article
      v-else-if="heroMode === 'fallback' && fallbackGame"
      class="snp-hero snp-hero--list k-dark"
      role="button"
      tabindex="0"
      @click="emit('openFallback', fallbackGame)"
      @keydown.enter="emit('openFallback', fallbackGame)"
    >
      <div class="snp-hero__media">
        <img
          v-if="fallbackCover"
          :src="fallbackCover"
          :alt="fallbackGame.name"
        />
        <div v-else class="snp-hero__ph">
          <v-icon icon="mdi-gamepad-variant" size="48" />
        </div>
        <div class="snp-hero__veil" />
      </div>
      <div class="snp-hero__body">
        <p class="snp-hero__eyebrow">{{ tx("panel.steamNow.listPlaying") }}</p>
        <h2 class="snp-hero__title">{{ fallbackGame.name }}</h2>
        <p class="snp-hero__sub">{{ tx("panel.steamNow.listPlayingHint") }}</p>
      </div>
      <div class="snp-hero__actions" @click.stop @keydown.stop>
        <button
          type="button"
          class="snp-hero__btn"
          @click="emit('notes', fallbackGame)"
        >
          <v-icon icon="mdi-note-text-outline" size="18" />
          {{ tx("panel.playing.notes") }}
        </button>
        <button
          type="button"
          class="snp-hero__btn snp-hero__btn--ok"
          @click="emit('complete', fallbackGame)"
        >
          <v-icon icon="mdi-check-circle-outline" size="18" />
          {{ tx("panel.playing.complete") }}
        </button>
        <button
          type="button"
          class="snp-hero__btn snp-hero__btn--danger"
          @click="emit('remove', fallbackGame)"
        >
          <v-icon icon="mdi-close" size="18" />
          {{ tx("panel.playing.remove") }}
        </button>
      </div>
    </article>

    <div
      v-else-if="steamLinked && !loading && !nowPlaying"
      class="snp-idle"
    >
      <v-icon icon="mdi-sleep" size="18" />
      <span>{{ tx("panel.steamNow.idle") }}</span>
    </div>

    <p v-if="errorMsg" class="snp-err">{{ errorMsg }}</p>

    <!-- Son oynadıklarım -->
    <section v-if="showRecent" class="snp-recent">
      <header class="snp-recent__head">
        <div>
          <p class="snp-recent__eyebrow">{{ tx("panel.steamNow.recent") }}</p>
          <p class="snp-recent__lead">{{ tx("panel.steamNow.recentLead") }}</p>
        </div>
        <button
          type="button"
          class="snp-recent__refresh"
          :disabled="loading"
          :title="tx('panel.steamNow.refresh')"
          @click="load(true)"
        >
          <v-icon icon="mdi-refresh" size="18" />
        </button>
      </header>

      <div v-if="loading && !recentDisplay.length" class="snp-loading">
        <v-progress-circular indeterminate size="22" width="2" color="#66c0f4" />
        <span>{{ tx("panel.steamNow.loading") }}</span>
      </div>

      <ul v-else class="snp-recent__grid">
        <li v-for="g in recentDisplay" :key="g.key" class="snp-recent__card">
          <a
            v-if="g.appId && g.source === 'steam'"
            :href="`https://store.steampowered.com/app/${g.appId}`"
            target="_blank"
            rel="noopener noreferrer"
            class="snp-recent__art"
          >
            <img
              v-if="
                coverSrc(
                  g.key,
                  g.appId,
                  g.coverUrls,
                  g.headerUrl,
                  g.listCover,
                  true
                )
              "
              :src="
                coverSrc(
                  g.key,
                  g.appId,
                  g.coverUrls,
                  g.headerUrl,
                  g.listCover,
                  true
                )
              "
              :alt="g.name"
              loading="lazy"
              @error="
                onCoverError(
                  g.key,
                  g.appId,
                  g.coverUrls,
                  g.headerUrl,
                  g.listCover,
                  true
                )
              "
            />
            <span v-else class="snp-recent__ph">
              <v-icon icon="mdi-gamepad-variant-outline" size="22" />
            </span>
          </a>
          <button
            v-else
            type="button"
            class="snp-recent__art snp-recent__art--btn"
            @click="g.raw && emit('openListGame', g.raw)"
          >
            <img
              v-if="
                coverSrc(
                  g.key,
                  g.appId,
                  g.coverUrls,
                  g.headerUrl,
                  g.listCover,
                  true
                )
              "
              :src="
                coverSrc(
                  g.key,
                  g.appId,
                  g.coverUrls,
                  g.headerUrl,
                  g.listCover,
                  true
                )
              "
              :alt="g.name"
              loading="lazy"
              @error="
                onCoverError(
                  g.key,
                  g.appId,
                  g.coverUrls,
                  g.headerUrl,
                  g.listCover,
                  true
                )
              "
            />
            <span v-else class="snp-recent__ph">
              <v-icon icon="mdi-gamepad-variant-outline" size="22" />
            </span>
          </button>
          <div class="snp-recent__meta">
            <strong :title="g.name">{{ g.name }}</strong>
            <span v-if="g.playtime2WeeksMin">
              {{ formatHours(g.playtime2WeeksMin) }}
            </span>
            <span v-else-if="g.source === 'list'">
              {{ tx("panel.steamNow.fromList") }}
            </span>
            <span v-else-if="g.source === 'completed'">
              {{ tx("panel.steamNow.fromCompleted") }}
            </span>
            <button
              v-if="
                g.source === 'steam' &&
                !alreadyInPlaying(g.name, g.appId)
              "
              type="button"
              class="snp-recent__add"
              :disabled="addingPlayingKey === g.key"
              @click="
                addSteamToPlaying({
                  key: g.key,
                  name: g.name,
                  appId: g.appId,
                  headerUrl: g.headerUrl,
                  coverUrls: g.coverUrls,
                })
              "
            >
              <v-icon icon="mdi-playlist-plus" size="15" />
              {{
                addingPlayingKey === g.key
                  ? tx("panel.steamNow.adding")
                  : tx("panel.steamNow.addPlaying")
              }}
            </button>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.snp {
  margin: 0 0 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.snp-hero {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: flex-end;
  min-height: 18rem;
  height: clamp(18rem, 36vw, 24rem);
  border-radius: 1rem;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.28) var(--gk), rgb(37 99 235 / 0.28));
  background: color-mix(in srgb, #0a101c var(--dk), #fff);
}

.snp-hero--list {
  cursor: pointer;
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
}

.snp-hero--list:hover {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.55) var(--gk), rgb(37 99 235 / 0.55));
}

.snp-hero--list:hover .snp-hero__media img {
  transform: scale(1.03);
}

.snp-hero--live {
  border-color: rgba(102, 192, 244, 0.4);
}

.snp-hero__media {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: color-mix(in srgb, #111827 var(--dk), #fff);
}

.snp-hero__media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center center;
  display: block;
  transform: scale(1.01);
  transition: transform 0.45s ease;
}

.snp-hero__veil {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    linear-gradient(
      105deg,
      rgb(6 10 18 / 0.22) 0%,
      rgb(6 10 18 / 0.55) 42%,
      rgb(6 10 18 / 0.88) 100%
    ),
    linear-gradient(
      180deg,
      transparent 20%,
      rgb(6 10 18 / 0.55) 70%,
      rgb(6 10 18 / 0.92) 100%
    );
}

.snp-hero__ph {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.snp-hero__body {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 0.2rem;
  width: 100%;
  max-width: 36rem;
  padding: 1.25rem 1.35rem 1.2rem;
  padding-right: 12rem;
}

@media (max-width: 720px) {
  .snp-hero__body {
    padding-right: 1.15rem;
    padding-bottom: 3.6rem;
  }
}

.snp-hero__actions {
  position: absolute;
  right: 0.85rem;
  bottom: 0.85rem;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem;
  max-width: calc(100% - 1.5rem);
}

.snp-hero__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 2.2rem;
  padding: 0.4rem 0.75rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.16);
  background: color-mix(in srgb, rgb(8 12 20 / 0.72) var(--dk), rgb(255 255 255 / 0.72));
  backdrop-filter: blur(8px);
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 750;
  cursor: pointer;
}

.snp-hero__btn--ok {
  border-color: rgba(105, 240, 174, 0.45);
  background: color-mix(in srgb, rgb(16 40 28 / 0.78) var(--dk), rgb(255 255 255 / 0.78));
  color: color-mix(in oklab, #b9f6ca var(--ck), #2a7044);
}

.snp-hero__btn--danger {
  border-color: rgba(239, 154, 154, 0.4);
  background: color-mix(in srgb, rgb(40 16 16 / 0.78) var(--dk), rgb(255 255 255 / 0.78));
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
}

.snp-hero__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  color: color-mix(in oklab, #9ad8f5 var(--ck), #056a8b);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.snp-hero--list .snp-hero__eyebrow {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.snp-hero__dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  box-shadow: 0 0 0 0 color-mix(in srgb, rgb(52 211 153 / 0.5) var(--gk), rgb(37 99 235 / 0.5));
  animation: snp-pulse 1.8s ease-out infinite;
}

.snp-hero__title {
  margin: 0;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  font-size: clamp(1.2rem, 2.4vw, 1.55rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.15;
  text-shadow: 0 2px 18px rgb(0 0 0 / calc(0.45 * var(--sh)));
}

.snp-hero__sub {
  margin: 0;
  color: color-mix(in oklab, rgb(226 232 240 / 0.88) var(--tn), rgb(11 18 32 / 1));
  font-size: 0.8rem;
  text-shadow: 0 1px 10px rgb(0 0 0 / calc(0.4 * var(--sh)));
}

.snp-hero__cta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.45rem;
}

.snp-hero__link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  width: fit-content;
  padding: 0.4rem 0.75rem;
  border-radius: 0.7rem;
  border: 1px solid rgba(102, 192, 244, 0.35);
  background: rgba(102, 192, 244, 0.12);
  color: color-mix(in oklab, #c7e8f8 var(--tn), #0f172a);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 750;
  text-decoration: none;
  cursor: pointer;
}

.snp-hero__link--add {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
}

.snp-hero__link:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.snp-recent__add {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.45rem;
  min-height: 1.9rem;
  padding: 0.28rem 0.6rem;
  border-radius: 0.55rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.1) var(--gk), rgb(37 99 235 / 0.1));
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
  font: inherit;
  font-size: 0.72rem;
  font-weight: 750;
  cursor: pointer;
  width: fit-content;
  max-width: 100%;
}

.snp-recent__add:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.snp-idle {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 0.85rem;
  border-radius: 0.85rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.85rem;
}

.snp-err {
  margin: 0;
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  font-size: 0.82rem;
}

.snp-recent {
  padding: 0.9rem 1rem;
  border-radius: 1rem;
  border: 1px solid rgba(102, 192, 244, 0.22);
  background: color-mix(in srgb, rgba(12, 18, 32, 0.72) var(--dk), rgb(255 255 255 / 0.72));
}

.snp-recent__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.snp-recent__eyebrow {
  margin: 0;
  color: color-mix(in oklab, #9ad8f5 var(--ck), #056a8b);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.snp-recent__lead {
  margin: 0.2rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.8rem;
}

.snp-recent__refresh {
  display: inline-flex;
  width: 2.1rem;
  height: 2.1rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.65rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.04);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  cursor: pointer;
}

.snp-recent__refresh:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.snp-loading {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.85rem;
}

.snp-recent__grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem 0.75rem;
}

@media (min-width: 560px) {
  .snp-recent__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (min-width: 820px) {
  .snp-recent__grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (min-width: 1100px) {
  .snp-recent__grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 1rem 0.85rem;
  }
}

.snp-recent__card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.snp-recent__art {
  display: block;
  width: 100%;
  aspect-ratio: 2 / 3;
  border-radius: 0.7rem;
  overflow: hidden;
  background: color-mix(in srgb, #0a0c10 var(--dk), #fff);
  border: 1px solid rgb(var(--ink) / 0.08);
  box-shadow: 0 8px 20px rgb(0 0 0 / calc(0.28 * var(--sh)));
}

.snp-recent__art--btn {
  width: 100%;
  padding: 0;
  border: 1px solid rgb(var(--ink) / 0.08);
  cursor: pointer;
}

.snp-recent__art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;
  display: block;
}

.snp-recent__ph {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.snp-recent__meta {
  padding: 0 0.1rem 0.15rem;
  min-width: 0;
}

.snp-recent__meta strong {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.82rem;
  font-weight: 800;
  line-height: 1.3;
}

.snp-recent__meta span {
  display: block;
  margin-top: 0.22rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.72rem;
  font-weight: 650;
}

@keyframes snp-pulse {
  0% {
    box-shadow: 0 0 0 0 rgb(52 211 153 / 0.45);
  }
  70% {
    box-shadow: 0 0 0 0.45rem rgb(52 211 153 / 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgb(52 211 153 / 0);
  }
}
</style>
