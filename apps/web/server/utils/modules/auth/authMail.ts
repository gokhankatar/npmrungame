import { AsyncLocalStorage } from "node:async_hooks";
import { createAppMailer } from "../../infra/mailer";

import { deviceOf } from "~/utils/auth/deviceName";
import { GIFT_GAMES } from "~/utils/referral/referral";

/** Görseller her zaman canlı siteden (yerelde gönderilen deneme postasında da görünsün) */
const BRAND = "https://www.npmrungame.com";
const LOGO = `${BRAND}/media/brand/oyuntakip-logo.png`;

/**
 * Ortak e-posta kalıbı. Tablolarla kurulu: Gmail, Outlook ve telefon uygulamaları div düzenini bozabiliyor.
 * `hero`: başlığın altında tam genişlik bir şerit (ör. kampanya oyunları).
 */
const layout = (title: string, body: string, opts: { hero?: string; accent?: string } = {}) => {
  const accent = opts.accent || "#22c55e";
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"></head>
  <body style="margin:0;padding:0;background:#070b14">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#070b14;padding:28px 12px;font-family:Montserrat,Segoe UI,Arial,sans-serif">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#0f1626;border-radius:20px;overflow:hidden;border:1px solid rgba(105,240,174,.22)">
        <tr><td style="padding:22px 24px;background:#0b2a1c;background-image:linear-gradient(135deg,#0b3b26 0%,#0f1626 70%);border-bottom:2px solid ${accent}">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="padding-right:14px"><img src="${LOGO}" width="56" height="56" alt="Oyun Takip" style="display:block;border-radius:50%;border:2px solid rgba(105,240,174,.5)"></td>
            <td>
              <div style="font-size:19px;font-weight:900;letter-spacing:.04em;color:#ffffff">OYUN TAKİP</div>
              <div style="font-size:12px;font-weight:700;letter-spacing:.08em;color:#69f0ae;text-transform:uppercase">npmrungame · ${title}</div>
            </td>
          </tr></table>
        </td></tr>
        ${opts.hero ? `<tr><td style="padding:0">${opts.hero}</td></tr>` : ""}
        <tr><td style="padding:26px 24px 8px;font-size:15px;line-height:1.6;color:#cbd5e1">${body}</td></tr>
        <tr><td style="padding:18px 24px 24px">
          <div style="border-top:1px solid rgba(148,163,184,.18);padding-top:14px;font-size:12px;line-height:1.6;color:#64748b;text-align:center">
            <a href="${BRAND}" style="color:#69f0ae;text-decoration:none;font-weight:700">npmrungame.com</a> · Oyunlarını takip et, rozet kazan, arkadaşlarınla yarış<br>
            Bu e-postayı npmrungame hesabınla ilgili bir işlem olduğu için aldın.
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`;
};
const small = (text: string) => `<p style="margin:18px 0 0;font-size:12px;color:#94a3b8">${text}</p>`;
const button = (href: string, label: string, color = "#22c55e") =>
  `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:6px auto 4px"><tr><td style="border-radius:999px;background:${color}"><a href="${href}" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:800;color:#04140c;text-decoration:none;border-radius:999px">${label}</a></td></tr></table>`;

/** Kampanya oyunları: üç kapak yan yana, altında "kazanan birini seçer" */
const giftHero = () => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a101d">
    <tr><td style="padding:18px 18px 6px;text-align:center;font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#fbbf24">🎁 Oyun hediyesi kampanyası</td></tr>
    <tr><td style="padding:6px 14px 4px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        ${GIFT_GAMES.map((g) => `<td width="33%" style="padding:4px;vertical-align:top;text-align:center">
          <img src="${g.cover}" alt="${g.name}" width="150" style="display:block;width:100%;max-width:150px;height:auto;margin:0 auto;border-radius:12px;border:1px solid rgba(255,255,255,.12)">
          <div style="padding-top:6px;font-size:11px;font-weight:700;color:#e2e8f0;line-height:1.3">${g.name}</div>
        </td>`).join("")}
      </tr></table>
    </td></tr>
    <tr><td style="padding:4px 18px 16px;text-align:center;font-size:12px;color:#94a3b8">Kampanya sonunda birinci olan bu üç oyundan birini seçer</td></tr>
  </table>`;

/** Site sahibinin deneme gönderimi (mailDemo): konu başına "[Deneme]" eklenir */
const demo = new AsyncLocalStorage<boolean>();
export const asDemo = <T>(fn: () => Promise<T>) => demo.run(true, fn);

async function send(to: string, mail: { subject: string; text: string; html: string }) {
  const { transporter, from } = createAppMailer();
  await transporter.sendMail({ from: `"npmrungame" <${from}>`, to, ...mail, subject: demo.getStore() ? `[Deneme] ${mail.subject}` : mail.subject });
}

export const sendRegisterCode = (to: string, code: string) =>
  send(to, {
    subject: `${code} — npmrungame kayıt doğrulama kodu`,
    text: `Kayıt doğrulama kodun: ${code}\n\nKod 10 dakika geçerlidir. Bu isteği sen yapmadıysan bu maili yok say.`,
    html: layout(
      "kayıt doğrulama",
      `<p style="margin:0 0 12px">Hesap oluşturmak için doğrulama kodun:</p>
       <p style="margin:0;font-size:32px;letter-spacing:.28em;font-weight:800;color:#69f0ae;text-align:center">${code}</p>
       ${small("Kod <strong>10 dakika</strong> geçerlidir. Bu isteği sen yapmadıysan maili yok say.")}`
    ),
  });

export const sendResetLink = (to: string, link: string) =>
  send(to, {
    subject: "npmrungame şifreni yenile",
    text: `Yeni şifre belirlemek için bu bağlantıyı aç:\n${link}\n\nBağlantı 1 saat geçerlidir ve bir kez kullanılır. Bu isteği sen yapmadıysan bu maili yok say; şifren değişmez.`,
    html: layout(
      "şifre yenileme",
      `<p style="margin:0 0 18px">Yeni şifre belirlemek için düğmeye bas:</p>
       <p style="margin:0;text-align:center"><a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:99px;background:#22c55e;color:#04140c;font-weight:800;text-decoration:none">Yeni şifre belirle</a></p>
       ${small("Bağlantı <strong>1 saat</strong> geçerlidir ve bir kez kullanılır. Bu isteği sen yapmadıysan maili yok say; şifren değişmez.")}`
    ),
  });

/**
 * Şifre değişti bildirimi: sıfırlama bağlantısıyla (`reset`) ya da hesap ayarlarından (`change`).
 * Değişikliği sahibi yapmadıysa hemen yeni şifre alsın diye "şifremi unuttum" düğmesi var.
 */
export const sendPasswordChanged = (to: string, opts: { name?: string; how: "reset" | "change"; site: string; userAgent?: string; at?: number }) => {
  const at = new Date(opts.at ?? Date.now()).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "long", timeStyle: "short" });
  const k = deviceOf(opts.userAgent || "");
  const device = [k.os, k.app ? "npmrungame uygulaması" : k.browser].filter(Boolean).join(" · ") || "Bilinmeyen cihaz";
  const hello = opts.name ? `Merhaba ${opts.name},` : "Merhaba,";
  const signedOut = opts.how === "reset" ? "Güvenliğin için bütün cihazlardaki oturumların kapatıldı; yeni şifrenle tekrar giriş yapabilirsin." : "Güvenliğin için öteki cihazlardaki oturumların kapatıldı; bu cihazda açık kaldı.";
  const forgot = `${opts.site}/auth/forgot-password`;
  return send(to, {
    subject: "npmrungame şifren değiştirildi",
    text: `${hello}\n\nnpmrungame hesabının şifresi başarıyla değiştirildi.\n\nZaman: ${at} (TSİ)\nCihaz: ${device}\n\n${signedOut}\n\nBu değişikliği sen yapmadıysan hemen yeni şifre belirle: ${forgot}\nArdından bu e-postayı yanıtlayarak bize haber ver.\n\nnpmrungame`,
    html: layout(
      "şifre değişti",
      `<p style="margin:0 0 12px">${opts.name ? `Merhaba <strong style="color:#ffffff">${esc(opts.name)}</strong>,` : "Merhaba,"}</p>
       <p style="margin:0 0 16px">npmrungame hesabının şifresi <strong style="color:#69f0ae">başarıyla değiştirildi</strong> ✅</p>
       <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-radius:12px;background:#151d30">
         <tr><td style="padding:12px 14px 4px;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8">Zaman</td><td style="padding:12px 14px 4px;text-align:right;color:#e2e8f0;font-weight:700">${esc(at)}</td></tr>
         <tr><td style="padding:4px 14px 12px;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8">Cihaz</td><td style="padding:4px 14px 12px;text-align:right;color:#e2e8f0;font-weight:700">${esc(device)}</td></tr>
       </table>
       <p style="margin:0 0 18px">${signedOut}</p>
       <div style="margin:0 0 16px;padding:12px 14px;border-radius:12px;background:#2a1215;border-left:3px solid #f87171">
         <strong style="color:#fca5a5">Bu değişikliği sen yapmadıysan</strong> hemen yeni şifre belirle, ardından bu e-postayı yanıtlayarak bize haber ver.
       </div>
       ${button(forgot, "Yeni şifre belirle", "#f87171")}
       ${small("Değişikliği sen yaptıysan başka bir şey yapmana gerek yok.")}`,
      { accent: "#38bdf8" }
    ),
  });
};

