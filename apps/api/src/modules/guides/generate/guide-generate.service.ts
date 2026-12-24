import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { GUIDE_READER_XP, guideIgdbId, guideKind, guideSettled, type GuideSection, type GuideVideoRun } from "@npmrungame/shared/guide";
import { ENV, type Env } from "../../../config/env.js";
import type { AiKind } from "@npmrungame/shared/aiUsage";
import { AiUsageService } from "../../../infra/ai/ai-usage.service.js";
import { askGemini, GeminiError, type GeminiVideo } from "../../../integrations/gemini.js";
import { steamAchievements } from "../../../integrations/steam.js";
import { DocsService } from "../../docs/docs.service.js";
import { GuidesStore, suggestionsOf, videoRunsOf } from "../guides.store.js";
import { GuideProducer } from "./guide.producer.js";
import { PLAN_SCHEMA, planPrompt, SECTION_SCHEMA, sectionPrompt } from "./guide-prompt.js";
import { sectionSources, wikiCandidates, wikipediaText, type GuideTarget } from "./guide-sources.js";
import { cleanPlan, cleanSection } from "./guide-validate.js";
import { applyEdits, cleanEdits, VIDEO_SCHEMA, videoPrompt } from "./guide-video.js";

/** Quiz ile aynı ücretsiz modeller; yoğunlukta (5xx) dönüşümlü denenir */
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
/** Uzun bölüm yazımı ~30-60 sn sürebiliyor; kimse beklemiyor */
const BUDGET_MS = 150_000;
const MIN_LEFT_MS = 20_000;
const RETRY_WAIT_MS = 5_000;
/** Video izlemek (20-30 dk'lık video) birkaç dakika sürebilir */
const VIDEO_BUDGET_MS = 7 * 60_000;

export const blankSection = (key: string, goal: string, pages: string[]): GuideSection => {
  const kind = guideKind(key);
  return { key, title: kind?.title ?? key, goal, pages, status: "planned", spoiler: !!(kind && "spoiler" in kind && kind.spoiler), intro: "", blocks: [], sources: [], unverified: [], error: "", atMs: 0, edited: false };
};

/**
 * Rehber üretimi (worker): plan (1 istek) → her bölüm ayrı iş, aralıklı (bölüm başına 1 istek).
 * Bitince site sahibine "taslak hazır" bildirimi; yayına site sahibi alır.
 */
@Injectable()
export class GuideGenerateService {
  private readonly log = new Logger(GuideGenerateService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(GuidesStore) private readonly store: GuidesStore,
    @Inject(GuideProducer) private readonly producer: GuideProducer,
    @Inject(DocsService) private readonly docs: DocsService,
    @Inject(AiUsageService) private readonly usage: AiUsageService
  ) {}

  async plan(appId: number) {
    const row = await this.store.get(appId);
    if (!row || row.status !== "draft") return { skipped: "not_draft" };
    if (!this.env.GEMINI_API_KEY) return this.failPlan(appId, "not_configured");
    const t: GuideTarget = { appId, name: row.name, header: row.header };
    await this.store.mutate(appId, () => ({ stage: "sources" }));
    const [{ wiki, titles }, wikipedia, achievements] = await Promise.all([
      wikiCandidates(t.name),
      wikipediaText(t.name).catch(() => []),
      this.env.STEAM_WEB_API_KEY && !guideIgdbId(appId) ? steamAchievements(this.env.STEAM_WEB_API_KEY, appId).then((l) => l.length >= 8, () => false) : Promise.resolve(false),
    ]);
    if (!wiki && !wikipedia.length) return this.failPlan(appId, "no_source");
    await this.store.mutate(appId, () => ({ stage: "plan", wiki }));
    let plan;
    try {
      plan = cleanPlan(await this.ask(planPrompt(t, wikipedia, titles, achievements), PLAN_SCHEMA), titles, achievements);
    } catch (e) {
      if (!(e instanceof GeminiError)) throw e;
      return this.failPlan(appId, e.message);
    }
    if (!plan.length) return this.failPlan(appId, "empty_plan");
    await this.store.mutate(appId, () => ({ wiki, stage: "", lastError: "", sections: plan.map((p) => blankSection(p.key, p.goal, p.pages)) }));
    await this.producer.sections(appId, plan.map((p) => p.key));
    this.log.log(`${appId} ${t.name}: plan ${plan.map((p) => p.key).join(", ")} (wiki: ${wiki || "yok"})`);
    return { ok: true, sections: plan.length };
  }

