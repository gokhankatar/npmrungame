/**
 * Sunucu alarmı: worker 5 dakikada bir çağırır (/api/cron/server-alarm). Sunucu durumu, yedek ve dış servis
 * sayacına bakar; yeni bir sorun çıkınca sitenin kendi posta hesabına (sahibinin kutusu) posta atar,
 * sürerse 6 saatte bir hatırlatır, düzelince "düzeldi" postası atar. Durum Redis'te: server:alarm:v1.
 *
 * Sitenin tamamen çöktüğünü bu iş göremez (kendisi de çöker): onu GitHub Actions'taki uptime denetimi yakalar
 * (.github/workflows/uptime.yml).
 */
import { cacheGet, cacheSet } from "../../infra/cache";
import { createAppMailer } from "../../infra/mailer";
import { API_DAILY_LIMIT, apiUsageDays } from "../../infra/apiUsage";

const STATE_KEY = "server:alarm:v1";
const REMIND_MS = 6 * 3600_000;
/** Yavaş dolan alan: her 6 saatte bir hatırlatmak gereksiz */
const REMIND_SLOW_MS = 3 * 86_400_000;

export type ServerAlarm = { id: string; level: "warn" | "crit"; text: string };
type State = { active: Record<string, { since: number; mailed: number; text: string; level: ServerAlarm["level"] }>; checkedAt: number };

const gb = (b: number) => `${(b / 1024 ** 3).toFixed(1)} GB`;

export async function collectAlarms(now = Date.now()): Promise<ServerAlarm[]> {
  const out: ServerAlarm[] = [];
  const s = await cacheGet<any>("server:status:v1").catch(() => null);
  if (!s || now - Number(s.atMs || 0) > 20 * 60_000) {
    out.push({ id: "status-stale", level: "crit", text: "Sunucu durumu 20 dakikadır gelmiyor (toplayıcı durmuş ya da sunucu zorlanıyor)." });
  } else {
    const hist: [number, number, number][] = Array.isArray(s.hist) ? s.hist : [];
    const last3 = hist.slice(-3);
    if (last3.length === 3 && last3.every((h) => h[1] >= 85)) out.push({ id: "cpu", level: "warn", text: `İşlemci 15 dakikadır %85'in üstünde (şu an %${s.cpuPct}).` });
    const memPct = (100 * Number(s.mem?.used || 0)) / Math.max(1, Number(s.mem?.total || 1));
    if (memPct >= 90) out.push({ id: "mem", level: "crit", text: `Bellek %${memPct.toFixed(0)} dolu (${gb(s.mem.used)} / ${gb(s.mem.total)}).` });
    const diskPct = (100 * Number(s.disk?.used || 0)) / Math.max(1, Number(s.disk?.total || 1));
    if (diskPct >= 85) out.push({ id: "disk", level: diskPct >= 95 ? "crit" : "warn", text: `Disk %${diskPct.toFixed(0)} dolu (${gb(s.disk.used)} / ${gb(s.disk.total)}).` });
    for (const c of Array.isArray(s.containers) ? s.containers : []) {
      if (c.health === "down" || c.health === "unhealthy") {
        out.push({ id: `box:${c.name}`, level: "crit", text: `Konteyner ${c.name} ${c.health === "down" ? "çalışmıyor" : "sağlıksız"} (${c.status}).` });
      }
    }
  }

  const b = await cacheGet<any>("server:backup:v1").catch(() => null);
  if (!b) out.push({ id: "backup-missing", level: "warn", text: "Veritabanı yedeği bilgisi yok (yedek zamanlayıcısı kurulmamış ya da 3 gündür çalışmıyor)." });
  else {
    if (!b.ok) out.push({ id: "backup-fail", level: "crit", text: `Son veritabanı yedeği başarısız: ${b.error || "bilinmeyen hata"}.` });
    if (now - Number(b.lastOkMs || 0) > 13 * 3600_000) out.push({ id: "backup-old", level: "crit", text: "13 saattir başarılı veritabanı yedeği yok (6 saatte bir alınmalı)." });
    if (b.offsite === "fail") out.push({ id: "backup-offsite", level: "warn", text: "Yedeğin Google Drive kopyası gönderilemedi (alan dolmuş ya da izin düşmüş olabilir)." });
    const offPct = Number(b.offTotal) > 0 ? (100 * Number(b.offUsed)) / Number(b.offTotal) : 0;
    if (offPct >= 80) out.push({ id: "backup-space", level: offPct >= 95 ? "crit" : "warn", text: `Yedeklerin durduğu Google Drive %${Math.floor(offPct)} dolu (${gb(b.offUsed)} / ${gb(b.offTotal)}). Dolarsa yeni yedek kopyalanamaz; para çekilmez.` });
  }

  const [today] = (await apiUsageDays(1).catch(() => [])).slice(-1);
  if (today) {
    for (const [svc, n] of Object.entries(today.limited)) {
      if (n >= 50) out.push({ id: `api429:${svc}`, level: "warn", text: `${svc} bugün ${n} kez istek sınırına takıldı (429).` });
    }
    for (const [svc, limit] of Object.entries(API_DAILY_LIMIT)) {
      const used = today.calls[svc] || 0;
      if (limit && used >= limit * 0.8) out.push({ id: `apiquota:${svc}`, level: "warn", text: `${svc} günlük sınırın %${Math.round((100 * used) / limit)}'ine geldi (${used} / ${limit}).` });
    }
  }
  return out;
}

