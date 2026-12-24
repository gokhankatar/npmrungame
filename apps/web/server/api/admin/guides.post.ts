import { guideIgdbId, type GuideAdminView } from "../../../../../packages/shared/src/guide";
import { steamHeaderUrl } from "../../utils/integrations/steam/steamApi";
import { adminGuide, adminGuideCall, clearGuides, guideAnalyzeVideos, notifyGuidePlayers } from "../../utils/modules/guides/guideApi";
import { parseAppId } from "../../utils/modules/quiz/quizCards";
import { quizHandler } from "../../utils/modules/quiz/quizHttp";

const KEY = /^[a-z]{2,20}$/;

/**
 * POST /api/admin/guides — site sahibi. { action, appId, ... }
 *  start {name, playlist?} · status {status} · playlist {playlist} · edit {key, title?, intro?, blocks?, spoiler?}
 *  regenerate {key, goal?} · removeSection {key} · remove · analyze {again?, direct?} (videoları izlet; direct: yayındayken de doğrudan uygula) · suggestion {id, accept}
 */
/** IGDB oyunlarında kapak aramadan gelir; yalnızca IGDB görsel adresi kabul edilir */
const igdbHeader = (u: unknown) => (/^https:\/\/images\.igdb\.com\/igdb\/image\/upload\/[\w/.-]+$/.test(String(u || "")) ? String(u) : "");

export default defineEventHandler((event) =>
  quizHandler(
    event,
    async (uid) => {
      const b = (await readBody(event).catch(() => null)) || {};
      const appId = parseAppId(b.appId);
      const key = String(b.key || "");
      if (["edit", "regenerate", "removeSection"].includes(b.action) && !KEY.test(key)) throw createError({ statusCode: 400, statusMessage: "bad_section" });
      let guide: GuideAdminView | undefined;
      switch (b.action) {
        case "start":
          guide = await adminGuideCall(event, `${appId}`, "POST", { name: String(b.name || ""), header: guideIgdbId(appId) ? igdbHeader(b.header) : steamHeaderUrl(appId), ...(b.playlist !== undefined ? { playlist: String(b.playlist) } : {}) });
          break;
        case "status": {
          const r = await adminGuideCall<{ view: GuideAdminView; firstPublish: boolean }>(event, `${appId}/status`, "PATCH", { status: String(b.status || "") });
          guide = r.view;
          await clearGuides();
          // Gelişirken yayınlanırsa bildirim videolar bitince api'den gider
          const notified = r.firstPublish && !r.view.videoRuns.some((x) => x.status === "queued" || x.status === "running") ? await notifyGuidePlayers(r.view, uid) : 0;
          return { guide, notified };
        }
        case "playlist":
          guide = await adminGuideCall(event, `${appId}/playlist`, "PATCH", { playlist: String(b.playlist ?? "") });
          break;
        case "edit": {
          const { action: _a, appId: _i, key: _k, ...patch } = b;
          guide = await adminGuideCall(event, `${appId}/sections/${key}`, "PATCH", patch);
          break;
        }
        case "regenerate":
          guide = await adminGuideCall(event, `${appId}/sections/${key}/regenerate`, "POST", b.goal ? { goal: String(b.goal) } : {});
          break;
        case "removeSection":
          guide = await adminGuideCall(event, `${appId}/sections/${key}`, "DELETE");
          break;
        case "analyze": {
          const current = await adminGuide(event, appId);
          const videos = await guideAnalyzeVideos(event, current.playlist);
          if (!videos.length) throw createError({ statusCode: 400, statusMessage: "no_videos" });
          guide = await adminGuideCall(event, `${appId}/videos/analyze`, "POST", { videos, again: b.again === true, direct: b.direct === true });
          break;
        }
        case "suggestion": {
          const id = String(b.id || "");
          if (!/^[\w-]{4,20}$/.test(id)) throw createError({ statusCode: 400, statusMessage: "bad_suggestion" });
          const r = await adminGuideCall<{ view: GuideAdminView; applied: boolean }>(event, `${appId}/suggestions/${id}`, "POST", { accept: b.accept === true });
          guide = r.view;
          break;
        }
        case "remove":
          await adminGuideCall(event, `${appId}`, "DELETE");
          await clearGuides();
          return { ok: true };
        default:
          throw createError({ statusCode: 400, statusMessage: "bad_action" });
      }
      if (guide?.status === "published") await clearGuides();
      return { guide };
    },
    { owner: true }
  )
);
