<script setup lang="ts">
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  type Firestore,
} from "firebase/firestore";
import { useAuthReady } from "~/composables/useAuthReady";
import { useFriendInbox } from "~/composables/useFriendInbox";
import store from "~/store/store";
import {
  resolveGameCardImage,
  resolveGameCardImageCandidates,
} from "~/composables/data/handleData";
import { gamesCollection } from "~/utils/channelOwnerGames";
import {
  friendProfileLabel,
  friendProfilePhoto,
  writeFriendAccept,
  writeFriendRemove,
  writeFriendRequest,
} from "~/utils/friendSocial";

definePageMeta({
  layout: false,
  ssr: false,
});

const route = useRoute();
const { $firestore } = useNuxtApp();
const { waitForAuth } = useAuthReady();
const _store = store();
const { refresh: refreshInbox } = useFriendInbox();

const targetUid = computed(() => String(route.params.uid || "").trim());

type FriendStatus = "none" | "pending_out" | "pending_in" | "friends";

type ProfileGame = {
  id: string;
  name: string;
  cover: string;
  coverCandidates: string[];
};

type ProfileAchievement = {
  id: string;
  kind: "psn" | "completed";
  title: string;
  subtitle: string;
  cover: string | null;
};

const loading = ref(true);
const errorMsg = ref("");
const busy = ref(false);
const toast = ref("");
const meUid = ref<string | null>(null);
const friendStatus = ref<FriendStatus>("none");
const coverFailIndex = ref<Record<string, number>>({});

const profile = ref<{
  uid: string;
  displayName: string;
  username: string;
  photoURL: string | null;
  steamId: string | null;
  psnOnlineId: string | null;
  youtubeChannelId: string | null;
  playerCardScore: number | null;
  playerCardGrade: string | null;
  psnTrophyLevel: number | null;
  psnTrophyTotal: number | null;
  currentGames: ProfileGame[];
  completedGames: ProfileGame[];
  achievements: ProfileAchievement[];
} | null>(null);

const isSelf = computed(
  () => !!meUid.value && meUid.value === targetUid.value
);

useSeoMeta({
  title: () =>
    profile.value
      ? `${profile.value.displayName} · npmrungame`
      : "Oyuncu · npmrungame",
  robots: "noindex, nofollow",
});

function showToast(msg: string) {
  toast.value = msg;
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = "";
  }, 2400);
}

function psnTrophyTotalFrom(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const sum =
    Number(t.bronze || 0) +
    Number(t.silver || 0) +
    Number(t.gold || 0) +
    Number(t.platinum || 0);
  return Number.isFinite(sum) && sum > 0 ? sum : null;
}

function mapGame(d: { id: string; data: () => Record<string, any> }): ProfileGame {
  const data = { id: d.id, ...d.data() };
  const candidates = resolveGameCardImageCandidates(data);
  return {
    id: d.id,
    name: String(data.name || "İsimsiz oyun"),
    cover: resolveGameCardImage(data),
    coverCandidates: candidates,
  };
}

function coverSrc(g: ProfileGame) {
  const idx = coverFailIndex.value[g.id] || 0;
  const list = g.coverCandidates.length
    ? g.coverCandidates
    : [g.cover].filter(Boolean);
  return list[Math.min(idx, list.length - 1)] || g.cover;
}

function onCoverError(g: ProfileGame) {
  const list = g.coverCandidates.length
    ? g.coverCandidates
    : [g.cover].filter(Boolean);
  const cur = coverFailIndex.value[g.id] || 0;
  if (cur < list.length - 1) {
    coverFailIndex.value = { ...coverFailIndex.value, [g.id]: cur + 1 };
  }
}

async function loadGames(
  firestore: Firestore,
  uid: string,
  listKey: "current_games" | "completed_games",
  max = 6
) {
  try {
    const snap = await getDocs(
      query(gamesCollection(firestore, uid, listKey), limit(max))
    );
    return snap.docs.map((d) => mapGame(d));
  } catch {
    return [];
  }
}

async function resolveFriendStatus(
  firestore: Firestore,
  me: string,
  other: string
): Promise<FriendStatus> {
  try {
    const snap = await getDoc(
      doc(firestore, "registered_users", me, "social", other)
    );
    if (!snap.exists()) return "none";
    const data = snap.data() as { status?: string; initiatedBy?: string };
    if (data.status === "accepted") return "friends";
    if (data.status === "pending") {
      return data.initiatedBy === me ? "pending_out" : "pending_in";
    }
  } catch {
    /* ignore */
  }
  return "none";
}