async function mail(subject: string, lines: string[]) {
  const { transporter, from } = createAppMailer();
  await transporter.sendMail({
    from: `"npmrungame sunucu" <${from}>`,
    to: from,
    subject,
    text: [...lines, "", "Ayrıntı: https://www.npmrungame.com/dashboard/sunucu"].join("\n"),
  });
}

export async function runServerAlarm() {
  const now = Date.now();
  const alarms = await collectAlarms(now);
  const prev = (await cacheGet<State>(STATE_KEY).catch(() => null)) || { active: {}, checkedAt: 0 };
  const active: State["active"] = {};
  const fresh: ServerAlarm[] = [];
  const remind: ServerAlarm[] = [];
  for (const a of alarms) {
    const was = prev.active[a.id];
    if (!was) {
      fresh.push(a);
      active[a.id] = { since: now, mailed: now, text: a.text, level: a.level };
    } else {
      const due = now - was.mailed >= (a.id === "backup-space" ? REMIND_SLOW_MS : REMIND_MS);
      if (due) remind.push(a);
      active[a.id] = { ...was, text: a.text, level: a.level, mailed: due ? now : was.mailed };
    }
  }
  const resolved = Object.entries(prev.active).filter(([id]) => !active[id]);

  const sent: string[] = [];
  try {
    if (fresh.length || remind.length) {
      const list = [...fresh, ...remind];
      const crit = list.some((a) => a.level === "crit");
      await mail(`${crit ? "🔴" : "🟠"} Sunucu alarmı: ${list[0]!.text.slice(0, 70)}${list.length > 1 ? ` (+${list.length - 1})` : ""}`, [
        ...(fresh.length ? ["Yeni:", ...fresh.map((a) => `• ${a.text}`)] : []),
        ...(remind.length ? ["", "Sürüyor:", ...remind.map((a) => `• ${a.text}`)] : []),
      ]);
      sent.push("alarm");
    }
    if (resolved.length) {
      await mail(`🟢 Sunucu: ${resolved.length} sorun düzeldi`, resolved.map(([, v]) => `• ${v.text}`));
      sent.push("resolved");
    }
  } catch (e: any) {
    // Posta gitmediyse durumu kaydetme: sıradaki turda yeniden denensin
    console.error("[server-alarm] mail:", String(e?.message || e).slice(0, 160));
    return { ok: false, alarms: alarms.length, error: "mail" };
  }
  await cacheSet(STATE_KEY, { active, checkedAt: now } satisfies State, 7 * 86_400);
  return { ok: true, alarms: alarms.length, sent };
}

/** Sayfa için: etkin alarmlar ve son denetim zamanı */
export async function alarmState() {
  const s = await cacheGet<State>(STATE_KEY).catch(() => null);
  return {
    checkedAt: s?.checkedAt || null,
    active: Object.entries(s?.active || {}).map(([id, v]) => ({ id, ...v })),
  };
}
