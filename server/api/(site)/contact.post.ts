import { createAppMailer } from "../../utils/infra/mailer";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTACT_TO = "npmrungame@gmail.com";

function escapeHtml(raw: string) {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const name = String(body?.name || "").trim();
  const email = String(body?.email || "")
    .trim()
    .toLowerCase();
  const msg = String(body?.msg || "").trim();

  if (name.length < 2 || name.length > 80) {
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid name",
      data: { message: "Geçerli bir isim yaz." },
    });
  }

  if (!EMAIL_RE.test(email)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid email",
      data: { message: "Geçerli bir e-posta yaz." },
    });
  }

  if (msg.length < 10 || msg.length > 2000) {
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid message",
      data: { message: "Mesaj 10–2000 karakter olmalı." },
    });
  }

  const { transporter, from } = createAppMailer();
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeMsg = escapeHtml(msg).replace(/\n/g, "<br/>");

  try {
    await transporter.sendMail({
      from: `"npmrungame İletişim" <${from}>`,
      to: CONTACT_TO,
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
    });
  } catch (error: any) {
    throw createError({
      statusCode: 502,
      statusMessage: "Mail send failed",
      data: {
        message:
          error?.message ||
          "Mail gönderilemedi. Biraz sonra tekrar dene.",
      },
    });
  }

  return { ok: true };
});