async function loadProfile() {
  const firestore = $firestore as Firestore | undefined;
  const uid = targetUid.value;
  if (!firestore || !uid) {
    errorMsg.value = "Oyuncu bulunamadı.";
    loading.value = false;
    return;
  }

  loading.value = true;
  errorMsg.value = "";
  try {
    meUid.value = await waitForAuth();

    let data: Record<string, any> | null = null;
    const byId = await getDoc(doc(firestore, "registered_users", uid));
    if (byId.exists()) {
      data = byId.data() as Record<string, any>;
    } else {
      const all = await getDocs(collection(firestore, "registered_users"));
      for (const d of all.docs) {
        const row = d.data() as Record<string, any>;
        if (String(row.uid || d.id).trim() === uid) {
          data = row;
          break;
        }
      }
    }

    if (!data) {
      profile.value = null;
      errorMsg.value = "Bu oyuncu bulunamadı veya profil gizli.";
      return;
    }

    const username =
      String(data.username || "").trim() ||
      String(data.email || "")
        .split("@")[0] ||
      "oyuncu";
    const displayName = friendProfileLabel(data, username);
    const scoreRaw = Number(data.playerCardScore);
    const playerCardScore =
      Number.isFinite(scoreRaw) && scoreRaw > 0
        ? Math.min(100, Math.round(scoreRaw))
        : null;
    const gradeRaw = String(data.playerCardGrade || "").trim();

    const [currentGames, completedGames] = await Promise.all([
      loadGames(firestore, uid, "current_games", 6),
      loadGames(firestore, uid, "completed_games", 8),
    ]);

    const levelRaw = Number(data.psnTrophyLevel || 0);
    const psnTrophyLevel =
      Number.isFinite(levelRaw) && levelRaw > 0 ? levelRaw : null;
    const psnTrophyTotal = psnTrophyTotalFrom(data.psnEarnedTrophies);

    const achievements: ProfileAchievement[] = [];
    if (psnTrophyLevel || psnTrophyTotal) {
      achievements.push({
        id: `psn-${uid}`,
        kind: "psn",
        title: psnTrophyTotal
          ? `${psnTrophyTotal} kez başarım aldı`
          : `PSN seviye ${psnTrophyLevel}`,
        subtitle: psnTrophyLevel
          ? `PlayStation · seviye ${psnTrophyLevel}`
          : String(data.psnOnlineId || "PlayStation kupaları"),
        cover: completedGames[0]?.cover || null,
      });
    }
    for (const g of completedGames.slice(0, 6)) {
      achievements.push({
        id: `done-${g.id}`,
        kind: "completed",
        title: g.name,
        subtitle: "Bu oyunu bitirdi",
        cover: g.cover,
      });
    }

    coverFailIndex.value = {};
    profile.value = {
      uid,
      displayName,
      username,
      photoURL: friendProfilePhoto(data),
      steamId: /^\d{17}$/.test(String(data.steamId || "").trim())
        ? String(data.steamId).trim()
        : null,
      psnOnlineId: String(data.psnOnlineId || "").trim() || null,
      youtubeChannelId: String(data.youtubeChannelId || "").trim().startsWith("UC")
        ? String(data.youtubeChannelId).trim()
        : null,
      playerCardScore,
      playerCardGrade: gradeRaw || null,
      psnTrophyLevel,
      psnTrophyTotal,
      currentGames,
      completedGames,
      achievements,
    };

    if (meUid.value && meUid.value !== uid) {
      friendStatus.value = await resolveFriendStatus(
        firestore,
        meUid.value,
        uid
      );
    } else {
      friendStatus.value = "none";
    }
  } catch (e: any) {
    errorMsg.value = e?.message || "Profil yüklenemedi.";
    profile.value = null;
  } finally {
    loading.value = false;
  }
}

