import { optOut, validStop } from "../../utils/modules/mail/campaign";

const page = (title: string, body: string) => `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} | npmrungame</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#080c16;color:#e8ecf4;font-family:system-ui,sans-serif;text-align:center}main{padding:24px;max-width:420px}h1{font-size:26px;margin:0 0 10px}p{color:#a3adbf;line-height:1.6}button{min-height:46px;padding:0 24px;border:1px solid #2f7d63;border-radius:12px;background:#12382d;color:#6ee7b7;font:700 16px system-ui;cursor:pointer}a{color:#6ee7b7}</style></head>
<body><main><h1>${title}</h1>${body}</main></body></html>`;

/** Postadaki "Duyuru almak istemiyorum": GET onay sorar (posta tarayıcıları bağlantıyı kendiliğinden açar), POST kaydeder */
export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "no-store");
  setHeader(event, "Content-Type", "text/html; charset=utf-8");
  setHeader(event, "Referrer-Policy", "no-referrer");
  const q = getQuery(event), uid = String(q.u || "");
  if (!validStop(uid, String(q.t || ""))) {
    setResponseStatus(event, 400);
    return page("Bağlantı geçersiz", "<p>Postadaki bağlantıyı yeniden açmayı dene.</p>");
  }
  if (event.method !== "POST") {
    return page("Duyuru postaları kapansın mı?", `<p>Yeniliklerle ilgili posta almazsın. Şifre ve hesap postaların gelmeye devam eder.</p><form method="post"><button>Duyuruları kapat</button></form>`);
  }
  await optOut(uid);
  return page("Tamam, kapattık", `<p>Artık duyuru postası almayacaksın.</p><p><a href="/">npmrungame'e dön</a></p>`);
});
