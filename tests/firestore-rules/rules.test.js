import { readFileSync } from "node:fs";
import { describe, it, beforeAll, afterAll, beforeEach } from "vitest";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, addDoc, collection, getDocs, query, where, serverTimestamp,
} from "firebase/firestore";

const OWNER = "SKbks0jF2lfrh6GHBka5bi7j48f1";
const MGR = "mgr1";
const SENIOR = "senior1";
const A = "userA";
const B = "userB";

let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-npmrun",
    firestore: {
      rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"),
      host: "127.0.0.1",
      port: 8089,
    },
  });
});
afterAll(async () => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "registered_users", A), { uid: A, role: "user" });
    await setDoc(doc(db, "registered_users", B), { uid: B, phone: "eski" });
    await setDoc(doc(db, "registered_users", MGR), { uid: MGR, role: "manager" });
    await setDoc(doc(db, "registered_users", OWNER), { uid: OWNER });
    await setDoc(doc(db, "registered_users", SENIOR), { uid: SENIOR, role: "senior" });
    await setDoc(doc(db, "user_private", A), { email: "a@x.com", psnRefreshToken: "gizli" });
    await setDoc(doc(db, "recommended_games", "r1"), { name: "Game", recommender_email: "r@x.com" });
    await setDoc(doc(db, "completed_games", "g1"), { name: "Game" });
    await setDoc(doc(db, "blogs", "b1"), { title: "t" });
    await setDoc(doc(db, "user_games", A, "current_games", "x1"), { name: "G" });
    await setDoc(doc(db, "lfg_posts", A), { game: "g" });
    await setDoc(doc(db, "site_settings", "feature_announcements"), { items: [] });
    await setDoc(doc(db, "site_settings", "discover"), { x: 1 });
    await setDoc(doc(db, "user_top10_lists", A), { slug: "a", viewCount: 1, items: [] });
    await setDoc(doc(db, "banned_users", B), { reason: "x" });
    await setDoc(doc(db, "messages", "m1"), { message: "hi" });
    await setDoc(doc(db, "support_tickets", "t1"), { uid: A, text: "x" });
    await setDoc(doc(db, "registered_users", B, "notifications", "friend_request_" + A), {
      type: "friend_request", fromUid: A, read: false,
    });
  });
});

const guest = () => env.unauthenticatedContext().firestore();
const as = (uid) => env.authenticatedContext(uid).firestore();

