import { createAppMailer } from "../../utils/infra/mailer";
import { CONTACT_TO, contactMail } from "../../utils/modules/mail/contactMail";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  try {
    await transporter.sendMail({ from: `"npmrungame İletişim" <${from}>`, to: CONTACT_TO, ...contactMail(name, email, msg) });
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
