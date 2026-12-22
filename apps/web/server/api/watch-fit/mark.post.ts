/**
 * POST /api/watch-fit/mark { key, mark } — izledim / beğendim / beğenmedim / listeme ekle / ilgilenmiyorum; mark: null kaldırır.
 * İşaretler sonraki önerilerde zevke katılır, işaretli yapım bir daha önerilmez.
 */
import { WATCH_MARKS, type WatchMark } from "~/utils/watch/watchFit";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { loadCatalog } from "../../utils/modules/watch/mediaCatalog";
import { readState, writeState } from "../../utils/modules/watch/watchFitEngine";

const MAX_MARKS = 3000;

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`watchfit:mark:${uid}`, 120, 60_000);
  const body = (await readBody(event).catch(() => ({}))) || {};
  const key = String(body.key || "");
  const mark = body.mark == null ? null : (String(body.mark) as WatchMark);
  if (!/^[mt]\d{1,9}$/.test(key) || (mark && !WATCH_MARKS.includes(mark))) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  if (!(await loadCatalog()).has(key)) throw createError({ statusCode: 404, statusMessage: "not_found" });
  const s = await readState(uid);
  const marks = { ...s.marks };
  const markAt = { ...s.markAt };
  if (mark) {
    marks[key] = mark;
    markAt[key] = Date.now();
  } else {
    delete marks[key];
    delete markAt[key];
  }
  // En eski işaretler düşer
  const keys = Object.keys(marks);
  if (keys.length > MAX_MARKS) {
    for (const k of keys.sort((a, b) => (markAt[a] || 0) - (markAt[b] || 0)).slice(0, keys.length - MAX_MARKS)) {
      delete marks[k];
      delete markAt[k];
    }
  }
  await writeState(uid, { marks, markAt });
  return { ok: true, mark };
});
