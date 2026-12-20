/**
 * Yeni üye → site sahibine e-posta. 5 dk'lık cron çağırır: üye hangi yoldan kaydolursa olsun
 * (e-posta, Google) Firestore belgesinin oluşma zamanından yakalanır, tarayıcıya güvenilmez.
 * ops/signup_mail { sinceMs }: bu ana kadar kaydolanlar bildirildi. Gönderim başarısızsa ilerlemez,
 * sonraki turda yeniden denenir.
 */
import { fsCommit, fsGet, type AdminConfig } from "../../infra/firestoreAdmin";
import { createAppMailer } from "../../infra/mailer";

const STATE_PATH = "ops/signup_mail";
const OWNER_MAIL = "npmrungame@gmail.com";
const MAX_PER_RUN = 5;

type UserRow = { id: string; data: Record<string, any>; createTime?: string };

/** Bildirilecek yeni üyeler, eskiden yeniye. Saf: test edilir. */
export function newMembers(users: UserRow[], sinceMs: number) {
  return users
    .map((u) => ({ u, at: Date.parse(u.createTime || "") }))
    .filter((x) => x.at > sinceMs)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_PER_RUN);
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function signupMail(u: UserRow, at: number, total: number) {
  const d = u.data;
  const name = String(d.displayName || d.username || "İsimsiz").replace(/\s+/g, " ").trim().slice(0, 80);
  const when = new Date(at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "long", timeStyle: "short" });
  const link = `https://www.npmrungame.com/dashboard/players/${encodeURIComponent(u.id)}`;
  const rows: [string, string][] = [
    ["Kullanıcı", name],
    ["E-posta", String(d.email || "—").slice(0, 160)],
    ["Kayıt zamanı", when],
    ["Toplam üye", String(total)],
  ];
  return {
    subject: `Yeni üye: ${name}`,
    text: `${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nOyuncu detayı: ${link}`,
    html: `
  <div style="background:#0b1220;padding:28px;font-family:Arial,sans-serif;color:#e8eef7">
    <div style="max-width:440px;margin:auto;background:#121a2b;border-radius:14px;overflow:hidden;border:1px solid rgba(105,240,174,.25)">
      <div style="padding:18px 22px;background:#22c55e;color:#04140c"><strong style="font-size:16px">npmrungame'e yeni üye katıldı</strong></div>
      <div style="padding:20px 22px">
        <table style="width:100%;border-collapse:collapse;font-size:14px">
          ${rows.map(([k, v]) => `<tr><td style="padding:7px 12px 7px 0;color:#94a3b8">${k}</td><td style="padding:7px 0;color:#e8eef7;font-weight:700">${esc(v)}</td></tr>`).join("")}
        </table>
        <p style="margin:18px 0 0"><a href="${link}" style="display:inline-block;padding:11px 18px;border-radius:99px;background:#22c55e;color:#04140c;font-weight:800;text-decoration:none">Oyuncu detayını aç</a></p>
      </div>
    </div>
  </div>`,
  };
}

/** Gönderilen mail sayısı */
export async function notifyNewMembers(users: UserRow[], cfg: AdminConfig): Promise<number> {
  const save = (sinceMs: number) =>
    fsCommit([{ type: "set", path: STATE_PATH, data: { sinceMs }, updateMask: ["sinceMs"] }], cfg);
  const since = Number((await fsGet(STATE_PATH, cfg))?.sinceMs) || 0;
  // İlk çalışma: mevcut üyeler için mail yağdırma
  if (!since) {
    await save(Date.now());
    return 0;
  }
  const fresh = newMembers(users, since);
  if (!fresh.length) return 0;
  const { transporter, from } = createAppMailer();
  for (const { u, at } of fresh) {
    await transporter.sendMail({ from: `"npmrungame" <${from}>`, to: OWNER_MAIL, ...signupMail(u, at, users.length) });
    await save(at);
  }
  return fresh.length;
}
