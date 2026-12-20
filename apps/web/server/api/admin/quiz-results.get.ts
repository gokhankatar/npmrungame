import { cached } from "../../utils/infra/cache";
import { adminConfig, fsGet, fsList } from "../../utils/infra/firestoreAdmin";
import { apiResults } from "../../utils/modules/quiz/quizApi";
import { quizOnApi } from "../../utils/modules/quiz/quizMode";
import { readIndex } from "../../utils/modules/quiz/quizBank";
import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { asLevel, type QuizScoreRow } from "~/utils/quiz/quiz";

const LIMIT = 200;

async function build(): Promise<QuizScoreRow[]> {
  const cfg = adminConfig();
  const [attempts, index] = await Promise.all([
    fsList("quiz_attempts", ["uid", "appId", "points", "correct", "finishedAtMs", "level"], cfg),
    readIndex(cfg),
  ]);
  const done = attempts
    .map((a) => a.data)
    .filter((d) => Number(d.finishedAtMs) > 0)
    .sort((a, b) => Number(b.finishedAtMs) - Number(a.finishedAtMs))
    .slice(0, LIMIT);
  const uids = [...new Set(done.map((d) => String(d.uid)))];
  const users = new Map(
    await Promise.all(
      uids.map(async (uid) => [uid, await fsGet(`registered_users/${uid}`, cfg).catch(() => null)] as const)
    )
  );
  const games = new Map(index.map((g) => [g.appId, g.name]));
  return done.map((d) => {
    const uid = String(d.uid);
    const u = users.get(uid);
    const full = [u?.firstName, u?.lastName].filter(Boolean).join(" ").trim();
    return {
      uid,
      name: full || String(u?.displayName || u?.username || "").trim() || "Oyuncu",
      photo: String(u?.avatarUrl || u?.photoURL || "") || null,
      appId: Number(d.appId),
      game: games.get(Number(d.appId)) || "Oyun",
      level: asLevel(d.level),
      points: Number(d.points) || 0,
      correct: Number(d.correct) || 0,
      atMs: Number(d.finishedAtMs),
    };
  });
}

/** GET /api/admin/quiz-results — kim hangi quizden kaç puan aldı, en yeni üstte (yalnızca site sahibi) */
export default defineEventHandler((event) =>
  quizHandler(event, async () => ({ rows: quizOnApi() ? await apiResults(event) : (await cached("quiz:results:v2", 60, build)).data }), { owner: true })
);
