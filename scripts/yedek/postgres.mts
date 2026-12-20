// Canlı PostgreSQL'in şifreli yedeği (sunucuda hiçbir şey değiştirmez): node scripts/yedek/postgres.mts
// Sunucu bilgisi repoda değil: ~/.npmrungame/sunucu.json → { "host": "root@…", "key": "SSH anahtar dosyası" }
// Geri açma: node scripts/yedek/postgres.mts --ac <dosya> > yedek.dump, sonra pg_restore
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { keyDir, seal, unseal } from "./kasa.mts";

if (process.argv[2] === "--ac") {
  process.stdout.write(unseal(process.argv[3]!));
} else {
  const { host, key } = JSON.parse(readFileSync(join(keyDir, "sunucu.json"), "utf8"));
  const r = spawnSync(
    "ssh",
    ["-i", key, "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=20", host,
      "cd /opt/npmrungame && docker compose exec -T postgres pg_dump -U npmrungame -d npmrungame -Fc"],
    { maxBuffer: 2 ** 31 - 1, windowsHide: true }
  );
  if (r.status !== 0 || r.stdout.subarray(0, 5).toString() !== "PGDMP") throw new Error(`pg_dump alınamadı (${r.status}): ${String(r.stderr).slice(0, 300)}`);
  const { back, bytes } = seal(`postgres-${new Date().toISOString().replace(/[:.]/g, "-")}.dump.enc`, r.stdout);
  const same = back.equals(r.stdout);
  console.log(`postgres: ${(bytes / 1024).toFixed(0)} KB, geri açma ${same ? "ok" : "HATA"}`);
  if (!same) process.exit(1);
}
