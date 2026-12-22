import { createAppMailer } from "../../infra/mailer";

const layout = (title: string, body: string) => `
  <div style="background:#0b1220;padding:28px;font-family:Arial,sans-serif;color:#e8eef7">
    <div style="max-width:440px;margin:auto;background:#121a2b;border-radius:14px;overflow:hidden;border:1px solid rgba(105,240,174,.25)">
      <div style="padding:18px 22px;background:#22c55e;color:#04140c"><strong style="font-size:16px">npmrungame · ${title}</strong></div>
      <div style="padding:24px 22px;font-size:14px;line-height:1.5;color:#cbd5e1">${body}</div>
    </div>
  </div>`;
const small = (text: string) => `<p style="margin:18px 0 0;font-size:12px;color:#94a3b8">${text}</p>`;

async function send(to: string, mail: { subject: string; text: string; html: string }) {
  const { transporter, from } = createAppMailer();
  await transporter.sendMail({ from: `"npmrungame" <${from}>`, to, ...mail });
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

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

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
