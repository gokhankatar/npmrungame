/**
 * Site sahibine örnek e-posta: projedeki her posta türü, gerçek kalıbıyla ve örnek verilerle.
 * Alıcı hep site sahibinin kendi adresi (başkasına gitmez). Konu başında "[Deneme]" yazar.
 */
import { GIFT_REJECT_REASONS, giftRejectReason, isGiftRejectReason, type GiftRejectReasonId } from "~/utils/referral/referral";
import { createAppMailer } from "../../infra/mailer";
import { asDemo, sendFarewell, sendGiftDecision, sendGiftWarn, sendLoginCode, sendPasswordChanged, sendRegisterCode, sendResetLink } from "../auth/authMail";
import { signupMail } from "../auth/signupMail";
import { sendTest } from "./campaign";
import { contactMail } from "./contactMail";

export const MAIL_DEMO_IDS = ["register", "reset", "password_changed", "login_code", "gift_warn", "gift_approved", "gift_rejected", "farewell", "link", "desktop", "signup", "contact"] as const;
export type MailDemoId = (typeof MAIL_DEMO_IDS)[number];
export const isMailDemo = (v: unknown): v is MailDemoId => MAIL_DEMO_IDS.includes(v as MailDemoId);

/** Konuya "[Deneme]" ekleyen gönderici: hazır kalıbı olan postalar için */
async function sendRaw(to: string, mail: { subject: string; text: string; html: string; replyTo?: string }, fromName = "npmrungame") {
  const { transporter, from } = createAppMailer();
  await transporter.sendMail({ ...mail, from: `"${fromName}" <${from}>`, to, subject: `[Deneme] ${mail.subject}` });
}

/** authMail kalıpları: konuya "[Deneme]" eklenerek */
const tagged = (fn: (to: string) => Promise<unknown>, to: string) => asDemo(() => fn(to));

export async function sendMailDemo(id: MailDemoId, ownerUid: string, to: string, name: string, site: string, reason?: GiftRejectReasonId) {
  switch (id) {
    case "register":
      return tagged((t) => sendRegisterCode(t, "482917"), to);
    case "reset":
      return tagged((t) => sendResetLink(t, `${site}/auth/reset-password#deneme-baglantisi`), to);
    case "password_changed":
      return tagged((t) => sendPasswordChanged(t, { name, how: "reset", site, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36" }), to);
    case "login_code":
      return tagged((t) => sendLoginCode(t, { code: "305918", ip: "88.234.12.7", country: "TR", site, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.1 Safari/605.1.15" }), to);
    case "gift_warn":
      return tagged((t) => sendGiftWarn(t, name, site), to);
    case "gift_approved":
      return tagged((t) => sendGiftDecision(t, name, true, site), to);
    case "gift_rejected":
      return tagged((t) => sendGiftDecision(t, name, false, site, giftRejectReason(isGiftRejectReason(reason) ? reason : GIFT_REJECT_REASONS[0]!.id).text.tr), to);
    case "farewell":
      return tagged((t) => sendFarewell(t, name), to);
    case "link":
    case "desktop":
      return sendTest(id, ownerUid);
    case "signup":
      return sendRaw(to, signupMail({ id: ownerUid, data: { displayName: "Örnek Oyuncu", email: "ornek.oyuncu@example.com" } }, Date.now(), 1234));
    case "contact":
      return sendRaw(to, contactMail("Örnek Ziyaretçi", "ziyaretci@example.com", "Merhaba! Bu bir deneme iletişim mesajıdır.\nSite çok güzel olmuş, Steam bağlantısıyla ilgili bir sorum var."), "npmrungame İletişim");
  }
}
