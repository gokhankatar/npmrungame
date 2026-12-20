import { describe, it, expect, beforeAll } from "vitest";
import {
  createPairCode,
  redeemPairCode,
  authenticateDevice,
  ingest,
  revokeDevice,
  listDevices,
  disconnectPlatform,
  CompanionError,
} from "../../apps/web/server/utils/modules/connector/companion.ts";
import { fsCommit, fsGet, fsList } from "../../apps/web/server/utils/infra/firestoreAdmin.ts";

// Emülatör (firebase emulators:exec FIRESTORE_EMULATOR_HOST ayarlar). Ayrı proje: rules.test.js verisini silmez.
const cfg = { projectId: "demo-npmrun-companion", emulatorHost: process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8089" };
const T0 = 1_800_000_000_000;
const MIN = 61_000;

const history = (n, minutes = 60) => ({
  platform: "nintendo",
  format: "nintendo_play_history",
  history: {
    playHistories: Array.from({ length: n }, (_, i) => ({
      titleId: `t${i}`,
      titleName: `Game ${i}`,
      platform: i % 2 ? "Nintendo Switch 2" : "Nintendo Switch",
      totalPlayedMinutes: minutes,
    })),
    recentPlayHistories: [{ playedDate: "2026-08-19", dailyPlayHistories: [{ titleId: "t0", titleName: "Game 0", totalPlayedMinutes: 30 }] }],
    hiddenTitleList: [{ titleId: "HIDDEN", titleName: "HIDDEN" }],
  },
});

async function seedUser(uid) {
  await fsCommit([{ type: "set", path: `registered_users/${uid}`, data: { uid } }], cfg);
}
async function newDevice(uid, platform = "nintendo", name = "PC") {
  const { code } = await createPairCode(uid, platform, cfg, T0);
  const dev = await redeemPairCode(code, name, cfg, T0 + 1000);
  return { code, ...dev, device: await authenticateDevice(`Bearer ${dev.token}`, cfg) };
}
const games = (uid, platform = "nintendo") => fsList(`user_platform_games/${uid}/${platform}`, ["source", "syncId", "title", "playtimeSeconds", "playtimeSource", "achievements"], cfg);
const rejects = async (p, status, code) => {
  const e = await p.then(() => null, (x) => x);
  expect(e).toBeInstanceOf(CompanionError);
  expect(e.status).toBe(status);
  if (code) expect(e.code).toBe(code);
};

describe("companion eşleştirme", () => {
  const U = "userPair1";
  beforeAll(() => seedUser(U));

  it("kod tek kullanımlık; belirteç yalnızca hash olarak saklanır", async () => {
    const { code } = await createPairCode(U, "nintendo", cfg, T0);
    const a = await redeemPairCode(code, "Evim", cfg, T0 + 10);
    expect(a.token).toContain(a.deviceId);
    await rejects(redeemPairCode(code, "x", cfg, T0 + 20), 404, "pair_not_found"); // silindi
    const stored = await fsGet(`companion_devices/${a.deviceId}`, cfg);
    expect(stored.tokenHash).toBeTruthy();
    expect(JSON.stringify(stored)).not.toContain(a.token.split(".").pop());
  });

  it("süresi dolmuş kod reddedilir", async () => {
    const { code } = await createPairCode(U, "epic", cfg, T0);
    await rejects(redeemPairCode(code, "x", cfg, T0 + 11 * 60 * 1000), 410, "pair_expired");
  });

  it("yanlış/uydurma kod ve kötü biçim", async () => {
    await rejects(redeemPairCode("ABCDEFGH", "x", cfg, T0), 404);
    await rejects(redeemPairCode("kısa", "x", cfg, T0), 400);
  });

  it("yanlış secret ve bilinmeyen cihaz 401", async () => {
    const d = await newDevice(U);
    await rejects(authenticateDevice(`Bearer ${d.deviceId}.yanlis`, cfg), 401);
    await rejects(authenticateDevice(`Bearer ${U}_aaaaaaaaaaaa.x`, cfg), 401);
    await rejects(authenticateDevice("Bearer saçma", cfg), 401);
    await rejects(authenticateDevice("", cfg), 401);
  });

  it("iptal: belirteç anında geçersiz; başkası iptal edemez", async () => {
    const d = await newDevice(U);
    await rejects(revokeDevice("baskasi", d.deviceId, cfg), 404);
    await revokeDevice(U, d.deviceId, cfg);
    await rejects(authenticateDevice(`Bearer ${d.token}`, cfg), 401);
  });
});

describe("companion senkron", () => {
  it("N4: tekrar senkron kopya üretmez, güncelleme yerinde; gizli başlık yazılmaz", async () => {
    const U = "userSync1";
    await seedUser(U);
    const d = await newDevice(U);
    const r1 = await ingest(d.device, history(3, 60), "sync-aaaaaaaa", cfg, T0 + MIN);
    expect(r1.count).toBe(3);
    let g = await games(U);
    expect(g.length).toBe(3);
    expect(g.every((x) => x.data.source === "companion_sync")).toBe(true);
    expect(g.find((x) => x.data.title === "Game 0").data.playtimeSeconds).toBe(3600);
    expect(JSON.stringify(g)).not.toContain("HIDDEN");

    const conn = await fsGet(`platform_connections/${U}_nintendo`, cfg);
    expect(conn.state).toBe("ready");
    expect(conn.publishedSyncId).toBe("sync-aaaaaaaa");
    expect(conn.daily.length).toBe(1);

    // aynı Idempotency-Key: yeniden yayım yok
    const dev1 = await authenticateDevice(`Bearer ${d.token}`, cfg);
    const again = await ingest(dev1, history(3, 60), "sync-aaaaaaaa", cfg, T0 + 2 * MIN);
    expect(again.idempotent).toBe(true);

    // yeni senkron (süre güncellendi): kopya yok, eski syncId temizlenir
    const r2 = await ingest(dev1, history(3, 120), "sync-bbbbbbbb", cfg, T0 + 3 * MIN);
    expect(r2.idempotent).toBe(false);
    g = await games(U);
    expect(g.length).toBe(3);
    expect(new Set(g.map((x) => x.data.syncId))).toEqual(new Set(["sync-bbbbbbbb"]));
    expect(g.find((x) => x.data.title === "Game 0").data.playtimeSeconds).toBe(7200);
  });

  it("çok sık senkron 429; boş görüntü dolu veriyi ezmez", async () => {
    const U = "userSync2";
    await seedUser(U);
    const d = await newDevice(U);
    await ingest(d.device, history(2), "sync-11111111", cfg, T0 + MIN);
    const dev = await authenticateDevice(`Bearer ${d.token}`, cfg);
    await rejects(ingest(dev, history(2, 5), "sync-22222222", cfg, T0 + MIN + 1000), 429, "too_frequent");
    await rejects(ingest(dev, history(0), "sync-33333333", cfg, T0 + 3 * MIN), 422, "empty_snapshot_rejected");
    const g = await games(U);
    expect(g.length).toBe(2); // son bilinen iyi korundu
  });

  it("platform kapsamı: epic cihazı nintendo yükü yayımlayamaz", async () => {
    const U = "userSync3";
    await seedUser(U);
    const d = await newDevice(U, "epic");
    await rejects(ingest(d.device, history(1), "sync-44444444", cfg, T0 + MIN), 422, "platform_mismatch");
    expect((await games(U, "epic")).length).toBe(0);
  });

  it("kötü Idempotency-Key ve kötü yük 4xx", async () => {
    const U = "userSync4";
    await seedUser(U);
    const d = await newDevice(U);
    await rejects(ingest(d.device, history(1), "x", cfg, T0 + MIN), 400, "bad_idempotency_key");
    await rejects(ingest(d.device, { platform: "nintendo", format: "nintendo_play_history", history: {} }, "sync-55555555", cfg, T0 + MIN), 422);
  });

  it("Epic Legendary listesi: süre null (0 değil), source companion_sync", async () => {
    const U = "userSync5";
    await seedUser(U);
    const d = await newDevice(U, "epic");
    await ingest(d.device, { platform: "epic", format: "legendary_list", games: [{ app_name: "Sug", app_title: "Epic Game", namespace: "ns-x", catalog_item_id: "c-x" }] }, "sync-66666666", cfg, T0 + MIN);
    const g = await games(U, "epic");
    expect(g.length).toBe(1);
    expect(g[0].data.playtimeSeconds).toBeNull();
  });

  it("başarım + Playnite süresi Firestore'a kaynak etiketiyle yazılır", async () => {
    const U = "userSync6";
    await seedUser(U);
    const d = await newDevice(U, "epic");
    await ingest(
      d.device,
      {
        platform: "epic",
        format: "legendary_list",
        games: [{ app_name: "Sug", app_title: "Epic Game", namespace: "ns-y", catalog_item_id: "c-y", achievements: { status: "ok", items: [{ name: "a", display_name: "A", unlocked: true, xp: 1 }, { name: "b", display_name: "B", unlocked: false, xp: 1 }] } }],
        playtimeSource: "playnite_local",
        playtime: [{ app_name: "Sug", playtime_seconds: 3600 }],
      },
      "sync-77777777",
      cfg,
      T0 + MIN
    );
    const g = await games(U, "epic");
    expect(g[0].data.playtimeSeconds).toBe(3600);
    expect(g[0].data.playtimeSource).toBe("playnite_local");
    expect(g[0].data.achievements.unlocked).toBe(1);
    expect(g[0].data.achievements.total).toBe(2);
  });

  it("silinmiş hesap: yazma 403", async () => {
    const U = "userSync6";
    await seedUser(U);
    const d = await newDevice(U);
    await fsCommit([{ type: "delete", path: `registered_users/${U}` }], cfg);
    await rejects(ingest(d.device, history(1), "sync-77777777", cfg, T0 + MIN), 403, "account_missing");
    expect((await games(U)).length).toBe(0);
  });

  it("eşzamanlı iki yayın: kopya/yarım veri kalmaz", async () => {
    const U = "userSync7";
    await seedUser(U);
    const d = await newDevice(U);
    const res = await Promise.allSettled([
      ingest(d.device, history(4), "sync-aaaa0001", cfg, T0 + MIN),
      ingest(d.device, history(4), "sync-aaaa0002", cfg, T0 + MIN),
    ]);
    expect(res.some((r) => r.status === "fulfilled")).toBe(true);
    const g = await games(U);
    const conn = await fsGet(`platform_connections/${U}_nintendo`, cfg);
    expect(g.length).toBe(4);
    expect(g.every((x) => x.data.syncId === conn.publishedSyncId)).toBe(true);
  });

  it("bağlantıyı kes: cihaz+companion verisi silinir, manuel kayıt kalır", async () => {
    const U = "userSync8";
    await seedUser(U);
    const d = await newDevice(U);
    await ingest(d.device, history(2), "sync-88888888", cfg, T0 + MIN);
    await fsCommit([{ type: "set", path: `user_platform_games/${U}/nintendo/manual1`, data: { source: "manual_import", title: "M", syncId: null } }], cfg);
    expect((await listDevices(U, "nintendo", cfg)).length).toBe(1);
    await disconnectPlatform(U, "nintendo", cfg);
    const g = await games(U);
    expect(g.map((x) => x.id)).toEqual(["manual1"]);
    expect((await listDevices(U, "nintendo", cfg)).length).toBe(0);
    expect(await fsGet(`platform_connections/${U}_nintendo`, cfg)).toBeNull();
    await rejects(authenticateDevice(`Bearer ${d.token}`, cfg), 401);
  });
});
