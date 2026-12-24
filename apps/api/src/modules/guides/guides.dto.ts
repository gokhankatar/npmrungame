import { GUIDE_ANALYZE_MAX, GUIDE_KINDS, GUIDE_VIDEO_MAX, guideVideoOf } from "@npmrungame/shared/guide";
import { z } from "zod";

const appId = z.coerce.number("bad_app_id").int("bad_app_id").positive("bad_app_id").max(2 ** 31 - 1, "bad_app_id");
export const appIdParam = appId;
export const slugParam = z.string("bad_slug").regex(/^[a-z0-9-]{1,120}$/, "bad_slug");
export const keyParam = z.enum(GUIDE_KINDS.map((k) => k.key) as [string, ...string[]], "bad_section");

/** YouTube videoları ya da oynatma listeleri, satır satır (en fazla GUIDE_VIDEO_MAX; boş olabilir) */
const playlist = z
  .string("bad_playlist")
  .max(3000, "bad_playlist")
  .transform((s) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean))
  .refine((lines) => lines.length <= GUIDE_VIDEO_MAX && lines.every((l) => guideVideoOf(l)), "bad_playlist")
  .transform((lines) => [...new Set(lines.map((l) => guideVideoOf(l)!.url))].join("\n"));
const target = { appId, name: z.string("bad_name").trim().min(1, "bad_name").max(200, "bad_name"), header: z.string().trim().max(500).default("") };

export const startBody = z.object({ name: target.name, header: target.header, playlist: playlist.optional() }, "bad_request");
export const statusBody = z.object({ status: z.enum(["review", "published", "hidden"], "bad_status") }, "bad_request");
export const playlistBody = z.object({ playlist }, "bad_request");
export const analyzeBody = z.object(
  {
    again: z.boolean().default(false),
    direct: z.boolean().default(false),
    videos: z
      .array(z.object({ id: z.string().regex(/^[\w-]{11}$/, "bad_video"), title: z.string().trim().max(200).default(""), seconds: z.number().int().min(0).max(36_000).default(0) }), "bad_request")
      .min(1, "no_videos")
      .max(GUIDE_ANALYZE_MAX, "too_many_videos"),
  },
  "bad_request"
);
export const suggestionParam = z.string("bad_suggestion").regex(/^[\w-]{4,20}$/, "bad_suggestion");
export const decideBody = z.object({ accept: z.boolean("bad_request") }, "bad_request");
const block = z.object({ heading: z.string().trim().min(1).max(120), body: z.string().trim().min(1).max(6_000), tips: z.array(z.string().trim().min(1).max(300)).max(6).default([]) });
export const editBody = z.object(
  { title: z.string().trim().min(1).max(120).optional(), intro: z.string().trim().max(1_200).optional(), blocks: z.array(block).max(12).optional(), spoiler: z.boolean().optional() },
  "bad_request"
);
export const regenerateBody = z.object({ goal: z.string().trim().max(400).optional() }, "bad_request");
export const roundBody = z.object({ targets: z.array(z.object(target)).max(60) }, "bad_request");
