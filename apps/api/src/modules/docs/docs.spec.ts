import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { DocData, DocWrite } from "@npmrungame/shared/docs";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import type { LiveEvent, LiveService } from "../live/live.service.js";
import { commitBody, getBody } from "./docs.dto.js";
import { canRead, canWrite, cleanValue, type Who } from "./docs.rules.js";
import { capsFor, DEFAULT_ROLE_PERMS, normalizeRolePerms, ROLE_CAPS, staffKind } from "@npmrungame/shared/rolePerms";
import { checkClientWrites, DocsService } from "./docs.service.js";

const url = process.env.TEST_DATABASE_URL ?? "";
const on = /\/[a-z]+_test$/.test(url);
const dbTest = (name: string, fn: () => Promise<void>) => test(name, { skip: on ? false : "TEST_DATABASE_URL yok" }, fn);
const SERVER = { server: true } as const;
const status = (code: number) => (e: unknown) => (e as { getStatus?: () => number }).getStatus?.() === code;

let prisma: PrismaService;
let docs: DocsService;
let sent: { uids: string[]; event: LiveEvent }[] = [];
before(() => {
  if (!on) return;
  const env = { DATABASE_URL: url, OWNER_UID: "sahip" } as Env;
  prisma = new PrismaService(env);
  docs = new DocsService(prisma, { publish: async (uids: string[], event: LiveEvent) => void sent.push({ uids, event }) } as unknown as LiveService, env);
});
after(() => prisma?.$disconnect());
beforeEach(async () => {
  sent = [];
  if (on) await prisma.$executeRaw`TRUNCATE docs`;
});
const set = (path: string, data: DocData, more: object = {}): DocWrite => ({ type: "set", path, data, ...more });
const read = async (path: string) => (await docs.get(SERVER, [path]))[path]?.data;

// ---------------------------------------------------------------- kurallar
const who = (uid: string | null, role: "" | "staff" | "owner" = ""): Who => ({ uid, owner: role === "owner", caps: new Set(role === "staff" ? ROLE_CAPS : []) });
const ali = who("ali"), veli = who("veli"), guest = who(null), staff = who("yon", "staff"), owner = who("sahip", "owner");
const w = (path: string, before: DocData | null, after: DocData | null) => ({ path: path.split("/"), before, after });
const ok = (a: Who, path: string, before: DocData | null, after: DocData | null) => canWrite(a, w(path, before, after));
const sees = (a: Who, path: string, kind: "get" | "list" = "get", data: DocData | null = null) => canRead(a, { kind, path: path.split("/"), data });

test("okuma: profil herkese açık; bildirim, arkadaşlık ve platform verisi sahibine ve yönetime", () => {
  assert.ok(sees(guest, "registered_users/ali") && sees(guest, "registered_users", "list") && sees(guest, "blogs", "list"));
  for (const p of ["registered_users/ali/notifications", "registered_users/ali/social", "registered_users/ali/activity", "user_platform_games/ali/epic"]) {
    assert.deepEqual([ali, veli, guest, staff].map((a) => sees(a, p, "list")), [true, false, false, true], p);
  }
  assert.deepEqual([ali, veli, staff].map((a) => sees(a, "platform_connections/ali_epic", "get", { uid: "ali" })), [true, false, true]);
  assert.ok(!sees(ali, "platform_connections", "list"));
  for (const c of ["messages", "support_tickets", "dev_suggestions", "notifications"]) assert.deepEqual([ali, guest, staff].map((a) => sees(a, c, "list")), [false, false, true], c);
  // Eski /admin panelinin kayıtları yalnızca site sahibinin
  assert.ok(!sees(staff, "recommended_games", "list") && sees(owner, "recommended_games", "list") && !ok(staff, "blogs/x", null, {}));
  assert.ok(sees(guest, "banned_users/x") && !sees(ali, "banned_users", "list") && !sees(guest, "lfg_posts", "list"));
});

