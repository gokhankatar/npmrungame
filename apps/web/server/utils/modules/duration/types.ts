/**
 * Oyun süre sağlayıcıları — ortak sözleşme (docs/Hltb.md madde 3–4).
 *
 * Amaç: bitirme sürelerini kaynaktan bağımsız tek bir arayüzle sunmak.
 * Kaynaklar birer "provider": igdb (mevcut), mock (test/geliştirme),
 * hltb (yalnızca izinli/lisanslı erişimde, varsayılan KAPALI), community (kendi kullanıcı verimiz).
 *
 * Birim kuralı: her şey SANİYE. Bilinmeyen süre `null` (asla 0 değil).
 */

export type DurationSource = "igdb" | "mock" | "hltb" | "community";

/** Tek bir oyunun süre kaydı (docs/Hltb.md madde 4: GameDuration). */
export type GameDuration = {
  /** Bizim iç kimliğimiz (ör. igdb kimliği metin olarak). */
  gameId: string;
  provider: DurationSource;
  /** Sağlayıcının kendi kimliği. */
  providerGameId: string;
  /** Ana hikâye (saniye). Bilinmiyorsa null. */
  mainSeconds: number | null;
  /** Ana hikâye + ek içerik (saniye). */
  mainExtraSeconds: number | null;
  /** %100 tamamlama (saniye). */
  completionistSeconds: number | null;
  /** Bu kaydın çekildiği an (ms). */
  fetchedAt: number;
  /** Eşleşme güveni 0..1 (ad/yıl/platform örtüşmesi). */
  matchConfidence: number;
  /** Kaynak bağlantısı (atıf için). İzin yoksa null. */
  sourceUrl: string | null;
};

export type DurationQuery = {
  title: string;
  releaseYear?: number | null;
  /** Platform ailesi adı (ör. "PlayStation"), eşleşmeyi daraltmak için. */
  platform?: string | null;
  /** Çağıran IGDB kimliğini biliyorsa (ör. HOKS POKS), ad çözümü atlanır. */
  igdbId?: number | null;
};

/**
 * Süre sağlayıcı sözleşmesi. Her sağlayıcı ad/yıl ile arar ve kendi kimliğiyle getirir.
 * `isEnabled()` false ise registry bu sağlayıcıyı hiç çağırmaz (madde 2/5: izinsiz dış istek yok).
 */
export interface GameDurationProvider {
  readonly id: DurationSource;
  /** İzin / feature-flag / kimlik hazır mı? Hazır değilse dış servise gidilmez. */
  isEnabled(): boolean;
  /** Ada (ve varsa yıl/platform) göre aday süre kayıtları. Kapalıysa `hltb_disabled` benzeri hata atar. */
  search(q: DurationQuery): Promise<GameDuration[]>;
  /** Sağlayıcının kimliğiyle tek kayıt. Yoksa null. */
  getById(providerGameId: string): Promise<GameDuration | null>;
}

/** Saat → saniye (null güvenli). */
export const hoursToSeconds = (h: number | null | undefined): number | null =>
  h == null || !Number.isFinite(h) ? null : Math.round(h * 3600);

/** Saniye → saat, bir ondalık (gösterim için). */
export const secondsToHours = (s: number | null | undefined): number | null =>
  s == null || !Number.isFinite(s) ? null : Math.round((s / 3600) * 10) / 10;