describe("misafir", () => {
  it("kanal listesi / blog / site ayari / registered_users okuyabilir", async () => {
    await assertSucceeds(getDoc(doc(guest(), "completed_games", "g1")));
    await assertSucceeds(getDoc(doc(guest(), "blogs", "b1")));
    await assertSucceeds(getDoc(doc(guest(), "site_settings", "discover")));
    await assertSucceeds(getDocs(collection(guest(), "registered_users")));
    await assertSucceeds(getDoc(doc(guest(), "user_top10_lists", A)));
  });
  it("iletisim formu gonderebilir ama okuyamaz", async () => {
    await assertSucceeds(addDoc(collection(guest(), "messages"), {
      name: "n", email: "e", message: "m", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertFails(getDoc(doc(guest(), "messages", "m1")));
    await assertFails(addDoc(collection(guest(), "messages"), { message: "m", evil: 1 }));
  });
  it("yazamaz / lfg okuyamaz / ban listelenemez", async () => {
    await assertFails(setDoc(doc(guest(), "registered_users", A), { x: 1 }));
    await assertFails(setDoc(doc(guest(), "completed_games", "z"), { a: 1 }));
    await assertFails(getDoc(doc(guest(), "lfg_posts", A)));
    await assertFails(getDocs(collection(guest(), "banned_users")));
    await assertSucceeds(getDoc(doc(guest(), "banned_users", B)));
  });
  it("top10 sadece viewCount arttirabilir", async () => {
    await assertSucceeds(updateDoc(doc(guest(), "user_top10_lists", A), { viewCount: 2 }));
    await assertFails(updateDoc(doc(guest(), "user_top10_lists", A), { items: [1] }));
  });
});

describe("gizli alanlar", () => {
  it("user_private'a hicbir istemci erisemez (sahibi ve kanal sahibi dahil)", async () => {
    for (const db of [guest(), as(A), as(B), as(MGR), as(OWNER)]) {
      await assertFails(getDoc(doc(db, "user_private", A)));
      await assertFails(getDocs(collection(db, "user_private")));
      await assertFails(setDoc(doc(db, "user_private", A), { email: "x" }));
      await assertFails(deleteDoc(doc(db, "user_private", A)));
    }
  });
  it("gizli alan herkese acik belgeye yazilamaz, silinebilir", async () => {
    for (const f of ["email", "phone", "psnAccessToken", "psnRefreshToken", "xboxRefreshToken", "youtubeRefreshToken"]) {
      await assertFails(updateDoc(doc(as(A), "registered_users", A), { [f]: "x" }));
      await assertFails(updateDoc(doc(as(OWNER), "registered_users", A), { [f]: "x" }));
      await assertFails(setDoc(doc(as("newbie"), "registered_users", "newbie"), { uid: "newbie", [f]: "x" }));
    }
    await assertFails(updateDoc(doc(as(B), "registered_users", B), { phone: "yeni" }));
    await assertSucceeds(updateDoc(doc(as(B), "registered_users", B), { steamId: "1" }));
    await assertSucceeds(updateDoc(doc(as(B), "registered_users", B), { phone: deleteField() }));
  });
  it("onerilen oyunlari (onerenin e-postasi) yalnizca yonetim okur", async () => {
    for (const db of [guest(), as(A)]) {
      await assertFails(getDoc(doc(db, "recommended_games", "r1")));
      await assertFails(getDocs(collection(db, "recommended_games")));
    }
    await assertSucceeds(getDocs(collection(as(MGR), "recommended_games")));
  });
});

describe("normal kullanici (A)", () => {
  it("kendi dokumanini gunceller, baskasininkini degil", async () => {
    await assertSucceeds(updateDoc(doc(as(A), "registered_users", A), { steamId: "1" }));
    await assertFails(updateDoc(doc(as(A), "registered_users", B), { steamId: "1" }));
  });
  it("kendini yonetici yapamaz", async () => {
    await assertFails(updateDoc(doc(as(A), "registered_users", A), { role: "manager" }));
    await assertFails(setDoc(doc(as("newbie"), "registered_users", "newbie"), { uid: "newbie", role: "manager" }));
    await assertSucceeds(setDoc(doc(as("newbie"), "registered_users", "newbie"), { uid: "newbie", username: "n" }));
  });
  it("kendi oyun listesine yazar, baskasininkine yazamaz", async () => {
    await assertSucceeds(setDoc(doc(as(A), "user_games", A, "current_games", "n"), { name: "x" }));
    await assertFails(setDoc(doc(as(A), "user_games", B, "current_games", "n"), { name: "x" }));
    await assertSucceeds(getDoc(doc(as(A), "user_games", B, "current_games", "n")));
  });
  it("kanal listelerine yazamaz", async () => {
    await assertFails(setDoc(doc(as(A), "completed_games", "g2"), { a: 1 }));
    await assertFails(deleteDoc(doc(as(A), "blogs", "b1")));
  });
  it("lfg: kendi ilanini yazar/siler, baskasininkini yazamaz, okuyabilir", async () => {
    await assertSucceeds(setDoc(doc(as(B), "lfg_posts", B), { game: "g" }));
    await assertFails(setDoc(doc(as(B), "lfg_posts", A), { game: "g" }));
    await assertSucceeds(getDocs(collection(as(B), "lfg_posts")));
    await assertSucceeds(deleteDoc(doc(as(A), "lfg_posts", A)));
  });
  it("arkadaslik: karsi tarafin social + bildirimine kendi adina yazar", async () => {
    await assertSucceeds(setDoc(doc(as(A), "registered_users", A, "social", B), { status: "pending", initiatedBy: A }, { merge: true }));
    await assertSucceeds(setDoc(doc(as(A), "registered_users", B, "social", A), { status: "pending", initiatedBy: A }, { merge: true }));
    await assertFails(setDoc(doc(as(A), "registered_users", B, "social", "other"), { status: "x" }));
    await assertSucceeds(setDoc(doc(as(A), "registered_users", B, "notifications", "friend_request_" + A),
      { type: "friend_request", fromUid: A, read: false }, { merge: true }));
    await assertFails(setDoc(doc(as(A), "registered_users", B, "notifications", "fake"),
      { type: "friend_request", fromUid: "someoneElse" }));
  });
  it("bildirim: sahibi okur/isaretler, baskasi okuyamaz; gonderen geri cekebilir", async () => {
    const nid = "friend_request_" + A;
    await assertSucceeds(getDoc(doc(as(B), "registered_users", B, "notifications", nid)));
    await assertSucceeds(updateDoc(doc(as(B), "registered_users", B, "notifications", nid), { read: true, resolved: "accepted" }));
    await assertFails(getDoc(doc(as("stranger"), "registered_users", B, "notifications", nid)));
    await assertSucceeds(deleteDoc(doc(as(A), "registered_users", B, "notifications", nid)));
  });
  it("kendi activity alt koleksiyonu, baskasininki degil", async () => {
    await assertSucceeds(addDoc(collection(as(A), "registered_users", A, "activity"), { t: 1 }));
    await assertFails(addDoc(collection(as(A), "registered_users", B, "activity"), { t: 1 }));
  });
  it("destek/oneri: kendi uid'iyle olusturur, okuyamaz", async () => {
    await assertSucceeds(addDoc(collection(as(A), "support_tickets"), { uid: A, text: "x" }));
    await assertFails(addDoc(collection(as(A), "support_tickets"), { uid: B, text: "x" }));
    await assertFails(getDoc(doc(as(A), "support_tickets", "t1")));
  });
  it("site ayarlarina yazamaz", async () => {
    await assertFails(setDoc(doc(as(A), "site_settings", "discover"), { x: 2 }));
  });
  it("companion: c_ kayitlarina istemci yazamaz; baglanti/cihaz/eslestirme koleksiyonlari istemciye kapali", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "user_platform_games", A, "nintendo", "c_abc_1"), { title: "S", source: "companion_sync" });
      await setDoc(doc(db, "platform_connections", `${A}_nintendo`), { uid: A, state: "ready" });
      await setDoc(doc(db, "companion_devices", `${A}_x`), { uid: A, tokenHash: "h" });
      await setDoc(doc(db, "companion_pairs", "hash"), { uid: A });
    });
    const ok = { title: "T", source: "manual_import", playtimeSeconds: 1 };
    // sunucu kaydinin uzerine yazamaz / sahte c_ kaydi olusturamaz
    await assertFails(setDoc(doc(as(A), "user_platform_games", A, "nintendo", "c_abc_1"), ok));
    await assertFails(setDoc(doc(as(A), "user_platform_games", A, "nintendo", "c_new"), ok));
    // ama kendi verisini okuyup silebilir
    await assertSucceeds(getDoc(doc(as(A), "user_platform_games", A, "nintendo", "c_abc_1")));
    await assertSucceeds(deleteDoc(doc(as(A), "user_platform_games", A, "nintendo", "c_abc_1")));
    // baglanti durumu: sahibi okur, baskasi okuyamaz, kimse yazamaz
    await assertSucceeds(getDoc(doc(as(A), "platform_connections", `${A}_nintendo`)));
    await assertFails(getDoc(doc(as(B), "platform_connections", `${A}_nintendo`)));
    await assertFails(setDoc(doc(as(A), "platform_connections", `${A}_nintendo`), { uid: A, state: "ready", publishedSyncId: "x" }));
    // cihaz / eslestirme: hic kimse (sahibi dahil) okuyamaz/yazamaz
    await assertFails(getDoc(doc(as(A), "companion_devices", `${A}_x`)));
    await assertFails(setDoc(doc(as(A), "companion_devices", `${A}_y`), { uid: A, tokenHash: "x" }));
    await assertFails(getDoc(doc(as(A), "companion_pairs", "hash")));
    await assertFails(getDoc(doc(as(OWNER), "companion_devices", `${A}_x`)));
  });
  it("epic/nintendo aktarimi: sadece kendisi okur/yazar, sema zorunlu", async () => {
    const ok = { title: "Oyun", source: "manual_import", playtimeSeconds: 60 };
    await assertSucceeds(setDoc(doc(as(A), "user_platform_games", A, "epic", "g1"), ok));
    await assertSucceeds(setDoc(doc(as(A), "user_platform_games", A, "nintendo", "g1"), { ...ok, playtimeSeconds: null }));
    await assertSucceeds(getDoc(doc(as(A), "user_platform_games", A, "epic", "g1")));
    // baskasi okuyamaz/yazamaz, misafir okuyamaz
    await assertFails(getDoc(doc(as(B), "user_platform_games", A, "epic", "g1")));
    await assertFails(setDoc(doc(as(B), "user_platform_games", A, "epic", "g2"), ok));
    await assertFails(getDoc(doc(guest(), "user_platform_games", A, "epic", "g1")));
    // gecersiz sema / platform
    await assertFails(setDoc(doc(as(A), "user_platform_games", A, "epic", "g3"), { ...ok, source: "epic_api" }));
    await assertFails(setDoc(doc(as(A), "user_platform_games", A, "epic", "g3"), { ...ok, playtimeSeconds: -5 }));
    await assertFails(setDoc(doc(as(A), "user_platform_games", A, "epic", "g3"), { ...ok, title: "" }));
    await assertFails(setDoc(doc(as(A), "user_platform_games", A, "steam", "g3"), ok));
    // silme: sahibi + yonetim
    await assertSucceeds(deleteDoc(doc(as(MGR), "user_platform_games", A, "epic", "g1")));
    await assertSucceeds(deleteDoc(doc(as(A), "user_platform_games", A, "nintendo", "g1")));
  });
});