test("sunucunun kendi kayıtları tarayıcıya tamamen kapalı", () => {
  for (const c of ["ops", "user_private", "rank_scan_state", "discover_scan_state", "rank_dirty", "companion_devices", "companion_pairs", "companion_sync_logs", "play_fit", "link_rewards", "link_claims", "igdb_ttb", "quiz_games", "yok"]) {
    for (const a of [ali, staff, owner]) assert.ok(!sees(a, `${c}/x`) && !sees(a, c, "list") && !ok(a, `${c}/x`, null, { a: 1 }), c);
  }
});

test("profil: üye kendi alanlarını yazar; rol, puan ve rozet yazamaz", () => {
  const p = { uid: "ali", role: "user", username: "Ali", playerRankPoints: 5 };
  assert.ok(ok(ali, "registered_users/ali", p, { ...p, username: "Ali2" }));
  assert.ok(!ok(veli, "registered_users/ali", p, { ...p, username: "x" }) && !ok(guest, "registered_users/ali", p, { ...p, username: "x" }));
  for (const patch of [{ role: "manager" }, { playerRankPoints: 9 }, { badges: {} }, { email: "a@b.co" }, { psnAccessToken: "x" }]) assert.ok(!ok(ali, "registered_users/ali", p, { ...p, ...patch }), JSON.stringify(patch));
  assert.ok(!ok(ali, "registered_users/ali", p, { uid: "ali", role: "user", username: "Ali" }), "puanı silemez");
  assert.ok(ok(staff, "registered_users/ali", p, { ...p, username: "x" }) && !ok(staff, "registered_users/ali", p, { ...p, role: "manager" }));
  assert.ok(ok(owner, "registered_users/ali", p, { ...p, role: "manager" }) && !ok(owner, "registered_users/ali", p, { ...p, email: "a@b.co" }));
  // Eskiden kalmış gizli alan başka alan değişirken engel olmaz, silinebilir
  assert.ok(ok(ali, "registered_users/ali", { ...p, email: "e" }, { ...p, email: "e", username: "x" }) && ok(ali, "registered_users/ali", { ...p, email: "e" }, p));
});

test("profil: sıralama istatistiği ve Steam bağlantısı tarayıcıdan yazılamaz, Steam yalnızca kaldırılır", () => {
  const p = { uid: "ali", role: "user", username: "Ali", steamId: "76561198000000001" };
  assert.ok(!ok(ali, "registered_users/ali", p, { ...p, playerRankStats: { hours: 99999, platinum: 500 } }));
  assert.ok(!ok(ali, "registered_users/ali", p, { ...p, steamId: "76561198000000002" }));
  assert.ok(!ok(ali, "registered_users/ali", { uid: "ali", role: "user" }, { uid: "ali", role: "user", steamId: "76561198000000002" }));
  assert.ok(!ok(ali, "registered_users/ali", null, { uid: "ali", steamId: "76561198000000002" }));
  const { steamId: _gone, ...unlinked } = p;
  assert.ok(ok(ali, "registered_users/ali", p, unlinked));
  assert.ok(ok(ali, "registered_users/ali", p, { ...p, username: "Ali Veli" }));
});

test("yeni hesap: yalnızca kendi kimliğiyle, yönetici olarak açılamaz", () => {
  assert.ok(ok(ali, "registered_users/ali", null, { uid: "ali", role: "user" }) && ok(ali, "registered_users/ali", null, { uid: "ali" }));
  assert.ok(!ok(ali, "registered_users/veli", null, { uid: "veli" }) && !ok(ali, "registered_users/ali", null, { role: "admin" }) && !ok(ali, "registered_users/ali", null, { badgeXp: 9 }));
});

