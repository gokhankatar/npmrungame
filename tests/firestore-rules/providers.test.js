import { describe, it, expect } from "vitest";
import { EpicAdapter, assembleEpicLibrary, normalizeEpicAchievements } from "../../apps/web/shared/platforms/epic.ts";
import { NintendoAdapter, normalizeNintendoHistory } from "../../apps/web/shared/platforms/nintendo.ts";
import {
  FixtureTransport,
  HttpReadTransport,
  withRetry,
  classifyResponse,
  epicRoutes,
  EPIC_HOSTS,
} from "../../apps/web/shared/platforms/transport.ts";
import { buildSnapshotFromIngest } from "../../apps/web/shared/platforms/ingest.ts";
import { ProviderError } from "../../apps/web/shared/platforms/types.ts";

// ----------------------------- SENTETİK fixture'lar (gerçek hesap verisi değil)
const ACC = "a".repeat(32);
const rec = (ns, app, cat, name, extra = {}) => ({
  namespace: ns,
  appName: app,
  catalogItemId: cat,
  sandboxName: name,
  sandboxType: "PUBLIC",
  recordType: "APPLICATION",
  platform: ["Windows"],
  acquisitionDate: "2024-01-01T00:00:00Z",
  ...extra,
});
const page1 = {
  responseMetadata: { nextCursor: "c2" },
  records: [rec("ns1", "app1", "cat1", "codename1"), rec("ns1", "app1", "cat1", "codename1")],
};
const page2 = {
  responseMetadata: {},
  records: [
    rec("ns2", "app2", "cat2", "Game Two"),
    rec("ns2", "app2dlc", "cat2dlc", "Game Two DLC"),
    rec("ue", "ueapp", "uecat", "UE Marketplace"),
    rec("ns3", "app3", "cat3", "Mystery"), // katalog yok
    rec("ns4", "app4a", "cat4a", "Edition A"),
    rec("ns4", "app4b", "cat4b", "Edition B"),
  ],
};
const catalog = {
  cat1: { title: "Game One", keyImages: [{ type: "DieselGameBoxTall", url: "https://cdn1.epicgames.com/x/y.jpg?resize=1&w=600" }] },
  cat2: { title: "Game Two" },
  cat2dlc: { title: "DLC", mainGameItem: { id: "cat2" } },
  cat4a: { title: "Four" },
  cat4b: { title: "Four Deluxe" },
};

