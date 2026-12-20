import { beforeEach, describe, expect, it } from "vitest";

process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8089";
process.env.FIREBASE_PROJECT_ID = "demo-private";
const { fsCommit, fsGet } = await import("../../apps/web/server/utils/infra/firestoreAdmin");
const { fsGetUser, fsListUsers, parsePrivatePatch, syncPrivateProfile, userWriteOps } = await import(
  "../../apps/web/server/utils/modules/users/privateFields"
);
const { moveUser, restoreUser } = await import("../../apps/web/scripts/gizli-alanlari-tasi");
const { passwordChecks, isStrongPassword } = await import("../../apps/web/app/utils/auth/passwordPolicy");

const U = "user_eski_1";
const pub = () => fsGet(`registered_users/${U}`);
const priv = () => fsGet(`user_private/${U}`);

beforeEach(async () => {
  await fetch("http://127.0.0.1:8089/emulator/v1/projects/demo-private/databases/(default)/documents", { method: "DELETE" });
  await fsCommit([{ type: "set", path: `registered_users/${U}`, data: {
    uid: U, username: "ali", email: "a@x.com", phone: "1", psnAccessToken: "eskiA", psnRefreshToken: "eskiR", psnTokenExpiresAt: 5 } }]);
});

describe("gizli alanlar", () => {
  it("eski kayıt taşınmadan da okunur; yeni yer önceliklidir", async () => {
    expect((await fsGetUser(U)).psnRefreshToken).toBe("eskiR");
    await fsCommit([{ type: "set", path: `user_private/${U}`, data: { psnRefreshToken: "yeniR" } }]);
    expect((await fsGetUser(U)).psnRefreshToken).toBe("yeniR");
    const [row] = await fsListUsers(["uid", "psnRefreshToken", "psnAccessToken"]);
    expect(row.data).toEqual({ uid: U, psnRefreshToken: "yeniR", psnAccessToken: "eskiA" });
  });
  it("yazılan gizli alan eski yerinden silinir, diğerleri kalır", async () => {
    await fsCommit(userWriteOps(U, { psnAccessToken: "y", lastAchievement: { a: 1 } }));
    expect(await pub()).toEqual({ uid: U, username: "ali", email: "a@x.com", phone: "1", psnRefreshToken: "eskiR", psnTokenExpiresAt: 5, lastAchievement: { a: 1 } });
    expect(await priv()).toEqual({ psnAccessToken: "y" });
    expect(userWriteOps(U, {})).toEqual([]);
  });
  it("silinmiş üyeye gizli kayıt oluşmaz", async () => {
    await fsCommit(userWriteOps("yok_boyle_biri", { psnAccessToken: "y" })).catch(() => {});
    expect(await fsGet("user_private/yok_boyle_biri")).toBeNull();
    expect(await syncPrivateProfile("yok_boyle_biri", "x@x.com")).toBeNull();
    expect(await fsGet("user_private/yok_boyle_biri")).toBeNull();
  });
  it("kaydet / sil / e-posta eşitle", async () => {
    const r = await syncPrivateProfile(U, "yeni@x.com", { phone: "2", psnAccessToken: null, psnRefreshToken: null });
    expect(r).toEqual({ email: "yeni@x.com", phone: "2", psnTokenExpiresAt: 5 });
    expect(await pub()).toEqual({ uid: U, username: "ali", psnTokenExpiresAt: 5 });
    expect(await priv()).toEqual({ email: "yeni@x.com", phone: "2" });
  });
  it("tanımadığı alanı ve e-postayı kabul etmez", () => {
    expect(() => parsePrivatePatch({ role: "manager" })).toThrow();
    expect(() => parsePrivatePatch({ email: "x@x.com" })).toThrow();
    expect(() => parsePrivatePatch({ psnAccessToken: { a: 1 } })).toThrow();
    expect(() => parsePrivatePatch({ psnTokenExpiresAt: "5" })).toThrow();
    expect(() => parsePrivatePatch({ phone: "1".repeat(41) })).toThrow();
    expect(parsePrivatePatch({ phone: "", psnTokenExpiresAt: 5 })).toEqual({ phone: null, psnTokenExpiresAt: 5 });
  });
  it("taşıma kayıpsızdır, tekrar çalışabilir ve geri alınabilir", async () => {
    const before = await fsGetUser(U);
    const full = await pub();
    await fsCommit([{ type: "set", path: `user_private/${U}`, data: { psnAccessToken: "cronYeni" } }]);
    expect(await moveUser(U)).toBe(5);
    expect(await pub()).toEqual({ uid: U, username: "ali" });
    expect(await fsGetUser(U)).toEqual({ ...before, psnAccessToken: "cronYeni" });
    expect(await moveUser(U)).toBe(0);
    await restoreUser(U);
    expect(await pub()).toEqual({ ...full, psnAccessToken: "cronYeni" });
  });
});

describe("şifre kuralları", () => {
  it("zayıfları reddeder, güçlüyü kabul eder", () => {
    for (const p of ["", "Kısa1!", "kucukharf1!", "OzelYok123", "Password123!", "Sifre12345!", "Aaaaaaaa!", "Galatasaray1905!"])
      expect(isStrongPassword(p), p).toBe(false);
    for (const p of ["Mavi.Kedi42", "Şeker-kavunu", "Zor!Parola77x"]) expect(isStrongPassword(p), p).toBe(true);
    expect(passwordChecks("ÇOKGÜZELşey.")).toEqual({ length: true, upper: true, special: true, common: true });
  });
});
