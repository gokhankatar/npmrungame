import { quizMediaById } from "~/utils/quiz/quizMedia";
import { assertKnownMedia, parseAppId, readIndex, updateBank } from "../../utils/modules/quiz/quizBank";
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

      if (action === "generate") {
        assertKnownMedia(appId);
        const row = (await readIndex()).find((r) => r.appId === appId);
        const name = row?.name || quizMediaById(appId)?.name || cleanName(String(body?.name || "").slice(0, 120));
        if (!name) throw createError({ statusCode: 400, statusMessage: "bad_name" });
        return runQuizGenerate([], { only: { appId, name, header: row?.header || quizMediaById(appId)?.poster || steamHeaderUrl(appId) } });
      }

      if (action === "show" || action === "hide" || action === "delete") {
        await updateBank(appId, (b) => {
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
      const ids = new Set((Array.isArray(body.ids) ? body.ids : []).slice(0, 400).map(String));
      const all = action === "approve" && body.all === true;
      const bank = await updateBank(appId, (b) =>
        b.name ? { ...b, questions: b.questions.map((q) => (ids.has(q.id) || (all && q.status === "pending") ? { ...q, status } : q)) } : null
      );
      await clearQuizLists();
      return { questions: bank?.questions || [] };
    },
    { owner: true }
  )
);