describe("Epic kütüphane", () => {
  it("sayfalama: yalnızca son sayfadan sonra complete", async () => {
    const t = new FixtureTransport({
      "epic.library": (a) => (a.cursor ? page2 : page1),
      "epic.playtime": () => [],
      "epic.catalog": () => catalog,
    });
    const snap = await new EpicAdapter(t, { accountId: ACC }).readGames();
    expect(snap.complete).toBe(true);
    expect(t.calls.filter((c) => c.op === "epic.library").length).toBe(2);

    // yarım kalan (ilk sayfa nextCursor ile) tamamlanmış sayılmaz
    const half = assembleEpicLibrary({ pages: [page1], playtime: [], catalog, source: "provider_api" });
    expect(half.complete).toBe(false);
  });

  it("aynı artifact tekrarı tek oyun; DLC/motor varlığı kapsam dışı; kimlikler kararlı", () => {
    const s = assembleEpicLibrary({ pages: [page1, page2], playtime: [], catalog, source: "provider_api" });
    const ids = s.records.map((g) => g.externalGameId).sort();
    expect(ids).toEqual(["ns1", "ns2", "ns3", "ns4"]);
    expect(s.coverage.excluded.dlc).toBe(1);
    expect(s.coverage.excluded.engine_asset).toBe(1);
    const again = assembleEpicLibrary({ pages: [page1, page2], playtime: [], catalog, source: "provider_api" });
    expect(again.records.map((g) => g.externalGameId)).toEqual(s.records.map((g) => g.externalGameId));
  });

  it("katalog eksik: 'unknown' sınıfı, başlığa göre birleştirme yok", () => {
    const s = assembleEpicLibrary({ pages: [page1, page2], playtime: [], catalog, source: "provider_api" });
    const m = s.records.find((g) => g.externalGameId === "ns3");
    expect(m.kind).toBe("unknown");
    const noCat = assembleEpicLibrary({ pages: [page1, page2], playtime: [], catalog: null, source: "provider_api" });
    expect(noCat.records.every((g) => g.kind === "unknown")).toBe(true);
    expect(noCat.warnings.length).toBeGreaterThan(0);
  });

  it("3600 sn = 3600; 0 bilinen, eksik bilinmeyen; çok artifact = belirsiz", () => {
    const playtime = [
      { accountId: ACC, artifactId: "app1", totalTime: 3600 },
      { accountId: ACC, artifactId: "app2", totalTime: 0 },
      { accountId: ACC, artifactId: "app4a", totalTime: 100 },
      { accountId: ACC, artifactId: "app4b", totalTime: 200 },
      { accountId: "b".repeat(32), artifactId: "app3", totalTime: 999 }, // başka hesap
    ];
    const s = assembleEpicLibrary({ pages: [page1, page2], playtime, catalog, accountId: ACC, source: "provider_api" });
    const get = (id) => s.records.find((g) => g.externalGameId === id);
    expect(get("ns1").playtimeSeconds).toBe(3600);
    expect(get("ns2").playtimeSeconds).toBe(0);
    expect(get("ns2").playtimeState).toBe("known");
    expect(get("ns3").playtimeSeconds).toBeNull();
    expect(get("ns3").playtimeState).toBe("unknown");
    expect(get("ns4").playtimeState).toBe("unknown");
    expect(get("ns4").playtimeNote).toBe("ambiguous");
    expect(s.coverage.rejected.playtime_account_mismatch).toBe(1);
    expect(get("ns1").lastPlayedDate).toBeNull(); // son oynama uydurulmaz
    expect(get("ns1").imageUrl).toBe("https://cdn1.epicgames.com/x/y.jpg"); // query atıldı
  });

  it("playtime çağrısı başarısız: yalnızca o yetenek unavailable, kütüphane yayımlanır", async () => {
    const t = new FixtureTransport({
      "epic.library": () => page2,
      "epic.playtime": () => {
        throw new ProviderError("unavailable", "x");
      },
      "epic.catalog": () => catalog,
    });
    const s = await new EpicAdapter(t, { accountId: ACC }).readGames();
    expect(s.complete).toBe(true);
    expect(s.capabilities.playtime).toBe("unavailable");
    expect(s.records.every((g) => g.playtimeState === "unavailable")).toBe(true);
  });

  it("401/403 üst katmana taşınır (sessizce yutulmaz)", async () => {
    const t = new FixtureTransport({
      "epic.library": () => page2,
      "epic.playtime": () => {
        throw new ProviderError("reauth_required", "x");
      },
    });
    await expect(new EpicAdapter(t, { accountId: ACC }).readGames()).rejects.toMatchObject({ code: "reauth_required" });
  });

  it("cursor döngüsü yakalanır", async () => {
    const t = new FixtureTransport({ "epic.library": () => ({ responseMetadata: { nextCursor: "same" }, records: [] }) });
    await expect(new EpicAdapter(t, { accountId: ACC }).readGames()).rejects.toThrow();
  });
});

