/**
 * Üyelere toplu duyuru postası. Düğme yalnızca başlatır; gönderimi yarım saatte bir çalışan cron yapar, sayfa kapansa da sürer.
 *  desktop: masaüstü uygulaması duyurusu, bir kez herkese.
 *  link: kaydolalı 7 günü geçmiş ve hiç platform bağlamamış üyeye hatırlatma; açık kaldıkça yeni üyelerle sürer.
 *  ops/{desktop|link}_mail     → { status, startedAt, error }
 *  mail_sends/{tür}_{uid}      → kime gitti. Göndermeden ÖNCE yazılır: yarıda kalsa da kimseye iki kez gitmez
 *  mail_optout/{uid}           → duyuru istemeyenler
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { docCommit, docGet, docList, DocError } from "../../infra/docStore";
import { createAppMailer } from "../../infra/mailer";
import { latestAppRelease } from "../connector/appRelease";
import { getUser, listUsers } from "../users/privateFields";
import { linkedAccounts } from "../play-fit/linkTokens";
import { desktopMail } from "./desktopMail";
import { linkMail } from "./linkMail";

export type CampaignKind = "desktop" | "link";
export const isCampaign = (v: unknown): v is CampaignKind => v === "desktop" || v === "link";
const statePath = (kind: CampaignKind) => `ops/${kind}_mail`;
/** Gmail günde 500 alıcıya izin verir; kayıt ve şifre postalarına pay kalsın. Kalanı ertesi gün kendiliğinden gider */
const DAILY = 400;
const PAUSE_MS = 1_500;
const BUDGET_MS = 40_000;
const DAY_MS = 24 * 3600_000;
/** Hatırlatma: üyelik bu kadar gün olunca ve Türkiye saatiyle gündüz gönderilir */
const LINK_AFTER_DAYS = 7;
const LINK_HOURS = [10, 21] as const;

type Status = "idle" | "running" | "paused" | "done";
type Send = { status: "sending" | "sent" | "failed"; atMs: number };
const sendPath = (kind: CampaignKind, uid: string) => `mail_sends/${kind}_${uid}`;
const setState = (kind: CampaignKind, data: { status: Status; error?: string; startedAtMs?: number }) =>
  docCommit([{ type: "set", path: statePath(kind), data: { error: "", ...data } }]);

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
const LINK_FIELDS = ["displayName", "username", "steamId", "psnAccountId", "psnOnlineId", "xboxXuid", "youtubeChannelId"];

async function recipients(kind: CampaignKind) {
  const link = kind === "link", prefix = `${kind}_`;
  const [users, conns, sends, bannedUsers, bannedEmails, outs] = await Promise.all([
    listUsers(["email", ...(link ? LINK_FIELDS : [])]),
    link ? docList("platform_connections", ["uid"]) : [],
    docList("mail_sends"),
    docList("banned_users"),
    docList("banned_emails"),
    docList("mail_optout"),
  ]);
  const log = new Map(sends.filter((s) => s.id.startsWith(prefix)).map((s) => [s.id.slice(prefix.length), s.data as Send]));
  const blocked = new Set([...bannedUsers, ...outs].map((d) => d.id));
  const seen = new Set(bannedEmails.map((d) => d.id.toLowerCase()));
  const synced = new Set(conns.map((c) => String(c.data.uid)));
  const oldEnough = Date.now() - LINK_AFTER_DAYS * DAY_MS;
  /** Tarihi bilinmeyen üyeye gönderilmez */
  const wanted = (u: (typeof users)[number]) =>
    !link || (Date.parse(u.createTime || "") < oldEnough && !synced.has(u.id) && !linkedAccounts(u.data, { epic: false, nintendo: false, ubisoft: false }, true).length);
  const members = users.flatMap((u) => {
    const email = String(u.data.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || blocked.has(u.id) || seen.has(email)) return [];
    seen.add(email);
    return wanted(u) ? [{ uid: u.id, email, name: String(u.data.displayName || u.data.username || "").trim() }] : [];
  });
  const rows = [...log.values()];
  return {
    pending: members.filter((m) => !log.has(m.uid)),
    sent: rows.filter((r) => r.status !== "failed").length,
    failed: [...log].filter(([, r]) => r.status === "failed").map(([uid]) => uid),
    // Günlük sınır posta hesabının: bütün duyurular birlikte sayılır
    today: sends.filter(({ data: r }) => Number(r.atMs) > Date.now() - DAY_MS).length,
    optedOut: outs.length,
  };
}

