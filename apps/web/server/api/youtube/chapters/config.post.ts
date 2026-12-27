/** POST /api/youtube/chapters/config — ayarı güncelle (enabled, autoWrite, playlists). Sahip/dev. */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../../utils/modules/auth/session";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { setChapterConfig, type ChapterPlaylist } from "../../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`yt-chapters-cfg:${uid}`, 30, 60_000);

  const body = (await readBody(event)) || {};
  const patch: Record<string, unknown> = {};
  if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
  if (typeof body.autoWrite === "boolean") patch.autoWrite = body.autoWrite;
  if (typeof body.suggestTitle === "boolean") patch.suggestTitle = body.suggestTitle;
  if (typeof body.autoWriteTitle === "boolean") patch.autoWriteTitle = body.autoWriteTitle;
  if (typeof body.suggestDesc === "boolean") patch.suggestDesc = body.suggestDesc;
  if (typeof body.autoWriteDesc === "boolean") patch.autoWriteDesc = body.autoWriteDesc;
  if (Array.isArray(body.playlists)) {
    patch.playlists = body.playlists
      .map((p: any): ChapterPlaylist => ({ id: String(p?.id || "").trim(), title: String(p?.title || "").trim() }))
      .filter((p: ChapterPlaylist) => p.id)
      .slice(0, 50);
  }

  const config = await setChapterConfig(uid, patch);
  return { ok: true, config };
});