describe("Epic başarımlar", () => {
  const schema = {
    status: "ok",
    data: {
      totalAchievements: 3,
      achievements: [
        { achievement: { name: "a1", hidden: false, unlockedDisplayName: "Won", lockedDisplayName: "Win", unlockedDescription: "u", lockedDescription: "l", XP: 10, tier: "bronze", rarity: { percent: 12.5 } } },
        { achievement: { name: "a2", hidden: true, unlockedDisplayName: "Secret!", lockedDisplayName: "", unlockedDescription: "ud", lockedDescription: "", XP: 50, tier: "gold", rarity: { percent: 1 } } },
        { achievement: { name: "a3", hidden: true, unlockedDisplayName: "Hidden2", lockedDisplayName: "", unlockedDescription: "d", lockedDescription: "", XP: 5, tier: "silver", rarity: { percent: 3 } } },
      ],
    },
  };
  const unlocks = { status: "ok", records: [{ totalUnlocked: 2, playerAchievements: [
    { playerAchievement: { achievementName: "a1", unlocked: true, unlockDate: "2026-05-01T10:00:00.000Z", XP: 10 } },
    { playerAchievement: { achievementName: "a2", unlocked: true, unlockDate: "2026-05-02T10:00:00.000Z", XP: 50 } },
  ] }] };

  it("XP/tarih/kilit/gizli doğru birleşir", () => {
    const s = normalizeEpicAchievements(schema, unlocks);
    expect(s.state).toBe("known");
    expect(s.total).toBe(3);
    expect(s.unlocked).toBe(2);
    const a1 = s.items.find((i) => i.id === "a1");
    expect(a1.unlocked).toBe(true);
    expect(a1.xp).toBe(10);
    expect(a1.unlockedAt).toBe("2026-05-01T10:00:00.000Z");
    expect(a1.rarityPercent).toBe(12.5);
    const a2 = s.items.find((i) => i.id === "a2");
    expect(a2.name).toBe("Secret!"); // açılmış gizli: görünür
    const a3 = s.items.find((i) => i.id === "a3");
    expect(a3.unlocked).toBe(false);
    expect(a3.name).toBeNull(); // kilitli gizli: metin yok
    expect(a3.description).toBeNull();
  });

  it("hiç oynanmamış oyun (records null): hepsi kilitli ama bilinen", () => {
    const s = normalizeEpicAchievements(schema, { status: "ok", records: null });
    expect(s.unlocked).toBe(0);
    expect(s.state).toBe("known");
  });

  it("200 + hepsi null şema = unsupported; 403/hata = unavailable (unsupported DEĞİL)", () => {
    expect(normalizeEpicAchievements({ status: "ok", data: { productId: null, achievements: null } }, { status: "ok" }).state).toBe("unsupported");
    expect(normalizeEpicAchievements({ status: "forbidden" }, { status: "ok" }).state).toBe("unavailable");
    expect(normalizeEpicAchievements({ status: "error" }, { status: "ok" }).state).toBe("unavailable");
  });

  it("unlock listesi alınamadı: kilitli UYDURULMAZ", () => {
    const s = normalizeEpicAchievements(schema, { status: "forbidden" });
    expect(s.state).toBe("unavailable");
    expect(s.unlocked).toBeNull();
    expect(s.items.every((i) => i.unlocked === null)).toBe(true);
  });
});