export async function campaignStatus(kind: CampaignKind) {
  const [state, r, release] = await Promise.all([docGet(statePath(kind)), recipients(kind), kind === "desktop" ? latestAppRelease() : null]);
  return {
    status: (state?.status || "idle") as Status,
    error: String(state?.error || ""),
    pending: r.pending.length,
    sent: r.sent,
    failed: r.failed.length,
    optedOut: r.optedOut,
    daily: DAILY,
    /** Uygulama yayında değilken indirme sayfası boş görünür: herkese gönderim kapalı */
    released: !release || Number(release.version?.split(".")[0] || 0) >= 1,
  };
}

/* ---------- Gönderim ---------- */
async function mailer(kind: CampaignKind) {
  const { transporter, from } = createAppMailer();
  const build = await (kind === "link" ? linkMail() : desktopMail());
  return (uid: string, to: string, name: string, test = false) => {
    const mail = build(stopPath(uid), name);
    return transporter.sendMail({ ...mail, from: `"npmrungame" <${from}>`, to, subject: test ? `[Deneme] ${mail.subject}` : mail.subject });
  };
}

export async function sendTest(kind: CampaignKind, uid: string) {
  const me = await getUser(uid), email = String(me?.email || "");
  if (!email) throw createError({ statusCode: 409, statusMessage: "no_email" });
  await (await mailer(kind))(uid, email, String(me?.displayName || me?.username || "").trim(), true);
  return email;
}

export async function startCampaign(kind: CampaignKind) {
  const now = await campaignStatus(kind);
  if (!now.released) throw createError({ statusCode: 409, statusMessage: "not_released" });
  // Gitmeyenler yeniden denenir
  const { failed } = await recipients(kind);
  await docCommit(failed.map((uid) => ({ type: "delete" as const, path: sendPath(kind, uid) })));
  await setState(kind, { status: "running", startedAtMs: Date.now() });
}
export const stopCampaign = (kind: CampaignKind) => setState(kind, { status: "paused" });

/** Cron: bütçe dolana kadar sıradakilere gönderir */
const hourInTurkey = () => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Istanbul" }).format(new Date()));

export async function runCampaign(kind: CampaignKind) {
  const running = async () => (await docGet(statePath(kind)))?.status === "running";
  if (!(await running())) return { skipped: "off" };
  if (kind === "link") {
    const hour = hourInTurkey();
    if (hour < LINK_HOURS[0] || hour >= LINK_HOURS[1]) return { skipped: "night" };
  }
  const until = Date.now() + BUDGET_MS;
  const { pending, today } = await recipients(kind);
  if (!pending.length) {
    // Hatırlatma açık kalır: sonradan 7 günü dolanlar da alır
    if (kind === "desktop") await setState(kind, { status: "done" });
    return { done: true };
  }
  const send = await mailer(kind);
  let sent = 0, streak = 0;
  for (const m of pending.slice(0, Math.max(0, DAILY - today))) {
    if (Date.now() > until || !(await running())) break;
    const path = sendPath(kind, m.uid);
    try {
      await docCommit([{ type: "set", path, data: { status: "sending", atMs: Date.now() }, mustNotExist: true }]);
    } catch (e) {
      if (e instanceof DocError && e.status === 409) continue;
      throw e;
    }
    try {
      await send(m.uid, m.email, m.name);
      sent++;
      streak = 0;
      await docCommit([{ type: "set", path, data: { status: "sent", atMs: Date.now() } }]);
    } catch (e) {
      if (e instanceof DocError) throw e;
      await docCommit([{ type: "set", path, data: { status: "failed", atMs: Date.now() } }]);
      // Tek hatalı adres gönderimi durdurmasın; art arda hata posta hesabının sorunudur
      console.error("[mail] gitmedi:", String((e as any)?.code || "bilinmiyor"));
      if (++streak >= 3) {
        await setState(kind, { status: "paused", error: "Art arda 3 posta gitmedi, gönderim durdu." });
        break;
      }
    }
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  return { sent, left: pending.length - sent };
}
