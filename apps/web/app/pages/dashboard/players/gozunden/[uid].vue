<script setup lang="ts">
/**
 * Yönetim: paneli bir oyuncunun gözünden gösterir. Kullanıcının gördüğü bileşenler onun verisiyle
 * çizilir; içerik `inert` olduğu için hiçbir şeye tıklanamaz, oyuncu adına bir şey yazılmaz.
 */
import { doc, getDoc } from "firebase/firestore";
import BadgeCard from "~/components/badges/BadgeCard.vue";
import Game_Card from "~/components/common/Game_Card.vue";
import Playing_Wide_Card from "~/components/common/Playing_Wide_Card.vue";
import PanelEmptyState from "~/components/panel/PanelEmptyState.vue";
import PanelListPagination from "~/components/panel/PanelListPagination.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelRadarList from "~/components/panel/PanelRadarList.vue";
import {
  fetchPlayerLists,
  fetchPlayerProfile,
  type PlayerDetailLists,
  type PlayerDetailProfile,
} from "~/composables/admin/fetchPlayerDetail";
import { progressKey, useGameProgress } from "~/composables/games/useGameProgress";
import store from "~/store/store";
import { badgesFor, parseBadgeMap, type BadgeMap } from "~/utils/badges/badges";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { listHasGame } from "~/utils/games/listDupes";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });
useSeoMeta({ title: "Kullanıcı gözünden | npmrungame", robots: "noindex, nofollow" });

const PAGES = [
  { key: "current_games", title: "Şu an oynadıklarım", icon: "mdi-play-circle-outline", empty: "Şu an oynadığı oyun yok" },
  { key: "completed_games", title: "Bitirdiğim oyunlar", icon: "mdi-trophy-outline", empty: "Bitirdiği oyun yok" },
  { key: "upcoming_games", title: "Radarımdaki oyunlar", icon: "mdi-radar", empty: "Radarında oyun yok" },
  { key: "target_2026_games", title: "Bu yıl bitirdiklerim", icon: "mdi-calendar-check", empty: "Bu yıl bitirdiği oyun yok" },
  { key: "badges", title: "Rozetler", icon: "mdi-medal-outline", empty: "" },
] as const;
type PageKey = (typeof PAGES)[number]["key"];

const route = useRoute();
const router = useRouter();
const { $firestore } = useNuxtApp() as any;
const _store = store();
const progress = useGameProgress();

const uid = computed(() => String(route.params.uid || "").trim());
const current = computed(() => PAGES.find((p) => p.key === route.query.sayfa) ?? PAGES[0]);
const go = (key: PageKey) => router.replace({ query: { sayfa: key } });

const loading = ref(true);
const errorMsg = ref("");
const profile = ref<PlayerDetailProfile | null>(null);
const lists = ref<PlayerDetailLists | null>(null);
const badges = ref<BadgeMap>({});

const items = computed<any[]>(() => (current.value.key === "badges" ? [] : (lists.value?.[current.value.key] ?? [])));
const page = ref(1);
const pageSize = ref(24);
const pageCount = computed(() => Math.max(1, Math.ceil(items.value.length / pageSize.value)));
const shown = computed(() => items.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value));
watch([() => current.value.key, pageSize], () => (page.value = 1));

async function load() {
  if (!isChannelOwner(_store.user?.uid)) {
    await router.replace("/dashboard");
    return;
  }
  loading.value = true;
  errorMsg.value = "";
  try {
    const p = await fetchPlayerProfile($firestore, uid.value);
    if (!p) {
      errorMsg.value = "Oyuncu bulunamadı.";
      return;
    }
    const [l, snap] = await Promise.all([
      fetchPlayerLists($firestore, uid.value),
      getDoc(doc($firestore, "registered_users", p.firestoreId)),
    ]);
    profile.value = p;
    lists.value = l.lists;
    badges.value = parseBadgeMap(snap.data()?.badges);
    void progress.load(l.lists.current_games, { player: { uid: p.uid, steamId: p.steamId } });
  } catch {
    errorMsg.value = "Oyuncunun verisi alınamadı.";
  } finally {
    loading.value = false;
  }
}
watch([uid, () => _store.user?.uid], () => _store.user?.uid && load(), { immediate: true });
const name = computed(() => profile.value?.displayName || profile.value?.username || "Oyuncu");
</script>