describe("Nintendo", () => {
  const raw = {
    playHistories: [
      { titleId: "01", titleName: "Zelda", platform: "Nintendo Switch", totalPlayedMinutes: 65, firstPlayedAt: "2017-03-03T09:00:00Z", lastPlayedAt: "2021-01-02T22:15:00Z", imageUrl: "https://example.test/z.png" },
      { titleId: "01", titleName: "Zelda", platform: "Nintendo Switch 2", totalPlayedMinutes: 0 },
      { titleId: "02", titleName: "Odd", platform: "Nintendo Wii U", totalPlayedMinutes: 10 },
      { titleId: "03", titleName: "NoMin", platform: "Nintendo Switch" },
    ],
    recentPlayHistories: [
      { playedDate: "2026-08-19", dailyPlayHistories: [{ titleId: "01", titleName: "Zelda", totalPlayedMinutes: 30 }] },
      { playedDate: "bozuk", dailyPlayHistories: [] },
    ],
    hiddenTitleList: [{ titleId: "99", titleName: "GIZLI", totalPlayedMinutes: 5 }],
  };
  const s = normalizeNintendoHistory(raw, { source: "companion_sync" });

  it("65 dk = 3900 sn; Switch ve Switch 2 ayrı kayıt", () => {
    const a = s.records.find((g) => g.externalGameId === "01" && g.system === "switch");
    const b = s.records.find((g) => g.externalGameId === "01" && g.system === "switch2");
    expect(a.playtimeSeconds).toBe(3900);
    expect(b.playtimeSeconds).toBe(0);
    expect(b.playtimeState).toBe("known");
  });

  it("bilinmeyen sistem tahmin edilmez; eksik süre unknown", () => {
    const o = s.records.find((g) => g.externalGameId === "02");
    expect(o.system).toBe("unknown");
    expect(o.systemRaw).toBe("Nintendo Wii U");
    const n = s.records.find((g) => g.externalGameId === "03");
    expect(n.playtimeSeconds).toBeNull();
    expect(n.playtimeState).toBe("unknown");
  });

  it("gizli başlıklar okunmaz; başarım unsupported", () => {
    expect(JSON.stringify(s)).not.toContain("GIZLI");
    expect(s.records[0].achievements.state).toBe("unsupported");
    expect(s.capabilities.nativeAchievements).toBe("unsupported");
  });

  it("günlük veri: tarih sadece gün, geçersiz atılır, yaşam boyu toplama eklenmez", () => {
    expect(s.daily.length).toBe(1);
    expect(s.daily[0].date).toBe("2026-08-19");
    expect(s.daily[0].seconds).toBe(1800);
    const a = s.records.find((g) => g.externalGameId === "01" && g.system === "switch");
    expect(a.playtimeSeconds).toBe(3900); // 1800 eklenmedi
    expect(s.coverage.rejected.bad_daily_date).toBe(1);
  });

  it("tarih alanları: son oynama günü UTC günü, saat uydurulmaz", () => {
    const a = s.records.find((g) => g.externalGameId === "01" && g.system === "switch");
    expect(a.lastPlayedDate).toBe("2021-01-02");
  });

  it("playHistories yoksa complete=false (boş başarı değil)", () => {
    const x = normalizeNintendoHistory({}, { source: "provider_api" });
    expect(x.complete).toBe(false);
  });

  it("adapter taşımayı kullanır", async () => {
    const t = new FixtureTransport({ "nintendo.playHistories": () => raw });
    const snap = await new NintendoAdapter(t).readGames();
    expect(snap.records.length).toBe(4);
  });
});

describe("Epic 3600 sn ve Nintendo 60 dk aynı iç değere", () => {
  it("normalize", () => {
    const e = assembleEpicLibrary({
      pages: [{ records: [rec("n", "a", "c", "x")], responseMetadata: {} }],
      playtime: [{ accountId: ACC, artifactId: "a", totalTime: 3600 }],
      catalog: { c: { title: "x" } },
      accountId: ACC,
      source: "provider_api",
    });
    const n = normalizeNintendoHistory({ playHistories: [{ titleId: "1", titleName: "x", totalPlayedMinutes: 60 }] }, { source: "provider_api" });
    expect(e.records[0].playtimeSeconds).toBe(3600);
    expect(n.records[0].playtimeSeconds).toBe(3600);
  });
});

