// node dist/import/run.js <quiz|lists|secrets> <yedek dosyası> <anahtar dosyası> [--yaz] [--uzerine]
// DATABASE_URL'deki PostgreSQL'e yazar; Firebase'e hiç bağlanmaz. --yaz yoksa yalnızca denetler.
// Hedefte veri varsa durur: canlıya geçmiş bir parçanın üstüne eski yedek yazılmasın (--uzerine yalnızca deneme veritabanı için).
import { createPrisma } from "../index.js";
import { openBackup, type Backup } from "./backup.js";
import { importLists, listRows } from "./lists.js";
import { secretBox } from "../secret-box.js";
import { importQuiz, quizRows } from "./quiz.js";
import { compareSecrets, importSecrets, secretRows } from "./secrets.js";

type Prisma = ReturnType<typeof createPrisma>;
type Part = { count: (p: Prisma) => Promise<number>; load: (b: Backup) => { lines: string[]; write: (p: Prisma) => Promise<void>; compare?: (p: Prisma) => Promise<void> } };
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
  // secrets: SECRETS_KEY ister. Dolu hedefte de çalışır, yalnızca eksikleri ekler; --yaz'sız da karşılaştırır
  secrets: {
    count: async () => 0,
    load(b) {
      const rows = secretRows(b), box = secretBox(process.env.SECRETS_KEY ?? "");
      const compare = async (p: Prisma) => {
        const { diffs, newer } = await compareSecrets(p, rows, box, b.readTime);
        if (diffs.length) throw new Error(`karşılaştırma tutmadı (${diffs.length}): ${diffs.slice(0, 10).join(", ")}`);
        console.log(`yedekten sonra yenilenen: ${newer}`);
      };
      return {
        lines: sizes(rows),
        compare,
        write: async (p) => {
          await importSecrets(p, rows, box);
          await compare(p);
        },
      };
    },
  },
};

const [name = "", file, keyFile] = process.argv.slice(2);
const part = parts[name], url = process.env.DATABASE_URL;
if (!part || !file || !keyFile || !url) throw new Error(`kullanım: DATABASE_URL=… node dist/import/run.js <${Object.keys(parts).join("|")}> <yedek> <anahtar> [--yaz]`);
const backup = openBackup(file, keyFile);
const { lines, write, compare } = part.load(backup);
console.log([`yedek anı ${backup.readTime}`, ...lines].join("\n  "));

const yaz = process.argv.includes("--yaz");
if (yaz || compare) {
  const prisma = createPrisma(url);
  try {
    const old = yaz ? await part.count(prisma) : 0;
    if (old && !process.argv.includes("--uzerine")) throw new Error(`hedefte ${old} kayıt var, yazılmadı`);
    await (yaz ? write : compare!)(prisma);
    console.log((yaz ? "yazıldı; " : "") + "her satır her alanıyla karşılaştırıldı, fark yok");
  } finally {
    await prisma.$disconnect();
  }
}
