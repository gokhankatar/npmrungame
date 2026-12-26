/**
 * Yalnızca geliştirme (import.meta.dev) için örnek sunucu durumu.
 * Yerelde server-status toplayıcısı (docker/server-status.sh) olmadığından /dashboard/sunucu boş kalıyor;
 * bu örnek veriyle paneller, stat kartları, yedek ve dış servis bölümleri görünür. Canlıda ASLA kullanılmaz:
 * /api/admin/server-status yalnızca import.meta.dev true iken ve gerçek veri yokken dinamik import eder.
 */
const GB = 1024 ** 3;
const MB = 1024 ** 2;

export function devSampleStatus(now = Date.now()) {
  const hist: [number, number, number][] = [];
  for (let i = 23; i >= 0; i--) {
    const t = now - i * 3600_000;
    const cpu = Math.round(18 + 14 * Math.sin(i / 3) + (i % 3) * 4);
    const mem = Math.round(38 + 6 * Math.sin(i / 5));
    hist.push([t, Math.max(4, cpu), Math.max(10, mem)]);
  }
  return {
    atMs: now,
    host: "npmrungame-vds (örnek)",
    uptimeS: 27 * 86400 + 5 * 3600 + 12 * 60,
    load: [0.42, 0.55, 0.48],
    cpus: 4,
    cpuPct: 23,
    mem: { total: 8 * GB, used: Math.round(3.1 * GB) },
    swap: { total: 2 * GB, used: Math.round(0.2 * GB) },
    disk: { total: 80 * GB, used: 34 * GB, images: "12 GB" },
    net: { rx: 820 * MB, tx: 540 * MB },
    containers: [
      { name: "npmrungame-caddy-1", status: "Up 27 days (healthy)", image: "caddy:2", health: "healthy" as const, cpu: 0.4, mem: 48 * MB },
      { name: "npmrungame-web-1", status: "Up 6 hours (healthy)", image: "npmrungame-web:latest", health: "healthy" as const, cpu: 3.2, mem: 210 * MB },
      { name: "npmrungame-web-2", status: "Up 6 hours (healthy)", image: "npmrungame-web:latest", health: "healthy" as const, cpu: 2.8, mem: 198 * MB },
      { name: "npmrungame-web-3", status: "Up 6 hours (healthy)", image: "npmrungame-web:latest", health: "healthy" as const, cpu: 3.0, mem: 205 * MB },
      { name: "npmrungame-api-1", status: "Up 6 hours (healthy)", image: "npmrungame-api:latest", health: "healthy" as const, cpu: 1.9, mem: 180 * MB },
      { name: "npmrungame-worker-1", status: "Up 6 hours", image: "npmrungame-api:latest", health: "up" as const, cpu: 1.1, mem: 150 * MB },
      { name: "npmrungame-postgres-1", status: "Up 27 days (healthy)", image: "postgres:17", health: "healthy" as const, cpu: 0.9, mem: 320 * MB },
      { name: "npmrungame-redis-1", status: "Up 27 days (healthy)", image: "redis:7", health: "healthy" as const, cpu: 0.3, mem: 40 * MB },
      { name: "npmrungame-registry-1", status: "Up 27 days", image: "registry:2", health: "up" as const, cpu: 0.1, mem: 25 * MB },
    ],
    security: {
      fail2ban: true,
      banned: 3,
      bannedTotal: 214,
      failedNow: 0,
      bannedIps: ["203.0.113.10", "198.51.100.42", "203.0.113.77"],
      sshFails24h: 18,
      topSources: [["203.0.113.10", 42], ["198.51.100.42", 31], ["192.0.2.55", 12]] as [string, number][],
    },
    hist,
  };
}

export function devSampleBackup(now = Date.now()) {
  return {
    atMs: now - 8 * 3600_000,
    ok: true,
    error: "",
    file: `npmrungame-${new Date(now - 8 * 3600_000).toISOString().slice(0, 10)}.dump`,
    size: 12 * MB,
    count: 7,
    total: 84 * MB,
    lastOkMs: now - 8 * 3600_000,
    tookS: 2,
    offsite: "off" as const,
  };
}

export function devSampleUsageDays(now = Date.now()) {
  const base: Record<string, number> = { steam: 3500, psn: 720, xbox: 2770, igdb: 80, itad: 2, youtube: 134, gemini: 1 };
  const days: { date: string; calls: Record<string, number>; limited: Record<string, number>; errors: Record<string, number> }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now - i * 86_400_000);
    const f = i === 0 ? 1 : 0.75 + ((i * 7) % 5) / 10;
    const calls: Record<string, number> = {};
    for (const [k, v] of Object.entries(base)) calls[k] = Math.round(v * f);
    days.push({
      date: d.toISOString().slice(0, 10),
      calls,
      limited: i === 0 ? { psn: 3 } : {},
      errors: i === 0 ? { steam: 6 } : {},
    });
  }
  return days;
}