async function onFriendAction(action: "add" | "accept" | "remove") {
  const firestore = $firestore as Firestore | undefined;
  const other = targetUid.value;
  let uid = meUid.value;
  if (!uid) {
    await navigateTo("/basla");
    return;
  }
  if (!firestore || !other || uid === other || busy.value) return;

  busy.value = true;
  try {
    const me = _store.user as Record<string, any> | null;
    const meProfile = {
      name: friendProfileLabel(me, "Oyuncu"),
      photo: friendProfilePhoto(me),
    };
    if (action === "add") {
      await writeFriendRequest(firestore, uid, other, meProfile, {
        name: profile.value?.displayName || "Oyuncu",
        photo: profile.value?.photoURL || null,
      });
      friendStatus.value = "pending_out";
      await refreshInbox();
      showToast("Arkadaşlık isteği gönderildi");
    } else if (action === "accept") {
      await writeFriendAccept(firestore, uid, other, meProfile);
      friendStatus.value = "friends";
      await refreshInbox();
      showToast("Artık arkadaşsınız");
    } else {
      if (!window.confirm("Bu kişiyi arkadaşlıktan çıkarmak istiyor musun?")) {
        return;
      }
      await writeFriendRemove(firestore, uid, other);
      friendStatus.value = "none";
      await refreshInbox();
      showToast("Arkadaşlıktan çıkarıldı");
    }
  } catch {
    showToast("İşlem başarısız");
  } finally {
    busy.value = false;
  }
}

watch(
  targetUid,
  () => {
    void loadProfile();
  },
  { immediate: true }
);
</script>

<template>
  <div class="oprof">
    <div class="oprof__bg" aria-hidden="true">
      <img
        src="/media/misc/auth-bg.jpg"
        alt=""
        class="oprof__bg-img"
        width="1920"
        height="1080"
      />
      <div class="oprof__veil" />
    </div>

    <header class="oprof__nav">
      <NuxtLink to="/kesfet" class="oprof__back">
        <v-icon icon="mdi-arrow-left" size="18" />
        Keşfet
      </NuxtLink>
      <NuxtLink to="/dashboard" class="oprof__panel">Panele dön</NuxtLink>
    </header>

    <main class="oprof__main">
      <div v-if="loading" class="oprof__state">
        <v-progress-circular
          indeterminate
          color="success"
          size="36"
          width="3"
        />
        <span>Profil yükleniyor…</span>
      </div>

      <div v-else-if="errorMsg || !profile" class="oprof__state">
        <v-icon icon="mdi-account-off-outline" size="40" />
        <strong>{{ errorMsg || "Oyuncu bulunamadı" }}</strong>
        <NuxtLink to="/kesfet" class="oprof__btn">Keşfet’e dön</NuxtLink>
      </div>

      <template v-else>
        <section class="oprof__card">
          <div
            v-if="profile.currentGames[0]?.cover || profile.completedGames[0]?.cover"
            class="oprof__banner"
            :style="{
              backgroundImage: `url(${
                profile.currentGames[0]?.cover ||
                profile.completedGames[0]?.cover
              })`,
            }"
          />
          <div class="oprof__head">
            <img
              v-if="profile.photoURL"
              :src="profile.photoURL"
              alt=""
              class="oprof__av"
            />
            <span v-else class="oprof__av oprof__av--fb">{{
              profile.displayName.slice(0, 1)
            }}</span>
            <div class="oprof__who">
              <h1>{{ profile.displayName }}</h1>
              <p>@{{ profile.username }}</p>
              <div
                v-if="
                  profile.steamId ||
                  profile.psnOnlineId ||
                  profile.youtubeChannelId
                "
                class="oprof__plats"
              >
                <v-icon v-if="profile.steamId" icon="mdi-steam" size="16" />
                <v-icon
                  v-if="profile.psnOnlineId"
                  icon="mdi-sony-playstation"
                  size="16"
                />
                <v-icon
                  v-if="profile.youtubeChannelId"
                  icon="mdi-youtube"
                  size="16"
                />
              </div>
            </div>
            <div
              v-if="profile.playerCardScore != null"
              class="oprof__score"
            >
              <strong>{{ profile.playerCardScore }}</strong>
              <span v-if="profile.playerCardGrade">{{
                profile.playerCardGrade
              }}</span>
            </div>
          </div>

          <div v-if="!isSelf" class="oprof__actions">
            <button
              v-if="friendStatus === 'none'"
              type="button"
              class="oprof__btn oprof__btn--ok"
              :disabled="busy"
              @click="onFriendAction('add')"
            >
              <v-icon icon="mdi-account-plus-outline" size="16" />
              Arkadaş ekle
            </button>
            <button
              v-else-if="friendStatus === 'pending_out'"
              type="button"
              class="oprof__btn"
              disabled
            >
              İstek gönderildi
            </button>
            <button
              v-else-if="friendStatus === 'pending_in'"
              type="button"
              class="oprof__btn oprof__btn--ok"
              :disabled="busy"
              @click="onFriendAction('accept')"
            >
              <v-icon icon="mdi-check" size="16" />
              İsteği kabul et
            </button>
            <template v-else>
              <span class="oprof__friends-pill">
                <v-icon icon="mdi-account-check" size="16" />
                Arkadaşlar
              </span>
              <button
                type="button"
                class="oprof__btn oprof__btn--danger"
                :disabled="busy"
                @click="onFriendAction('remove')"
              >
                <v-icon icon="mdi-account-remove-outline" size="16" />
                Arkadaşlıktan çıkar
              </button>
            </template>
          </div>
          <p v-else class="oprof__self">Bu senin profilin</p>
        </section>

        <section
          v-if="profile.achievements.length"
          class="oprof__section"
        >
          <h2>Başarımlar</h2>
          <div class="oprof__achs">
            <article
              v-for="a in profile.achievements"
              :key="a.id"
              class="oprof__ach"
              :data-kind="a.kind"
            >
              <img
                v-if="a.cover"
                :src="a.cover"
                alt=""
                class="oprof__ach-cover"
                loading="lazy"
              />
              <div class="oprof__ach-body">
                <span class="oprof__ach-tag">{{
                  a.kind === "psn" ? "PSN" : "Bitirme"
                }}</span>
                <strong>{{ a.title }}</strong>
                <p>{{ a.subtitle }}</p>
              </div>
            </article>
          </div>
        </section>

        <section
          v-if="profile.currentGames.length"
          class="oprof__section"
        >
          <h2>Şu an oynuyor</h2>
          <div class="oprof__games">
            <article
              v-for="g in profile.currentGames"
              :key="`c-${g.id}`"
              class="oprof__game"
            >
              <img
                :src="coverSrc(g)"
                :alt="g.name"
                loading="lazy"
                @error="onCoverError(g)"
              />
              <span>{{ g.name }}</span>
            </article>
          </div>
        </section>

        <section
          v-if="profile.completedGames.length"
          class="oprof__section"
        >
          <h2>Bitirdiği oyunlar</h2>
          <div class="oprof__games">
            <article
              v-for="g in profile.completedGames"
              :key="`d-${g.id}`"
              class="oprof__game"
            >
              <img
                :src="coverSrc(g)"
                :alt="g.name"
                loading="lazy"
                @error="onCoverError(g)"
              />
              <span>{{ g.name }}</span>
            </article>
          </div>
        </section>
      </template>
    </main>

    <p v-if="toast" class="oprof__toast" role="status">{{ toast }}</p>
  </div>