test("arkadaşlık: isteği gönderen yazar, yalnızca alan kabul eder, kimse kendini arkadaş yapamaz", () => {
  const mine = "registered_users/ali/social/veli", theirs = "registered_users/veli/social/ali";
  const pend = { status: "pending", initiatedBy: "ali" }, acc = { status: "accepted", initiatedBy: "ali" };
  assert.ok(ok(ali, mine, null, pend) && ok(ali, theirs, null, pend));
  assert.ok(!ok(ali, mine, null, acc) && !ok(ali, theirs, null, acc), "istek olmadan kabul");
  assert.ok(!ok(ali, mine, pend, acc) && !ok(ali, theirs, pend, acc), "kendi isteğini kabul");
  assert.ok(ok(veli, theirs, pend, acc) && ok(veli, mine, pend, acc));
  assert.ok(!ok(veli, theirs, pend, { status: "accepted", initiatedBy: "veli" }));
  assert.ok(!ok(who("can"), mine, null, { status: "pending", initiatedBy: "can" }) && !ok(ali, "registered_users/ali/social/ali", null, pend));
  assert.ok(!ok(ali, mine, acc, pend), "arkadaşlık yeniden isteğe dönmez");
  assert.ok(ok(ali, mine, acc, null) && ok(ali, theirs, acc, null) && !ok(who("can"), mine, acc, null));
});

test("bildirim: başkasına yalnızca kendi adına gönderilir", () => {
  const p = "registered_users/veli/notifications/x";
  assert.ok(ok(ali, p, null, { fromUid: "ali" }) && !ok(ali, p, null, { fromUid: "can" }) && !ok(guest, p, null, { fromUid: "" }));
  assert.ok(ok(veli, p, { fromUid: "ali" }, { fromUid: "ali", read: true }) && !ok(ali, p, { fromUid: "can" }, null) && ok(veli, p, { fromUid: "can" }, null));
});

test("Top 10: başkası yalnızca sayacı bir artırır", () => {
  const p = "user_top10_lists/ali", d = { uid: "ali", viewCount: 3, title: "t" };
  assert.ok(ok(guest, p, d, { ...d, viewCount: 4 }) && !ok(guest, p, d, { ...d, viewCount: 5 }) && !ok(veli, p, d, { ...d, viewCount: 4, title: "x" }) && !ok(veli, p, d, null) && ok(ali, p, d, { ...d, title: "y" }));
});

test("iletişim formu, destek, öneri, ayar ve ban", () => {
  assert.ok(ok(guest, "messages/1", null, { name: "a", message: "m" }) && !ok(guest, "messages/1", null, { message: "m", x: 1 }) && !ok(guest, "messages/1", null, { message: "a".repeat(5001) }) && !ok(ali, "messages/1", { message: "m" }, null));
  const stars = (n: unknown, uid = "ali") => ({ uid, stars: n });
  assert.ok(ok(ali, "app_ratings/ali", null, stars(5)) && !ok(ali, "app_ratings/veli", null, stars(5, "veli")) && !ok(ali, "app_ratings/ali", null, stars(6)) && !ok(ali, "app_ratings/ali", null, stars("5")) && !ok(guest, "app_ratings/ali", null, stars(5)));
  assert.ok(ok(ali, "support_tickets/1", null, { uid: "ali" }) && !ok(ali, "support_tickets/1", null, { uid: "veli" }) && !ok(ali, "support_tickets/1", { uid: "ali" }, null) && ok(staff, "support_tickets/1", { uid: "ali" }, null));
  assert.ok(ok(staff, "site_settings/discover", null, {}) && !ok(staff, "site_settings/feature_announcements", null, {}) && ok(owner, "site_settings/feature_announcements", null, {}) && !ok(ali, "site_settings/discover", null, {}));
  assert.ok(ok(staff, "banned_users/x", null, {}) && !ok(ali, "banned_users/ali", {}, null));
});

test("elle eklenen platform oyunu: yalnızca kendine, eşitlemeden gelen kaydın üstüne değil", () => {
  const g = { source: "manual_import", title: "Oyun", playtimeSeconds: 5 };
  assert.ok(ok(ali, "user_platform_games/ali/epic/x", null, g) && !ok(ali, "user_platform_games/ali/epic/c_x", null, g) && !ok(ali, "user_platform_games/ali/steam/x", null, g));
  assert.ok(!ok(ali, "user_platform_games/veli/epic/x", null, g) && !ok(ali, "user_platform_games/ali/epic/x", null, { ...g, source: "companion_sync" }) && !ok(ali, "user_platform_games/ali/epic/x", null, { ...g, title: "" }));
});

