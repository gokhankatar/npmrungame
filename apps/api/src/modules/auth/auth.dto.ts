import { isStrongPassword } from "@npmrungame/shared/passwordPolicy";
import { z } from "zod";

const bad = "bad_request";
const email = z.string(bad).trim().toLowerCase().max(254, "bad_email").regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "bad_email");
/** Girişte kural aranmaz (eski şifreler çalışmalı); üst sınır sunucuyu yormaya karşı */
const oldPassword = z.string(bad).min(1, "bad_credentials").max(1024, "bad_credentials");
const newPassword = z.string(bad).max(200, "weak_password").refine(isStrongPassword, "weak_password");
const token = z.string(bad).regex(/^[A-Za-z0-9_-]{43}$/, "bad_code");
/** Site, ziyaretçinin adresini, tarayıcısını ve cihaz çerezini (tanınan cihaz için) iletir */
const device = {
  ip: z.string().max(64).default(""),
  userAgent: z.string().max(2_000).default("").transform((s) => s.slice(0, 400)),
  deviceId: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional().catch(undefined),
};

export const tokenBody = z.object({ token }, bad);
export const refreshBody = z.object({ token, ...device }, bad);
export const accessBody = z.object({ accessToken: z.string(bad).min(1, bad).max(4_096, bad) }, bad);
export const loginBody = z.object({ email, password: oldPassword, ...device }, bad);
export const codeBody = z.object({ email, ...device }, bad);
export const loginVerifyBody = z.object({ ticket: token, code: z.string(bad).trim().regex(/^\d{6}$/, "bad_code"), ...device }, bad);
export const loginResendBody = z.object({ ticket: token, ...device }, bad);
export const codeCheckBody = z.object({ email, code: z.string(bad).trim().regex(/^\d{6}$/, "bad_code"), ...device }, bad);
export const registerBody = z.object({ email, password: newPassword, ticket: token, ...device }, bad);
export const resetBody = z.object({ token, password: newPassword, ...device }, bad);
export const passwordBody = z.object({ sid: z.string(bad).max(32), current: oldPassword, next: newPassword }, bad);
export const googleBody = z.object(
  { googleId: z.string(bad).regex(/^\d{5,64}$/, bad), email, emailVerified: z.boolean(bad), name: z.string().max(200).nullable().default(null), picture: z.string().max(1000).nullable().default(null), ...device },
  bad
);
export const legacyBody = z.object({ idToken: z.string(bad).min(1, bad).max(8_192, bad), ...device }, bad);
export const handoffBody = z.object({ challenge: token }, bad);
export const handoffFinishBody = z.object({ code: token, verifier: token, ...device }, bad);
export const sidParam = z.string(bad).regex(/^[A-Za-z0-9_-]{1,32}$/, bad);
export const uidParam = z.string(bad).regex(/^[A-Za-z0-9_-]{1,128}$/, "bad_uid");

export type Device = { ip: string; userAgent: string; deviceId?: string };
