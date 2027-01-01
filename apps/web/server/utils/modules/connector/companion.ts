import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  docCommit,
  docCommitChunked,
  docGet,
  docGetMeta,
  docList,
  docQueryEq,
  DocError,
  type WriteOp,
} from "../../infra/docStore";
import { buildSnapshotFromIngest } from "../../../../shared/platforms/ingest";
import { mergeUbisoftPcs } from "../../../../shared/platforms/ubisoft";
import type { Platform, ProviderGame, Snapshot } from "../../../../shared/platforms/types";
import { cacheDel, cacheKeys } from "../../infra/cache";
import { igdbCardGames, nameToIgdb } from "../library/timeToBeat";
import { normName } from "~/utils/games/completion";
import { fillUbisoftAchievements } from "./ubisoftAchievements";
import { markRankDirty } from "../ranking/rankDirty";
import {
  type AchRow,
  existingAchievements,
  mergeAchievements,
  withinFeedWindow,
} from "../discover/discoverAchievements";

/** Firestore koleksiyonları (companion_* istemciye KAPALI; yalnızca sunucu) */
export const PAIRS = "companion_pairs";
export const DEVICES = "companion_devices";
export const CONNECTIONS = "platform_connections";
export const GAMES_ROOT = "user_platform_games";

export const PAIR_TTL_MS = 10 * 60 * 1000;
export const MIN_SYNC_INTERVAL_MS = 60 * 1000;

export class CompanionError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const isPlatform = (p: unknown): p is Platform => p === "epic" || p === "nintendo" || p === "ubisoft";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const connectionId = (uid: string, platform: Platform) => `${uid}_${platform}`;

// Karıştırılabilen karakterler (0/O, 1/I) yok
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newCode() {
  const b = randomBytes(8);
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join("");
}

export async function createPairCode(uid: string, platform: Platform, now = Date.now()) {
  const code = newCode();
  await docCommit(
    [
      {
        type: "set",
        path: `${PAIRS}/${sha256(code)}`,
        mustNotExist: true,
        data: { uid, platform, createdAtMs: now, expiresAtMs: now + PAIR_TTL_MS },
      },
    ]
  );
  return { code, expiresAtMs: now + PAIR_TTL_MS };
}

/** Tek kullanımlık: silme `exists:true` önkoşuluyla yapılır, ikinci deneme 409 olur. */
export async function redeemPairCode(
  code: string,
  deviceName: string,
  now = Date.now()
) {
  const clean = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 8) throw new CompanionError(400, "bad_code");
  const pairPath = `${PAIRS}/${sha256(clean)}`;
  const pair = await docGet(pairPath);
  if (!pair) throw new CompanionError(404, "pair_not_found");
  if (Number(pair.expiresAtMs) < now) {
    await docCommit([{ type: "delete", path: pairPath }]).catch(() => {});
    throw new CompanionError(410, "pair_expired");
  }
  try {
    await docCommit([{ type: "delete", path: pairPath, mustExist: true }]);
  } catch (e) {
    if (e instanceof DocError) throw new CompanionError(409, "pair_already_used");
    throw e;
  }
  const uid = String(pair.uid);
  const platform = pair.platform as Platform;
  const deviceId = `${uid}_${randomBytes(6).toString("hex")}`;
  const secret = randomBytes(32).toString("base64url");
  await docCommit(
    [
      {
        type: "set",
        path: `${DEVICES}/${deviceId}`,
        mustNotExist: true,
        data: {
          uid,
          platform,
          scope: "sync:write",
          name: String(deviceName || "companion").trim().slice(0, 60) || "companion",
          tokenHash: sha256(secret),
          createdAtMs: now,
          lastSeenAtMs: now,
          lastSyncAtMs: 0,
        },
      },
    ]
  );
  return { deviceId, token: `${deviceId}.${secret}`, platform };
}

export interface Device {
  id: string;
  uid: string;
  platform: Platform;
  name: string;
  lastSyncAtMs: number;
}