test("gelen veri: bozuk yol, sahte tarih, gizli işaret ve sunucu kimliği geçmez", () => {
  const body = (writes: unknown, as: unknown = { uid: "ali" }) => commitBody.safeParse({ as, writes }).success;
  assert.ok(body([set("a/b", { x: 1 })]) && !body([set("a", {})]) && !body([set("a/../b/c", {})]) && !body([set("a//b", {})]) && !body([]) && !body([set("a/b", {}, { mask: ["__proto__.x"] })]));
  assert.ok(!getBody.safeParse({ as: {}, paths: ["a/b"] }).success && !getBody.safeParse({ as: { server: true, uid: "x" }, paths: ["a/b"] }).success);
  for (const v of [{ $ts: "dün" }, { $ts: "2026-12-20" }, { $x: 1 }, { $op: "del" }, { $op: "now", a: 1 }, { "": 1 }, Infinity]) assert.ok(!cleanValue(v), JSON.stringify(v));
  for (const v of [{ $ts: "2026-12-20T10:00:00.000Z" }, { $op: "now" }, { $op: "union", values: ["a"] }, { a: [1, null, { b: true }] }]) assert.ok(cleanValue(v), JSON.stringify(v));
  assert.throws(() => checkClientWrites([set("a/b", { x: 1 }, { ifRev: "1" })]));
});

// ---------------------------------------------------------------- veritabanı
dbTest("yazma: maskeli, iç alan, silme, tarih ve listeye ekleme", async () => {
  await docs.commit(SERVER, [set("ops/a", { n: 1, m: { x: 1, y: 2 }, arr: ["a"] })]);
  await docs.commit(SERVER, [set("ops/a", { m: { x: 9 }, arr: { $op: "union", values: ["a", "b"] }, t: { $op: "now" } }, { mask: ["m.x", "m.y", "arr", "t", "n"] })]);
  const d = (await read("ops/a"))!;
  assert.deepEqual({ ...d, t: 0 }, { m: { x: 9 }, arr: ["a", "b"], t: 0 });
  assert.ok(Math.abs(Date.parse((d["t"] as { $ts: string }).$ts) - Date.now()) < 5000);
  await docs.commit(SERVER, [set("ops/a", { z: 1 })]);
  assert.deepEqual(await read("ops/a"), { z: 1 });
  await docs.commit(SERVER, [set("ops/a", { "k.l": 1 }, { mask: ["`k.l`"] })]);
  assert.deepEqual(await read("ops/a"), { z: 1, "k.l": 1 });
});

dbTest("koşullar: var/yok/değişmiş; biri tutmazsa hiçbiri yazılmaz", async () => {
  await docs.commit(SERVER, [set("ops/a", { n: 1 })]);
  const rev = (await docs.get(SERVER, ["ops/a"]))["ops/a"]!.rev;
  await assert.rejects(docs.commit(SERVER, [set("ops/b", {}), set("ops/a", {}, { mustNotExist: true })]), status(409));
  await assert.rejects(docs.commit(SERVER, [set("ops/b", {}), set("ops/yok", {}, { mustExist: true, mask: [] })]), status(404));
  assert.equal(await read("ops/b"), undefined);
  await docs.commit(SERVER, [set("ops/a", { n: 1 }, { ifRev: rev })]);
  await assert.rejects(docs.commit(SERVER, [set("ops/a", { n: 3 }, { ifRev: rev })]), status(409));
  await docs.commit(SERVER, [{ type: "delete", path: "ops/a", mustExist: true }]);
  await assert.rejects(docs.commit(SERVER, [{ type: "delete", path: "ops/a", mustExist: true }]), status(404));
});

dbTest("aynı anda yazanlar birbirini ezmez; kilit için yalnızca biri kazanır", async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) => docs.commit(SERVER, [set("ops/a", { [`f${i}`]: i }, { mask: [`f${i}`] })])));
  assert.equal(Object.keys((await read("ops/a"))!).length, 20);
  const won = await Promise.allSettled(Array.from({ length: 10 }, () => docs.commit(SERVER, [set("ops/kilit", {}, { mustNotExist: true })])));
  assert.equal(won.filter((r) => r.status === "fulfilled").length, 1);
});

