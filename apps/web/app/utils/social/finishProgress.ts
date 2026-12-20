/** Keşfet "Jeneriği görenler": bitirilen oyun ve o oyunda alınan başarım */
export type FinishProgress = { got: number; total: number; platform: "steam" | "psn" | "xbox" };

/** Profildeki gibi yuvarlanır; %100 yalnızca hepsi alınınca yazar */
export const finishPct = (p: FinishProgress) => (p.got >= p.total ? 100 : Math.min(99, Math.round((p.got / p.total) * 100)));

/** Sıralama: yüzde, eşitse alınan sayı. Birkaç başarımlık oyun 1/1 ile öne geçmesin; bilinmeyen en sonda */
export const finishScore = (p: FinishProgress | null) => (p ? (finishPct(p) + Math.min(p.got, 999) / 1000) / (p.total < 10 ? 100 : 1) : -1);

export type FinishCard = {
  id: string;
  uid: string;
  player: string;
  photo: string | null;
  game: string;
  progress: FinishProgress | null;
  /** IGDB kimliği: oyun sayfası bağlantısı */
  gameId: number | null;
  year: number | null;
  genres: { id: number; name: string }[];
  /** Geniş, yazısız görsel (1080p) */
  art: string | null;
  /** Ekran görüntüleri (1080p) */
  shots: string[];
  /** YouTube kimliği: önce oynanış, yoksa tanıtım */
  video: string | null;
  /** Video oyuncunun kendi YouTube kanalından */
  ownVideo?: boolean;
};
/** Aynı görselin küçük boyu */
export const igdbSize = (url: string, size: "1080p" | "720p" | "screenshot_med") => url.replace("/t_1080p/", `/t_${size}/`);
