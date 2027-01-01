/** "Platformunu bağla" hatırlatması: kaydolalı bir haftayı geçmiş, hiç hesap bağlamamış üyeye bir kez gider (campaign.ts) */
import { LINK_NAMES, LINK_PLATFORMS, LINK_TOKENS, LINK_TOKENS_TOTAL } from "~/utils/play-fit/linkTokens";
import { mailImage } from "./desktopMail";

const SITE = "https://www.npmrungame.com";
const LINK = `${SITE}/dashboard/account?tab=platforms`;
const SUBJECT = "Hesabını bağla, jetonların hazır 🎮";
const FONT = "font-family:'Segoe UI',Helvetica,Arial,sans-serif";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const FEATURES = [
  ["🎯", "Sıradaki oyununu bul", "Ne oynasam, oynadığın oyunlara bakıp bir oyunun sana ne kadar uyacağını söyler."],
  ["🏅", "Rozet kazan, seviye atla", "Saatlerin ve başarımların rozete dönüşür, sıralamada yerini alırsın."],
  ["📊", "Bütün oyunların tek yerde", "Steam, PlayStation, Xbox, Epic, Nintendo ve Ubisoft kütüphanen yan yana durur."],
  ["🇹🇷", "Oyunları Türkçe oyna", "Hesabında 50 jeton olunca Türkçe çevirilerimiz sana açılır."],
];
const COLOR: Record<string, string> = { youtube: "#ff5c77", psn: "#5cb3ff", nintendo: "#ff6b70", epic: "#d4d4d8", steam: "#7cc4ee", xbox: "#6fcf6f", ubisoft: "#7db4ff" };
/** Satırda tek kalan kart satırı doldurur */
const cell = (p: (typeof LINK_PLATFORMS)[number], _i: number, row: unknown[]) => `<td ${row.length === 1 ? 'colspan="3"' : 'width="33%"'} align="center" style="padding:5px"><div style="padding:14px 4px;border-radius:14px;background:#101a28;border:1px solid #1d2a3a">
              <div style="color:${COLOR[p]};font-size:13px;font-weight:700">${LINK_NAMES[p]}</div><div style="padding-top:4px;color:#fcd34d;font-size:23px;font-weight:800">+${LINK_TOKENS[p]}</div></div></td>`;

const html = (stop: string, hi: string) => `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${SUBJECT}</title></head>
<body style="margin:0;padding:0;background:#04070d;${FONT}">
<div style="display:none;max-height:0;overflow:hidden">Bağladığın her platform jeton kazandırır, hepsi birlikte ${LINK_TOKENS_TOTAL} jeton.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#04070d"><tr><td align="center" style="padding:24px 10px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" bgcolor="#070b14" style="width:100%;max-width:600px;border:1px solid #1d2a3a;border-radius:20px;overflow:hidden">
    <tr><td align="center" style="padding:26px 24px 4px">
      <img src="cid:logo" width="44" height="44" alt="" style="display:inline-block;vertical-align:middle;border-radius:50%">
      <span style="vertical-align:middle;padding-left:8px;color:#e8eef7;font-size:17px;font-weight:800">npmrungame</span>
    </td></tr>
    <tr><td align="center" style="padding:20px 28px 6px">
      <h1 style="margin:0 0 12px;color:#ffffff;font-size:29px;line-height:1.25;font-weight:800">Hadi platformunu bağlayalım</h1>
      <p style="margin:0;color:#a8b5c8;font-size:16px;line-height:1.6">${hi} Henüz bir platform bağlamadın, bu yüzden npmrungame'in özelliklerinin çoğundan faydalanamıyorsun. Bir hesap bağlaman yeterli, hepsi ücretsiz.</p>
    </td></tr>
    <tr><td style="padding:20px 19px 4px">
      <p style="margin:0 0 8px;text-align:center;color:#e8eef7;font-size:15px;font-weight:700">Bağladığın her platform jeton kazandırır</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${[0, 3, 6].map((i) => `<tr>${LINK_PLATFORMS.slice(i, i + 3).map(cell).join("")}</tr>`).join("\n        ")}
      </table>
    </td></tr>
    <tr><td align="center" style="padding:20px 28px 10px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#34d399" style="border-radius:14px"><a href="${LINK}" style="display:inline-block;padding:15px 34px;color:#04150e;font-size:17px;font-weight:800;text-decoration:none">Platformumu bağla</a></td></tr></table>
    </td></tr>
    <tr><td style="padding:14px 24px 22px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${FEATURES.map(([icon, title, text]) => `<tr><td width="52" valign="top" style="padding:11px 0"><div style="width:40px;height:40px;line-height:40px;text-align:center;border-radius:12px;background:#12212b;font-size:20px">${icon}</div></td>
          <td style="padding:11px 0"><strong style="display:block;color:#e8eef7;font-size:16px">${title}</strong><span style="color:#a8b5c8;font-size:14px;line-height:1.55">${text}</span></td></tr>`).join("\n        ")}
      </table>
    </td></tr>
    <tr><td align="center" style="padding:18px 24px 24px;border-top:1px solid #1d2a3a;color:#8290a5;font-size:12px;line-height:1.6">
      Bu postayı npmrungame üyesi olduğun için bir kez aldın.<br>
      <a href="${stop}" style="color:#94a3b8">Duyuru almak istemiyorum</a> · <a href="${SITE}/gizlilik" style="color:#94a3b8">Gizlilik</a>
    </td></tr>
  </table>
</td></tr></table></body></html>`;
const text = (stop: string, hi: string) => `Hadi platformunu bağlayalım

${hi} Henüz bir platform bağlamadın, bu yüzden npmrungame'in özelliklerinin çoğundan faydalanamıyorsun. Bir hesap bağlaman yeterli, hepsi ücretsiz.

Bağladığın her platform jeton kazandırır:
${LINK_PLATFORMS.map((p) => `- ${LINK_NAMES[p]}: ${LINK_TOKENS[p]} jeton`).join("\n")}

Platformunu bağla: ${LINK}

${FEATURES.map(([, title, body]) => `- ${title}: ${body}`).join("\n")}

Duyuru almak istemiyorsan: ${stop}`;

export async function linkMail() {
  const attachments = [{ filename: "logo.png", content: await mailImage("logo.png"), cid: "logo", contentDisposition: "inline" as const }];
  return (stopPath: string, name = "") => {
    const stop = SITE + stopPath, who = name.slice(0, 40);
    return {
      subject: SUBJECT,
      html: html(stop, who ? `Merhaba ${esc(who)}!` : "Merhaba!"),
      text: text(stop, who ? `Merhaba ${who}!` : "Merhaba!"),
      headers: { "List-Unsubscribe": `<${stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      attachments,
    };
  };
}
