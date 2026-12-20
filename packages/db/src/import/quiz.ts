import { isDeepStrictEqual } from "node:util";
import type { Prisma, PrismaClient } from "../generated/client.js";
import type { Backup } from "./backup.js";

const LEVELS = [1, 2, 3];
/** Zorluk seçimi gelmeden önceki denemeler orta sayılır (site de böyle okuyor) */
const level = (v: unknown) => (LEVELS.includes(v as number) ? (v as number) : 2);
const at = (ms: unknown) => (Number(ms) > 0 ? new Date(Number(ms)) : null);

/** Yedekten satırları çıkarır. Beklenmeyen alan varsa durur: hiçbir bilgi sessizce atılmasın. */
export function quizRows(b: Backup) {
  const known = (where: string, o: Record<string, unknown>, keys: string[]) => {
    const extra = Object.keys(o).filter((k) => !keys.includes(k));
    if (extra.length) throw new Error(`${where}: taşınmayan alan ${extra.join(", ")}`);
  };

  // E-posta artık user_private'ta; eski yedeklerde registered_users'ta
  const emails = new Map(b.in("user_private").map(({ id, data: d }) => [id, d.email]));
  const users = b.in("registered_users").map(({ id, data: d }) => ({
    id,
    email: String(emails.get(id) || d.email || "") || null,
    displayName: d.displayName ? String(d.displayName) : null,
    createdAt: d.createdAt as Date,
    updatedAt: d.updatedAt as Date,
    lastSeenAt: (d.lastSeenAt as Date | undefined) ?? null,
  }));

  const games = b.in("quiz_games").map(({ id, data: d }) => {
    known(`quiz_games/${id}`, d, ["questions", "hidden", "header", "generatedAtMs", "name", "pending", "deleted", "approved", "lastError"]);
    return { appId: Number(id), name: d.name, header: d.header, generatedAt: at(d.generatedAtMs), lastError: d.lastError, hidden: d.hidden === true, deleted: d.deleted === true };
  });

  const questions = b.in("quiz_games").flatMap(({ id, data: d }) =>
    (d.questions as Record<string, any>[]).map((q, position) => {
      known(`quiz_games/${id} soru ${position}`, q, ["text", "source", "atMs", "id", "level", "answer", "quote", "options", "status"]);
      known(`quiz_games/${id} kaynak ${position}`, q.source, ["title", "url"]);
      if (!LEVELS.includes(q.level) || q.options.length !== 4 || !(q.answer >= 0 && q.answer < 4)) throw new Error(`quiz_games/${id}: bozuk soru ${position}`);
      return {
        appId: Number(id), id: q.id, position, text: q.text, options: q.options, answer: q.answer, level: q.level,
        sourceTitle: q.source.title, sourceUrl: q.source.url, quote: q.quote, status: q.status, createdAt: new Date(q.atMs),
      };
    })
  );

  const attempts = b.in("quiz_attempts").map(({ id, data: d }) => {
    known(`quiz_attempts/${id}`, d, ["questionIds", "startedAtMs", "finishedAtMs", "uid", "appId", "week", "sources", "marks", "level", "correct", "points"]);
    return {
      id, userId: d.uid, appId: d.appId, week: d.week, level: level(d.level), questionIds: d.questionIds,
      startedAt: new Date(d.startedAtMs), finishedAt: at(d.finishedAtMs),
      points: d.points ?? null, correct: d.correct ?? null, marks: d.marks ?? [], sources: d.sources ?? null,
    };
  });

  const players = b.in("quiz_players").map(({ id, data: d }) => {
    known(`quiz_players/${id}`, d, ["played", "perfect", "updatedAtMs", "points", "last", "seen"]);
    return { userId: id, points: d.points, played: d.played, perfect: d.perfect, updatedAt: new Date(d.updatedAtMs) };
  });
  const progress = b.in("quiz_players").flatMap(({ id, data: d }) =>
    Object.entries(d.last as Record<string, any>).map(([app, l]) => {
      known(`quiz_players/${id} last ${app}`, l, ["w", "done", "p", "c", "l"]);
      return { userId: id, appId: Number(app), week: l.w, level: level(l.l), done: l.done, points: l.p, correct: l.c };
    })
  );
  const seen = b.in("quiz_players").flatMap(({ id, data: d }) =>
    Object.entries(d.seen as Record<string, string[]>).flatMap(([app, ids]) => [...new Set(ids)].map((questionId) => ({ userId: id, appId: Number(app), questionId })))
  );
  return { users, games, questions, attempts, players, progress, seen };
}
export type QuizRows = ReturnType<typeof quizRows>;

