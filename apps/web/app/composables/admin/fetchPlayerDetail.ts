import { getListDocs } from "~/utils/games/listStore";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  type Firestore,
} from "firebase/firestore";
import { CHANNEL_OWNER_UID, isChannelOwner } from "~/utils/games/channelOwnerGames";
import {
  lastActiveAtMs,
  PLAYER_LIST_LABELS,
  PLAYER_VISIBLE_LIST_KEYS,
  type PlayerListCounts,
  type PlayerVisibleListKey,
} from "~/composables/games/useOwnerPlayerStats";
import { resolveGameCardImageCandidates } from "~/composables/data/handleData";
import {
  normalizeAppRole,
  type AppUserRole,
} from "~/utils/admin/userRoles";
import { getFinishedMs, getGameTimestampMs } from "~/utils/games/gameYear";
import { resolveYearlyGameGoal } from "~/utils/games/yearlyGoal";
import { fetchUserEmails } from "~/utils/auth/privateProfile";

export type PlayerDetailProfile = {
  uid: string;
  firestoreId: string;
  email: string;
  username: string;
  displayName: string;
  photoURL: string | null;
  steamId: string | null;
  isOwner: boolean;
  role: AppUserRole;
  yearlyGameGoal: number;
  createdAtMs: number | null;
  /** Siteye en son girdiği an (lastSeenAt; yoksa son giriş) */
  lastSeenAtMs: number | null;
  psnOnlineId: string | null;
  xboxGamertag: string | null;
  youtubeChannelId: string | null;
  /** Connector (Epic / Nintendo) bağlantıları */
  companions: Partial<
    Record<"epic" | "nintendo", { count: number; lastSyncAtMs: number | null }>
  >;
  /** Keşfet sıralama puanı */
  rankPoints: number | null;
  /** Tahmini kütüphane değeri (TRY kuruş) */
  libraryValueTryCents: number | null;
  libraryValueParts: Partial<Record<"steam" | "psn" | "xbox" | "epic", number>>;
  libraryValueUpdatedAtMs: number | null;
};

async function fetchCompanions(firestore: Firestore, uid: string) {
  const out: PlayerDetailProfile["companions"] = {};
  await Promise.all(
    (["epic", "nintendo"] as const).map(async (p) => {
      try {
        const snap = await getDoc(doc(firestore, "platform_connections", `${uid}_${p}`));
        if (!snap.exists()) return;
        const c = snap.data() as Record<string, any>;
        out[p] = {
          count: Number(c.count) || 0,
          lastSyncAtMs: Number(c.lastSyncAtMs) || null,
        };
      } catch {
        /* okunamazsa gösterme */
      }
    })
  );
  return out;
}

export type PlayerListGame = {
  firestoreId: string;
  name: string;
  /** Kapak adayları; ilki 404 verirse sıradaki denenir */
  covers: string[];
  released?: string | null;
  metacritic?: number | null;
  [key: string]: unknown;
};

export type PlayerDetailLists = Record<PlayerVisibleListKey, PlayerListGame[]>;

function createdAtMs(data: Record<string, any>): number | null {
  const ts =
    data.createdAt?.toMillis?.() ??
    (data.createdAt?.seconds != null ? data.createdAt.seconds * 1000 : null) ??
    data.created_time?.toMillis?.() ??
    (typeof data.created_time === "number" ? data.created_time : null);
  return typeof ts === "number" && !Number.isNaN(ts) ? ts : null;
}

function mapGameDoc(d: { id: string; data: () => Record<string, any> }): PlayerListGame {
  const data = d.data();
  return {
    firestoreId: d.id,
    ...data,
    name: String(data.name || "İsimsiz oyun"),
    covers: resolveGameCardImageCandidates(data),
    released: data.released || data.releaseDate || null,
    metacritic: data.metacritic ?? null,
  };
}