describe("yonetici", () => {
  it("kanal listelerini ve diger ayarlari yazar, duyuruyu yazamaz", async () => {
    await assertSucceeds(setDoc(doc(as(MGR), "completed_games", "g2"), { a: 1 }));
    await assertSucceeds(setDoc(doc(as(MGR), "site_settings", "discover"), { x: 2 }));
    await assertFails(setDoc(doc(as(MGR), "site_settings", "feature_announcements"), { items: [1] }));
  });
  it("role degistiremez; ban/ticket/mesaj okur", async () => {
    await assertFails(updateDoc(doc(as(MGR), "registered_users", A), { role: "manager" }));
    await assertSucceeds(updateDoc(doc(as(MGR), "registered_users", A), { banned: true }));
    await assertSucceeds(getDocs(collection(as(MGR), "banned_users")));
    await assertSucceeds(getDoc(doc(as(MGR), "support_tickets", "t1")));
    await assertSucceeds(getDoc(doc(as(MGR), "messages", "m1")));
  });
});

describe("ust yonetici (senior)", () => {
  it("yonetici yetkilerine sahip; duyuruyu yazamaz, role degistiremez", async () => {
    await assertSucceeds(setDoc(doc(as(SENIOR), "completed_games", "g3"), { a: 1 }));
    await assertSucceeds(updateDoc(doc(as(SENIOR), "registered_users", A), { banned: true }));
    await assertSucceeds(getDoc(doc(as(SENIOR), "support_tickets", "t1")));
    await assertFails(setDoc(doc(as(SENIOR), "site_settings", "feature_announcements"), { items: [1] }));
    await assertFails(updateDoc(doc(as(SENIOR), "registered_users", A), { role: "senior" }));
    await assertFails(updateDoc(doc(as(SENIOR), "registered_users", SENIOR), { role: "manager" }));
  });
  it("kendini ust yonetici yapamaz", async () => {
    await assertFails(updateDoc(doc(as(A), "registered_users", A), { role: "senior" }));
    await assertFails(setDoc(doc(as("newbie"), "registered_users", "newbie"), { uid: "newbie", role: "senior" }));
  });
});

describe("owner", () => {
  it("rol atar, duyuru yazar, her seye yazar", async () => {
    await assertSucceeds(updateDoc(doc(as(OWNER), "registered_users", A), { role: "manager" }));
    await assertSucceeds(setDoc(doc(as(OWNER), "site_settings", "feature_announcements"), { items: [1] }));
    await assertSucceeds(setDoc(doc(as(OWNER), "completed_games", "g9"), { a: 1 }));
    await assertSucceeds(setDoc(doc(as(OWNER), "banned_users", "zz"), { r: 1 }));
    await assertSucceeds(setDoc(doc(as(OWNER), "registered_users", A, "notifications", "role_manager_x"),
      { type: "role_manager", fromUid: OWNER }));
  });
});