export async function authenticateDevice(authHeader: string, ): Promise<Device> {
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const dot = token.lastIndexOf(".");
  if (dot < 1) throw new CompanionError(401, "bad_token");
  const id = token.slice(0, dot);
  const secret = token.slice(dot + 1);
  if (!/^[A-Za-z0-9]{6,40}_[0-9a-f]{12}$/.test(id)) throw new CompanionError(401, "bad_token");
  const d = await docGet(`${DEVICES}/${id}`);
  if (!d || !d.tokenHash) throw new CompanionError(401, "revoked_or_unknown");
  const a = Buffer.from(String(d.tokenHash), "hex");
  const b = Buffer.from(sha256(secret), "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new CompanionError(401, "bad_token");
  return { id, uid: String(d.uid), platform: d.platform as Platform, name: String(d.name || ""), lastSyncAtMs: Number(d.lastSyncAtMs || 0) };
}

export async function revokeDevice(uid: string, deviceId: string, ) {
  const d = await docGet(`${DEVICES}/${deviceId}`);
  if (!d || d.uid !== uid) throw new CompanionError(404, "device_not_found");
  await docCommit([{ type: "delete", path: `${DEVICES}/${deviceId}`, mustExist: true }]);
}

export async function listDevices(uid: string, platform: Platform, ) {
  const rows = await docQueryEq(DEVICES, "uid", uid);
  return rows
    .filter((r) => r.data.platform === platform)
    .map((r) => ({
      id: r.id,
      name: String(r.data.name || ""),
      createdAtMs: Number(r.data.createdAtMs || 0),
      lastSeenAtMs: Number(r.data.lastSeenAtMs || 0),
      lastSyncAtMs: Number(r.data.lastSyncAtMs || 0),
    }));
}

// ------------------------------------------------------------------ yayımlama

function gameDocId(syncId: string, g: ProviderGame) {
  const h = createHash("sha1").update(`${g.platform}|${g.externalGameId}|${g.system}`).digest("hex").slice(0, 28);
  return `c_${createHash("sha1").update(syncId).digest("hex").slice(0, 8)}_${h}`;
}

export interface PublishResult {
  idempotent: boolean;
  count: number;
  syncId: string;
  /** Ubisoft: süresi ya da başarımı olan oyun sayısı (bağlama jetonu buna bakar) */
  played?: number;
}

/**
 * Normalize edilmiş anlık görüntüyü yayımlar:
 *  1) yeni syncId ile belgeler yazılır (UI henüz görmez)
 *  2) bağlantı belgesi iyimser önkoşulla güncellenir = atomik yayın
 *  3) eski syncId belgeleri silinir (başarısızsa zararsız)
 */
export async function publishSnapshot(
  device: Device,
  snapshot: Snapshot<ProviderGame>,
  syncId: string,
  now = Date.now(),
  /** Ubisoft: gönderen bilgisayar */
  pcId = ""
): Promise<PublishResult> {
  const { uid, platform } = device;
  if (snapshot.platform !== platform) throw new CompanionError(403, "platform_scope");
  if (!snapshot.complete) throw new CompanionError(422, "incomplete_snapshot");

  // Silinmiş hesap için yazılmaz
  const user = await docGet(`registered_users/${uid}`);
  if (!user) throw new CompanionError(403, "account_missing");

  const connPath = `${CONNECTIONS}/${connectionId(uid, platform)}`;
  const conn = await docGetMeta(connPath);
  if (conn?.data.publishedSyncId === syncId) {
    return { idempotent: true, count: Number(conn.data.count || 0), syncId };
  }
  if (device.lastSyncAtMs && now - device.lastSyncAtMs < MIN_SYNC_INTERVAL_MS) {
    throw new CompanionError(429, "too_frequent");
  }
  if (platform === "ubisoft") {
    await completeUbisoft(uid, snapshot, String(conn?.data.publishedSyncId || ""), pcId);
  }
  // Boş yeni görüntü, dolu son-bilinen-iyi veriyi ezmez (Ubisoft: son oyun da silinmiş olabilir)
  if (platform !== "ubisoft" && snapshot.records.length === 0 && Number(conn?.data.count || 0) > 0) {
    throw new CompanionError(422, "empty_snapshot_rejected");
  }

  const played = snapshot.records.filter((g) => Number(g.playtimeSeconds) > 0 || Number(g.achievements?.unlocked) > 0).length;
  const ops: WriteOp[] = snapshot.records.map((g) => ({
    type: "set",
    path: `${GAMES_ROOT}/${uid}/${platform}/${gameDocId(syncId, g)}`,
    data: {
      platform,
      externalGameId: g.externalGameId,
      title: g.title,
      system: g.system,
      systemRaw: g.systemRaw ?? null,
      kind: g.kind,
      playtimeSeconds: g.playtimeSeconds,
      playtimeState: g.playtimeState,
      playtimeNote: g.playtimeNote ?? null,
      playtimeSource: g.playtimeSource ?? null,
      ...(g.byPc ? { byPc: g.byPc } : {}),
      achievements: g.achievements
        ? {
            state: g.achievements.state,
            total: g.achievements.total,
            unlocked: g.achievements.unlocked,
            items: (g.achievements.items || []).slice(0, 300),
          }
        : null,
      firstPlayedAt: g.firstPlayedAt ?? null,
      lastPlayedAt: g.lastPlayedAt ?? null,
      lastPlayedDate: g.lastPlayedDate,
      precision: g.lastPlayedDate ? "day" : null,
      imageUrl: g.imageUrl ?? null,
      source: "companion_sync",
      serverVerified: false, // cihaz bildirimi: sunucu doğrulaması YOK
      syncId,
      batchId: syncId,
      importedAtMs: now,
    },
  }));
  // başarım listeleri belge boyutunu artırır: küçük gruplar
  await docCommitChunked(ops, 60);

  // Cihaz hâlâ geçerli mi? (senkron sırasında bağlantı kesilirse yayımlama)
  const stillThere = await docGet(`${DEVICES}/${device.id}`);
  if (!stillThere) {
    await cleanup(uid, platform, null, syncId);
    throw new CompanionError(401, "revoked_during_sync");
  }

  try {
    await docCommit(
      [
        {
          type: "set",
          path: connPath,
          ...(conn ? { ifRev: conn.rev } : { mustNotExist: true }),
          data: {
            uid,
            platform,
            state: "ready",
            source: "companion_sync",
            publishedSyncId: syncId,
            lastSyncAtMs: now,
            observedAt: snapshot.observedAt,
            deviceId: device.id,
            deviceName: device.name,
            count: snapshot.records.length,
            ...(platform === "ubisoft" ? { played } : {}),
            capabilities: snapshot.capabilities,
            coverage: snapshot.coverage ?? null,
            warnings: snapshot.warnings.slice(0, 10),
            daily: (snapshot.daily || []).slice(0, 500),
            generation: Number(conn?.data.generation || 0) + 1,
          },
        },
      ]
    );
  } catch (e) {
    // eşzamanlı başka bir yayın kazandı: kendi yarım yazımımızı temizle, yayımlama
    await cleanup(uid, platform, null, syncId);
    if (e instanceof DocError) throw new CompanionError(409, "concurrent_sync");
    throw e;
  }

  await docCommit(
    [{ type: "set", path: `${DEVICES}/${device.id}`, data: { ...(stillThere as any), lastSeenAtMs: now, lastSyncAtMs: now } }]
  ).catch(() => {});
  await cleanup(uid, platform, syncId, null).catch(() => {});
  // Oynama süresi / başarım değişmiş olabilir → sıralama puanı kısa sürede yenilensin
  await markRankDirty(uid, "companion_sync");
  if (platform === "epic") {
    // Akış yazımı senkronu bozmamalı: hata olursa yalnız loglanır
    await publishEpicFeed(uid, snapshot.records, now).catch((e) =>
      console.warn("[companion] epic feed publish failed", uid, e?.message || e)
    );
  }
  return { idempotent: false, count: snapshot.records.length, syncId, played };
}

/** Diğer bilgisayarların sürelerini, başarım adlarını ve kapakları ekler (kapak IGDB'den, adı birebir tutan oyuna) */
async function completeUbisoft(uid: string, snapshot: Snapshot<ProviderGame>, published: string, pcId: string) {
  const old = published ? (await docQueryEq(`${GAMES_ROOT}/${uid}/ubisoft`, "syncId", published)).map((d) => d.data) : [];
  snapshot.records = mergeUbisoftPcs(snapshot.records, pcId, old);
  await fillUbisoftAchievements(snapshot.records);
  const covers = new Map(old.map((d) => [String(d.externalGameId), d.imageUrl as string | null]));
  for (const g of snapshot.records) g.imageUrl ||= covers.get(g.externalGameId) || null;
  const missing = snapshot.records.filter((g) => !g.imageUrl).slice(0, 50);
  if (!missing.length) return;
  try {
    const ids = await nameToIgdb(missing.map((g) => g.title));
    const cards = await igdbCardGames([...ids.values()]);
    for (const g of missing) {
      const card = cards.get(ids.get(normName(g.title)) || 0);
      const img = card?.cover_image || card?.background_image;
      if (typeof img === "string" && img.startsWith("https://")) g.imageUrl = img;
    }
  } catch {
    /* kapak yoksa oyun yine görünür; sonraki eşitlemede yeniden denenir */
  }
}

/** Snapshot'taki son FEED penceresi içi Epic başarımları → Keşfet akış satırları */
export function epicFeedRows(records: ProviderGame[], now = Date.now()): AchRow[] {
  const rows: AchRow[] = [];
  for (const g of records) {
    const ach = g.achievements;
    if (!ach || ach.state !== "known" || !ach.items?.length) continue;
    const total = ach.total ?? ach.items.length;
    const unlocked = ach.unlocked ?? ach.items.filter((i) => i.unlocked).length;
    const completionPct = total ? Math.round((unlocked / total) * 100) : null;
    for (const a of ach.items) {
      if (a.unlocked !== true || !a.unlockedAt) continue;
      const ms = Date.parse(a.unlockedAt);
      if (!withinFeedWindow(ms, now)) continue;
      rows.push({
        platform: "epic",
        name: String(a.name || a.id).trim(),
        description: a.description ? String(a.description).trim() : null,
        icon: a.iconUrl || g.imageUrl || null,
        gameName: String(g.title || "Epic").trim(),
        gameId: String(g.externalGameId),
        unlockedAt: new Date(ms).toISOString(),
        updatedAt: new Date(now).toISOString(),
        unlocked: total ? unlocked : null,
        total: total || null,
        completionPct,
        gameIcon: g.imageUrl || null,
        rarityPercent: a.rarityPercent ?? null,
        xp: a.xp && a.xp > 0 ? Math.round(a.xp) : null,
        ms,
      });
    }
  }
  return rows;
}

async function publishEpicFeed(
  uid: string,
  records: ProviderGame[],
  now: number
) {
  const rows = epicFeedRows(records, now);
  if (!rows.length) return;
  const path = `registered_users/${uid}`;
  // Cron aynı anda yazabilir: iyimser kilit, çakışmada bir kez yeniden dene
  for (let attempt = 0; attempt < 2; attempt++) {
    const meta = await docGetMeta(path);
    if (!meta) return;
    const merged = mergeAchievements(existingAchievements(meta.data), rows, now);
    if (!merged.changed) return;
    try {
      await docCommit(
        [
          {
            type: "set",
            path,
            data: {
              recentAchievements: merged.list,
              lastAchievement: merged.list[0] ?? null,
            },
            mask: ["recentAchievements", "lastAchievement"],
            ifRev: meta.rev,
          },
        ]
      );
      if (merged.added > 0) await cacheDel(cacheKeys.discoverHome()).catch(() => {});
      return;
    } catch (e) {
      if (!(e instanceof DocError) || attempt === 1) throw e;
    }
  }
}

/**
 * keep=syncId → o syncId DIŞINDAKİ companion belgelerini sil
 * only=syncId → yalnızca o syncId'li belgeleri sil
 */
async function cleanup(uid: string, platform: Platform, keep: string | null, only: string | null, ) {
  const docs = await docList(`${GAMES_ROOT}/${uid}/${platform}`, ["syncId", "source"]);
  const ids = docs
    .filter((d) => d.data.source === "companion_sync")
    .filter((d) => (keep ? d.data.syncId !== keep : only ? d.data.syncId === only : false))
    .map((d) => d.id);
  await docCommitChunked(
    ids.map((id) => ({ type: "delete", path: `${GAMES_ROOT}/${uid}/${platform}/${id}` }) as WriteOp),
    400
  );
}

/** Bağlantı kesilirken: o platformun companion verisini ve bağlantıyı temizle */
export async function disconnectPlatform(uid: string, platform: Platform, ) {
  const devices = await listDevices(uid, platform);
  await docCommitChunked(devices.map((d) => ({ type: "delete", path: `${DEVICES}/${d.id}` }) as WriteOp), 400);
  const docs = await docList(`${GAMES_ROOT}/${uid}/${platform}`, ["source"]);
  await docCommitChunked(
    docs
      .filter((d) => d.data.source === "companion_sync")
      .map((d) => ({ type: "delete", path: `${GAMES_ROOT}/${uid}/${platform}/${d.id}` }) as WriteOp),
    400
  );
  await docCommit(
    [
      { type: "delete", path: `${CONNECTIONS}/${connectionId(uid, platform)}` },
      // Senkron günlüğü (companionSyncLog.SYNC_LOGS) — bağlantıyla birlikte gider
      { type: "delete", path: `companion_sync_logs/${connectionId(uid, platform)}` },
    ]
  );
}

/** Ham gövde → doğrulanmış normalize görüntü → yayım */
export async function ingest(
  device: Device,
  body: unknown,
  syncId: string,
  now = Date.now()
) {
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(syncId)) throw new CompanionError(400, "bad_idempotency_key");
  const r = buildSnapshotFromIngest(device.platform, body, new Date(now).toISOString());
  if (!r.ok) throw new CompanionError(422, r.error);
  return publishSnapshot(device, r.snapshot, syncId, now, String((body as any)?.pcId || ""));
}