/** "Türkiye" gibi; bilinmiyorsa boş */
const countryName = (code: string) => {
  try {
    return code ? new Intl.DisplayNames(["tr"], { type: "region" }).of(code) || code : "";
  } catch {
    return code;
  }
};

/**
 * Tanınmayan cihaz ya da yeni ülkeden giriş: 6 haneli kod, giriş yapanın IP'si, konumu ve cihazı.
 * Giriş bu kod girilmeden açılmaz; sahibi değilse şifresini değiştirsin diye düğme var.
 */
export const sendLoginCode = (to: string, opts: { code: string; ip: string; country: string; userAgent?: string; site: string; at?: number }) => {
  const at = new Date(opts.at ?? Date.now()).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "long", timeStyle: "short" });
  const k = deviceOf(opts.userAgent || "");
  const device = [k.os, k.app ? "npmrungame uygulaması" : k.browser].filter(Boolean).join(" · ") || "Bilinmeyen cihaz";
  const place = countryName(opts.country) || "Bilinmiyor";
  const ip = opts.ip || "Bilinmiyor";
  const forgot = `${opts.site}/auth/forgot-password`;
  const row = (label: string, value: string, last = false) =>
    `<tr><td style="padding:${last ? "4px 14px 12px" : "4px 14px"};font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8">${label}</td><td style="padding:${last ? "4px 14px 12px" : "4px 14px"};text-align:right;color:#e2e8f0;font-weight:700">${esc(value)}</td></tr>`;
  return send(to, {
    subject: `${opts.code} — npmrungame giriş doğrulama kodu`,
    text: `Hesabına yeni bir cihazdan ya da farklı bir konumdan giriş yapılıyor.

Doğrulama kodun: ${opts.code}

Konum: ${place}
IP adresi: ${ip}
Cihaz: ${device}
Zaman: ${at} (TSİ)

Kod 10 dakika geçerlidir. Giriş yapan sen değilsen kodu kimseyle paylaşma ve hemen şifreni değiştir: ${forgot}

npmrungame`,
    html: layout(
      "giriş doğrulama",
      `<p style="margin:0 0 12px">Hesabına <strong style="color:#ffffff">yeni bir cihazdan</strong> ya da <strong style="color:#ffffff">farklı bir konumdan</strong> giriş yapılıyor. Sen isen girişi bu kodla tamamla:</p>
       <p style="margin:0 0 16px;font-size:32px;letter-spacing:.28em;font-weight:800;color:#69f0ae;text-align:center">${opts.code}</p>
       <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-radius:12px;background:#151d30">
         <tr><td colspan="2" style="height:8px"></td></tr>
         ${row("Konum", place)}${row("IP adresi", ip)}${row("Cihaz", device)}${row("Zaman", `${at} (TSİ)`, true)}
       </table>
       <div style="margin:0 0 16px;padding:12px 14px;border-radius:12px;background:#2a1215;border-left:3px solid #f87171">
         <strong style="color:#fca5a5">Giriş yapan sen değilsen</strong> kodu kimseyle paylaşma. Şifren başkasının elinde olabilir: hemen değiştir.
       </div>
       ${button(forgot, "Şifremi değiştir", "#f87171")}
       ${small("Kod <strong>10 dakika</strong> geçerlidir. Konum, IP adresine göre yaklaşık olarak bulunur.")}`,
      { accent: "#fbbf24" }
    ),
  });
};

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Oyun hediyesi katılım isteği sonucu */
/** Kampanya kararı. Ret gerekçesi (`reason`) hazır kurumsal metinlerden gelir (GIFT_REJECT_REASONS). */
export const sendGiftDecision = (to: string, name: string, approved: boolean, site: string, reason = "") =>
  send(to, approved
    ? {
        subject: "Oyun hediyesi kampanyasına katılımın onaylandı 🎉",
        text: `Merhaba ${name},\n\nOyun hediyesi kampanyasına katılım isteğin onaylandı, artık yarıştasın! Katıldığın andan sonra kazandığın rozet puanı sıralamada sayılıyor.\n\nSıralama: ${site}/oyun-hediyesi\n\nKampanya boyunca bağladığın hesaplar bağlı kalmalı: bir hesabın bağlantısını kaldırırsan rozet puanın düşer, Steam bağlantını kaldırırsan katılımın geçersiz sayılır (hediye Steam üzerinden gönderiliyor).\n\nBol şans!\nnpmrungame`,
        html: layout(
          "katılımın onaylandı",
          `<p style="margin:0 0 12px">Merhaba <strong style="color:#ffffff">${esc(name)}</strong>,</p>
           <p style="margin:0 0 12px">Oyun hediyesi kampanyasına katılım isteğin <strong style="color:#69f0ae">onaylandı</strong>, artık yarıştasın! 🎉 Katıldığın andan sonra kazandığın rozet puanı sıralamada sayılıyor.</p>
           <p style="margin:0 0 16px;padding:12px 14px;border-radius:12px;background:#151d30;border-left:3px solid #fbbf24">Kampanya boyunca bağladığın hesaplar <strong style="color:#ffffff">bağlı kalmalı</strong>: bir hesabın bağlantısını kaldırırsan rozet puanın düşer, Steam bağlantını kaldırırsan katılımın geçersiz sayılır (hediye Steam üzerinden gönderiliyor).</p>
           ${button(`${site}/oyun-hediyesi`, "Sıralamayı gör")}
           ${small("Bol şans! Platform bağlayıp quiz çözdükçe, Piksel Avı oynadıkça rozet puanın artar.")}`,
          { hero: giftHero() }
        ),
      }
    : {
        subject: "Oyun hediyesi kampanyası katılım isteğin hakkında",
        text: `Merhaba ${name},\n\nOyun hediyesi kampanyasına gösterdiğin ilgi için teşekkür ederiz. Katılım isteğini moderasyon ekibimiz dikkatle inceledi; ancak bu kampanya için isteğini onaylayamadık.\n\nGerekçe: ${reason || "Katılım isteğin kampanya koşullarını karşılamıyor."}\n\nBu karar yalnızca bu kampanyayı kapsar; hesabın ve siteyi kullanman bundan etkilenmez. Kararın hatalı olduğunu düşünüyorsan bu e-postayı yanıtlayarak bize ulaşabilirsin, isteğini yeniden değerlendiririz.\n\nSaygılarımızla,\nnpmrungame ekibi`,
        html: layout(
          "katılım isteğin",
          `<p style="margin:0 0 12px">Merhaba <strong style="color:#ffffff">${esc(name)}</strong>,</p>
           <p style="margin:0 0 12px">Oyun hediyesi kampanyasına gösterdiğin ilgi için teşekkür ederiz. Katılım isteğini moderasyon ekibimiz dikkatle inceledi; ancak bu kampanya için isteğini <strong style="color:#fca5a5">onaylayamadık</strong>.</p>
           <div style="margin:0 0 14px;padding:12px 14px;border-radius:12px;background:#151d30;border-left:3px solid #f87171">
             <div style="font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#fca5a5;margin-bottom:4px">Gerekçe</div>
             <div>${esc(reason || "Katılım isteğin kampanya koşullarını karşılamıyor.")}</div>
           </div>
           <p style="margin:0 0 12px">Bu karar yalnızca bu kampanyayı kapsar; hesabın ve siteyi kullanman bundan etkilenmez.</p>
           <p style="margin:0">Saygılarımızla,<br><strong style="color:#ffffff">npmrungame ekibi</strong></p>
           ${small("Kararın hatalı olduğunu düşünüyorsan bu e-postayı yanıtlayarak bize ulaşabilirsin; isteğini yeniden değerlendiririz.")}`,
          { accent: "#f87171" }
        ),
      });

