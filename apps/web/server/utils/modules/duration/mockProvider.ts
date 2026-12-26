/**
 * MockDurationProvider — geliştirme ve testler için (docs/Hltb.md madde 3/7).
 * Dış servise gitmez; oyun adından belirleyici (deterministik) sahte süre üretir.
 * İzin yokken sistem bununla uçtan uca çalışır.
 */
import type { DurationQuery, GameDuration, GameDurationProvider } from "./types";

/** Ad → 0..1 arası kararlı bir sayı (basit FNV-1a). */
function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ((h >>> 0) % 100000) / 100000;
}

export class MockDurationProvider implements GameDurationProvider {
  readonly id = "mock" as const;

  isEnabled(): boolean {
    return true;
  }

  async search(q: DurationQuery): Promise<GameDuration[]> {
    const title = q.title.trim();
    if (!title) return [];
    const r = hash01(title.toLowerCase());
    // 6–40 saat ana hikâye; ekstralar ve %100 üstüne orantılı
    const mainH = Math.round(6 + r * 34);
    const extraH = Math.round(mainH * (1.4 + r * 0.6));
    const fullH = Math.round(extraH * (1.5 + r * 0.8));
    const now = Date.now();
    return [
      {
        gameId: title.toLowerCase(),
        provider: "mock",
        providerGameId: `mock:${title.toLowerCase()}`,
        mainSeconds: mainH * 3600,
        mainExtraSeconds: extraH * 3600,
        completionistSeconds: fullH * 3600,
        fetchedAt: now,
        matchConfidence: 1,
        sourceUrl: null,
      },
    ];
  }

  async getById(providerGameId: string): Promise<GameDuration | null> {
    const title = providerGameId.replace(/^mock:/, "").trim();
    if (!title) return null;
    const [first] = await this.search({ title });
    return first ?? null;
  }
}