dbTest("sorgu: süzme, sıralama, sınır, alan seçme ve sayma", async () => {
  const at = (s: string) => ({ $ts: `2026-12-${s}T00:00:00.000Z` });
  await docs.commit(SERVER, [set("blogs/a", { n: 1, t: at("01"), s: "x" }), set("blogs/b", { n: 3, t: at("03"), s: "y" }), set("blogs/c", { n: 2, t: at("02"), s: "x" }), set("blogs/d", { s: "x" })]);
  const ids = async (q: object) => (await docs.list({ uid: null }, { collection: "blogs", ...q })).map((r) => r.id).join("");
  assert.equal(await ids({}), "abcd");
  assert.equal(await ids({ where: [{ field: "s", op: "==", value: "x" }] }), "acd");
  assert.equal(await ids({ where: [{ field: "n", op: ">=", value: 2 }], orderBy: { field: "n", dir: "desc" } }), "bc");
  assert.equal(await ids({ orderBy: { field: "t", dir: "desc" }, limit: 2 }), "bc");
  assert.deepEqual((await docs.list(SERVER, { collection: "blogs", fields: ["n"], limit: 1 }))[0]!.data, { n: 1 });
  assert.deepEqual([await docs.count(SERVER, { collection: "blogs" }), await docs.count(SERVER, { collection: "blogs", where: [{ field: "s", op: "==", value: "x" }] })], [4, 3]);
});

dbTest("kurallar veritabanındaki rolle uygulanır; arkadaşlık iki tarafa anında haber verir", async () => {
  // Yetki tablosu da veritabanından okunur (varsayılanda yöneticiye mesaj kutusu kapalı; burada açılıyor)
  await docs.commit(SERVER, [
    set("registered_users/yon", { role: "manager" }),
    set("registered_users/ali", { role: "user" }),
    set("ops/role_permissions", { manager: { "messages.read": true } }),
  ]);
  await assert.rejects(docs.list({ uid: "ali" }, { collection: "messages" }), status(403));
  assert.deepEqual(await docs.list({ uid: "yon" }, { collection: "messages" }), []);
  await assert.rejects(docs.commit({ uid: "ali" }, [set("registered_users/ali", { role: "manager" }, { mask: ["role"] })]), status(403));
  const pend = { status: "pending", initiatedBy: "ali" };
  await docs.commit({ uid: "ali" }, [set("registered_users/ali/social/veli", pend), set("registered_users/veli/social/ali", pend)]);
  assert.deepEqual(sent.map((s) => [s.uids.sort(), s.event.type]), [[["ali", "veli"], "inbox"]]);
  // Hiçbir şey değişmeyen yazma haber yollamaz
  await docs.commit({ uid: "ali" }, [set("registered_users/ali/social/veli", pend)]);
  assert.equal(sent.length, 1);
  await assert.rejects(docs.get({ uid: "ali" }, ["registered_users/ali", "registered_users/veli/social/ali"]), status(403));
});

dbTest("büyük toplu yazma", async () => {
  await docs.commit(SERVER, Array.from({ length: 500 }, (_, i) => set(`user_platform_games/ali/epic/c_${i}`, { title: "t".repeat(500), i })));
  assert.equal(await docs.count(SERVER, { collection: "user_platform_games/ali/epic" }), 500);
  await assert.rejects(docs.commit(SERVER, [set("ops/a", { s: "a".repeat(1_000_001) })]), status(400));
});