</template>

<style scoped>
.oprof {
  --ink: #e8eef7;
  --muted: #8b97a8;
  --line: rgba(148, 163, 184, 0.16);
  --accent: #34d399;
  position: relative;
  min-height: 100vh;
  color: var(--ink);
  background: #04070d;
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
}

.oprof__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}

.oprof__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.28;
  filter: saturate(0.85);
}

.oprof__veil {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(60% 50% at 20% 0%, rgba(52, 211, 153, 0.12), transparent 60%),
    linear-gradient(180deg, rgba(4, 7, 13, 0.55), #04070d 70%);
}

.oprof__nav,
.oprof__main {
  position: relative;
  z-index: 1;
}

.oprof__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: 52rem;
  margin: 0 auto;
  padding: 1rem 1.1rem 0.5rem;
}

.oprof__back,
.oprof__panel {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--muted);
  text-decoration: none;
  font-size: 0.86rem;
  font-weight: 750;
}

.oprof__back:hover,
.oprof__panel:hover {
  color: var(--accent);
}

.oprof__main {
  max-width: 52rem;
  margin: 0 auto;
  padding: 1rem 1.1rem 3rem;
}

.oprof__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  min-height: 50vh;
  text-align: center;
  color: var(--muted);
}

.oprof__card {
  position: relative;
  overflow: hidden;
  padding: 1.15rem;
  border-radius: 1.2rem;
  border: 1px solid var(--line);
  background: rgba(8, 12, 20, 0.82);
  backdrop-filter: blur(10px);
}

.oprof__banner {
  position: absolute;
  inset: 0 0 auto 0;
  height: 5.5rem;
  background-size: cover;
  background-position: center;
  opacity: 0.35;
  mask-image: linear-gradient(180deg, #000 20%, transparent);
  pointer-events: none;
}

.oprof__head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.oprof__av {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.16);
  flex-shrink: 0;
}

