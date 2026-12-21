/** Keşfet "Bu hafta platinleyenler": son 7 günde bir oyunun tüm kupalarını / başarımlarını alan oyuncular */
export type PlatinumCard = {
  id: string;
  uid: string;
  player: string;
  photo: string | null;
  game: string;
  platform: "steam" | "psn" | "xbox";
  /** Toplam kupa / başarım (Xbox bazen vermez) */
  total: number | null;
  /** Oynanan süre (dk) */
  minutes: number;
  /** Platin anı; tarih vermeyen platformda %100 olduğunun ilk görüldüğü an */
  at: number;
  /** IGDB kimliği: oyun sayfası bağlantısı */
  gameId: number | null;
  /** Geniş, yazısız görsel (1080p) */
  art: string | null;
};
