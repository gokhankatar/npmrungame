// "Masaüstü uygulamamız çıktı" postası (yalnızca Gökhan çalıştırır; sunucu ve posta anahtarı onun bilgisayarında)
//   npm run posta:masaustu                 → yalnızca kendine gönderir
//   npm run posta:masaustu -- --onizle     → göndermez, önizleme dosyasını yazar
//   npm run posta:masaustu -- --herkese    → canlıdaki bütün üyelere; önce sayıyı söyler, "GÖNDER" yazılmadan başlamaz
// Kime gittiği ~/.npmrungame/posta-masaustu.json'da tutulur: yarıda kalırsa kaldığı yerden sürer, kimseye iki kez gitmez.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import nodemailer from "nodemailer";
import { keyDir } from "../yedek/kasa.mts";

const SITE = "https://www.npmrungame.com";
/** Gmail günde 500 alıcıya izin verir; kayıt ve şifre postalarına pay kalsın. Kalanı ertesi gün aynı komutla gider */
const DAILY = 400;
const PAUSE_MS = 1_500;
const LOG = join(keyDir, "posta-masaustu.json");
const SUBJECT = "npmrungame artık bilgisayarında 🎮";

const { MAIL = "", MAIL_PASSWORD = "", SMTP_URL } = process.env;
if (!MAIL) throw new Error("MAIL yok (.env okunamadı)");
const arg = (a: string) => process.argv.includes(a);

const FEATURES = [
  ["🔄", "Hesapların kendiliğinden güncel", "Epic ve Nintendo oyunların arkada eşitlenir. PlayStation'ı bir kez giriş yaparak bağlarsın, kod kopyalamak yok."],
  ["🔔", "Bildirimler Windows'ta", "Arkadaşın oyuna girince, mesaj ya da yeni bir rozet gelince pencere kapalıyken de haberin olur."],
  ["🏅", "Yeni rozetler ve quizler", "Oynadıkça seviye atla, oyun, film ve dizi quizlerinde puan topla."],
  ["⚡", "Her şey daha hızlı", "Yeni altyapımızla sohbet, bildirimler ve canlı oyuncular anında düşer."],
];

const FONT = "font-family:'Segoe UI',Helvetica,Arial,sans-serif";
const html = `<!doctype html>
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
      <a href="mailto:${MAIL}?subject=${encodeURIComponent("Duyuru istemiyorum")}" style="color:#94a3b8">Duyuru almak istemiyorum</a> · <a href="${SITE}/gizlilik" style="color:#94a3b8">Gizlilik</a>
    </td></tr>
  </table>
</td></tr></table></body></html>`;
const text = `npmrungame artık bilgisayarında

Oyunların, başarımların ve arkadaşların tek pencerede. Ücretsiz, Windows 10 ve 11.
İndir: ${SITE}/indir

${FEATURES.map(([, title, body]) => `- ${title}: ${body}`).join("\n")}

Sırada: Türkçesi olmayan oyunlara Türkçe altyazı. ${SITE}/turkce-altyazi

Kurarken Windows mavi bir ekran gösterirse "Ek bilgi"ye, sonra "Yine de çalıştır"a bas.
Duyuru almak istemiyorsan bu postayı "Duyuru istemiyorum" diye yanıtla.`;

const file = (f: string) => new URL(f, import.meta.url);
const images = { ekran: file("./masaustu.jpg"), logo: file("../../apps/web/public/pwa/icon-192.png") };
const mailer = nodemailer.createTransport(SMTP_URL || { service: "gmail", auth: { user: MAIL, pass: MAIL_PASSWORD } });
const send = (to: string, subject = SUBJECT) =>
  mailer.sendMail({
    from: `"npmrungame" <${MAIL}>`, to, subject, html, text,
    headers: { "List-Unsubscribe": `<mailto:${MAIL}?subject=${encodeURIComponent("Duyuru istemiyorum")}>` },
    attachments: [
      { filename: "npmrungame.jpg", content: readFileSync(images.ekran), cid: "ekran", contentDisposition: "inline" },
      { filename: "logo.png", content: readFileSync(images.logo), cid: "logo", contentDisposition: "inline" },
    ],
  });

/** Canlıdaki üyeler; engellenenler ve "istemiyorum" diyenler (kayıt dosyasındaki istemeyen listesi) hariç */
function members(): string[] {
  const { host, key } = JSON.parse(readFileSync(join(keyDir, "sunucu.json"), "utf8"));
  const sql = `select email from users where email like '%@%' and not exists (select 1 from docs d where (d.collection = 'banned_users' and d.id = users.id) or (d.collection = 'banned_emails' and lower(d.id) = lower(users.email))) order by created_at`;
  const r = spawnSync("ssh", ["-i", key, "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=20", host,
    "cd /opt/npmrungame && docker compose exec -T postgres psql -U npmrungame -d npmrungame -At"], { input: sql, encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Error(`üyeler okunamadı: ${r.stderr.slice(0, 300)}`);
  return [...new Set(r.stdout.split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean))];
}

if (arg("--onizle")) {
  const out = join(tmpdir(), "npmrungame-posta.html");
  writeFileSync(out, html.replace("cid:ekran", images.ekran.href).replace("cid:logo", images.logo.href));
  console.log(`Önizleme: ${out}`);
} else if (!arg("--herkese")) {
  await send(MAIL, `[Deneme] ${SUBJECT}`);
  console.log("Deneme postası yalnızca sana gitti. Beğenirsen: npm run posta:masaustu -- --herkese");
} else {
  const { version } = (await (await fetch(`${SITE}/api/connector/latest`)).json()) as { version: string | null };
  if (Number(version?.split(".")[0] || 0) < 1) throw new Error("Uygulama henüz yayında değil, indirme sayfası boş görünür. Önce 1.0.0 yayınlanmalı.");
  const log: { giden: string[]; istemeyen: string[] } = existsSync(LOG) ? JSON.parse(readFileSync(LOG, "utf8")) : { giden: [], istemeyen: [] };
  const save = () => writeFileSync(LOG, JSON.stringify(log, null, 2), { mode: 0o600 });
  const left = members().filter((m) => !log.giden.includes(m) && !log.istemeyen.includes(m));
  const now = left.slice(0, DAILY);
  if (!now.length) {
    console.log("Gönderilecek kimse kalmadı.");
    process.exit(0);
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${now.length} üyeye gidecek${left.length > now.length ? ` (kalan ${left.length - now.length} kişi yarına)` : ""}. Onaylıyorsan GÖNDER yaz: `);
  rl.close();
  if (answer.trim().toLocaleUpperCase("tr-TR") !== "GÖNDER") {
    console.log("Vazgeçildi, kimseye gitmedi.");
    process.exit(0);
  }
  let failed = 0;
  for (const [i, to] of now.entries()) {
    try {
      await send(to);
      log.giden.push(to);
      save();
      failed = 0;
    } catch (e) {
      console.error(`\n${i + 1}. posta gitmedi: ${String((e as Error).message).slice(0, 160)}`);
      // Tek hatalı adres gönderimi durdurmasın; art arda hata posta hesabının sorunudur
      if (++failed >= 3) throw new Error("Art arda 3 hata, duruldu. Aynı komut kaldığı yerden sürer.");
    }
    process.stdout.write(`\r${i + 1}/${now.length}`);
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  console.log("\nBitti.");
}
