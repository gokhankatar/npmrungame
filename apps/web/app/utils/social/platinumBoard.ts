/** Anasayfa "Platinleyenler": tüm zamanlar platin sıralamasının bir satırı */
export type PlatinumBoardPlatform = "psn" | "steam" | "xbox" | "epic";
export type PlatinumBoardRow = {
  uid: string;
  name: string;
  photo: string | null;
  level: number | null;
  total: number;
  by: Record<PlatinumBoardPlatform, number>;
  /** Son platinlenen oyun (kart arka planı). Epic oyun listesi arkadaşa özel: buraya hiç girmez */
  last: { game: string; platform: PlatinumBoardPlatform; art: string | null } | null;
};
