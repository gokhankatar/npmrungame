import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  adminConfig,
  fsCommit,
  fsCommitChunked,
  fsGet,
  fsGetMeta,
  fsList,
  fsQueryEq,
  FirestoreError,
  type AdminConfig,
  type WriteOp,
} from "../../infra/firestoreAdmin";
import { buildSnapshotFromIngest } from "../../../../shared/platforms/ingest";
import type { Platform, ProviderGame, Snapshot } from "../../../../shared/platforms/types";
import { cacheDel, cacheKeys } from "../../infra/cache";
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

export const isPlatform = (p: unknown): p is Platform => p === "epic" || p === "nintendo";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const connectionId = (uid: string, platform: Platform) => `${uid}_${platform}`;

// Karıştırılabilen karakterler (0/O, 1/I) yok
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newCode() {
  const b = randomBytes(8);
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join("");
}

export async function createPairCode(uid: string, platform: Platform, cfg: AdminConfig = adminConfig(), now = Date.now()) {
  const code = newCode();
  await fsCommit(
    [
      {
        type: "set",
        path: `${PAIRS}/${sha256(code)}`,
        mustNotExist: true,
        data: { uid, platform, createdAtMs: now, expiresAtMs: now + PAIR_TTL_MS },
      },
    ],
    cfg
  );
  return { code, expiresAtMs: now + PAIR_TTL_MS };
}

/** Tek kullanımlık: silme `exists:true` önkoşuluyla yapılır, ikinci deneme 409 olur. */
export async function redeemPairCode(
  code: string,
  deviceName: string,
  cfg: AdminConfig = adminConfig(),
  now = Date.now()
) {
  const clean = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 8) throw new CompanionError(400, "bad_code");
  const pairPath = `${PAIRS}/${sha256(clean)}`;
  const pair = await fsGet(pairPath, cfg);
  if (!pair) throw new CompanionError(404, "pair_not_found");
  if (Number(pair.expiresAtMs) < now) {
    await fsCommit([{ type: "delete", path: pairPath }], cfg).catch(() => {});
    throw new CompanionError(410, "pair_expired");
  }
  try {
    await fsCommit([{ type: "delete", path: pairPath, mustExist: true }], cfg);
  } catch (e) {
    if (e instanceof FirestoreError) throw new CompanionError(409, "pair_already_used");
    throw e;
  }
  const uid = String(pair.uid);
  const platform = pair.platform as Platform;
  const deviceId = `${uid}_${randomBytes(6).toString("hex")}`;
  const secret = randomBytes(32).toString("base64url");
  await fsCommit(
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
    ],
    cfg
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