/** Kampanya: bekleyen istek için uyarı. Steam bağlanınca istek kendiliğinden onaylanır. */
export const sendGiftWarn = (to: string, name: string, site: string) =>
  send(to, {
    subject: "Hoş geldin! Oyun hediyesi katılımın için tek bir adım kaldı",
    text: `Merhaba ${name},\n\nAramıza hoş geldin! Oyun hediyesi kampanyasına katılım isteğin bize ulaştı, seni yarışta görmek için sabırsızlanıyoruz.\n\nOnaylamadan önce küçük bir adım kaldı: hesabında Steam bağlı değil. Kazanırsan oyununu Steam üzerinden hediye ettiğimiz için katılımının onaylanabilmesi için Steam hesabını bağlaman şart.\n\nBağladığın Steam hesabı sana ait olmalı; başka bir üyede de bağlı olan hesaplar kabul edilmez.\n\nİpucu: PlayStation, Xbox, Epic Games ve Nintendo hesaplarını da bağlamak sana daha çok rozet puanı kazandırır, seni diğer katılımcıların önüne geçirir ve kazanma şansını büyük ölçüde artırır.\n\nSteam hesabını bağla: ${site}/dashboard/account?tab=platforms\n\nBağladıktan sonra kampanya sayfasını açman yeterli, isteğin kendiliğinden onaylanır: ${site}/dashboard/oyun-hediyesi\n\nnpmrungame`,
    html: layout(
      "hoş geldin",
      `<p style="margin:0 0 12px">Merhaba <strong style="color:#ffffff">${esc(name)}</strong>,</p>
       <p style="margin:0 0 12px">Aramıza hoş geldin! 🎉 Oyun hediyesi kampanyasına katılım isteğin bize ulaştı, seni yarışta görmek için sabırsızlanıyoruz.</p>
       <p style="margin:0 0 14px">Onaylamadan önce küçük bir adım kaldı: hesabında <strong style="color:#fbbf24">Steam bağlı değil</strong>. Kazanırsan oyununu Steam üzerinden hediye ettiğimiz için katılımının onaylanabilmesi için Steam hesabını bağlaman şart.</p>
       <div style="margin:0 0 14px;padding:12px 14px;border-radius:12px;background:#151d30;border-left:3px solid #fbbf24">
         Bağladığın Steam hesabı <strong style="color:#ffffff">sana ait</strong> olmalı; başka bir üyede de bağlı olan hesaplar kabul edilmez.
       </div>
       <p style="margin:0 0 18px"><strong style="color:#69f0ae">İpucu:</strong> PlayStation, Xbox, Epic Games ve Nintendo hesaplarını da bağlamak sana daha çok rozet puanı kazandırır, seni diğer katılımcıların önüne geçirir ve kazanma şansını büyük ölçüde artırır.</p>
       ${button(`${site}/dashboard/account?tab=platforms`, "Steam hesabımı bağla")}
       ${small(`Bağladıktan sonra <a href="${site}/dashboard/oyun-hediyesi" style="color:#69f0ae">kampanya sayfasını</a> açman yeterli; isteğin kendiliğinden onaylanır.`)}`,
      { hero: giftHero(), accent: "#fbbf24" }
    ),
  });