.oprof__av--fb {
  display: grid;
  place-items: center;
  background: rgba(52, 211, 153, 0.12);
  color: var(--accent);
  font-size: 1.35rem;
  font-weight: 850;
}

.oprof__who {
  flex: 1;
  min-width: 0;
}

.oprof__who h1 {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 900;
}

.oprof__who p {
  margin: 0.2rem 0 0;
  color: var(--muted);
  font-size: 0.85rem;
}

.oprof__plats {
  display: inline-flex;
  gap: 0.35rem;
  margin-top: 0.4rem;
  color: var(--muted);
}

.oprof__score {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3rem;
  padding: 0.35rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(105, 240, 174, 0.35);
  background: rgba(4, 7, 13, 0.65);
}

.oprof__score strong {
  color: #69f0ae;
  font-size: 1.05rem;
  font-weight: 900;
}

.oprof__score span {
  color: #a7f3d0;
  font-size: 0.75rem;
  font-weight: 800;
}

.oprof__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--line);
}

.oprof__self {
  margin: 1rem 0 0;
  padding-top: 1rem;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 0.86rem;
  font-weight: 650;
}

.oprof__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid var(--line);
  background: rgba(8, 12, 20, 0.75);
  color: var(--ink);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 750;
  text-decoration: none;
  cursor: pointer;
}

.oprof__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.oprof__btn--ok {
  border-color: rgba(52, 211, 153, 0.4);
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
}

.oprof__btn--danger {
  border-color: rgba(252, 165, 165, 0.4);
  background: rgba(252, 165, 165, 0.08);
  color: #fca5a5;
}

.oprof__friends-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
  color: #93c5fd;
  font-size: 0.84rem;
  font-weight: 750;
}

.oprof__section {
  margin-top: 1.25rem;
}

.oprof__section h2 {
  margin: 0 0 0.65rem;
  font-size: 0.95rem;
  font-weight: 850;
}

.oprof__achs {
  display: grid;
  gap: 0.65rem;
}

@media (min-width: 720px) {
  .oprof__achs {
    grid-template-columns: 1fr 1fr;
  }
}

.oprof__ach {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  min-width: 0;
  padding: 0.75rem;
  border-radius: 0.95rem;
  border: 1px solid var(--line);
  background: rgba(8, 12, 20, 0.72);
}

.oprof__ach[data-kind="psn"] {
  border-color: rgba(96, 165, 250, 0.35);
  background:
    radial-gradient(120% 80% at 0% 0%, rgba(96, 165, 250, 0.12), transparent 55%),
    rgba(8, 12, 20, 0.72);
}

.oprof__ach-cover {
  width: 3.5rem;
  height: 3.5rem;
  object-fit: cover;
  border-radius: 0.55rem;
  border: 1px solid rgba(255, 255, 255, 0.1);
  flex-shrink: 0;
}

.oprof__ach-body {
  min-width: 0;
}

.oprof__ach-tag {
  display: inline-flex;
  margin-bottom: 0.2rem;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  font-size: 0.62rem;
  font-weight: 850;
  letter-spacing: 0.03em;
  color: #a7f3d0;
  border: 1px solid rgba(52, 211, 153, 0.3);
  background: rgba(52, 211, 153, 0.1);
}

.oprof__ach[data-kind="psn"] .oprof__ach-tag {
  color: #93c5fd;
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
}

.oprof__ach-body strong {
  display: block;
  font-size: 0.88rem;
  font-weight: 850;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oprof__ach-body p {
  margin: 0.15rem 0 0;
  color: var(--muted);
  font-size: 0.76rem;
  font-weight: 650;
}

.oprof__games {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
  gap: 0.65rem;
}

.oprof__game {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.oprof__game img {
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: 0.55rem;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.oprof__game span {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oprof__toast {
  position: fixed;
  left: 50%;
  bottom: 1.25rem;
  z-index: 20;
  transform: translateX(-50%);
  margin: 0;
  padding: 0.65rem 1rem;
  border-radius: 999px;
  border: 1px solid rgba(52, 211, 153, 0.35);
  background: rgba(8, 12, 20, 0.92);
  color: #a7f3d0;
  font-size: 0.84rem;
  font-weight: 750;
  white-space: nowrap;
}
</style>
