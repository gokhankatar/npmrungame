/** "Masaüstü uygulamamız çıktı" duyurusu. Görseller postanın içinde gider (server/assets/mail). */
const SITE = "https://www.npmrungame.com";
const SUBJECT = "npmrungame artık bilgisayarında 🎮";

const FEATURES = [
  ["🔄", "Hesapların kendiliğinden güncel", "Epic ve Nintendo oyunların arkada eşitlenir. PlayStation'ı bir kez giriş yaparak bağlarsın, kod kopyalamak yok."],
  ["🔔", "Bildirimler Windows'ta", "Arkadaşın oyuna girince, mesaj ya da yeni bir rozet gelince pencere kapalıyken de haberin olur."],
  ["🏅", "Yeni rozetler ve quizler", "Oynadıkça seviye atla, oyun, film ve dizi quizlerinde puan topla."],
  ["⚡", "Her şey daha hızlı", "Yeni altyapımızla sohbet, bildirimler ve canlı oyuncular anında düşer."],
];

const FONT = "font-family:'Segoe UI',Helvetica,Arial,sans-serif";
const html = (stop: string) => `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${SUBJECT}</title></head>
<body style="margin:0;padding:0;background:#04070d;${FONT}">
<div style="display:none;max-height:0;overflow:hidden">Oyunların, başarımların ve arkadaşların kendi penceresinde. Ücretsiz indir.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#04070d"><tr><td align="center" style="padding:24px 10px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" bgcolor="#070b14" style="width:100%;max-width:600px;border:1px solid #1d2a3a;border-radius:20px;overflow:hidden">
    <tr><td align="center" style="padding:26px 24px 4px">
      <img src="cid:logo" width="44" height="44" alt="" style="display:inline-block;vertical-align:middle;border-radius:50%">
      <span style="vertical-align:middle;padding-left:8px;color:#e8eef7;font-size:17px;font-weight:800">npmrungame</span>
    </td></tr>
    <tr><td align="center" style="padding:18px 28px 6px">
      <div style="display:inline-block;padding:6px 14px;border-radius:99px;background:#12382d;color:#6ee7b7;font-size:13px;font-weight:700">Windows uygulaması çıktı</div>
      <h1 style="margin:16px 0 10px;color:#ffffff;font-size:31px;line-height:1.2;font-weight:800">npmrungame artık bilgisayarında</h1>
      <p style="margin:0;color:#a8b5c8;font-size:16px;line-height:1.6">Oyunların, başarımların ve arkadaşların tek pencerede. Tarayıcı açmadan, masaüstünden tek tıkla.</p>
    </td></tr>
    <tr><td style="padding:20px 0 0"><a href="${SITE}/indir"><img src="cid:ekran" width="600" alt="npmrungame masaüstü uygulaması bir monitörde" style="display:block;width:100%;height:auto;border:0"></a></td></tr>
    <tr><td align="center" style="padding:26px 28px 8px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#34d399" style="border-radius:14px"><a href="${SITE}/indir" style="display:inline-block;padding:15px 34px;color:#04150e;font-size:17px;font-weight:800;text-decoration:none">Windows için indir</a></td></tr></table>
      <p style="margin:12px 0 0;color:#7c8aa0;font-size:13px">Ücretsiz · Windows 10 ve 11 · Kendini günceller</p>
    </td></tr>
    <tr><td style="padding:18px 24px 6px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${FEATURES.map(([icon, title, text]) => `<tr><td width="52" valign="top" style="padding:12px 0"><div style="width:40px;height:40px;line-height:40px;text-align:center;border-radius:12px;background:#12212b;font-size:20px">${icon}</div></td>
          <td style="padding:12px 0"><strong style="display:block;color:#e8eef7;font-size:16px">${title}</strong><span style="color:#a8b5c8;font-size:14px;line-height:1.55">${text}</span></td></tr>`).join("\n        ")}
      </table>
    </td></tr>
    <tr><td style="padding:14px 24px 26px">
      <div style="padding:16px 18px;border-radius:14px;background:#2a1a10;border:1px solid #7c3a14;color:#fcd9bd;font-size:14px;line-height:1.55"><strong style="color:#ffffff">Sırada: Türkçe altyazı.</strong> Türkçesi olmayan oyunlarda altyazıyı anında çeviren özellik bu uygulamayla, 7. rozet seviyesine ulaşanlara gelecek. <a href="${SITE}/turkce-altyazi" style="color:#fdba74;font-weight:700">Göz at</a></div>
      <p style="margin:18px 0 0;color:#7c8aa0;font-size:13px;line-height:1.55">Kurarken Windows mavi bir ekran gösterirse «Ek bilgi»ye, sonra «Yine de çalıştır»a bas. Uygulamayı yalnızca npmrungame.com'dan indir.</p>
    </td></tr>
    <tr><td align="center" style="padding:18px 24px 24px;border-top:1px solid #1d2a3a;color:#64748b;font-size:12px;line-height:1.6">
      Bu postayı npmrungame üyesi olduğun için aldın.<br>
      <a href="${stop}" style="color:#94a3b8">Duyuru almak istemiyorum</a> · <a href="${SITE}/gizlilik" style="color:#94a3b8">Gizlilik</a>
    </td></tr>
  </table>
</td></tr></table></body></html>`;
const text = (stop: string) => `npmrungame artık bilgisayarında

Oyunların, başarımların ve arkadaşların tek pencerede. Ücretsiz, Windows 10 ve 11.
İndir: ${SITE}/indir

${FEATURES.map(([, title, body]) => `- ${title}: ${body}`).join("\n")}

Sırada: Türkçesi olmayan oyunlara Türkçe altyazı. ${SITE}/turkce-altyazi

Kurarken Windows mavi bir ekran gösterirse "Ek bilgi"ye, sonra "Yine de çalıştır"a bas.
Duyuru almak istemiyorsan: ${stop}`;

export async function mailImage(name: string) {
  const raw = await useStorage("assets:server").getItemRaw<Uint8Array>(`mail/${name}`);
  if (!raw) throw new Error(`posta görseli yok: ${name}`);
  return Buffer.from(raw);
}

/** Aynı turdaki postalar için bir kez hazırlanır; stopPath kişiye özel "duyuru istemiyorum" adresi */
export async function desktopMail() {
  const [ekran, logo] = await Promise.all([mailImage("masaustu.jpg"), mailImage("logo.png")]);
  const attachments = [
    { filename: "npmrungame.jpg", content: ekran, cid: "ekran", contentDisposition: "inline" as const },
    { filename: "logo.png", content: logo, cid: "logo", contentDisposition: "inline" as const },
  ];
  return (stopPath: string) => ({
    subject: SUBJECT,
    html: html(SITE + stopPath),
    text: text(SITE + stopPath),
    headers: { "List-Unsubscribe": `<${SITE}${stopPath}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    attachments,
  });
}