/** Hesap silme onaylandıktan sonra veda maili */
export const sendFarewell = (to: string, name: string) =>
  send(to, {
    subject: "npmrungame hesabın silindi, görüşmek üzere",
    text: `Merhaba ${name},\n\nHesap silme talebin onaylandı; hesabın ve sana ait bütün veriler (profilin, listelerin, oyun ve platform bilgilerin, quiz skorların, rozetlerin) sistemimizden kaldırıldı.\n\nBugüne kadar bizimle oynadığın için teşekkürler. Ne zaman istersen aynı e-postayla yeniden kayıt olabilirsin; kapımız hep açık.\n\nİyi oyunlar!\nnpmrungame`,
    html: layout(
      "görüşmek üzere",
      `<p style="margin:0 0 12px">Merhaba <strong style="color:#e8eef7">${esc(name)}</strong>,</p>
       <p style="margin:0 0 12px">Hesap silme talebin onaylandı. Hesabın ve sana ait bütün veriler (profilin, listelerin, oyun ve platform bilgilerin, quiz skorların, rozetlerin) sistemimizden kaldırıldı.</p>
       <p style="margin:0 0 12px">Bugüne kadar bizimle oynadığın için teşekkürler 💚 Ne zaman istersen aynı e-postayla yeniden kayıt olabilirsin; kapımız hep açık.</p>
       <p style="margin:0;font-weight:700;color:#69f0ae">İyi oyunlar!</p>
       ${small("Bu talebi sen yapmadıysan bu maile yanıt vererek bize hemen haber ver.")}`
    ),
  });
