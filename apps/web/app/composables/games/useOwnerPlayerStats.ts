import {
  collection,
  getCountFromServer,
  getDocs,
  type Firestore,
} from "firebase/firestore";
import {
  CHANNEL_OWNER_UID,
  gamesCollection,
  isChannelOwner,
  type UserGameListKey,
} from "~/utils/games/channelOwnerGames";
import {
  normalizeAppRole,
  type AppUserRole,
} from "~/utils/admin/userRoles";
import { resolveYearlyGameGoal } from "~/utils/games/yearlyGoal";
import { fetchUserEmails } from "~/utils/auth/privateProfile";

/** Panelde hâlâ var olan listeler (backlog kaldırıldı) */
export type PlayerVisibleListKey = Exclude<UserGameListKey, "to_play_games">;

export type PlayerListCounts = Record<PlayerVisibleListKey, number>;

export type PlayerSteamLive = {
  personaname: string | null;
  avatar: string | null;
  gameName: string | null;
  /** public profilden okunamadı / API hatası */
  privateOrUnavailable: boolean;
};

export type PlayerOverviewRow = {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  photoURL: string | null;
  steamId: string | null;
  psnOnlineId: string | null;
  xboxGamertag: string | null;
  youtubeChannelId: string | null;
  /** Companion / import: Epic bağlı */
  epicLinked: boolean;
  /** Companion / import: Nintendo bağlı */
  nintendoLinked: boolean;
  isOwner: boolean;
  /** user | manager — owner için yok sayılır */
  role: AppUserRole;
  /** Firestore doc id (rol güncellemesi için) */
  firestoreId: string;
  createdAtMs: number | null;
  /** Panelde son aktiflik (lastSeenAt / lastLoginAt; ikisi de yoksa updatedAt) */
  lastActiveAtMs: number | null;
  /** Yıllık bitirme hedefi (registered_users.yearlyGameGoal) */
  yearlyGameGoal: number;
  counts: PlayerListCounts;
  totalGames: number;
  steamLive?: PlayerSteamLive | null;
};

/** Tüm listeler, eski backlog dahil: oyuncu silinirken hepsi temizlenir */
export const PLAYER_LIST_KEYS: UserGameListKey[] = [
  "current_games",
  "completed_games",
  "upcoming_games",
  "to_play_games",
  "target_2026_games",
];

/** Sayılan / gösterilen listeler */
export const PLAYER_VISIBLE_LIST_KEYS: PlayerVisibleListKey[] = [
  "current_games",
  "completed_games",
  "upcoming_games",
  "target_2026_games",
];

export const PLAYER_LIST_LABELS: Record<PlayerVisibleListKey, string> = {
  current_games: "Oynuyor",
  completed_games: "Bitirdi",
  upcoming_games: "Radar",
  target_2026_games: "Bu yıl",
};

