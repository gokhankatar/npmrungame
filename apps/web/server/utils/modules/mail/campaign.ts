/**
 * Üyelere toplu duyuru postası. Düğme yalnızca başlatır; gönderimi dakikada bir çalışan cron yapar, sayfa kapansa da sürer.
 *  ops/desktop_mail            → { status, startedAt, error }
 *  mail_sends/desktop_{uid}    → kime gitti. Göndermeden ÖNCE yazılır: yarıda kalsa da kimseye iki kez gitmez
 *  mail_optout/{uid}           → duyuru istemeyenler
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { docCommit, docGet, docList, DocError } from "../../infra/docStore";
import { createAppMailer } from "../../infra/mailer";
import { latestAppRelease } from "../connector/appRelease";
import { getUser, listUsers } from "../users/privateFields";
import { desktopMail } from "./desktopMail";

const STATE = "ops/desktop_mail";
const PREFIX = "desktop_";
/** Gmail günde 500 alıcıya izin verir; kayıt ve şifre postalarına pay kalsın. Kalanı ertesi gün kendiliğinden gider */
const DAILY = 400;
const PAUSE_MS = 1_500;
const BUDGET_MS = 40_000;
const DAY_MS = 24 * 3600_000;

type Status = "idle" | "running" | "paused" | "done";
type Send = { status: "sending" | "sent" | "failed"; atMs: number };
const sendPath = (uid: string) => `mail_sends/${PREFIX}${uid}`;
const setState = (data: { status: Status; error?: string; startedAtMs?: number }) =>
  docCommit([{ type: "set", path: STATE, data: { error: "", ...data } }]);

/* ---------- "Duyuru istemiyorum" ---------- */
function sign(uid: string) {
  const key = process.env.INTERNAL_API_KEY;
  if (!key) throw new Error("INTERNAL_API_KEY yok");
  return createHmac("sha256", key).update(`mail-optout:${uid}`).digest("base64url");
}
export const stopPath = (uid: string) => `/api/mail/unsubscribe?u=${encodeURIComponent(uid)}&t=${sign(uid)}`;

export function validStop(uid: string, token: string) {
  if (!/^[\w-]{1,128}$/.test(uid)) return false;
  const a = Buffer.from(sign(uid)), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
export const optOut = (uid: string) => docCommit([{ type: "set", path: `mail_optout/${uid}`, data: { at: new Date() } }]);

/* ---------- Alıcılar ---------- */
async function recipients() {
  const [users, sends, bannedUsers, bannedEmails, outs] = await Promise.all([
    listUsers(["email"]),
    docList("mail_sends"),
    docList("banned_users"),
    docList("banned_emails"),
    docList("mail_optout"),
  ]);
  const log = new Map(sends.filter((s) => s.id.startsWith(PREFIX)).map((s) => [s.id.slice(PREFIX.length), s.data as Send]));
  const blocked = new Set([...bannedUsers, ...outs].map((d) => d.id));
  const seen = new Set(bannedEmails.map((d) => d.id.toLowerCase()));
  const members = users.flatMap((u) => {
    const email = String(u.data.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || blocked.has(u.id) || seen.has(email)) return [];
    seen.add(email);
    return [{ uid: u.id, email }];
  });
  const rows = [...log.values()];
  return {
    pending: members.filter((m) => !log.has(m.uid)),
    sent: rows.filter((r) => r.status !== "failed").length,
    failed: [...log].filter(([, r]) => r.status === "failed").map(([uid]) => uid),
    today: rows.filter((r) => r.atMs > Date.now() - DAY_MS).length,
    optedOut: outs.length,
  };
}

export async function campaignStatus() {
  const [state, r, release] = await Promise.all([docGet(STATE), recipients(), latestAppRelease()]);
  return {
    status: (state?.status || "idle") as Status,
    error: String(state?.error || ""),
    pending: r.pending.length,
    sent: r.sent,
    failed: r.failed.length,
    optedOut: r.optedOut,
    daily: DAILY,
    /** Uygulama yayında değilken indirme sayfası boş görünür: herkese gönderim kapalı */
    released: Number(release.version?.split(".")[0] || 0) >= 1,
  };
}

/* ---------- Gönderim ---------- */
async function mailer() {
  const { transporter, from } = createAppMailer();
  const build = await desktopMail();
  return (uid: string, to: string, test = false) => {
    const mail = build(stopPath(uid));
    return transporter.sendMail({ ...mail, from: `"npmrungame" <${from}>`, to, subject: test ? `[Deneme] ${mail.subject}` : mail.subject });
  };
}

export async function sendTest(uid: string) {
  const email = String((await getUser(uid))?.email || "");
  if (!email) throw createError({ statusCode: 409, statusMessage: "no_email" });
  await (await mailer())(uid, email, true);
  return email;
}

export async function startCampaign() {
  const now = await campaignStatus();
  if (!now.released) throw createError({ statusCode: 409, statusMessage: "not_released" });
  // Gitmeyenler yeniden denenir
  const { failed } = await recipients();
  await docCommit(failed.map((uid) => ({ type: "delete" as const, path: sendPath(uid) })));
  await setState({ status: "running", startedAtMs: Date.now() });
}
export const stopCampaign = () => setState({ status: "paused" });

/** Cron: bütçe dolana kadar sıradakilere gönderir */
export async function runCampaign() {
  const running = async () => (await docGet(STATE))?.status === "running";
  if (!(await running())) return { skipped: "off" };
  const until = Date.now() + BUDGET_MS;
  const { pending, today } = await recipients();
  if (!pending.length) {
    await setState({ status: "done" });
    return { done: true };
  }
  const send = await mailer();
  let sent = 0, streak = 0;
  for (const m of pending.slice(0, Math.max(0, DAILY - today))) {
    if (Date.now() > until || !(await running())) break;
    const path = sendPath(m.uid);
    try {
      await docCommit([{ type: "set", path, data: { status: "sending", atMs: Date.now() }, mustNotExist: true }]);
    } catch (e) {
      if (e instanceof DocError && e.status === 409) continue;
      throw e;
    }
    try {
      await send(m.uid, m.email);
      sent++;
      streak = 0;
      await docCommit([{ type: "set", path, data: { status: "sent", atMs: Date.now() } }]);
    } catch (e) {
      if (e instanceof DocError) throw e;
      await docCommit([{ type: "set", path, data: { status: "failed", atMs: Date.now() } }]);
      // Tek hatalı adres gönderimi durdurmasın; art arda hata posta hesabının sorunudur
      console.error("[mail] gitmedi:", String((e as any)?.code || "bilinmiyor"));
      if (++streak >= 3) {
        await setState({ status: "paused", error: "Art arda 3 posta gitmedi, gönderim durdu." });
        break;
      }
    }
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  return { sent, left: pending.length - sent };
}
