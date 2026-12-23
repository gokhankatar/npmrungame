/** İletişim formu postası (site sahibine). Demo da aynı kalıbı kullanır. */
function escapeHtml(raw: string) {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const CONTACT_TO = "npmrungame@gmail.com";

export function contactMail(name: string, email: string, msg: string) {
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeMsg = escapeHtml(msg).replace(/\n/g, "<br/>");
  return {
    replyTo: `"${name.replace(/"/g, "")}" <${email}>`,
    subject: `İletişim: ${name}`,
    text: `İsim: ${name}\nEmail: ${email}\n\n${msg}`,
    html: `
  <div style="background:#0b1220;padding:28px;font-family:Arial,sans-serif;color:#e8eef7">
    <div style="max-width:560px;margin:auto;background:#121a2b;border-radius:14px;overflow:hidden;border:1px solid rgba(105,240,174,.25)">
    <div style="padding:18px 22px;background:linear-gradient(135deg,#22c55e,#16a34a);color:#04140c">
      <strong style="font-size:16px">npmrungame · yeni iletişim mesajı</strong>
    </div>
    <div style="padding:22px">
      <p style="margin:0 0 10px"><strong>İsim:</strong> ${safeName}</p>
      <p style="margin:0 0 18px"><strong>Email:</strong> ${safeEmail}</p>
      <div style="background:#0b1220;border:1px solid rgba(148,163,184,.2);border-radius:10px;padding:14px;line-height:1.55;color:#cbd5e1">
        ${safeMsg}
      </div>
    </div>
    <div style="padding:12px 22px;font-size:12px;color:#94a3b8;border-top:1px solid rgba(148,163,184,.15)">
      Yanıtlamak için bu mailde “Yanıtla” kullan — reply-to gönderenin adresi.
    </div>
    </div>
  </div>
  `,
  };
}