<template>
  <div class="gz">
    <div class="gz__bar">
      <v-icon icon="mdi-eye-outline" size="22" />
      <p><strong>{{ name }}</strong> paneli böyle görüyor. Sadece görüntülüyorsun, hiçbir şey değişmez.</p>
      <NuxtLink :to="`/oyuncu/${uid}`" class="gz__link">Herkese açık profili</NuxtLink>
      <NuxtLink :to="`/dashboard/players/${uid}`" class="gz__link gz__link--main">Oyuncu detayına dön</NuxtLink>
    </div>

    <nav class="gz__nav" aria-label="Kullanıcının sayfaları">
      <button v-for="p in PAGES" :key="p.key" type="button" :aria-current="current.key === p.key ? 'page' : undefined" @click="go(p.key)">
        <v-icon :icon="p.icon" size="17" /> {{ p.title }}
      </button>
    </nav>

    <div v-if="loading" class="gz__state"><v-progress-circular indeterminate size="30" width="3" /></div>
    <div v-else-if="errorMsg" class="gz__state">
      <p>{{ errorMsg }}</p>
      <v-btn variant="tonal" text="Tekrar dene" @click="load" />
    </div>
    <template v-else>
      <div class="gz__view" inert>
        <PanelPageTitle :text="current.title" />
        <div v-if="current.key === 'badges'" class="gz__badges">
          <BadgeCard v-for="d in badgesFor(uid)" :key="d.id" :def="d" :entry="badges[d.id]" />
        </div>
        <PanelEmptyState v-else-if="!items.length" :icon="current.icon" :title="current.empty" description="Kullanıcı burada boş liste ekranını görüyor." />
        <div v-else-if="current.key === 'current_games'" class="gz__playing">
          <Playing_Wide_Card
            v-for="(g, i) in items"
            :key="g.firestoreId"
            :item="g"
            :index="i"
            :progress="progress.byId.value[progressKey(g)]"
            :loading="progress.loading.value"
            :completed="listHasGame(lists?.completed_games ?? [], g)"
          />
        </div>
        <PanelRadarList v-else-if="current.key === 'upcoming_games'" :arr="shown" />
        <Game_Card v-else :arr="shown" :loading="false" :on-row-click="() => {}" />
      </div>
      <PanelListPagination
        v-if="current.key !== 'badges' && current.key !== 'current_games' && items.length > 12"
        v-model="page"
        v-model:page-size="pageSize"
        :page-count="pageCount"
        :total-count="items.length"
      />
    </template>
  </div>
</template>

<style scoped>
.gz { display: grid; gap: 1.1rem; max-width: max(78rem * var(--wide-k, 1), var(--wide-min, 0px)); margin: 0 auto; padding: 0.35rem 0.25rem 2rem; }
.gz__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 0.9rem; padding: 0.75rem 1rem; border-radius: 1rem; background: #f59e0b; color: #1c1300; }
.gz__bar p { flex: 1 1 16rem; margin: 0; line-height: 1.4; }
.gz__link { display: inline-flex; align-items: center; min-height: 2.5rem; padding: 0 1rem; border-radius: 99px; color: #1c1300; font-size: 0.88rem; font-weight: 700; text-decoration: none; }
.gz__link:hover { background: color-mix(in srgb, rgb(28 19 0 / 0.12) var(--dk), rgb(255 255 255 / 0.12)); }
.gz__link--main, .gz__link--main:hover { background: color-mix(in srgb, #1c1300 var(--dk), #fff); color: color-mix(in oklab, #fde68a var(--ck), #715f09); }
.gz__nav { display: flex; flex-wrap: wrap; gap: 0.45rem; }
.gz__nav button { display: inline-flex; align-items: center; gap: 0.45rem; min-height: 2.6rem; padding: 0 1rem; border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.25)); border-radius: 99px; color: var(--panel-muted, #94a3b8); font-size: 0.88rem; font-weight: 700; }
.gz__nav button[aria-current] { border-color: #f59e0b; color: var(--panel-text, #e8eef7); background: rgb(245 158 11 / 0.14); }
.gz__state { display: grid; justify-items: center; gap: 0.8rem; padding: 4rem 1rem; }
.gz__view { display: grid; gap: 1.1rem; }
.gz__playing { display: grid; gap: 1rem; }
.gz__badges { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); gap: 0.9rem; }
</style>
