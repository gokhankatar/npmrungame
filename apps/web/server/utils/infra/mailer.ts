import nodemailer from "nodemailer";

export function createAppMailer() {
  // Yerel deneme: postalar gerçek adreslere gitmesin, bu adresteki sahte kutuya düþsün
  if (process.env.SMTP_URL) return { transporter: nodemailer.createTransport(process.env.SMTP_URL), from: "yerel@npmrungame.test" };

  const config = useRuntimeConfig();
  const user = String(config.mail || "").trim();
  const pass = String(config.mail_password || "").trim();

  if (!user || !pass) {
    throw createError({
      statusCode: 500,
      statusMessage: "Mail is not configured",
      data: { message: "Sunucu mail ayarlarÄ± eksik." },
    });
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });

  return { transporter, from: user };
}