function firestoreMs(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "string") {
    const n = Date.parse(value);
    return Number.isFinite(n) ? n : null;
  }
  const anyVal = value as { toMillis?: () => number; seconds?: number };
  if (typeof anyVal.toMillis === "function") {
    const n = anyVal.toMillis();
    return Number.isFinite(n) ? n : null;
  }
  if (anyVal.seconds != null) {
    const n = Number(anyVal.seconds) * 1000;
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function createdAtMs(data: Record<string, any>): number | null {
  return (
    firestoreMs(data.createdAt) ??
    firestoreMs(data.created_time) ??
    null
  );
}

export function lastActiveAtMs(data: Record<string, any>): number | null {
  // lastSeenAt siteyi her açışta (10 dk'da bir) yazılır; eski kayıtlarda yok.
  // Hangisi en yeniyse onu al (lastLoginAt sadece yeniden girişte güncellenir).
  const times = [
    firestoreMs(data.lastSeenAt),
    firestoreMs(data.lastLoginAt),
    firestoreMs(data.lastSignInTime),
  ].filter((t): t is number => typeof t === "number" && t > 0);
  // updatedAt yalnızca yedek: yönetici rol değiştirince de yazılıyor, aktiflik sayılmaz.
  return times.length ? Math.max(...times) : firestoreMs(data.updatedAt);
}

function normalizePlayerEmail(email: string) {
  return email.trim().toLowerCase();
}

type PlayerBaseRow = Omit<PlayerOverviewRow, "counts" | "totalGames">;

/** Eski auto-id + uid-doc çiftlerini tek satıra indir */
function pickPreferredPlayer(a: PlayerBaseRow, b: PlayerBaseRow): PlayerBaseRow {
  let winner: PlayerBaseRow;
  if (a.isOwner !== b.isOwner) winner = a.isOwner ? a : b;
  else {
    const aCanon = a.firestoreId === a.uid;
    const bCanon = b.firestoreId === b.uid;
    if (aCanon !== bCanon) winner = aCanon ? a : b;
    else {
      const aTs = a.createdAtMs ?? 0;
      const bTs = b.createdAtMs ?? 0;
      winner = aTs >= bTs ? a : b;
    }
  }
  // steamId / platform / hedef / rol hangi dokümanda varsa koru
  let next = winner;
  if (!next.steamId && (a.steamId || b.steamId)) {
    next = { ...next, steamId: a.steamId || b.steamId };
  }
  if (!next.psnOnlineId && (a.psnOnlineId || b.psnOnlineId)) {
    next = { ...next, psnOnlineId: a.psnOnlineId || b.psnOnlineId };
  }
  if (!next.xboxGamertag && (a.xboxGamertag || b.xboxGamertag)) {
    next = { ...next, xboxGamertag: a.xboxGamertag || b.xboxGamertag };
  }
  if (!next.youtubeChannelId && (a.youtubeChannelId || b.youtubeChannelId)) {
    next = {
      ...next,
      youtubeChannelId: a.youtubeChannelId || b.youtubeChannelId,
    };
  }
  if (a.epicLinked || b.epicLinked) {
    next = { ...next, epicLinked: true };
  }
  if (a.nintendoLinked || b.nintendoLinked) {
    next = { ...next, nintendoLinked: true };
  }
  if (a.role === "senior" || b.role === "senior") {
    next = { ...next, role: "senior" };
  } else if (a.role === "manager" || b.role === "manager") {
    next = { ...next, role: "manager" };
  }
  // Daha spesifik (non-default) hedef tercih et
  if (a.yearlyGameGoal !== b.yearlyGameGoal) {
    const aCustom = a.yearlyGameGoal !== resolveYearlyGameGoal(undefined);
    const bCustom = b.yearlyGameGoal !== resolveYearlyGameGoal(undefined);
    if (bCustom && !aCustom) next = { ...next, yearlyGameGoal: b.yearlyGameGoal };
    else if (aCustom && !bCustom) next = { ...next, yearlyGameGoal: a.yearlyGameGoal };
  }
  const aActive = a.lastActiveAtMs ?? 0;
  const bActive = b.lastActiveAtMs ?? 0;
  if (bActive > aActive) {
    next = { ...next, lastActiveAtMs: b.lastActiveAtMs };
  } else if (aActive > (next.lastActiveAtMs ?? 0)) {
    next = { ...next, lastActiveAtMs: a.lastActiveAtMs };
  }
  return next;
}

function pickPreferredCounted(
  a: PlayerBaseRow & { totalGames: number },
  b: PlayerBaseRow & { totalGames: number }
) {
  if (a.isOwner !== b.isOwner) return a.isOwner ? a : b;
  const aCanon = a.firestoreId === a.uid;
  const bCanon = b.firestoreId === b.uid;
  if (aCanon !== bCanon) return aCanon ? a : b;
  if (a.totalGames !== b.totalGames) return a.totalGames > b.totalGames ? a : b;
  return pickPreferredPlayer(a, b) as typeof a;
}

async function countList(
  firestore: Firestore,
  uid: string,
  listKey: UserGameListKey
): Promise<number> {
  try {
    const snap = await getCountFromServer(
      gamesCollection(firestore, uid, listKey)
    );
    return snap.data().count;
  } catch {
    return 0;
  }
}

async function loadCountsForUid(
  firestore: Firestore,
  uid: string
): Promise<PlayerListCounts> {
  const entries = await Promise.all(
    PLAYER_VISIBLE_LIST_KEYS.map(async (key) => [key, await countList(firestore, uid, key)] as const)
  );
  return Object.fromEntries(entries) as PlayerListCounts;
}

/** Kanal sahibi — tüm kayıtlı oyuncular + liste sayıları */
export async function fetchOwnerPlayerOverview(
  firestore: Firestore
): Promise<PlayerOverviewRow[]> {
  const [usersSnap, emails] = await Promise.all([
    getDocs(collection(firestore, "registered_users")),
    fetchUserEmails(useNuxtApp().$auth?.currentUser),
  ]);

  const mapped: PlayerBaseRow[] = usersSnap.docs.map((d) => {
    const data = d.data() as Record<string, any>;
    const uid = (data.uid as string) || d.id;
    const email = normalizePlayerEmail(emails[d.id] || "");
    const username =
      (data.username as string) ||
      (data.displayName as string) ||
      email.split("@")[0] ||
      "Oyuncu";
    const rawSteam = String(data.steamId || "").trim();
    const rawPsn = String(data.psnOnlineId || "").trim();
    const rawXbox =
      String(data.xboxGamertag || "").trim() ||
      (String(data.xboxXuid || "").trim() ? "Xbox" : "");
    const rawYt = String(data.youtubeChannelId || "").trim();
    return {
      firestoreId: d.id,
      uid,
      email,
      username,
      displayName: (data.displayName as string) || username,
      photoURL: (data.avatarUrl as string) || (data.photoURL as string) || null,
      steamId: /^\d{17}$/.test(rawSteam) ? rawSteam : null,
      psnOnlineId: rawPsn || null,
      xboxGamertag: rawXbox || null,
      youtubeChannelId: rawYt.startsWith("UC") ? rawYt : null,
      epicLinked: false,
      nintendoLinked: false,
      isOwner: isChannelOwner(uid) || uid === CHANNEL_OWNER_UID,
      role: normalizeAppRole(data.role),
      createdAtMs: createdAtMs(data),
      lastActiveAtMs: lastActiveAtMs(data),
      yearlyGameGoal: resolveYearlyGameGoal(data.yearlyGameGoal),
    };
  });

  // Owner dokümanda yoksa yine de ekle (kök koleksiyonlar)
  if (!mapped.some((r) => r.uid === CHANNEL_OWNER_UID)) {
    mapped.unshift({
      firestoreId: CHANNEL_OWNER_UID,
      uid: CHANNEL_OWNER_UID,
      email: "npmrungame@gmail.com",
      username: "npmrungame",
      displayName: "npmrungame",
      photoURL: null,
      steamId: null,
      psnOnlineId: null,
      xboxGamertag: null,
      youtubeChannelId: null,
      epicLinked: false,
      nintendoLinked: false,
      isOwner: true,
      role: "user",
      createdAtMs: null,
      lastActiveAtMs: null,
      yearlyGameGoal: resolveYearlyGameGoal(undefined),
    });
  }

  // Önce uid tekilleştir (aynı Auth hesabının çift doc’u)
  const byUid = new Map<string, PlayerBaseRow>();
  for (const row of mapped) {
    const prev = byUid.get(row.uid);
    byUid.set(row.uid, prev ? pickPreferredPlayer(prev, row) : row);
  }
  const uniqueByUid = [...byUid.values()];

  const counted = await Promise.all(
    uniqueByUid.map(async (row) => {
      const counts = await loadCountsForUid(firestore, row.uid);
      const totalGames = PLAYER_VISIBLE_LIST_KEYS.reduce((sum, k) => sum + counts[k], 0);
      return { ...row, counts, totalGames };
    })
  );

  // Sonra email tekilleştir — owner / kanonik doc / daha dolu hesap
  const byEmail = new Map<string, (typeof counted)[number]>();
  const noEmail: (typeof counted)[number][] = [];
  for (const row of counted) {
    const email = normalizePlayerEmail(row.email);
    if (!email) {
      noEmail.push(row);
      continue;
    }
    const prev = byEmail.get(email);
    byEmail.set(email, prev ? pickPreferredCounted(prev, row) : row);
  }

  let withCounts: PlayerOverviewRow[] = [...byEmail.values(), ...noEmail];

  // Companion Epic / Nintendo: staff platform_connections okuyabilir
  try {
    const connSnap = await getDocs(collection(firestore, "platform_connections"));
    const epicUids = new Set<string>();
    const nintendoUids = new Set<string>();
    for (const c of connSnap.docs) {
      const data = c.data() as Record<string, any>;
      const uid = String(data.uid || "").trim();
      const platform = String(data.platform || "").trim();
      const id = c.id;
      const isEpic = platform === "epic" || id.endsWith("_epic");
      const isNintendo = platform === "nintendo" || id.endsWith("_nintendo");
      const resolvedUid =
        uid ||
        (isEpic && id.endsWith("_epic")
          ? id.slice(0, -"_epic".length)
          : isNintendo && id.endsWith("_nintendo")
            ? id.slice(0, -"_nintendo".length)
            : "");
      if (!resolvedUid) continue;
      if (isEpic) epicUids.add(resolvedUid);
      if (isNintendo) nintendoUids.add(resolvedUid);
    }
    if (epicUids.size || nintendoUids.size) {
      withCounts = withCounts.map((r) => ({
        ...r,
        epicLinked: r.epicLinked || epicUids.has(r.uid),
        nintendoLinked: r.nintendoLinked || nintendoUids.has(r.uid),
      }));
    }
  } catch {
    /* bağlantılar okunamazsa sütunda steam/psn/xbox yeter */
  }

  // Panelde en son aktif olan en üstte; tarihi bilinmeyenler sonda
  return withCounts.sort(
    (a, b) =>
      (b.lastActiveAtMs ?? 0) - (a.lastActiveAtMs ?? 0) ||
      b.totalGames - a.totalGames
  );
}

export function summarizePlayerRows(rows: PlayerOverviewRow[]) {
  const totals: PlayerListCounts = {
    current_games: 0,
    completed_games: 0,
    upcoming_games: 0,
    target_2026_games: 0,
  };
  for (const row of rows) {
    for (const key of PLAYER_VISIBLE_LIST_KEYS) {
      totals[key] += row.counts[key];
    }
  }
  const playerCount = rows.length;
  const steamLinkedCount = rows.filter((r) => !!r.steamId).length;
  const psnLinkedCount = rows.filter((r) => !!r.psnOnlineId).length;
  const xboxLinkedCount = rows.filter((r) => !!r.xboxGamertag).length;
  const epicLinkedCount = rows.filter((r) => !!r.epicLinked).length;
  const nintendoLinkedCount = rows.filter((r) => !!r.nintendoLinked).length;
  const youtubeLinkedCount = rows.filter((r) => !!r.youtubeChannelId).length;
  const anyPlatformLinkedCount = rows.filter(
    (r) =>
      !!r.steamId ||
      !!r.psnOnlineId ||
      !!r.xboxGamertag ||
      !!r.epicLinked ||
      !!r.nintendoLinked ||
      !!r.youtubeChannelId
  ).length;
  const managerCount = rows.filter(
    (r) => !r.isOwner && (r.role === "manager" || r.role === "senior")
  ).length;
  const steamLiveNow = rows.filter((r) =>
    Boolean(String(r.steamLive?.gameName || "").trim())
  ).length;
  const steamPct = playerCount
    ? Math.round((steamLinkedCount / playerCount) * 100)
    : 0;
  const platformPct = playerCount
    ? Math.round((anyPlatformLinkedCount / playerCount) * 100)
    : 0;
  const avgGames = playerCount
    ? Math.round(
        PLAYER_VISIBLE_LIST_KEYS.reduce((s, k) => s + totals[k], 0) / playerCount
      )
    : 0;

  return {
    playerCount,
    managerCount,
    totals,
    libraryTotal: PLAYER_VISIBLE_LIST_KEYS.reduce((s, k) => s + totals[k], 0),
    steamLinkedCount,
    psnLinkedCount,
    xboxLinkedCount,
    epicLinkedCount,
    nintendoLinkedCount,
    youtubeLinkedCount,
    anyPlatformLinkedCount,
    steamPct,
    platformPct,
    steamLiveNow,
    avgGames,
  };
}

async function mapChunk<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    const slice = items.slice(i, i + size);
    const part = await Promise.all(slice.map(fn));
    out.push(...part);
  }
  return out;
}

