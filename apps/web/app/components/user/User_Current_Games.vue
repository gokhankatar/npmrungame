<template>
  <v-row class="d-flex justify-center align-center mx-auto mt-5 mt-lg-10">
    <v-col cols="12" lg="10" class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center ga-3">
      <div
        class="d-flex align-center justify-start ga-2 ga-lg-5 mt-2 mt-lg-5"
      >
        <PanelPageTitle :text="tx('panel.nav.playing')" />
      </div>
    </v-col>

    <v-col cols="12" lg="10">
      <SteamNowPlaying
        :fallback-game="null"
        :list-games="games"
        hide-recent
        @open-fallback="handleRowClick"
        @open-list-game="handleRowClick"
        @notes="openNotesDialog"
        @complete="openCompleteDialog"
        @remove="openRemoveDialog"
        @added-to-playing="getGames"
      />


      <PanelEmptyState
        v-if="!isLoading && games.length === 0"
        icon="mdi-play-circle-outline"
        :title="tx('panel.empty.playing.title')"
        :description="tx('panel.empty.playing.auto')"
      />

      <template v-else>
        <div class="playing-wide-list">
          <template v-if="isLoading && !games.length">
            <div v-for="n in 2" :key="n" class="playing-wide-skel" aria-hidden="true" />
          </template>
          <Playing_Wide_Card
            v-for="(item, i) in games"
            :key="item.firestoreId"
            :item="item"
            :index="i"
            :progress="progress.byId.value[progressKey(item)]"
            :loading="progress.loading.value"
            :idle="idleOf(item)"
            :friends="friendHours.of(item)"
            :completed="listHasGame(completedList, item)"
            @open="handleRowClick"
            @keep="keepPlaying"
            @notes="openNotesDialog"
            @complete="openCompleteDialog"
            @remove="openRemoveDialog"
          />
        </div>

        <div v-if="games.length" class="playing-help">
          <span class="playing-help__text">
            <v-icon icon="mdi-lifebuoy" size="18" />
            {{ tx("panel.playing.helpText") }}
          </span>
          <NuxtLink
            to="/dashboard/support?konu=oyun-takibi"
            class="playing-help__btn"
          >
            {{ tx("panel.playing.helpCta") }}
            <v-icon icon="mdi-arrow-right" size="16" />
          </NuxtLink>
        </div>

      </template>
    </v-col>
  </v-row>



  <!-- Tamamladım onayı -->
  <v-dialog
    v-model="completeDialog"
    :max-width="480"
    scrim="rgba(0,0,0,0.85)"
  >
    <div class="panel-feedback-card d-flex flex-column align-start ga-3 pa-5">
      <div class="d-flex align-center ga-3 w-100">
        <v-avatar size="56" rounded="lg" class="panel-feedback-cover">
          <v-img
            v-if="activeGame?.background_image"
            :src="activeGame.background_image"
            cover
          />
          <v-icon v-else icon="mdi-gamepad-variant" color="grey" />
        </v-avatar>
        <div class="flex-grow-1 min-w-0">
          <p class="panel-feedback-eyebrow mb-1">{{ tt("Bitirdin mi?") }}</p>
          <p class="panel-feedback-title mb-0 text-truncate">
            {{ activeGame?.name }}
          </p>
        </div>
      </div>

      <p class="panel-feedback-body mb-0">
        {{ tt("Onaylarsan bu oyun listeden kalkar ve bitirdiğin oyunlara eklenir.") }}
      </p>

      <div class="w-100 d-flex align-center justify-end ga-2 mt-1">
        <v-btn
          variant="text"
          color="grey-lighten-1"
          :ripple="false"
          prepend-icon="mdi-close"
          :text="tt('İptal')"
          @click="completeDialog = false"
        />
        <v-btn
          color="success"
          variant="flat"
          :ripple="false"
          :loading="isCompleting"
          prepend-icon="mdi-check-circle"
          :text="tt('Evet, tamamladım')"
          @click="confirmCompleteGame"
        />
      </div>
    </div>
  </v-dialog>

  <!-- Kaldır onayı -->
  <v-dialog
    v-model="removeDialog"
    :max-width="480"
    scrim="rgba(0,0,0,0.85)"
  >
    <div class="panel-feedback-card d-flex flex-column align-start ga-3 pa-5">
      <div class="d-flex align-center ga-3 w-100">
        <v-avatar size="56" rounded="lg" class="panel-feedback-cover">
          <v-img
            v-if="activeGame?.background_image"
            :src="activeGame.background_image"
            cover
          />
          <v-icon v-else icon="mdi-gamepad-variant" color="grey" />
        </v-avatar>
        <div class="flex-grow-1 min-w-0">
          <p class="panel-feedback-eyebrow panel-feedback-eyebrow--warn mb-1">
            {{ tt("Listeden kaldır") }}
          </p>
          <p class="panel-feedback-title mb-0 text-truncate">
            {{ activeGame?.name }}
          </p>
        </div>
      </div>

      <p class="panel-feedback-body mb-0">
        {{ tt("Bu oyun şu an oynadıklarından silinecek. Emin misin?") }}
      </p>

      <div class="w-100 d-flex align-center justify-end ga-2 mt-1">
        <v-btn
          variant="text"
          color="grey-lighten-1"
          :ripple="false"
          prepend-icon="mdi-close"
          :text="tt('İptal')"
          @click="removeDialog = false"
        />
        <v-btn
          color="error"
          variant="flat"
          :ripple="false"
          :loading="isRemoving"
          prepend-icon="mdi-trash-can-outline"
          :text="tt('Evet, kaldır')"
          @click="confirmRemoveGame"
        />
      </div>
    </div>
  </v-dialog>

  <!-- Başarı feedback -->
  <v-dialog
    v-model="toast.show"
    :max-width="540"
    scrim="rgba(0,0,0,0.82)"
  >
    <div class="panel-toast">
      <v-btn
        class="panel-toast__close"
        icon="mdi-close"
        size="small"
        variant="text"
        color="grey-lighten-1"
        :ripple="false"
        @click="toast.show = false"
      />

      <div class="panel-toast__glow" aria-hidden="true" />

      <div class="panel-toast__media">
        <img
          v-if="toast.cover"
          :src="toast.cover"
          alt=""
          class="panel-toast__cover"
        />
        <div class="panel-toast__check">
          <img
            :src="successfullyDoneImg"
            alt=""
            class="panel-toast__anim"
          />
        </div>
      </div>

      <p class="panel-toast__eyebrow">{{ tt("Tamamlandı") }}</p>
      <p class="panel-toast__title">{{ tt("Tebrikler!") }}</p>
      <p class="panel-toast__game">{{ toast.gameName }}</p>
      <p class="panel-toast__msg">{{ toast.msg }}</p>

      <div class="panel-toast__actions">
        <v-btn
          variant="text"
          color="grey-lighten-1"
          :ripple="false"
          :text="tt('Kapat')"
          @click="toast.show = false"
        />
        <v-btn
          color="success"
          variant="flat"
          :ripple="false"
          prepend-icon="mdi-trophy-outline"
          :text="tt('Bitirdiklerime git')"
          @click="goCompleted"
        />
      </div>
    </div>
  </v-dialog>
