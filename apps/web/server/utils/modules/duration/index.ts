/**
 * Süre sağlayıcı kayıt defteri (docs/Hltb.md madde 3/5).
 * Yalnızca `isEnabled()` dönen sağlayıcılar çağrılır → izinsiz dış istek olmaz.
 * Sıra: community (kendi verimiz, en güvenilir) → hltb (izinliyse) → mock (yalnızca geliştirmede).
 */
import { HltbDurationProvider } from "./hltbProvider";
import { MockDurationProvider } from "./mockProvider";
import type { DurationQuery, GameDuration, GameDurationProvider } from "./types";

export * from "./types";

let providers: GameDurationProvider[] | null = null;

function all(): GameDurationProvider[] {
  if (!providers) {
    providers = [
      // community (yakında): kendi kullanıcı verimizden ortalama süreler
      new HltbDurationProvider(),
      new MockDurationProvider(),
    ];
  }
  return providers;
}

/** Şu an gerçekten kullanılabilir (izinli/flag açık) sağlayıcılar. */
export function enabledProviders(): GameDurationProvider[] {
  // mock yalnızca geliştirmede sayılır; prod'da izinli gerçek sağlayıcı yoksa veri yok demektir
  return all().filter((p) => (p.id === "mock" ? !!import.meta.dev : p.isEnabled()));
}

/** Her sağlayıcının o anki durumu (arayüz/teşhis için). */
export function providerStatus(): { id: string; enabled: boolean }[] {
  return all().map((p) => ({ id: p.id, enabled: p.id === "mock" ? !!import.meta.dev : p.isEnabled() }));
}

/**
 * Bir oyun için en güvenilir süreyi çözer: açık sağlayıcıları sırayla dener,
 * en yüksek matchConfidence'ı döndürür. Hiçbiri yoksa null ("Süre bilgisi mevcut değil").
 */
export async function resolveDuration(q: DurationQuery): Promise<GameDuration | null> {
  let best: GameDuration | null = null;
  for (const p of enabledProviders()) {
    try {
      const hits = await p.search(q);
      for (const h of hits) if (!best || h.matchConfidence > best.matchConfidence) best = h;
      if (best && best.matchConfidence >= 0.9) break; // yeterince kesin
    } catch {
      // bir sağlayıcı patlarsa diğerlerine devam (madde 6: circuit-breaker ruhu)
    }
  }
  return best;
}
