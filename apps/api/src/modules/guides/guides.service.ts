import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  GUIDE_VIDEO_DAY_S, guideSlug, type GuideAdminRow, type GuideAnalyzeVideo, type GuideAdminView, type GuideBlock, type GuideCard, type GuideImproving, type GuideSection, type GuideStatus, type GuideVideoRun, type GuideView,
} from "@npmrungame/shared/guide";
import { RedisService } from "../../infra/redis/redis.service.js";
import { GuideProducer } from "./generate/guide.producer.js";
import { blankSection } from "./generate/guide-generate.service.js";
import { VIDEO_GAP_MS } from "./generate/guide.queue.js";
import { applyEdits } from "./generate/guide-video.js";
import { GuidesStore, sectionsOf, suggestionsOf, videoRunsOf, type GuideRow } from "./guides.store.js";

/** Kendiliğinden en fazla günde bir rehber (kota ve sunucu dostu) */
const ROUND_KEY = "npmrungame:guide:round";
const ROUND_EVERY_S = 20 * 60 * 60;

export type GuideTargetIn = { appId: number; name: string; header: string };

const ms = (d: Date | null) => d?.getTime() ?? 0;

function adminRow(r: GuideRow): GuideAdminRow {
  const s = sectionsOf(r);
  return {
    appId: r.appId,
    slug: r.slug,
    name: r.name,
    header: r.header,
    status: r.status as GuideStatus,
    stage: r.stage as GuideAdminRow["stage"],
    videoBusy: videoRunsOf(r).filter((x) => x.status === "queued" || x.status === "running").length,
    pendingSuggestions: suggestionsOf(r).length,
    wiki: r.wiki,
    playlist: r.playlist,
    lastError: r.lastError,
    done: s.filter((x) => x.status === "done").length,
    total: s.length,
    writing: s.filter((x) => x.status === "planned" || x.status === "writing").length,
    unverified: s.reduce((n, x) => n + (x.status === "done" ? x.unverified.length : 0), 0),
    generatedAtMs: ms(r.generatedAt),
    publishedAtMs: ms(r.publishedAt),
    updatedAtMs: ms(r.updatedAt),
  };
}

const card = (r: GuideRow): GuideCard => ({
  appId: r.appId,
  slug: r.slug,
  name: r.name,
  header: r.header,
  publishedAtMs: ms(r.publishedAt),
  updatedAtMs: ms(r.updatedAt),
  sections: sectionsOf(r).filter((s) => s.status === "done").length,
  ...(improvingOf(r) ? { improving: improvingOf(r)! } : {}),
});

/** Videolar hâlâ izleniyorsa okuyucuya "rehber gelişiyor" bilgisi */
function improvingOf(r: GuideRow): GuideImproving | null {
  const runs = videoRunsOf(r);
  const open = runs.filter((x) => x.status === "queued" || x.status === "running");
  if (!open.length) return null;
  const untilMs = Math.max(...open.map((x) => x.dueAtMs)) + 10 * 60_000;
  return { done: runs.filter((x) => x.status === "done").length, total: runs.length, untilMs };
}

@Injectable()
export class GuidesService {
  constructor(
    @Inject(GuidesStore) private readonly store: GuidesStore,
    @Inject(GuideProducer) private readonly producer: GuideProducer,
    @Inject(RedisService) private readonly redis: RedisService
  ) {}

  private get prisma() {
    return this.store.prisma;
  }

  // ── Herkese açık ──

  async published(): Promise<GuideCard[]> {
    const rows = await this.prisma.guide.findMany({ where: { status: "published" }, orderBy: { publishedAt: "desc" } });
    return rows.map(card);
  }

  async bySlug(slug: string, draft = false): Promise<GuideView> {
    const r = await this.prisma.guide.findUnique({ where: { slug } });
    if (!r || (!draft && r.status !== "published")) throw new NotFoundException("no_guide");
    return {
      ...card(r),
      wiki: r.wiki.replace(/api\.php$/, ""),
      // Tam çözüm videoları yalnızca öğrenme kaynağı: ziyaretçiye gösterilmez
      playlist: "",
      body: sectionsOf(r)
        .filter((s) => s.status === "done")
        .map(({ key, title, spoiler, intro, blocks, sources, facts }) => ({
          key,
          title,
          spoiler,
          intro,
          facts: facts || [],
          blocks: blocks.map(({ heading, body, tips }) => ({ heading, body, tips })),
          sources: sources.filter((x) => !/youtube\.com|youtu\.be/.test(x.url)),
        })),
    };
  }