</template>

<script lang="ts" setup>
import _ from "lodash";
import { getDocs, deleteDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import PanelEmptyState from "~/components/panel/PanelEmptyState.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import SteamNowPlaying from "~/components/panel/SteamNowPlaying.vue";
import successfullyDoneImg from "~/assets/img/successfully_done_anim.gif";
import { resolveGameCardImage } from "~/composables/data/handleData";
import Playing_Wide_Card from "~/components/common/Playing_Wide_Card.vue";

/* Ortalama süreye göre oynama oranı (IGDB) — liste her yüklendiğinde */
const progress = useGameProgress();
const friendHours = useFriendHours();
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { logPanelActivity } from "~/utils/panel/panelActivity";
import { isAbortError } from "~/utils/common/isAbortError";
import { shouldMirrorToThisYearList } from "~/utils/games/gameYear";
import { gameDoc, gamesCollection } from "~/utils/games/channelOwnerGames";
import { openGameDetail } from "~/utils/games/openGameDetail";
import { addListOnce, listHasGame, loadList } from "~/utils/games/listDupes";
import { progressKey } from "~/composables/games/useGameProgress";
import { IDLE_DAYS, idleDays } from "~/utils/games/completion";
import { getGameTimestampMs } from "~/utils/games/gameYear";

const { $firestore } = useNuxtApp();
const _store = store();
const { tx } = useAppLocale();
const router = useRouter();




const isLoading = ref(false);
const isCompleting = ref(false);
const isRemoving = ref(false);

const completeDialog = ref(false);
const removeDialog = ref(false);
const activeGame = ref<any | null>(null);

const toast = ref({
  show: false,
  msg: "",
  gameName: "",
  cover: "",
});
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const games = ref<any[]>([]);



const showToast = (game: any, msg: string) => {
  if (toastTimer) clearTimeout(toastTimer);
  toast.value = {
    show: true,
    msg,
    gameName: game?.name || tt("Oyun"),
    cover: resolveGameCardImage(game),
  };
  toastTimer = setTimeout(() => {
    toast.value.show = false;
  }, 4800);
};

const goCompleted = () => {
  toast.value.show = false;
  router.push("/dashboard/completed");
};

const getGames = async () => {
  if (!_store.user?.uid || !$firestore) return;

  try {
    isLoading.value = true;
    const gamesCol = gamesCollection(
      $firestore,
      _store.user.uid,
      "current_games"
    );
    const gamesSnapshot = await getDocs(gamesCol);

    const gamesList = gamesSnapshot.docs.map((doc) => ({
      firestoreId: doc.id,
      ...doc.data(),
    }));

    games.value = _.sortBy(gamesList, (g: any) => g.released).reverse();
    const uid = _store.user.uid;
    void Promise.all([
      friendHours.load(gamesList),
      progress.load(gamesList, { finale: Boolean((_store.user as any)?.completionUseAchievements) }),
      loadList($firestore, uid, "completed_games")
        .then((list) => (completedList.value = list))
        .catch(() => {}),
    ]).then(() => autoComplete(gamesList));
  } catch (error) {
    if (!isAbortError(error)) console.error("Error getting games:", error);
  } finally {
    setTimeout(() => {
      isLoading.value = false;
    }, 250);
  }
};


const handleRowClick = (item: any) => {
  openGameDetail(item);
};

const openCompleteDialog = (game: any) => {
  activeGame.value = game;
  completeDialog.value = true;
};

const openRemoveDialog = (game: any) => {
  activeGame.value = game;
  removeDialog.value = true;
};

const openNotesDialog = (game: any) => {
  if (!game?.firestoreId) return;
  router.push(`/dashboard/playing/${game.firestoreId}/notes`);
};

const confirmRemoveGame = async () => {
  const game = activeGame.value;
  if (!_store.user?.uid || !$firestore || !game?.firestoreId) return;

  try {
    isRemoving.value = true;
    await deleteDoc(
      gameDoc($firestore, _store.user.uid, "current_games", game.firestoreId)
    );
    removeDialog.value = false;
    activeGame.value = null;
    await getGames();
  } catch (error) {
    console.error("Error deleting game:", error);
  } finally {
    isRemoving.value = false;
  }
};


/** 30 gündür oynanmayan oyun: soluk kart + "bıraktın mı?" (bitmiş görünüyorsa "bitirdin mi?") */
const FINISHED_LABELS = new Set(["story", "all_achievements", "likely"]);
const idleOf = (item: any) => {
  const p = progress.byId.value[progressKey(item)];
  if (!p) return null;
  const keptAt = Date.parse(String(item.keepPlayingAt || ""));
  const days = idleDays({
    lastPlayedAt: p.lastPlayedAt,
    addedAt: getGameTimestampMs(item),
    keptAt: Number.isFinite(keptAt) ? keptAt : null,
  });
  if (days == null || days < IDLE_DAYS) return null;
  return { days, finished: FINISHED_LABELS.has(p.result.label) };
};

/**
 * Otomatik bitirme: ana hikâyenin ortalama süresine ulaşılan (ya da tüm başarımları alınan) oyunlar
 * Bitirdiklerime (ve bu yılın listesine) eklenir; oyun "Şu an oynadıklarım"da kalır, yan içerik devam edebilir.
 * - Ortalama en az AUTO_MIN_SAMPLES oyuncuya dayanmalı (tek kişilik veriyle oyun bitmiş sayılmaz).
 * - Ayarlarda "süre + başarımlar" seçiliyse ve oyunun bilinen bir bitiş başarımı varsa karar ona bırakılır.
 * - Aynı oyun ikinci kez eklenmez (Bitirdiklerim taze okunup kontrol edilir).
 */
const AUTO_MIN_SAMPLES = 2;
let autoRunning = false;
async function autoComplete(list: any[]) {
  const uid = _store.user?.uid;
  if (!uid || !$firestore || autoRunning) return;
  const useAch = Boolean((_store.user as any)?.completionUseAchievements);
  const candidates = list.filter((item) => {
    const p = progress.byId.value[progressKey(item)];
    if (!p) return false;
    if (p.result.allAchievements) return true;
    if (useAch) {
      if (!p.finale) return false; // okunamadı: sonraki açılışta bakılır
      if (p.finale.known) return p.finale.done;
    }
    const main = p.result.ratios.main;
    return main != null && main >= 1 && (p.ttb?.count || 0) >= AUTO_MIN_SAMPLES;
  });
  if (!candidates.length) return;
  autoRunning = true;
  try {
    const mirror = shouldMirrorToThisYearList();
    const [done, year] = await Promise.all([
      loadList($firestore, uid, "completed_games"),
      mirror ? loadList($firestore, uid, "target_2026_games") : Promise.resolve(null),
    ]);
    const isPublic = Boolean(_store.user?.activityPublic);
    let added = 0;
    for (const item of candidates) {
      if (listHasGame(done, item)) continue;
      const p = progress.byId.value[progressKey(item)]!;
      const { firestoreId, keepPlayingAt, ...rest } = item;
      void firestoreId;
      void keepPlayingAt;
      const at = (useAch && p.finale?.done && p.finale.at) || Date.now();
      const payload = {
        ...rest,
        createdAt: serverTimestamp(),
        completed_at: new Date(at).toISOString(),
        /** Neye göre bitmiş sayıldı: tüm başarımlar, bitiş başarımı ya da süre (ortalama ana hikâye) */
        completionSource: p.result.allAchievements ? "all_achievements" : p.finale?.done ? "finale" : "time",
        autoCompleted: true,
      };
      const wrote = await addListOnce($firestore, uid, "completed_games", item, payload);
      done.push(payload);
      if (!wrote) continue; // sunucu (cron) az önce ekledi
      if (year && new Date(at).getFullYear() === new Date().getFullYear() && !listHasGame(year, item)) {
        await addListOnce($firestore, uid, "target_2026_games", item, payload);
        year.push(payload);
      }
      await logPanelActivity($firestore, uid, {
        type: "completed",
        title: "Oyun bitirildi",
        gameName: item.name,
        cover: resolveGameCardImage(item) || null,
        isPublic,
      });
      added++;
    }
    if (added) completedList.value = done;
  } catch (error) {
    console.error("Auto complete failed:", error);
  } finally {
    autoRunning = false;
  }
}

/** Bitirdiklerimde de olan oyunlar (kartta "Bitirdiklerine eklendi" yazısı için) */
const completedList = ref<any[]>([]);

/** "Hâlâ oynuyorum": 30 günlük süre bugünden yeniden başlar */
const keepPlaying = async (item: any) => {
  if (!_store.user?.uid || !$firestore || !item?.firestoreId) return;
  const keepPlayingAt = new Date().toISOString();
  try {
    await updateDoc(
      gameDoc($firestore, _store.user.uid, "current_games", item.firestoreId),
      { keepPlayingAt }
    );
    games.value = games.value.map((g: any) =>
      g.firestoreId === item.firestoreId ? { ...g, keepPlayingAt } : g
    );
  } catch (error) {
    console.error("Error saving keepPlayingAt:", error);
  }
};

const confirmCompleteGame = async () => {
  const game = activeGame.value;
  if (!_store.user?.uid || !$firestore || !game?.firestoreId) return;

  try {
    isCompleting.value = true;
    const uid = _store.user.uid;
    const { firestoreId, ...rest } = game;
    const payload = {
      ...rest,
      createdAt: serverTimestamp(),
      completed_at: new Date().toISOString(),
    };

    const [completedList, yearList] = await Promise.all([
      loadList($firestore, uid, "completed_games"),
      shouldMirrorToThisYearList()
        ? loadList($firestore, uid, "target_2026_games")
        : Promise.resolve(null),
    ]);
    if (!listHasGame(completedList, game)) {
      await addListOnce($firestore, uid, "completed_games", game, payload);
    }
    if (yearList && !listHasGame(yearList, game)) {
      await addListOnce($firestore, uid, "target_2026_games", game, payload);
    }
    await deleteDoc(gameDoc($firestore, uid, "current_games", firestoreId));
    await logPanelActivity($firestore, uid, {
      type: "completed",
      title: "Oyun bitirildi",
      gameName: game.name,
      cover: resolveGameCardImage(game) || null,
      isPublic: Boolean(_store.user?.activityPublic),
    });

    completeDialog.value = false;
    const snapshot = { ...game };
    activeGame.value = null;
    await getGames();
    showToast(
      snapshot,
      tt("Bitirdiğin oyunlara taşındı. İstersen koleksiyonundan kontrol et.")
    );
  } catch (error) {
    console.error("Error completing game:", error);
  } finally {
    isCompleting.value = false;
  }
};

onMounted(() => {
  getGames();
});
</script>

<style scoped>
@import "~/assets/css/main.css";

.playing-help {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem 1rem;
  margin-top: 1.25rem;
  padding: 0.85rem 1rem;
  border: 1px dashed rgb(var(--ink) / 0.12);
  border-radius: 1rem;
  background: rgb(var(--ink) / 0.02);
}
.playing-help__text {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.85rem;
}
.playing-help__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.9rem;
  border: 1px solid color-mix(in srgb, rgb(105 240 174 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
  border-radius: 999px;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 0.82rem;
  font-weight: 700;
  text-decoration: none;
  transition: background 0.15s ease;
}
.playing-help__btn:hover {
  background: color-mix(in srgb, rgb(105 240 174 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
}
.v-theme--light .playing-help {
  border-color: rgb(15 23 42 / 0.15);
}
.v-theme--light .playing-help__text {
  color: #475569;
}
.v-theme--light .playing-help__btn {
  color: #15803d;
  border-color: rgb(21 128 61 / 0.35);
}

.playing-wide-list {
  display: grid;
  gap: 1rem;
  margin-top: 0.5rem;
}
.playing-wide-skel {
  height: 13rem;
  border-radius: 1rem;
  background: linear-gradient(90deg, rgb(var(--ink) / 0.04), rgb(var(--ink) / 0.09), rgb(var(--ink) / 0.04));
  background-size: 200% 100%;
  animation: playing-skel 1.2s linear infinite;
}
@keyframes playing-skel {
  to { background-position: -200% 0; }
}

.panel-feedback-card {
  position: relative;
  border-radius: 1.15rem;
  background: linear-gradient(
    168deg,
    color-mix(in srgb, rgba(36, 40, 48, 0.98) var(--dk), rgb(255 255 255 / 0.98)) 0%,
    color-mix(in srgb, rgba(20, 22, 28, 0.99) var(--dk), rgb(255 255 255 / 0.99)) 45%,
    color-mix(in srgb, rgba(12, 14, 18, 1) var(--dk), #fff) 100%
  );
  border: 1px solid rgb(var(--ink) / 0.18);
  box-shadow:
    0 28px 72px rgb(0 0 0 / calc(0.75 * var(--sh))),
    0 0 0 1px rgb(var(--ink) / 0.06) inset;
}

.panel-feedback-cover {
  flex-shrink: 0;
  border: 1px solid rgb(var(--ink) / 0.12);
  overflow: hidden;
}

.panel-feedback-eyebrow {
  margin: 0;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.panel-feedback-eyebrow--warn {
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
}

.panel-feedback-title {
  font-size: 1.05rem;
  font-weight: 700;
  color: rgb(var(--ink) / calc(0.92 + var(--ia)));
  line-height: 1.25;
}

.panel-feedback-body {
  font-size: 0.9rem;
  line-height: 1.45;
  color: rgb(var(--ink) / calc(0.62 + var(--ia)));
}

.panel-toast {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  min-height: 18rem;
  padding: 1.75rem 1.5rem 1.35rem;
  border-radius: 1.4rem;
  background: linear-gradient(
    165deg,
    color-mix(in srgb, rgb(28 36 44 / 0.98) var(--dk), rgb(255 255 255 / 0.98)) 0%,
    color-mix(in srgb, rgb(12 18 24 / 0.99) var(--dk), rgb(255 255 255 / 0.99)) 48%,
    color-mix(in srgb, rgb(8 12 16 / 1) var(--dk), #fff) 100%
  );
  border: 1px solid color-mix(in srgb, rgb(105 240 174 / 0.28) var(--gk), rgb(37 99 235 / 0.28));
  box-shadow:
    0 32px 80px rgb(0 0 0 / calc(0.72 * var(--sh))),
    0 0 0 1px rgb(var(--ink) / 0.05) inset,
    0 0 48px color-mix(in srgb, rgb(105 240 174 / 0.12) var(--gk), rgb(37 99 235 / 0.12));
}

.panel-toast__glow {
  position: absolute;
  top: -30%;
  left: 50%;
  width: 18rem;
  height: 12rem;
  transform: translateX(-50%);
  background: radial-gradient(
    circle,
    color-mix(in srgb, rgb(105 240 174 / 0.28) var(--gk), rgb(37 99 235 / 0.28)) 0%,
    transparent 70%
  );
  pointer-events: none;
}

.panel-toast__close {
  position: absolute;
  top: 0.55rem;
  right: 0.55rem;
  z-index: 2;
}

.panel-toast__media {
  position: relative;
  z-index: 1;
  width: 7.5rem;
  height: 7.5rem;
  margin-bottom: 0.35rem;
}

.panel-toast__cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 1.15rem;
  border: 2px solid color-mix(in srgb, rgb(105 240 174 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
  box-shadow: 0 14px 28px rgb(0 0 0 / calc(0.45 * var(--sh)));
}

.panel-toast__check {
  position: absolute;
  right: -0.55rem;
  bottom: -0.45rem;
  display: grid;
  place-items: center;
  width: 3.1rem;
  height: 3.1rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgb(8 14 12 / 0.92) var(--dk), rgb(255 255 255 / 0.92));
  border: 2px solid color-mix(in srgb, rgb(105 240 174 / 0.55) var(--gk), rgb(37 99 235 / 0.55));
  box-shadow: 0 8px 18px rgb(0 0 0 / calc(0.4 * var(--sh)));
}

.panel-toast__anim {
  width: 2.35rem;
  height: 2.35rem;
  object-fit: contain;
}

.panel-toast__eyebrow {
  position: relative;
  z-index: 1;
  margin: 0.85rem 0 0;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.panel-toast__title {
  position: relative;
  z-index: 1;
  margin: 0.35rem 0 0;
  font-size: clamp(1.55rem, 3.5vw, 1.95rem);
  font-weight: 900;
  letter-spacing: -0.02em;
  color: color-mix(in oklab, #e8fff0 var(--tn), #0f172a);
}

.panel-toast__game {
  position: relative;
  z-index: 1;
  margin: 0.55rem 0 0;
  max-width: 26rem;
  font-size: 1.05rem;
  font-weight: 750;
  line-height: 1.3;
  color: color-mix(in oklab, #9ff5c0 var(--ck), #007343);
}

.panel-toast__msg {
  position: relative;
  z-index: 1;
  margin: 0.45rem 0 0;
  max-width: 26rem;
  font-size: 0.9rem;
  font-weight: 550;
  line-height: 1.45;
  color: color-mix(in oklab, rgb(226 232 240 / 0.72) var(--tn), rgb(11 18 32 / 0.92));
}

.panel-toast__actions {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  margin-top: 1.25rem;
  width: 100%;
}

</style>
