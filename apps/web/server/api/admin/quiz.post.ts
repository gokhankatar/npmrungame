import { quizMediaById } from "~/utils/quiz/quizMedia";
import { assertKnownMedia, parseAppId } from "../../utils/modules/quiz/quizCards";
import { apiAdminGames, apiGenerate, apiQuestions, apiRemove, apiReview, apiSetHidden, clearQuizLists } from "../../utils/modules/quiz/quizApi";
import { cleanName } from "../../utils/modules/quiz/quizTargets";
import { quizHandler } from "../../utils/modules/quiz/quizHttp";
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

      if (action === "generate") {
        await assertKnownMedia(appId);
        const row = (await apiAdminGames(event)).find((r) => r.appId === appId);
        const name = row?.name || quizMediaById(appId)?.name || cleanName(String(body?.name || "").slice(0, 120));
        if (!name) throw createError({ statusCode: 400, statusMessage: "bad_name" });
        const target = { appId, name, header: row?.header || quizMediaById(appId)?.poster || steamHeaderUrl(appId) };
        return apiGenerate(event, target);
      }

      if (action === "show" || action === "hide" || action === "delete") {
        await (action === "delete" ? apiRemove(event, appId) : apiSetHidden(event, appId, action === "hide"));
        await clearQuizLists();
        return { ok: true };
      }

      if (action !== "approve" && action !== "reject") {
        throw createError({ statusCode: 400, statusMessage: "bad_action" });
      }
      const status = action === "approve" ? ("approved" as const) : ("rejected" as const);
      const ids = new Set<string>((Array.isArray(body.ids) ? body.ids : []).slice(0, 400).map(String));
      const all = action === "approve" && body.all === true;
      // Boş seçim hiçbir şeyi değiştirmez
      const questions = all || ids.size ? await apiReview(event, appId, status, all ? "pending" : [...ids]) : await apiQuestions(event, appId);
      await clearQuizLists();
      return { questions };
    },
    { owner: true }
  )
);
