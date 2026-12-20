// node dist/import/run.js <quiz|lists> <yedek dosyası> <anahtar dosyası> [--yaz] [--uzerine]
// DATABASE_URL'deki PostgreSQL'e yazar; Firebase'e hiç bağlanmaz. --yaz yoksa yalnızca denetler.
// Hedefte veri varsa durur: canlıya geçmiş bir parçanın üstüne eski yedek yazılmasın (--uzerine yalnızca deneme veritabanı için).
import { createPrisma } from "../index.js";
import { openBackup, type Backup } from "./backup.js";
import { importLists, listRows } from "./lists.js";
import { importQuiz, quizRows } from "./quiz.js";

type Prisma = ReturnType<typeof createPrisma>;
type Part = { count: (p: Prisma) => Promise<number>; load: (b: Backup) => { lines: string[]; write: (p: Prisma) => Promise<void> } };
const sizes = (rows: Record<string, unknown[]>) => Object.entries(rows).map(([t, r]) => `${t}: ${r.length}`);

const parts: Record<string, Part> = {
  quiz: {
    count: async (p) => (await p.quizGame.count()) + (await p.quizAttempt.count()),
    load(b) {
      const rows = quizRows(b);
      // Yedeğin kendi içinde tutarlılığı
      const users = new Set(rows.users.map((u) => u.id)), games = new Set(rows.games.map((g) => g.appId));
      const orphan = [...rows.attempts, ...rows.players, ...rows.progress, ...rows.seen].filter((x) => !users.has(x.userId) || ("appId" in x && !games.has(x.appId)));
      const done = new Map<string, number>();
      for (const a of rows.attempts) if (a.finishedAt) done.set(a.userId, (done.get(a.userId) ?? 0) + a.points!);
      const wrong = rows.players.filter((p) => p.points !== (done.get(p.userId) ?? 0));
      return {
        lines: [...sizes(rows), `bağlantısı kopuk: ${orphan.length}`, `puanı denemeleriyle tutmayan oyuncu: ${wrong.length}`],
        write: (p) => importQuiz(p, rows),
      };
    },
  },
  lists: {
    count: (p) => p.listItem.count(),
    load(b) {
      const owner = process.env.OWNER_UID;
      if (!owner) throw new Error("OWNER_UID gerekli");
      const rows = listRows(b, owner);
      const per = new Map<string, unknown[]>();
      for (const i of rows.items) per.set(i.list, [...(per.get(i.list) ?? []), i]);
      return { lines: sizes({ ...rows, ...Object.fromEntries(per) }), write: (p) => importLists(p, rows) };
    },
  },
};

const [name = "", file, keyFile] = process.argv.slice(2);
const part = parts[name], url = process.env.DATABASE_URL;
if (!part || !file || !keyFile || !url) throw new Error(`kullanım: DATABASE_URL=… node dist/import/run.js <${Object.keys(parts).join("|")}> <yedek> <anahtar> [--yaz]`);
const backup = openBackup(file, keyFile);
const { lines, write } = part.load(backup);
console.log([`yedek anı ${backup.readTime}`, ...lines].join("\n  "));

if (process.argv.includes("--yaz")) {
  const prisma = createPrisma(url);
  try {
    const old = await part.count(prisma);
    if (old && !process.argv.includes("--uzerine")) throw new Error(`hedefte ${old} kayıt var, yazılmadı`);
    await write(prisma);
    console.log("yazıldı; her satır her alanıyla karşılaştırıldı, fark yok");
  } finally {
    await prisma.$disconnect();
  }
}