/** Steam bağlı oyuncular için GetPlayerSummaries — 5’li paralel */
export async function enrichPlayersWithSteamLive(
  rows: PlayerOverviewRow[]
): Promise<PlayerOverviewRow[]> {
  const linked = rows.filter((r) => r.steamId);
  if (!linked.length) {
    return rows.map((r) => ({ ...r, steamLive: null }));
  }

  const liveBySteamId = new Map<string, PlayerSteamLive>();

  await mapChunk(linked, 5, async (row) => {
    const steamId = row.steamId!;
    try {
      const res = await $fetch<{
        success?: boolean;
        data?: {
          personaname?: string;
          avatarfull?: string;
          avatarmedium?: string;
          gameextrainfo?: string;
          communityvisibilitystate?: number;
        } | null;
      }>("/api/steam/player-summary", { query: { steamId } });

      const data = res?.data;
      if (!data) {
        liveBySteamId.set(steamId, {
          personaname: null,
          avatar: null,
          gameName: null,
          privateOrUnavailable: true,
        });
        return;
      }

      // 1 = private, 3 = public
      const visibility = Number(data.communityvisibilitystate ?? 0);
      const isPrivate = visibility > 0 && visibility < 3;

      liveBySteamId.set(steamId, {
        personaname: data.personaname || null,
        avatar: data.avatarfull || data.avatarmedium || null,
        gameName: data.gameextrainfo || null,
        privateOrUnavailable: isPrivate && !data.gameextrainfo,
      });
    } catch {
      liveBySteamId.set(steamId, {
        personaname: null,
        avatar: null,
        gameName: null,
        privateOrUnavailable: true,
      });
    }
  });

  return rows.map((r) => ({
    ...r,
    steamLive: r.steamId ? liveBySteamId.get(r.steamId) ?? null : null,
  }));
}