describe("Taşıma: hata sınıfları, retry, bayrak", () => {
  it("401/403/429/5xx/challenge sınıflandırılır", () => {
    expect(classifyResponse(401, "application/json", "{}").code).toBe("reauth_required");
    expect(classifyResponse(403, "application/json", "{}").code).toBe("permission_required");
    expect(classifyResponse(429, "application/json", "{}").retryable).toBe(true);
    expect(classifyResponse(503, "application/json", "{}").retryable).toBe(true);
    // HTTP 500 + hCaptcha HTML: yeniden DENENMEZ
    const ch = classifyResponse(500, "text/html", "<html><script src='hcaptcha.com'></script></html>");
    expect(ch.code).toBe("challenge");
    expect(ch.retryable).toBe(false);
    // 200 + challenge HTML
    expect(classifyResponse(200, "text/html", "<!doctype html> captcha").code).toBe("challenge");
    expect(classifyResponse(200, "application/json", "{}")).toBeNull();
  });

  it("retry: 429'da sınırlı tekrar, 401'de asla", async () => {
    let n = 0;
    const sleeps = [];
    const ok = await withRetry(
      async () => {
        n++;
        if (n < 3) throw new ProviderError("rate_limited", "x");
        return "ok";
      },
      { sleep: async (ms) => sleeps.push(ms), random: () => 0.5 }
    );
    expect(ok).toBe("ok");
    expect(n).toBe(3);
    expect(sleeps.length).toBe(2);

    let m = 0;
    await expect(
      withRetry(async () => {
        m++;
        throw new ProviderError("reauth_required", "x");
      }, { sleep: async () => {} })
    ).rejects.toThrow();
    expect(m).toBe(1);

    let k = 0;
    await expect(
      withRetry(async () => {
        k++;
        throw new ProviderError("unavailable", "x");
      }, { retries: 2, sleep: async () => {} })
    ).rejects.toThrow();
    expect(k).toBe(3); // 1 + 2 tekrar (bütçe)
  });

  it("bayrak kapalı veya yetkili kaynak yok: HİÇ ağ çağrısı yapılmaz", async () => {
    let called = 0;
    const fetchImpl = async () => {
      called++;
      return new Response("{}", { headers: { "content-type": "application/json" } });
    };
    const off = new HttpReadTransport({ enabled: false, routes: epicRoutes, getAuthorization: async () => "Bearer x", allowedHosts: EPIC_HOSTS, fetchImpl });
    await expect(off.read("epic.library", {})).rejects.toMatchObject({ code: "permission_required" });
    const noAuth = new HttpReadTransport({ enabled: true, routes: epicRoutes, getAuthorization: null, allowedHosts: EPIC_HOSTS, fetchImpl });
    await expect(noAuth.read("epic.library", {})).rejects.toMatchObject({ code: "permission_required" });
    expect(called).toBe(0);
  });

  it("açık ve yetkili: sahte fetch ile okur; izin verilmeyen host reddedilir", async () => {
    const seen = [];
    const fetchImpl = async (url, init) => {
      seen.push({ url, method: init.method, auth: init.headers.Authorization });
      return new Response(JSON.stringify(page2), { headers: { "content-type": "application/json" } });
    };
    const t = new HttpReadTransport({ enabled: true, routes: epicRoutes, getAuthorization: async () => "Bearer test", allowedHosts: EPIC_HOSTS, fetchImpl });
    const r = await t.read("epic.library", {});
    expect(r.records.length).toBeGreaterThan(0);
    expect(seen[0].method).toBe("GET");
    const evil = new HttpReadTransport({ enabled: true, routes: { x: () => ({ method: "GET", url: "https://evil.example/x" }) }, getAuthorization: async () => "Bearer t", allowedHosts: EPIC_HOSTS, fetchImpl });
    await expect(evil.read("x", {})).rejects.toMatchObject({ code: "bad_response" });
  });

  it("403: tekrar denenmez", async () => {
    let n = 0;
    const fetchImpl = async () => {
      n++;
      return new Response("{}", { status: 403, headers: { "content-type": "application/json" } });
    };
    const t = new HttpReadTransport({ enabled: true, routes: epicRoutes, getAuthorization: async () => "Bearer t", allowedHosts: EPIC_HOSTS, fetchImpl, retry: { sleep: async () => {} } });
    await expect(t.read("epic.library", {})).rejects.toMatchObject({ code: "permission_required" });
    expect(n).toBe(1);
  });
});

