// node dist/import/run.js <yedek dosyası> <anahtar dosyası> [--yaz]
// DATABASE_URL'deki PostgreSQL'e yazar; Firebase'e hiç bağlanmaz. --yaz yoksa yalnızca denetler.
import { createPrisma } from "../index.js";
import { openBackup } from "./backup.js";
import { importQuiz, quizRows } from "./quiz.js";

const [file, keyFile] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!file || !keyFile || !url) throw new Error("kullanım: DATABASE_URL=… node dist/import/run.js <yedek> <anahtar> [--yaz]");
const backup = openBackup(file, keyFile);
const rows = quizRows(backup);
console.log(`yedek anı ${backup.readTime}`);
for (const [t, r] of Object.entries(rows)) console.log(`  ${t}: ${r.length}`);

// Yedeğin kendi içinde tutarlılığı: bağlantısı kopuk kayıt var mı
const users = new Set(rows.users.map((u) => u.id)), games = new Set(rows.games.map((g) => g.appId));
const orphan = [...rows.attempts, ...rows.players, ...rows.progress, ...rows.seen].filter((x) => !users.has(x.userId) || ("appId" in x && !games.has(x.appId)));
console.log(`  bağlantısı kopuk: ${orphan.length}`);
const done = new Map<string, number>();
for (const a of rows.attempts) if (a.finishedAt) done.set(a.userId, (done.get(a.userId) ?? 0) + a.points!);
console.log(`  puanı denemeleriyle tutmayan oyuncu: ${rows.players.filter((p) => p.points !== (done.get(p.userId) ?? 0)).length}`);

if (process.argv.includes("--yaz")) {
  const prisma = createPrisma(url);
  try {
    await importQuiz(prisma, rows);
    console.log("yazıldı; her satır her alanıyla karşılaştırıldı, fark yok");
  } finally {
    await prisma.$disconnect();
  }
}
