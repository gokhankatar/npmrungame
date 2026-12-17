import { parseAppId, updateBank } from "../../utils/quizBank";
import { quizTargets, runQuizGenerate } from "../../utils/quizGenerate";
import { quizHandler } from "../../utils/quizHttp";

/**
 * POST /api/admin/quiz (yalnızca site sahibi)
 *  { action: "approve" | "reject", appId, ids: string[] }
 *  { action: "generate", appId }
 */
export default defineEventHandler((event) =>
  quizHandler(
    event,
    async () => {
      const body = await readBody(event);
      const appId = parseAppId(body?.appId);
      if (body?.action === "generate") return runQuizGenerate(await quizTargets(), { appId });
      if (body?.action !== "approve" && body?.action !== "reject") {
        throw createError({ statusCode: 400, statusMessage: "bad_action" });
      }
      const status = body.action === "approve" ? ("approved" as const) : ("rejected" as const);
      const ids = new Set((Array.isArray(body.ids) ? body.ids : []).slice(0, 400).map(String));
      const bank = await updateBank(appId, (b) =>
        b.name ? { ...b, questions: b.questions.map((q) => (ids.has(q.id) ? { ...q, status } : q)) } : null
      );
      return { questions: bank?.questions || [] };
    },
    { owner: true }
  )
);