const KEYS: Record<keyof QuizRows, string[]> = {
  users: ["id"], games: ["appId"], questions: ["appId", "id"], attempts: ["id"], players: ["userId"], progress: ["userId", "appId"], seen: ["userId", "appId", "questionId"],
};

type Tx = Prisma.TransactionClient;
const read = async (tx: Tx): Promise<Record<keyof QuizRows, Record<string, unknown>[]>> => ({
  users: await tx.user.findMany(), games: await tx.quizGame.findMany(), questions: await tx.quizQuestion.findMany(), attempts: await tx.quizAttempt.findMany(),
  players: await tx.quizPlayer.findMany(), progress: await tx.quizProgress.findMany(), seen: await tx.quizSeen.findMany(),
});

/** Her satırı, her alanıyla karşılaştırır. Fark listesi boşsa iki taraf aynıdır. */
export function diffRows(want: QuizRows, got: Record<keyof QuizRows, Record<string, unknown>[]>) {
  const out: string[] = [];
  for (const t of Object.keys(KEYS) as (keyof QuizRows)[]) {
    const key = (r: Record<string, unknown>) => KEYS[t].map((k) => r[k]).join("|");
    const have = new Map(got[t].map((r) => [key(r), r]));
    for (const w of want[t] as Record<string, unknown>[]) {
      const h = have.get(key(w));
      if (!h) out.push(`${t}: eksik ${key(w)}`);
      else for (const k of Object.keys(w)) if (!isDeepStrictEqual(h[k], w[k])) out.push(`${t}: farklı ${key(w)} → ${k}`);
      have.delete(key(w));
    }
    for (const k of have.keys()) out.push(`${t}: fazla ${k}`);
  }
  return out;
}

/** Quiz tablolarını yedekteki haliyle doldurur. Karşılaştırma tutmazsa hiçbir şey yazılmaz. */
export async function importQuiz(prisma: PrismaClient, rows: QuizRows) {
  await prisma.$transaction(
    async (tx) => {
      await tx.quizSeen.deleteMany();
      await tx.quizProgress.deleteMany();
      await tx.quizPlayer.deleteMany();
      await tx.quizAttempt.deleteMany();
      await tx.quizQuestion.deleteMany();
      await tx.quizGame.deleteMany();
      for (const u of rows.users) await tx.user.upsert({ where: { id: u.id }, create: u, update: u });
      await tx.quizGame.createMany({ data: rows.games });
      for (let i = 0; i < rows.questions.length; i += 1000) await tx.quizQuestion.createMany({ data: rows.questions.slice(i, i + 1000) });
      await tx.quizAttempt.createMany({ data: rows.attempts.map(({ sources, ...a }) => (sources ? { ...a, sources } : a)) });
      await tx.quizPlayer.createMany({ data: rows.players });
      await tx.quizProgress.createMany({ data: rows.progress });
      await tx.quizSeen.createMany({ data: rows.seen });
      const diff = diffRows(rows, await read(tx));
      if (diff.length) throw new Error(`karşılaştırma tutmadı (${diff.length}), geri alındı:\n${diff.slice(0, 20).join("\n")}`);
    },
    { timeout: 120_000, isolationLevel: "Serializable" }
  );
}
