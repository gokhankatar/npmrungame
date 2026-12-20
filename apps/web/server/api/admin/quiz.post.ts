import { quizMediaById } from "~/utils/quiz/quizMedia";
import { assertKnownMedia, parseAppId, readIndex, updateBank } from "../../utils/modules/quiz/quizBank";
import { apiAdminGames, apiGenerate, apiQuestions, apiRemove, apiReview, apiSetHidden } from "../../utils/modules/quiz/quizApi";
import { assertQuizOpen, quizOnApi } from "../../utils/modules/quiz/quizMode";
import { cleanName, runQuizGenerate } from "../../utils/modules/quiz/quizGenerate";
import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { clearQuizLists } from "../../utils/modules/quiz/quizPlay";
import { steamHeaderUrl } from "../../utils/integrations/steam/steamApi";

/**
 * POST /api/admin/quiz (yalnızca site sahibi)
 *  { action: "approve" | "reject", appId, ids: string[] }
 *  { action: "approve", appId, all: true } — onay bekleyen tüm sorular
 *  { action: "generate", appId, name } — listede olmayan oyun da olabilir
 *  { action: "show" | "hide" | "delete", appId } — delete tüm soruları kalıcı siler (oyuncu puanları kalır)
 */
export default defineEventHandler((event) =>
  quizHandler(
    event,
    async () => {
      const body = await readBody(event);
      const appId = parseAppId(body?.appId);
      const action = String(body?.action || "");
      assertQuizOpen();

      if (action === "generate") {
        assertKnownMedia(appId);
        const row = (quizOnApi() ? await apiAdminGames(event) : await readIndex()).find((r) => r.appId === appId);
        const name = row?.name || quizMediaById(appId)?.name || cleanName(String(body?.name || "").slice(0, 120));
        if (!name) throw createError({ statusCode: 400, statusMessage: "bad_name" });
        const only = { appId, name, header: row?.header || quizMediaById(appId)?.poster || steamHeaderUrl(appId) };
        return quizOnApi() ? apiGenerate(event, only) : runQuizGenerate([], { only });
      }

      if (action === "show" || action === "hide" || action === "delete") {
        if (quizOnApi()) await (action === "delete" ? apiRemove(event, appId) : apiSetHidden(event, appId, action === "hide"));
        else await updateBank(appId, (b) => {
          if (!b.name) return null;
          if (action === "delete") return { ...b, questions: [], hidden: false, deleted: true };
          return { ...b, hidden: action === "hide" };
        });
        await clearQuizLists();
        return { ok: true };
      }

      if (action !== "approve" && action !== "reject") {
        throw createError({ statusCode: 400, statusMessage: "bad_action" });
      }
      const status = action === "approve" ? ("approved" as const) : ("rejected" as const);
      const ids = new Set<string>((Array.isArray(body.ids) ? body.ids : []).slice(0, 400).map(String));
      const all = action === "approve" && body.all === true;
      if (quizOnApi()) {
        // Boş seçim eskiden de hiçbir şeyi değiştirmezdi
        const questions = all || ids.size ? await apiReview(event, appId, status, all ? "pending" : [...ids]) : await apiQuestions(event, appId);
        await clearQuizLists();
        return { questions };
      }
      const bank = await updateBank(appId, (b) =>
        b.name ? { ...b, questions: b.questions.map((q) => (ids.has(q.id) || (all && q.status === "pending") ? { ...q, status } : q)) } : null
      );
      await clearQuizLists();
      return { questions: bank?.questions || [] };
    },
    { owner: true }
  )
);
