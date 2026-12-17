import { parseAppId, readBank, readIndex } from "../../utils/quizBank";
import { geminiKey, quizTargets } from "../../utils/quizGenerate";
import { quizHandler } from "../../utils/quizHttp";

/** GET /api/admin/quiz — oyunlar + onay durumu; ?appId= ile o oyunun soruları (yalnızca site sahibi) */
export default defineEventHandler((event) =>
  quizHandler(
    event,
    async () => {
      const appId = getQuery(event).appId;
      if (appId) return { questions: (await readBank(parseAppId(appId)))?.questions || [] };
      const [targets, index] = await Promise.all([quizTargets().catch(() => []), readIndex()]);
      const known = new Set(index.map((r) => r.appId));
      return {
        configured: !!geminiKey(),
        games: [
          ...index.map((r) => ({ ...r, target: targets.some((t) => t.appId === r.appId) })),
          ...targets
            .filter((t) => !known.has(t.appId))
            .map((t) => ({ ...t, approved: [0, 0, 0], pending: 0, generatedAtMs: 0, lastError: "", target: true })),
        ],
      };
    },
    { owner: true }
  )
);
