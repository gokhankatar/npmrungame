import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@npmrungame/db";
import type { GuideSection, GuideSuggestion, GuideVideoRun } from "@npmrungame/shared/guide";
import { PrismaService } from "../../infra/prisma/prisma.service.js";

export type GuideRow = NonNullable<Awaited<ReturnType<PrismaService["guide"]["findUnique"]>>>;
export const sectionsOf = (row: { sections: unknown }) => (Array.isArray(row.sections) ? (row.sections as GuideSection[]) : []);
export const videoRunsOf = (row: { videoRuns: unknown }) => (Array.isArray(row.videoRuns) ? (row.videoRuns as GuideVideoRun[]) : []);
export const suggestionsOf = (row: { suggestions: unknown }) => (Array.isArray(row.suggestions) ? (row.suggestions as GuideSuggestion[]) : []);
const json = (s: unknown[]) => s as unknown as Prisma.InputJsonValue;
type Patch = Partial<Pick<GuideRow, "status" | "stage" | "lastError" | "wiki" | "playlist" | "name" | "header" | "generatedAt" | "publishedAt">> & {
  sections?: GuideSection[];
  videoRuns?: GuideVideoRun[];
  suggestions?: GuideSuggestion[];
};

/** Rehber satırı; bölümler tek JSON alanda, aynı anda yazan iki iş (worker + site sahibi) birbirini ezmesin diye kilitle */
@Injectable()
export class GuidesStore {
  constructor(@Inject(PrismaService) readonly prisma: PrismaService) {}

  get(appId: number) {
    return this.prisma.guide.findUnique({ where: { appId } });
  }

  async mutate(appId: number, fn: (row: GuideRow, sections: GuideSection[]) => Patch): Promise<GuideRow> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT app_id FROM guides WHERE app_id = ${appId} FOR UPDATE`;
      const row = await tx.guide.findUnique({ where: { appId } });
      if (!row) throw new NotFoundException("no_guide");
      const { sections, videoRuns, suggestions, ...rest } = fn(row, sectionsOf(row));
      return tx.guide.update({
        where: { appId },
        data: { ...rest, ...(sections ? { sections: json(sections) } : {}), ...(videoRuns ? { videoRuns: json(videoRuns) } : {}), ...(suggestions ? { suggestions: json(suggestions) } : {}) },
      });
    });
  }
}