/** registered_users içinden uid ile profil bul */
export async function fetchPlayerProfile(
  firestore: Firestore,
  uid: string
): Promise<PlayerDetailProfile | null> {
  const byId = await getDoc(doc(firestore, "registered_users", uid));
  let data: Record<string, any> | null = byId.exists() ? byId.data() : null;
  let firestoreId = byId.exists() ? byId.id : uid;

  if (!data) {
    try {
      const q = await getDocs(
        query(collection(firestore, "registered_users"), where("uid", "==", uid))
      );
      if (!q.empty) {
        data = q.docs[0]!.data();
        firestoreId = q.docs[0]!.id;
      }
    } catch {
      /* ignore */
    }
  }

  // Owner kök listeleri — doc olmayabilir
  if (!data && (uid === CHANNEL_OWNER_UID || isChannelOwner(uid))) {
    data = {
      uid,
      email: "npmrungame@gmail.com",
      username: "npmrungame",
      displayName: "npmrungame",
    };
    firestoreId = uid;
  }

  if (!data && uid !== CHANNEL_OWNER_UID) return null;

  const emails = await fetchUserEmails(useNuxtApp().$auth?.currentUser).catch(() => ({}) as Record<string, string>);
  const email = emails[firestoreId] || String(data?.email || "").trim().toLowerCase();
  const username =
    String(data?.username || data?.displayName || "").trim() ||
    email.split("@")[0] ||
    "Oyuncu";
  const rawSteam = String(data?.steamId || "").trim();
  const rawYt = String(data?.youtubeChannelId || "").trim();
  const companions = await fetchCompanions(firestore, uid);
  const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const lvParts: PlayerDetailProfile["libraryValueParts"] = {};
  for (const k of ["steam", "psn", "xbox", "epic"] as const) {
    const v = num(data?.libraryValueParts?.[k]);
    if (v) lvParts[k] = v;
  }

  return {
    uid,
    firestoreId,
    email,
    username,
    displayName: String(data?.displayName || username),
    photoURL:
      (data?.avatarUrl as string) || (data?.photoURL as string) || null,
    steamId: /^\d{17}$/.test(rawSteam) ? rawSteam : null,
    isOwner: isChannelOwner(uid) || uid === CHANNEL_OWNER_UID,
    role: normalizeAppRole(data?.role),
    yearlyGameGoal: resolveYearlyGameGoal(data?.yearlyGameGoal),
    createdAtMs: data ? createdAtMs(data) : null,
    lastSeenAtMs: data ? lastActiveAtMs(data) : null,
    psnOnlineId: String(data?.psnOnlineId || "").trim() || null,
    xboxGamertag:
      String(data?.xboxGamertag || "").trim() ||
      (String(data?.xboxXuid || "").trim() ? "Xbox" : null),
    youtubeChannelId: rawYt.startsWith("UC") ? rawYt : null,
    companions,
    rankPoints: num(data?.playerRankPoints),
    libraryValueTryCents: num(data?.libraryValueTryCents),
    libraryValueParts: lvParts,
    libraryValueUpdatedAtMs: num(data?.libraryValueUpdatedAtMs),
  };
}

export async function fetchPlayerLists(
  firestore: Firestore,
  uid: string
): Promise<{ lists: PlayerDetailLists; counts: PlayerListCounts }> {
  const lists = {} as PlayerDetailLists;
  const counts = {} as PlayerListCounts;

  await Promise.all(
    PLAYER_VISIBLE_LIST_KEYS.map(async (key) => {
      try {
        const snap = await getListDocs(firestore, uid, key);
        // Oyuncunun kendi sayfasıyla aynı sıra: bitirilenlerde son bitirdiği, diğerlerinde son eklediği başta
        const at = key === "completed_games" || key === "target_2026_games" ? getFinishedMs : (g: any) => getGameTimestampMs(g) ?? 0;
        const games = snap.docs.map((d) => mapGameDoc(d)).sort((a, b) => at(b) - at(a));
        lists[key] = games;
        counts[key] = games.length;
      } catch {
        lists[key] = [];
        counts[key] = 0;
      }
    })
  );

  return { lists, counts };
}

export const PLAYER_DETAIL_TABS: {
  key: PlayerVisibleListKey | "steam";
  label: string;
  icon: string;
}[] = [
  { key: "current_games", label: PLAYER_LIST_LABELS.current_games, icon: "mdi-play-circle-outline" },
  { key: "completed_games", label: PLAYER_LIST_LABELS.completed_games, icon: "mdi-trophy-outline" },
  { key: "target_2026_games", label: PLAYER_LIST_LABELS.target_2026_games, icon: "mdi-calendar-check" },
  { key: "upcoming_games", label: PLAYER_LIST_LABELS.upcoming_games, icon: "mdi-radar" },
  { key: "steam", label: "Steam", icon: "mdi-steam" },
];