// ---------------------------------------------------------------- rol yetkileri
test("rol yetkileri: varsayılanlar, okuma/yazma ayrımı ve kapatılan yetki api'de de kapanır", () => {
  assert.equal(staffKind("yönetici"), "manager");
  assert.equal(staffKind("senior"), "senior");
  assert.equal(staffKind("user"), null);
  assert.equal(staffKind("owner"), null, "owner bir rol değeri değil, sabit kimlik");
  assert.deepEqual(capsFor("user", DEFAULT_ROLE_PERMS), []);
  assert.ok(!capsFor("manager", DEFAULT_ROLE_PERMS).includes("page.traffic") && capsFor("senior", DEFAULT_ROLE_PERMS).includes("page.traffic"));

  // Eski tek anahtar okuma ve yazmaya geçer; bilinmeyen anahtar yok sayılır
  const perms = normalizeRolePerms({ manager: { ban: false, support: true, "suggestions.read": true, "members.write": true, bozuk: true }, senior: "x" });
  assert.equal(perms.manager.ban, false);
  assert.ok(perms.manager["support.read"] && perms.manager["support.write"]);
  assert.ok(perms.manager["suggestions.read"] && !perms.manager["suggestions.write"]);
  assert.equal(perms.manager.emails, false, "kayıtta olmayan yetki varsayılana döner (kapalı)");
  // Varsayılan: yalnızca ekranı olan işler açık
  for (const k of ["manager", "senior"] as const) {
    const on = capsFor(k, DEFAULT_ROLE_PERMS);
    assert.ok(on.includes("page.roadmap") && on.includes("discover"), k);
    for (const c of ["members.read", "members.write", "ban", "emails", "notifications", "messages.read", "support.read", "suggestions.read", "page.players"] as const) assert.ok(!on.includes(c), `${k} ${c}`);
  }
  assert.deepEqual(perms.senior, DEFAULT_ROLE_PERMS.senior);

  const mgr: Who = { uid: "yon", owner: false, caps: new Set(capsFor("manager", perms)) };
  assert.ok(!ok(mgr, "banned_users/x", null, {}) && !sees(mgr, "banned_users", "list"));
  // Okur ama işaretleyemez
  assert.ok(sees(mgr, "dev_suggestions", "list") && !ok(mgr, "dev_suggestions/1", { uid: "ali", status: "new" }, { uid: "ali", status: "read" }));
  // Öneriyi yalnızca owner siler; yazma yetkili rol bile silemez
  const writer: Who = { uid: "yon", owner: false, caps: new Set(["suggestions.read", "suggestions.write"]) };
  assert.ok(ok(writer, "dev_suggestions/1", { uid: "ali", status: "new" }, { uid: "ali", status: "read" }));
  assert.ok(!ok(writer, "dev_suggestions/1", { uid: "ali" }, null) && !ok(ali, "dev_suggestions/1", { uid: "ali" }, null));
  assert.ok(ok(owner, "dev_suggestions/1", { uid: "ali" }, null));
  assert.ok(sees(mgr, "support_tickets", "list") && ok(mgr, "support_tickets/1", { uid: "ali" }, null));
  const reader: Who = { uid: "yon", owner: false, caps: new Set(["members.read"]) };
  assert.ok(sees(reader, "registered_users/ali/notifications", "list") && !ok(reader, "registered_users/ali/notifications/n1", { fromUid: "x" }, null));
  assert.ok(!ok(reader, "registered_users/ali", { uid: "ali" }, { uid: "ali", username: "x" }));
  assert.ok(ok(mgr, "registered_users/ali", { uid: "ali" }, { uid: "ali", username: "x" }));
  // Rol, yetkiden bağımsız: yönetici kimsenin rolünü değiştiremez
  assert.ok(!ok(mgr, "registered_users/ali", { uid: "ali", role: "user" }, { uid: "ali", role: "senior" }));
  assert.ok(!ok(mgr, "site_settings/product_roadmap", null, {}) && !ok(mgr, "site_settings/dashboard_spotlight", null, {}) && ok(mgr, "site_settings/discover", null, {}));
  // Mesaj: okumak ve silmek ayrı
  const msgReader: Who = { uid: "yon", owner: false, caps: new Set(["messages.read"]) };
  assert.ok(sees(msgReader, "messages", "list") && !ok(msgReader, "messages/m1", { message: "x" }, null));
});