  async section(appId: number, key: string) {
    const row = await this.store.get(appId);
    const s = row && (row.sections as unknown as GuideSection[]).find((x) => x.key === key);
    if (!row || !s || (s.status !== "planned" && s.status !== "writing")) return { skipped: "gone" };
    await this.patch(appId, key, { status: "writing", error: "" });
    const t: GuideTarget = { appId, name: row.name, header: row.header };
    const sources = await sectionSources(t, key, row.wiki, s.pages, this.env.STEAM_WEB_API_KEY);
    if (!sources.length) return this.finish(appId, key, { status: "empty", error: "no_source" });
    const others = (row.sections as unknown as GuideSection[]).filter((x) => x.key !== key).map((x) => x.title);
    try {
      const out = cleanSection(await this.ask(sectionPrompt(t, s.title, s.goal, others, sources, s.spoiler), SECTION_SCHEMA), sources);
      if (out.empty) return this.finish(appId, key, { status: "empty", error: "" });
      return this.finish(appId, key, { status: "done", intro: out.intro, blocks: out.blocks, facts: out.facts, sources: out.sources, unverified: out.unverified, edited: false });
    } catch (e) {
      if (!(e instanceof GeminiError)) throw e;
      return this.finish(appId, key, { status: "failed", error: e.message });
    }
  }

  /**
   * Tek tam çözüm videosu: model izler, rehberle karşılaştırır, değişiklik listesi döndürür.
   * Yayında değilse değişiklikler hemen uygulanır; yayındaysa site sahibinin onayına öneri olarak düşer.
   */
  async video(appId: number, id: string) {
    const row = await this.store.get(appId);
    const run = row && videoRunsOf(row).find((r) => r.id === id);
    if (!row || !run || (run.status !== "queued" && run.status !== "running")) return { skipped: "gone" };
    if (!this.env.GEMINI_API_KEY) return this.finishVideo(appId, id, { status: "failed", error: "not_configured" });
    await this.patchRun(appId, id, { status: "running", error: "" });
    const sections = row.sections as unknown as GuideSection[];
    let out;
    try {
      const raw = await this.ask(videoPrompt(row.name, sections), VIDEO_SCHEMA, [{ type: "video", uri: run.url, resolution: "low" }], VIDEO_BUDGET_MS);
      out = cleanEdits(raw, sections, run.url);
    } catch (e) {
      if (!(e instanceof GeminiError)) throw e;
      return this.finishVideo(appId, id, { status: "failed", error: e.message });
    }
    if (!out.usable) return this.finishVideo(appId, id, { status: "failed", error: "not_usable" });
    const edits = out.edits;
    let counts = { applied: 0, suggested: 0, skipped: 0 };
    await this.store.mutate(appId, (r, current) => {
      if (r.status === "published" && !run.direct) {
        const now = Date.now();
        const fresh = edits.map((e) => ({ ...e, id: randomBytes(6).toString("base64url"), createdAtMs: now }));
        counts = { applied: 0, suggested: fresh.length, skipped: 0 };
        return { suggestions: [...suggestionsOf(r), ...fresh].slice(-80) };
      }
      const res = applyEdits(current, edits);
      counts = { applied: res.applied.length, suggested: 0, skipped: res.skipped.length };
      return { sections: res.sections };
    });
    return this.finishVideo(appId, id, { status: "done", ...counts });
  }

  private patchRun(appId: number, id: string, data: Partial<GuideVideoRun>) {
    return this.store.mutate(appId, (r) => ({ videoRuns: videoRunsOf(r).map((x) => (x.id === id ? { ...x, ...data } : x)) }));
  }

  /** Video bitti; hepsi bittiyse site sahibine haber */
  private async finishVideo(appId: number, id: string, data: Partial<GuideVideoRun>) {
    let all = false;
    const row = await this.store.mutate(appId, (r) => {
      const runs = videoRunsOf(r).map((x) => (x.id === id ? { ...x, ...data, atMs: Date.now() } : x));
      all = runs.every((x) => x.status === "done" || x.status === "failed");
      return { videoRuns: runs };
    });
    this.log.log(`${appId} video ${id}: ${data.status}${data.error ? ` (${data.error})` : ""} +${data.applied ?? 0} öneri ${data.suggested ?? 0} atlanan ${data.skipped ?? 0}`);
    if (all) {
      const runs = videoRunsOf(row);
      await this.notify(appId, `guide_video_${appId}`, {
        type: "guide_video",
        appId,
        slug: row.slug,
        gameName: row.name,
        gameImage: row.header || null,
        count: runs.filter((x) => x.status === "done").length,
        applied: runs.reduce((n, x) => n + x.applied, 0),
        suggested: runs.reduce((n, x) => n + x.suggested, 0),
      });
      // Gelişirken yayınlandıysa oyunculara "rehber hazır" şimdi gider (yayında gönderilmedi)
      const startedMs = Math.min(...runs.map((x) => x.dueAtMs)) - 60_000;
      if (row.status === "published" && row.publishedAt && row.publishedAt.getTime() >= startedMs) await this.notifyPlayers(row);
    }
    return { ok: data.status === "done", status: data.status };
  }