  // ── Site sahibi ──

  /** Üyelerin son 120 günde "Şu an oynadıklarım"a eklediği Steam oyunları, en yeniden eskiye (rehber önerisi için) */
  async recentGames(): Promise<{ appId: number; name: string; players: number; lastMs: number }[]> {
    const rows = await this.prisma.$queryRaw<{ app: number; name: string | null; players: bigint; last: Date | null }[]>`
      select app, max(name) as name, count(distinct user_id) as players, max(created_at) as last from (
        select user_id, created_at, game->>'name' as name,
          case when game->>'steamAppId' ~ '^[0-9]{1,9}$' then (game->>'steamAppId')::int
               when id ~ '^auto_steam_[0-9]{1,9}$' then substring(id from 12)::int end as app
        from list_items
        where list = 'current_games' and (created_at is null or created_at > now() - interval '120 days')
      ) t
      where app is not null
      group by app
      order by max(created_at) desc nulls last
      limit 40`;
    return rows.map((r) => ({ appId: r.app, name: r.name || "", players: Number(r.players), lastMs: r.last ? r.last.getTime() : 0 }));
  }

  async list(): Promise<GuideAdminRow[]> {
    const rows = await this.prisma.guide.findMany({ orderBy: { updatedAt: "desc" } });
    return rows.map(adminRow);
  }

  /** Bilinen oyunlar (otomatik seçim atlar) */
  async known(): Promise<number[]> {
    return (await this.prisma.guide.findMany({ select: { appId: true } })).map((r) => r.appId);
  }

  async view(appId: number): Promise<GuideAdminView> {
    const r = await this.store.get(appId);
    if (!r) throw new NotFoundException("no_guide");
    return { ...adminRow(r), sections: sectionsOf(r), videoRuns: videoRunsOf(r), suggestions: suggestionsOf(r) };
  }

  /** Yeni rehber ya da baştan üretim (bölümler silinir, oynatma listesi kalır) */
  async start(t: GuideTargetIn, playlist?: string): Promise<GuideAdminView> {
    const existing = await this.store.get(t.appId);
    if (existing?.status === "draft" && sectionsOf(existing).some((s) => s.status === "planned" || s.status === "writing")) throw new ConflictException("busy");
    const slug = existing?.slug ?? (await this.freeSlug(guideSlug(t.name), t.appId));
    const data = { name: t.name.slice(0, 200), header: t.header || existing?.header || "", status: "draft", stage: "sources", sections: [], lastError: "", ...(playlist !== undefined ? { playlist } : {}) };
    await this.prisma.guide.upsert({ where: { appId: t.appId }, create: { appId: t.appId, slug, ...data }, update: data });
    await this.producer.plan(t.appId);
    return this.view(t.appId);
  }

  private async freeSlug(slug: string, appId: number) {
    const taken = await this.prisma.guide.findUnique({ where: { slug }, select: { appId: true } });
    return taken && taken.appId !== appId ? `${slug}-${appId}` : slug;
  }

  /** Durum: review ↔ published ↔ hidden. Yayına ilk çıkış zamanı tutulur (oyunculara bildirim bir kez) */
  async setStatus(appId: number, status: GuideStatus): Promise<{ view: GuideAdminView; firstPublish: boolean }> {
    if (status === "draft") throw new BadRequestException("bad_status");
    let firstPublish = false;
    await this.store.mutate(appId, (r, sections) => {
      if (r.status === "draft") throw new ConflictException("busy");
      if (status === "published" && !sections.some((s) => s.status === "done")) throw new BadRequestException("empty_guide");
      firstPublish = status === "published" && !r.publishedAt;
      return { status, ...(firstPublish ? { publishedAt: new Date() } : {}) };
    });
    return { view: await this.view(appId), firstPublish };
  }

  async setPlaylist(appId: number, playlist: string) {
    await this.store.mutate(appId, () => ({ playlist }));
    return this.view(appId);
  }

