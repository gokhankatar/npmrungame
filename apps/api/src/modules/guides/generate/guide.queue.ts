export const GUIDE_GENERATE = "guide-generate";
/** plan: kaynakları bul, bölümleri planla, bölüm işlerini sıraya koy · section: tek bölümü yaz */
/** video: tek tam çözüm videosunu izleyip rehberi düzelt */
export type GuideJob = { kind: "plan"; appId: number } | { kind: "section"; appId: number; key: string } | { kind: "video"; appId: number; id: string };
/** Bölüm istekleri arasında bekleme: ücretsiz kotayı ve sunucuyu yormasın */
export const SECTION_GAP_MS = 45_000;
/** Video istekleri uzun (izleme); aralarında daha uzun bekleme */
export const VIDEO_GAP_MS = 90_000;
