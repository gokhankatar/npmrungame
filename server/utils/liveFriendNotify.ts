/**
 * Arkadaşın canlı oyuna girdi → arkadaşlarına site bildirimi.
 * Başarım cron'u (5 dk) her turda çağırır.
 *
 *  - Canlı kaynağı: Steam GetPlayerSummaries (herkese açık) + PSN/Xbox
 *    `livePresence` (oyuncu sitedeyken istemci yazar). Keşfet "canlı" gizliyse yok sayılır.
 *  - Durum `ops/live_notify` belgesinde: kim şu an ne oynuyor + son bildirilen oyun.
 *  - Aynı oyun için aynı oyuncudan en fazla LIVE_RENOTIFY_MS'de bir bildirim.
 *  - Bildirim belgesi oyuncu başına tek (`live_<uid>`): yenisi eskisinin üstüne
 *    yazılır, bildirim kutusu şişmez.
 *  - İlk çalışmada (durum yokken) sadece durum kaydedilir, toplu bildirim gitmez.
 */
import { resolveDiscoverPrivacy } from "~/utils/discoverPrivacy";
import { parseLivePresence } from "~/utils/livePresence";
import { type AdminConfig, fsCommit, fsGet, fsList, type WriteOp } from "./firestoreAdmin";
import { searchSteamStoreAppId, steamHeaderUrl } from "./steamApi";

/** PSN/Xbox görseli yoksa Steam'de birebir aynı adlı oyunun kapağı */
async function steamImageByName(game: string): Promise<string | null> {
  const name = game
    .replace(/[™®©]/g, "")
    .replace(/\s*[-–:(]?\s*(PS4|PS5|PlayStation\s*[45]|Xbox( Series X\|S| One)?)\s*(Edition)?\)?\s*$/i, "")
    .trim();
  if (name.length < 2) return null;
  try {
    const appId = await searchSteamStoreAppId(name, { strict: true });
    return appId ? steamHeaderUrl(appId) : null;
  } catch {
    return null;
  }
}

const STATE_PATH = "ops/live_notify";
/** Aynı oyuncu + aynı oyun için tekrar bildirim aralığı */
const LIVE_RENOTIFY_MS = 3 * 60 * 60 * 1000;
/** Bir turda en fazla bu kadar "oyuna girdi" olayı işlenir */
const MAX_EVENTS_PER_RUN = 25;

type LiveNow = { game: string; platform: "steam" | "psn" | "xbox"; image: string | null };
type StateDoc = {
  players?: Record<string, { game: string; atMs: number }>;
  notified?: Record<string, { game: string; atMs: number }>;
};

export type LiveNotifyResult = {
  live: number;
  started: number;
  notifications: number;
  seeded?: boolean;
};

function profileName(d: Record<string, any>) {
  const full = [d.firstName, d.lastName].filter(Boolean).join(" ").trim();
  return full || String(d.displayName || d.username || "").trim() || "Oyuncu";
}

export async function runLiveFriendNotify(
  users: Array<{ id: string; data: Record<string, any> }>,
  steamPlaying: Map<string, { appId: number; name: string }>,
  cfg: AdminConfig,
  now = Date.now()
): Promise<LiveNotifyResult> {
  const raw = (await fsGet(STATE_PATH, cfg)) as StateDoc | null;
  /** Bildirimi kapatanlar (Ayarlar → Bildirim tercihleri) */
  const optedOut = new Set<string>();
  for (const u of users) {
    if (u.data?.notifyFriendLive === false) {
      optedOut.add(u.id);
      const id = String(u.data?.uid || "").trim();
      if (id) optedOut.add(id);
    }
  }
  const prevPlayers = raw?.players || {};
  const notified = { ...(raw?.notified || {}) };

  // Şu an canlı olanlar
  const current = new Map<string, LiveNow & { data: Record<string, any> }>();
  for (const u of users) {
    const d = u.data || {};
    const uid = String(d.uid || u.id).trim() || u.id;
    if (!resolveDiscoverPrivacy(d).showLive) continue;
    const sid = String(d.steamId || "").trim();
    const steam = /^\d{17}$/.test(sid) ? steamPlaying.get(sid) : undefined;
    if (steam?.name) {
      current.set(uid, {
        game: steam.name,
        platform: "steam",
        image: steam.appId > 0 ? steamHeaderUrl(steam.appId) : null,
        data: d,
      });
      continue;
    }
    const lp = parseLivePresence(d.livePresence, now);
    if (lp) {
      current.set(uid, { game: lp.game, platform: lp.platform, image: lp.iconUrl, data: d });
    }
  }

  const players: StateDoc["players"] = {};
  for (const [uid, c] of current) {
    const prev = prevPlayers[uid];
    players[uid] = { game: c.game, atMs: prev && prev.game === c.game ? prev.atMs : now };
  }

  const result: LiveNotifyResult = { live: current.size, started: 0, notifications: 0 };

  const events: Array<{ uid: string; c: LiveNow & { data: Record<string, any> } }> = [];
  if (raw) {
    for (const [uid, c] of current) {
      const prev = prevPlayers[uid];
      if (prev && prev.game === c.game) continue; // zaten oynuyordu
      const last = notified[uid];
      if (last && last.game === c.game && now - last.atMs < LIVE_RENOTIFY_MS) continue;
      events.push({ uid, c });
    }
  } else {
    result.seeded = true;
  }

  for (const { uid, c } of events.slice(0, MAX_EVENTS_PER_RUN)) {
    result.started += 1;
    notified[uid] = { game: c.game, atMs: now };
    let friends: string[] = [];
    try {
      const social = await fsList(`registered_users/${uid}/social`, ["status"], cfg);
      friends = social
        .filter((s) => String(s.data?.status || "") === "accepted")
        .map((s) => s.id)
        .filter((id) => id && id !== uid && !optedOut.has(id));
    } catch {
      continue;
    }
    if (!friends.length) continue;
    const d = c.data;
    if (!c.image && c.platform !== "steam") c.image = await steamImageByName(c.game);
    const payload = {
      type: "friend_live",
      fromUid: uid,
      fromName: profileName(d),
      fromPhoto: (d.avatarUrl || d.photoURL || null) as string | null,
      game: c.game,
      platform: c.platform,
      gameImage: c.image,
      read: false,
      createdAtMs: now,
    };
    const ops: WriteOp[] = friends.map((f) => ({
      type: "set",
      path: `registered_users/${f}/notifications/live_${uid}`,
      data: payload,
    }));
    try {
      await fsCommit(ops, cfg);
      result.notifications += ops.length;
    } catch {
      /* bir sonraki oyuna girişte tekrar denenir */
    }
  }

  // Eski "son bildirilen" kayıtlarını temizle (1 gün)
  for (const [uid, v] of Object.entries(notified)) {
    if (now - Number(v?.atMs || 0) > 24 * 60 * 60 * 1000) delete notified[uid];
  }

  await fsCommit(
    [{ type: "set", path: STATE_PATH, data: { players, notified, updatedAtMs: now } }],
    cfg
  );
  return result;
}