  /**
   * Tam çözüm videolarını izlet: henüz izlenmemiş (ya da hatalı) videolar sıraya girer. Site, oynatma listelerini açıp
   * videoları süreleriyle gönderir (Gemini tek video izler). Günde en fazla GUIDE_VIDEO_DAY_S saniye: fazlası ertesi güne kalır.
   */
  async analyzeVideos(appId: number, vids: GuideAnalyzeVideo[], again = false, direct = false) {
    const jobs: { id: string; delay: number }[] = [];
    await this.store.mutate(appId, (r, sections) => {
      if (r.status === "draft") throw new ConflictException("busy");
      if (!sections.some((s) => s.status === "done")) throw new BadRequestException("empty_guide");
      const old = videoRunsOf(r);
      if (old.some((x) => x.status === "queued" || x.status === "running")) throw new ConflictException("video_busy");
      const now = Date.now();
      let day = 0;
      let used = 0;
      let slot = 0;
      const runs: GuideVideoRun[] = [...new Map(vids.map((v) => [v.id, v])).values()].map((v) => {
        const prev = old.find((x) => x.id === v.id);
        if (prev && prev.status === "done" && !again) return prev;
        const sec = v.seconds || 1200;
        if (used && used + sec > GUIDE_VIDEO_DAY_S) {
          day += 1;
          used = 0;
          slot = 0;
        }
        used += sec;
        const delay = day * 24 * 3600_000 + slot++ * VIDEO_GAP_MS;
        jobs.push({ id: v.id, delay });
        return { id: v.id, url: `https://www.youtube.com/watch?v=${v.id}`, title: v.title.slice(0, 200), seconds: v.seconds, status: "queued", dueAtMs: now + delay, atMs: now, error: "", applied: 0, suggested: 0, skipped: 0, ...(direct ? { direct: true } : {}) };
      });
      if (!jobs.length) throw new BadRequestException("videos_done");
      return { videoRuns: runs };
    });
    await this.producer.videos(appId, jobs);
    return this.view(appId);
  }

  /** Yayındaki rehber için video önerisi: onaylanırsa uygulanır, her durumda listeden düşer */
  async decideSuggestion(appId: number, id: string, accept: boolean) {
    let applied = false;
    await this.store.mutate(appId, (r, sections) => {
      const list = suggestionsOf(r);
      const s = list.find((x) => x.id === id);
      if (!s) throw new NotFoundException("no_suggestion");
      const rest = list.filter((x) => x.id !== id);
      if (!accept) return { suggestions: rest };
      const res = applyEdits(sections, [s]);
      applied = res.applied.length > 0;
      if (!applied) throw new ConflictException("not_applicable");
      return { suggestions: rest, sections: res.sections };
    });
    return { view: await this.view(appId), applied };
  }

  /** Site sahibinin düzeltmesi */
  async editSection(appId: number, key: string, b: { title?: string; intro?: string; blocks?: GuideBlock[]; spoiler?: boolean }) {
    await this.store.mutate(appId, (_r, sections) => {
      if (!sections.some((s) => s.key === key)) throw new NotFoundException("no_section");
      return {
        sections: sections.map((s): GuideSection =>
          s.key === key ? { ...s, ...b, status: "done", unverified: b.blocks || b.intro !== undefined ? [] : s.unverified, edited: true, atMs: Date.now() } : s
        ),
      };
    });
    return this.view(appId);
  }

  async removeSection(appId: number, key: string) {
    await this.store.mutate(appId, (_r, sections) => ({ sections: sections.filter((s) => s.key !== key) }));
    return this.view(appId);
  }

  /** Tek bölümü yeniden yaz (plan aynı kalır); yoksa plana eklenir */
  async regenerate(appId: number, key: string, goal?: string) {
    await this.store.mutate(appId, (_r, sections) => {
      const has = sections.find((s) => s.key === key);
      if (has && (has.status === "planned" || has.status === "writing")) throw new ConflictException("busy");
      const fresh = { ...(has ?? blankSection(key, goal ?? "", [])), ...(goal ? { goal } : {}), status: "planned" as const, error: "" };
      return { sections: has ? sections.map((s) => (s.key === key ? fresh : s)) : [...sections, fresh] };
    });
    await this.producer.sections(appId, [key]);
    return this.view(appId);
  }

  async remove(appId: number) {
    await this.prisma.guide.deleteMany({ where: { appId } });
  }

  /** Günlük tur: üretilen rehber yoksa sıradaki (oyuncuların en çok oynadığı) oyun için başlar */
  async round(targets: GuideTargetIn[]): Promise<{ started?: string; skipped?: string }> {
    const busy = await this.prisma.guide.count({ where: { status: "draft" } });
    if (busy) return { skipped: "busy" };
    const known = new Set(await this.known());
    const next = targets.find((t) => !known.has(t.appId));
    if (!next) return { skipped: "none" };
    if (!(await this.redis.client.set(ROUND_KEY, String(next.appId), "EX", ROUND_EVERY_S, "NX"))) return { skipped: "not_due" };
    await this.start(next);
    return { started: next.name };
  }
}
