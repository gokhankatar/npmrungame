/**
 * Sürüm notları — her güncellemede kullanıcıya tek seferlik popup olarak çıkar.
 *
 * Yeni not eklemek için (commit + push'tan önce):
 *   npm run announce -- --title "Yeni güncelleme" --to /kesfet --cta "Keşfet'e bak" "Madde 1" "Madde 2"
 *   npm run announce -- --title "Yeni güncelleme" --git 6     (son 6 feat:/fix: commit'inden)
 *
 * Panelde yalnızca EN YENİ not (dizinin ilk elemanı) popup olarak gösterilir;
 * eskiler "Duyurular" sayfasında arşiv olarak kalır. Böylece yeni üyeler
 * geçmiş notları tek tek görmez.
 */
export type ReleaseNote = {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  icon: string;
  accent: string;
  title: string;
  items: string[];
  ctaLabel: string;
  ctaTo: string;
  secondaryLabel?: string;
  secondaryTo?: string;
};

// <release-notes:start>
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    id: "rel-20261213-0730",
    date: "2026-12-13",
    icon: "mdi-rocket-launch",
    accent: "#34d399",
    title: "Yeni güncelleme geldi",
    items: [
      "Keşfet’te “En İyi Oyuncular” sıralaması — puan nasıl hesaplanıyor rehberde",
      "Radar kartlarında Epic, GOG ve Xbox fiyatları; en uygun fiyat alevle işaretli",
      "Steam fiyatları artık TL olarak görünüyor",
      "Özet’te “Hızlı erişim”: en çok girdiğin sayfalar hep elinin altında",
      "Mobil görünümde birçok düzenleme ve hesap sayfasından şifre değiştirme",
    ],
    ctaLabel: "Keşfet’e bak",
    ctaTo: "/kesfet",
    secondaryLabel: "Sıralama rehberi",
    secondaryTo: "/rehber/siralama-algoritmasi",
  },
];
// <release-notes:end>

/** Popup / liste gövdesi: her madde ayrı satırda */
export function releaseNoteBody(note: ReleaseNote): string {
  return note.items.map((i) => `• ${i}`).join("\n");
}