  private patch(appId: number, key: string, data: Partial<GuideSection>) {
    return this.store.mutate(appId, (_r, sections) => ({ sections: sections.map((x) => (x.key === key ? { ...x, ...data } : x)) }));
  }

  /** Bölüm bitti; hepsi bittiyse taslak onaya düşer, site sahibine haber gider */
  private async finish(appId: number, key: string, data: Partial<GuideSection>) {
    let ready = false;
    const row = await this.store.mutate(appId, (r, sections) => {
      const next = sections.map((x) => (x.key === key ? { ...x, ...data, atMs: Date.now() } : x));
      ready = r.status === "draft" && guideSettled(next);
      return { sections: next, ...(ready ? { status: "review", generatedAt: new Date() } : {}) };
    });
    this.log.log(`${appId} ${key}: ${data.status}${data.error ? ` (${data.error})` : ""}`);
    if (ready) await this.tellOwner(row.appId, row.slug, row.name, row.header);
    return { ok: data.status === "done", status: data.status };
  }

  private async failPlan(appId: number, error: string) {
    this.log.warn(`${appId}: plan ${error}`);
    await this.store.mutate(appId, () => ({ lastError: error, stage: "", status: "review" }));
    return { ok: false, error };
  }

  private tellOwner(appId: number, slug: string, name: string, header: string) {
    return this.notify(appId, `guide_review_${appId}`, { type: "guide_review", appId, slug, gameName: name, gameImage: header || null });
  }

  /** Site sahibine bildirim (aynı kimlik üstüne yazılır, çoğalmaz) */
  /** Oyunu en az 1 saat oynamış, rehberi açabilecek (seviye 5+) üyelere "uçtan uca rehber hazır" */
  private async notifyPlayers(row: { appId: number; slug: string; name: string; header: string }) {
    const key = String(row.appId);
    const rows = await this.store.prisma.$queryRaw<{ id: string }[]>`
      SELECT r.id FROM docs r
      JOIN docs u ON u.collection = 'registered_users' AND u.id = r.id
      WHERE r.collection = 'rank_scan_state'
        AND jsonb_typeof(r.data->'steam'->${key}) = 'array'
        AND (r.data->'steam'->${key}->>0) ~ '^[0-9.]+$' AND (r.data->'steam'->${key}->>0)::numeric >= 60
        AND (u.data->>'badgeXp') ~ '^[0-9.]+$' AND (u.data->>'badgeXp')::numeric >= ${GUIDE_READER_XP}
      LIMIT 3000`;
    const uids = rows.map((r) => r.id).filter((uid) => uid !== this.env.OWNER_UID);
    const now = Date.now();
    for (let i = 0; i < uids.length; i += 300) {
      await this.docs
        .commit({ server: true }, uids.slice(i, i + 300).map((uid) => ({
          type: "set" as const,
          path: `registered_users/${uid}/notifications/guide_ready_${row.appId}`,
          data: { type: "guide_ready", appId: row.appId, slug: row.slug, gameName: row.name, gameImage: row.header || null, read: false, createdAtMs: now },
        })))
        .catch((e: Error) => this.log.warn(`oyuncu bildirimi yazılamadı: ${e.message}`));
    }
    this.log.log(`${row.appId} rehber hazır bildirimi: ${uids.length} oyuncu`);
  }

  private async notify(_appId: number, id: string, data: Record<string, unknown>) {
    if (!this.env.OWNER_UID) return;
    await this.docs
      .commit({ server: true }, [{ type: "set", path: `registered_users/${this.env.OWNER_UID}/notifications/${id}`, data: { ...data, read: false, createdAtMs: Date.now() } }])
      .catch((e: Error) => this.log.warn(`bildirim yazılamadı: ${e.message}`));
  }

  private async ask(prompt: string, schema: object, media?: GeminiVideo[], budgetMs = BUDGET_MS): Promise<unknown> {
    const deadline = Date.now() + budgetMs;
    const models = [...new Set([this.env.GEMINI_MODEL, ...MODELS].filter(Boolean))].slice(0, 2);
    const kind: AiKind = media?.length ? "video" : "guide";
    let error = new GeminiError("no_time");
    for (let i = 0; ; i++) {
      const left = deadline - Date.now();
      if (left < MIN_LEFT_MS) throw error;
      try {
        return await askGemini({ key: this.env.GEMINI_API_KEY, model: models[i % models.length]!, prompt, schema, timeoutMs: left, media, meter: (e) => this.usage.record({ ...e, kind }) });
      } catch (e) {
        if (!(e instanceof GeminiError) || !/^5\d\d$|^timeout$/.test(e.code)) throw e;
        error = e;
        await sleep(RETRY_WAIT_MS);
      }
    }
  }
}