describe("Companion yükü (sunucu normalize eder)", () => {
  it("Nintendo geçerli", () => {
    const r = buildSnapshotFromIngest("nintendo", {
      platform: "nintendo",
      format: "nintendo_play_history",
      history: { playHistories: [{ titleId: "1", titleName: "A", platform: "Nintendo Switch 2", totalPlayedMinutes: 2 }], hiddenTitleList: [{ titleId: "9" }] },
    });
    expect(r.ok).toBe(true);
    expect(r.snapshot.source).toBe("companion_sync");
    expect(r.snapshot.records[0].playtimeSeconds).toBe(120);
  });
  it("Epic Legendary listesi: süre bilinmiyor (0 değil)", () => {
    const r = buildSnapshotFromIngest("epic", {
      platform: "epic",
      format: "legendary_list",
      games: [{ app_name: "Sugar", app_title: "Game A", namespace: "ns-a", catalog_item_id: "cid-a" }, { app_title: "yok app_name" }],
    });
    expect(r.ok).toBe(true);
    expect(r.snapshot.records.length).toBe(1);
    expect(r.snapshot.records[0].playtimeSeconds).toBeNull();
    expect(r.snapshot.records[0].playtimeState).toBe("unknown");
    expect(r.snapshot.capabilities.playtime).toBe("unknown");
  });
  const legendaryGames = [
    { app_name: "Sug", app_title: "Game A", namespace: "ns-a", catalog_item_id: "c-a" },
    { app_name: "Cat", app_title: "Game B", namespace: "ns-b", catalog_item_id: "c-b" },
    { app_name: "Pig", app_title: "Game C", namespace: "ns-c", catalog_item_id: "c-c" },
  ];
  it("Legendary başarımları: açık/kilitli/gizli, none=unsupported, error=unavailable", () => {
    const games = structuredClone(legendaryGames);
    games[0].achievements = {
      status: "ok",
      items: [
        { name: "w", display_name: "Won", description: "d", xp: 10, unlocked: true, unlock_date: "2026-05-01 10:00:00+00:00", hidden: false, tier: "gold", rarity_percent: 5, icon_link: "https://shared-static-prod.epicgames.com/i.png?x=1" },
        { name: "l", display_name: "Locked", description: "dd", xp: 5, unlocked: false, hidden: false },
        { name: "h", display_name: "SIR", description: "SIR", xp: 50, unlocked: false, hidden: true },
        { name: "h2", display_name: "Opened secret", description: "x", xp: 1, unlocked: true, hidden: true, unlock_date: "2026-05-02T00:00:00Z" },
      ],
    };
    games[1].achievements = { status: "none" };
    games[2].achievements = { status: "error" };
    const r = buildSnapshotFromIngest("epic", { platform: "epic", format: "legendary_list", games });
    const by = Object.fromEntries(r.snapshot.records.map((g) => [g.externalGameId, g]));
    const a = by["ns-a"].achievements;
    expect(a.state).toBe("known");
    expect(a.total).toBe(4);
    expect(a.unlocked).toBe(2);
    const w = a.items.find((i) => i.id === "w");
    expect(w.unlockedAt).toBe("2026-05-01T10:00:00.000Z");
    expect(w.iconUrl).toBe("https://shared-static-prod.epicgames.com/i.png");
    expect(a.items.find((i) => i.id === "h").name).toBeNull(); // kilitli gizli: metin yok
    expect(JSON.stringify(a)).not.toContain("SIR");
    expect(a.items.find((i) => i.id === "h2").name).toBe("Opened secret");
    expect(by["ns-b"].achievements.state).toBe("unsupported");
    expect(by["ns-c"].achievements.state).toBe("unavailable");
    expect(r.snapshot.capabilities.achievements).toBe("known");
  });
  it("Playnite süresi: yalnızca eşleşen artifact, 'playnite_local' etiketli; eşleşmeyen bilinmiyor", () => {
    const r = buildSnapshotFromIngest("epic", {
      platform: "epic",
      format: "legendary_list",
      games: legendaryGames,
      playtimeSource: "playnite_local",
      playtime: [{ app_name: "Sug", playtime_seconds: 7200, last_played: "2026-11-02" }, { app_name: "Yok", playtime_seconds: 5 }],
    });
    const a = r.snapshot.records.find((g) => g.externalGameId === "ns-a");
    const b = r.snapshot.records.find((g) => g.externalGameId === "ns-b");
    expect(a.playtimeSeconds).toBe(7200);
    expect(a.playtimeSource).toBe("playnite_local");
    expect(a.lastPlayedDate).toBe("2026-11-02");
    expect(b.playtimeSeconds).toBeNull();
    expect(b.playtimeSource).toBeUndefined();
    expect(r.snapshot.warnings.some((w) => w.includes("Playnite"))).toBe(true);
    // kaynak etiketi yoksa süre dosyası kabul edilmez
    const r2 = buildSnapshotFromIngest("epic", { platform: "epic", format: "legendary_list", games: legendaryGames, playtime: [{ app_name: "Sug", playtime_seconds: 9 }] });
    expect(r2.snapshot.records.find((g) => g.externalGameId === "ns-a").playtimeSeconds).toBeNull();
  });
  it("Epic'in kendi süresi (provider): süre bilinir, son oynama bilinmez, Playnite etiketi yok", () => {
    const r = buildSnapshotFromIngest("epic", {
      platform: "epic",
      format: "legendary_list",
      games: legendaryGames,
      playtimeSource: "provider",
      playtime: [{ app_name: "Sug", playtime_seconds: 5400, last_played: "2026-11-02" }, { app_name: "Yok", playtime_seconds: 5 }],
    });
    const a = r.snapshot.records.find((g) => g.externalGameId === "ns-a");
    const b = r.snapshot.records.find((g) => g.externalGameId === "ns-b");
    expect(a.playtimeSeconds).toBe(5400);
    expect(a.playtimeSource).toBe("provider");
    expect(a.lastPlayedDate).toBeFalsy(); // Epic son oynama vermez; gelen değer yok sayılır
    expect(b.playtimeSeconds).toBeNull();
    expect(r.snapshot.capabilities.playtime).toBe("known");
    expect(r.snapshot.capabilities.lastPlayed).toBe("unsupported");
    // bilinmeyen kaynak etiketi kabul edilmez
    const r2 = buildSnapshotFromIngest("epic", { platform: "epic", format: "legendary_list", games: legendaryGames, playtimeSource: "x", playtime: [{ app_name: "Sug", playtime_seconds: 9 }] });
    expect(r2.snapshot.records.find((g) => g.externalGameId === "ns-a").playtimeSeconds).toBeNull();
  });
  it("Epic kapak: güvenli host kabul edilir (sorgu atılır), yabancı host reddedilir", () => {
    const games = structuredClone(legendaryGames);
    games[0].key_images = [
      { type: "DieselGameBox", url: "https://cdn1.epicgames.com/offer/wide.jpg?h=1" },
      { type: "DieselGameBoxTall", url: "https://cdn1.epicgames.com/offer/tall.jpg?h=2&w=3" },
    ];
    games[1].key_images = [{ type: "DieselGameBoxTall", url: "https://evil.example.com/x.jpg" }];
    const r = buildSnapshotFromIngest("epic", { platform: "epic", format: "legendary_list", games });
    const by = Object.fromEntries(r.snapshot.records.map((g) => [g.externalGameId, g]));
    expect(by["ns-a"].imageUrl).toBe("https://cdn1.epicgames.com/offer/tall.jpg");
    expect(by["ns-b"].imageUrl).toBeFalsy();
  });
  it("kötü yükler reddedilir", () => {
    expect(buildSnapshotFromIngest("epic", null).ok).toBe(false);
    expect(buildSnapshotFromIngest("epic", { platform: "nintendo" }).ok).toBe(false);
    expect(buildSnapshotFromIngest("nintendo", { platform: "nintendo", format: "x" }).ok).toBe(false);
    expect(buildSnapshotFromIngest("nintendo", { platform: "nintendo", format: "nintendo_play_history", history: {} }).ok).toBe(false);
  });
});