export async function authenticateDevice(authHeader: string, cfg: AdminConfig = adminConfig()): Promise<Device> {
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const dot = token.lastIndexOf(".");
  if (dot < 1) throw new CompanionError(401, "bad_token");
  const id = token.slice(0, dot);
  const secret = token.slice(dot + 1);
  if (!/^[A-Za-z0-9]{6,40}_[0-9a-f]{12}$/.test(id)) throw new CompanionError(401, "bad_token");
  const d = await fsGet(`${DEVICES}/${id}`, cfg);
  if (!d || !d.tokenHash) throw new CompanionError(401, "revoked_or_unknown");
  const a = Buffer.from(String(d.tokenHash), "hex");
  const b = Buffer.from(sha256(secret), "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new CompanionError(401, "bad_token");
  return { id, uid: String(d.uid), platform: d.platform as Platform, name: String(d.name || ""), lastSyncAtMs: Number(d.lastSyncAtMs || 0) };
}

export async function revokeDevice(uid: string, deviceId: string, cfg: AdminConfig = adminConfig()) {
  const d = await fsGet(`${DEVICES}/${deviceId}`, cfg);
  if (!d || d.uid !== uid) throw new CompanionError(404, "device_not_found");
  await fsCommit([{ type: "delete", path: `${DEVICES}/${deviceId}`, mustExist: true }], cfg);
}

export async function listDevices(uid: string, platform: Platform, cfg: AdminConfig = adminConfig()) {
  const rows = await fsQueryEq(DEVICES, "uid", uid, cfg);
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
  cfg: AdminConfig = adminConfig(),
  now = Date.now()
): Promise<PublishResult> {
  const { uid, platform } = device;
  if (snapshot.platform !== platform) throw new CompanionError(403, "platform_scope");
  if (!snapshot.complete) throw new CompanionError(422, "incomplete_snapshot");

  // Silinmiş hesap için yazılmaz
  const user = await fsGet(`registered_users/${uid}`, cfg);
  if (!user) throw new CompanionError(403, "account_missing");

  const connPath = `${CONNECTIONS}/${connectionId(uid, platform)}`;
  const conn = await fsGetMeta(connPath, cfg);
  if (conn?.data.publishedSyncId === syncId) {
    return { idempotent: true, count: Number(conn.data.count || 0), syncId };
  }
  if (device.lastSyncAtMs && now - device.lastSyncAtMs < MIN_SYNC_INTERVAL_MS) {
    throw new CompanionError(429, "too_frequent");
  }
  // Boş yeni görüntü, dolu son-bilinen-iyi veriyi ezmez
  if (snapshot.records.length === 0 && Number(conn?.data.count || 0) > 0) {
    throw new CompanionError(422, "empty_snapshot_rejected");
  }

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
  await fsCommitChunked(ops, 60, cfg);

  // Cihaz hâlâ geçerli mi? (senkron sırasında bağlantı kesilirse yayımlama)
  const stillThere = await fsGet(`${DEVICES}/${device.id}`, cfg);
  if (!stillThere) {
    await cleanup(uid, platform, null, syncId, cfg);
    throw new CompanionError(401, "revoked_during_sync");
  }

  try {
    await fsCommit(
      [
        {
          type: "set",
          path: connPath,
          ...(conn ? { ifUpdateTime: conn.updateTime } : { mustNotExist: true }),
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
            capabilities: snapshot.capabilities,
            coverage: snapshot.coverage ?? null,
            warnings: snapshot.warnings.slice(0, 10),
            daily: (snapshot.daily || []).slice(0, 500),
            generation: Number(conn?.data.generation || 0) + 1,
          },
        },
      ],
      cfg
    );
  } catch (e) {
    // eşzamanlı başka bir yayın kazandı: kendi yarım yazımımızı temizle, yayımlama
    await cleanup(uid, platform, null, syncId, cfg);
    if (e instanceof FirestoreError) throw new CompanionError(409, "concurrent_sync");
    throw e;
  }

  await fsCommit(
    [{ type: "set", path: `${DEVICES}/${device.id}`, data: { ...(stillThere as any), lastSeenAtMs: now, lastSyncAtMs: now } }],
    cfg
  ).catch(() => {});
  await cleanup(uid, platform, syncId, null, cfg).catch(() => {});
  // Oynama süresi / başarım değişmiş olabilir → sıralama puanı kısa sürede yenilensin
  await markRankDirty(uid, "companion_sync", cfg);
  if (platform === "epic") {
    // Akış yazımı senkronu bozmamalı: hata olursa yalnız loglanır
    await publishEpicFeed(uid, snapshot.records, cfg, now).catch((e) =>
      console.warn("[companion] epic feed publish failed", uid, e?.message || e)
    );
  }
  return { idempotent: false, count: snapshot.records.length, syncId };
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
  cfg: AdminConfig,
  now: number
) {
  const rows = epicFeedRows(records, now);
  if (!rows.length) return;
  const path = `registered_users/${uid}`;
  // Cron aynı anda yazabilir: iyimser kilit, çakışmada bir kez yeniden dene
  for (let attempt = 0; attempt < 2; attempt++) {
    const meta = await fsGetMeta(path, cfg);
    if (!meta) return;
    const merged = mergeAchievements(existingAchievements(meta.data), rows, now);
    if (!merged.changed) return;
    try {
      await fsCommit(
        [
          {
            type: "set",
            path,
            data: {
              recentAchievements: merged.list,
              lastAchievement: merged.list[0] ?? null,
            },
            updateMask: ["recentAchievements", "lastAchievement"],
            ifUpdateTime: meta.updateTime,
          },
        ],
        cfg
      );
      if (merged.added > 0) await cacheDel(cacheKeys.discoverHome()).catch(() => {});
      return;
    } catch (e) {
      if (!(e instanceof FirestoreError) || attempt === 1) throw e;
    }
  }
}

/**
 * keep=syncId → o syncId DIŞINDAKİ companion belgelerini sil
 * only=syncId → yalnızca o syncId'li belgeleri sil
 */
async function cleanup(uid: string, platform: Platform, keep: string | null, only: string | null, cfg: AdminConfig) {
  const docs = await fsList(`${GAMES_ROOT}/${uid}/${platform}`, ["syncId", "source"], cfg);
  const ids = docs
    .filter((d) => d.data.source === "companion_sync")
    .filter((d) => (keep ? d.data.syncId !== keep : only ? d.data.syncId === only : false))
    .map((d) => d.id);
  await fsCommitChunked(
    ids.map((id) => ({ type: "delete", path: `${GAMES_ROOT}/${uid}/${platform}/${id}` }) as WriteOp),
    400,
    cfg
  );
}

/** Bağlantı kesilirken: o platformun companion verisini ve bağlantıyı temizle */
export async function disconnectPlatform(uid: string, platform: Platform, cfg: AdminConfig = adminConfig()) {
  const devices = await listDevices(uid, platform, cfg);
  await fsCommitChunked(devices.map((d) => ({ type: "delete", path: `${DEVICES}/${d.id}` }) as WriteOp), 400, cfg);
  const docs = await fsList(`${GAMES_ROOT}/${uid}/${platform}`, ["source"], cfg);
  await fsCommitChunked(
    docs
      .filter((d) => d.data.source === "companion_sync")
      .map((d) => ({ type: "delete", path: `${GAMES_ROOT}/${uid}/${platform}/${d.id}` }) as WriteOp),
    400,
    cfg
  );
  await fsCommit(
    [
      { type: "delete", path: `${CONNECTIONS}/${connectionId(uid, platform)}` },
      // Senkron günlüğü (companionSyncLog.SYNC_LOGS) — bağlantıyla birlikte gider
      { type: "delete", path: `companion_sync_logs/${connectionId(uid, platform)}` },
    ],
    cfg
  );
}

/** Ham gövde → doğrulanmış normalize görüntü → yayım */
export async function ingest(
  device: Device,
  body: unknown,
  syncId: string,
  cfg: AdminConfig = adminConfig(),
  now = Date.now()
) {
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(syncId)) throw new CompanionError(400, "bad_idempotency_key");
  const r = buildSnapshotFromIngest(device.platform, body, new Date(now).toISOString());
  if (!r.ok) throw new CompanionError(422, r.error);
  return publishSnapshot(device, r.snapshot, syncId, cfg, now);
}
