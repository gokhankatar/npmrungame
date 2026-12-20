import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  type Firestore,
} from "firebase/firestore";
import store from "~/store/store";
import { useAuthReady } from "~/composables/auth/useAuthReady";
import { gamesCollection, type UserGameListKey } from "~/utils/games/channelOwnerGames";
import { resolveDiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import {
  friendProfileLabel,
  friendProfilePhoto,
  writeFriendRequest,
} from "~/utils/social/friendSocial";
import {
  resolveGameCardImage,
  resolveGameCardImageCandidates,
} from "~/composables/data/handleData";
import { fetchDiscoverModSettings } from "~/composables/social/useDiscoverModeration";
import {
  LFG_GAME_MAX,
  LFG_NOTE_MAX,
  LFG_PLATFORMS,
  LFG_TTL_MS,
  gameKey,
  isLfgActive,
  recommendGames,
  sanitizeLfgPost,
  scoreLfgPost,
  type LfgPlatform,
  type LfgPost,
  type LibraryGame,
  type LibraryKind,
  type MatchResult,
  type PlayerLibrary,
  type Recommendation,
} from "~/utils/social/gameBuddy";

const POOL_CACHE_KEY = "npmrungame.buddyPool.v1";
const POOL_CACHE_MS = 10 * 60 * 1000;
const POOL_PLAYERS = 24;

type FriendState = "none" | "pending" | "friends";

const LISTS: Array<{ key: UserGameListKey; kind: LibraryKind; max: number }> = [
  { key: "completed_games", kind: "completed", max: 80 },
  { key: "current_games", kind: "current", max: 40 },
  { key: "to_play_games", kind: "toPlay", max: 60 },
];

function toLibraryGame(
  id: string,
  data: Record<string, any>,
  kind: LibraryKind
): LibraryGame | null {
  const name = String(data.name || "").trim();
  const key = gameKey(name);
  if (!name || !key) return null;
  const row = { id, ...data };
  const cover =
    resolveGameCardImageCandidates(row)[0] || resolveGameCardImage(row) || null;
  return { name, key, cover, kind };
}

/**
 * Oyun arkadaşı bul + "Ne oynasam?" — veri katmanı.
 * Firestore: `lfg_posts/{uid}` (kişi başı tek aktif ilan, 48 saat).
 */
export function useGameBuddy() {
  const { $firestore } = useNuxtApp();
  const { waitForAuth } = useAuthReady();
  const _store = store();

  const posts = ref<LfgPost[]>([]);
  const postsLoading = ref(true);
  const postsError = ref("");
  const saving = ref(false);
  const formError = ref("");

  const myGames = ref<LibraryGame[]>([]);
  const pool = ref<PlayerLibrary[]>([]);
  const libraryLoading = ref(false);
  const libraryLoaded = ref(false);

  const friendMap = ref<Record<string, FriendState>>({});
  const sentTo = ref<Record<string, boolean>>({});
  const busyFriend = ref<string | null>(null);

  const meUid = computed(() => String(_store.user?.uid || ""));

  const myPlatforms = computed(() => {
    const u = (_store.user || {}) as Record<string, any>;
    const set = new Set<LfgPlatform>();
    if (/^\d{17}$/.test(String(u.steamId || "").trim())) set.add("pc");
    if (String(u.psnOnlineId || "").trim()) set.add("psn");
    if (String(u.xboxXuid || "").trim()) set.add("xbox");
    return set;
  });

  const activePosts = computed(() =>
    posts.value.filter((p) => isLfgActive(p))
  );
  const activeCount = computed(() => activePosts.value.length);
  const myPost = computed(
    () => activePosts.value.find((p) => p.uid === meUid.value) || null
  );

  /** Benim dışımdaki ilanlar, uyum puanına göre sıralı */
  const ranked = computed<Array<LfgPost & { match: MatchResult }>>(() => {
    const byUid = new Map(pool.value.map((p) => [p.uid, p]));
    return activePosts.value
      .filter((p) => p.uid !== meUid.value)
      .map((p) => ({
        ...p,
        match: scoreLfgPost(p, {
          myGames: myGames.value,
          myPlatforms: myPlatforms.value,
          authorLibrary: byUid.get(p.uid) || null,
        }),
      }))
      .sort(
        (a, b) => b.match.score - a.match.score || b.createdAtMs - a.createdAtMs
      );
  });

  const recommendations = computed<Recommendation[]>(() =>
    libraryLoaded.value ? recommendGames(myGames.value, pool.value, 6) : []
  );

  async function loadPosts() {
    const firestore = $firestore as Firestore | undefined;
    if (!firestore) {
      postsLoading.value = false;
      postsError.value = "unavailable";
      return;
    }
    postsLoading.value = true;
    postsError.value = "";
    try {
      const snap = await getDocs(query(collection(firestore, "lfg_posts"), limit(80)));
      const out: LfgPost[] = [];
      for (const d of snap.docs) {
        const post = sanitizeLfgPost(d.data() as Record<string, any>, d.id);
        if (post && isLfgActive(post)) out.push(post);
      }
      posts.value = out.sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (e: any) {
      posts.value = [];
      postsError.value = e?.code || e?.message || "error";
    } finally {
      postsLoading.value = false;
    }
  }

  async function loadMyLibrary(firestore: Firestore, uid: string) {
    const out: LibraryGame[] = [];
    await Promise.all(
      LISTS.map(async (l) => {
        try {
          const snap = await getDocs(
            query(gamesCollection(firestore, uid, l.key), limit(l.max))
          );
          for (const d of snap.docs) {
            const g = toLibraryGame(d.id, d.data() as Record<string, any>, l.kind);
            if (g) out.push(g);
          }
        } catch {
          /* liste yoksa / izin yoksa atla */
        }
      })
    );
    myGames.value = out;
  }

  async function loadPlayerPool(firestore: Firestore, uid: string) {
    if (import.meta.client) {
      try {
        const raw = JSON.parse(sessionStorage.getItem(POOL_CACHE_KEY) || "null");
        if (
          raw &&
          raw.uid === uid &&
          Date.now() - Number(raw.at) < POOL_CACHE_MS &&
          Array.isArray(raw.pool)
        ) {
          pool.value = raw.pool as PlayerLibrary[];
          return;
        }
      } catch {
        /* cache bozuksa yeniden oku */
      }
    }

    const [usersSnap, mod] = await Promise.all([
      getDocs(collection(firestore, "registered_users")),
      fetchDiscoverModSettings(firestore).catch(() => null),
    ]);
    const hidden = new Set(mod?.hiddenUids || []);

    type Cand = {
      uid: string;
      displayName: string;
      photoURL: string | null;
      score: number;
    };
    const cands: Cand[] = [];
    for (const d of usersSnap.docs) {
      const data = d.data() as Record<string, any>;
      const id = String(data.uid || d.id).trim();
      if (!id || id === uid || hidden.has(id)) continue;
      const privacy = resolveDiscoverPrivacy(data);
      if (!privacy.visible || !privacy.showLists) continue;
      cands.push({
        uid: id,
        displayName: friendProfileLabel(data, "Oyuncu"),
        photoURL: friendProfilePhoto(data),
        score: Number(data.playerCardScore) || 0,
      });
    }
    // İlan sahipleri önce, sonra kart puanı yüksekler
    const withPost = new Set(posts.value.map((p) => p.uid));
    cands.sort(
      (a, b) =>
        Number(withPost.has(b.uid)) - Number(withPost.has(a.uid)) ||
        b.score - a.score
    );
    const picked = cands.slice(0, POOL_PLAYERS);

    const built: PlayerLibrary[] = [];
    for (let i = 0; i < picked.length; i += 6) {
      const slice = picked.slice(i, i + 6);
      const rows = await Promise.all(
        slice.map(async (c) => {
          const games: LibraryGame[] = [];
          for (const l of LISTS.filter((x) => x.kind !== "toPlay")) {
            try {
              const snap = await getDocs(
                query(
                  gamesCollection(firestore, c.uid, l.key),
                  limit(l.kind === "completed" ? 14 : 8)
                )
              );
              for (const gd of snap.docs) {
                const g = toLibraryGame(
                  gd.id,
                  gd.data() as Record<string, any>,
                  l.kind
                );
                if (g) games.push(g);
              }
            } catch {
              /* özel / izin yok */
            }
          }
          return {
            uid: c.uid,
            displayName: c.displayName,
            photoURL: c.photoURL,
            games,
          } satisfies PlayerLibrary;
        })
      );
      built.push(...rows);
    }
    pool.value = built.filter((p) => p.games.length);

    if (import.meta.client) {
      try {
        sessionStorage.setItem(
          POOL_CACHE_KEY,
          JSON.stringify({ uid, at: Date.now(), pool: pool.value })
        );
      } catch {
        /* kota dolu olabilir */
      }
    }
  }

  async function loadFriendMap(firestore: Firestore, uid: string) {
    try {
      const snap = await getDocs(
        collection(firestore, "registered_users", uid, "social")
      );
      const map: Record<string, FriendState> = {};
      for (const d of snap.docs) {
        const s = String((d.data() as any)?.status || "");
        if (s === "accepted") map[d.id] = "friends";
        else if (s === "pending") map[d.id] = "pending";
      }
      friendMap.value = map;
    } catch {
      /* sessiz */
    }
  }

  /** Giriş yapmış kullanıcı için kütüphane + havuz + arkadaş durumu */
  async function loadForMember() {
    const firestore = $firestore as Firestore | undefined;
    const uid = (await waitForAuth()) || "";
    if (!firestore || !uid) return;
    libraryLoading.value = true;
    try {
      await Promise.all([
        loadMyLibrary(firestore, uid),
        loadFriendMap(firestore, uid),
      ]);
      await loadPlayerPool(firestore, uid).catch(() => {
        pool.value = [];
      });
    } finally {
      libraryLoaded.value = true;
      libraryLoading.value = false;
    }
  }

  function friendStateOf(uid: string): FriendState {
    if (sentTo.value[uid]) return "pending";
    return friendMap.value[uid] || "none";
  }

  async function addFriend(post: LfgPost) {
    const firestore = $firestore as Firestore | undefined;
    const uid = meUid.value;
    if (!firestore || !uid || post.uid === uid) return;
    busyFriend.value = post.uid;
    try {
      await writeFriendRequest(
        firestore,
        uid,
        post.uid,
        {
          name: friendProfileLabel(_store.user as any, "Oyuncu"),
          photo: friendProfilePhoto(_store.user as any),
        },
        { name: post.displayName, photo: post.photoURL }
      );
      sentTo.value = { ...sentTo.value, [post.uid]: true };
    } finally {
      busyFriend.value = null;
    }
  }

  async function publish(input: {
    game: string;
    platform: LfgPlatform;
    mic: boolean;
    note: string;
  }): Promise<boolean> {
    formError.value = "";
    const firestore = $firestore as Firestore | undefined;
    const uid = meUid.value;
    if (!firestore || !uid) return false;

    const game = input.game.trim().slice(0, LFG_GAME_MAX);
    if (game.length < 2) {
      formError.value = tt("Oyun adını yaz.");
      return false;
    }
    const platform = LFG_PLATFORMS.some((p) => p.id === input.platform)
      ? input.platform
      : "other";
    const now = Date.now();
    const post = {
      uid,
      displayName: friendProfileLabel(_store.user as any, "Oyuncu"),
      photoURL: friendProfilePhoto(_store.user as any) || null,
      game,
      platform,
      mic: !!input.mic,
      note: input.note.trim().slice(0, LFG_NOTE_MAX),
      createdAtMs: now,
      expiresAtMs: now + LFG_TTL_MS,
    };
    saving.value = true;
    try {
      await setDoc(doc(firestore, "lfg_posts", uid), post);
      await loadPosts();
      return true;
    } catch (e: any) {
      formError.value =
        e?.code === "permission-denied"
          ? tt("İlan kaydedilemedi: Firestore kurallarında lfg_posts izni yok.")
          : e?.message || tt("İlan kaydedilemedi.");
      return false;
    } finally {
      saving.value = false;
    }
  }

  async function removeMine() {
    const firestore = $firestore as Firestore | undefined;
    const uid = meUid.value;
    if (!firestore || !uid) return;
    saving.value = true;
    try {
      await deleteDoc(doc(firestore, "lfg_posts", uid));
      posts.value = posts.value.filter((p) => p.uid !== uid);
    } catch {
      /* sessiz */
    } finally {
      saving.value = false;
    }
  }

  return {
    // ilanlar
    activeCount,
    ranked,
    myPost,
    postsLoading,
    postsError,
    loadPosts,
    publish,
    removeMine,
    saving,
    formError,
    // üye verisi
    loadForMember,
    libraryLoading,
    libraryLoaded,
    myGames,
    recommendations,
    // arkadaşlık
    friendStateOf,
    addFriend,
    busyFriend,
  };
}
