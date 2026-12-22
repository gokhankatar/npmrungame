/**
 * Film ve dizi quizleri. Oyunlarla aynı motoru kullanır; yalnızca numarası farklıdır:
 * film = 1.000.000.000 + Wikipedia sayfa no, dizi = 1.500.000.000 + Wikipedia sayfa no (Steam numaraları bunun çok altında).
 * Liste ve afişler quizMediaList.ts'te sabittir: sayfa açılırken dış servise gidilmez.
 */
import { QUIZ_MEDIA_ROWS } from "./quizMediaList.ts";
import type { QuizGameCard } from "./quiz.ts";

export const QUIZ_KINDS = ["game", "film", "series"] as const;
export type QuizKind = (typeof QUIZ_KINDS)[number];

const FILM_BASE = 1_000_000_000;
const SERIES_BASE = 1_500_000_000;
export const quizKind = (id: number): QuizKind => (id >= SERIES_BASE ? "series" : id >= FILM_BASE ? "film" : "game");
/** Film / dizi quiz numarasından Wikipedia sayfa numarası (ve tersi) */
export const quizWikiPageId = (id: number) => (id >= SERIES_BASE ? id - SERIES_BASE : id - FILM_BASE);
export const quizMediaId = (kind: Exclude<QuizKind, "game">, pageId: number) => (kind === "series" ? SERIES_BASE : FILM_BASE) + pageId;

export type QuizMedia = { id: number; cat: string; name: string; nameEn: string; poster: string };

export const QUIZ_MEDIA: QuizMedia[] = QUIZ_MEDIA_ROWS.map(([id, cat, name, nameEn, poster]) => ({ id, cat, name, nameEn, poster }));
const BY_ID = new Map(QUIZ_MEDIA.map((m) => [m.id, m]));
export const quizMediaById = (id: number) => BY_ID.get(id);
export const quizName = (g: { appId: number; name: string }, en = false) => (en ? BY_ID.get(g.appId)?.nameEn : BY_ID.get(g.appId)?.name) || g.name;
/** Giriş ekranındaki büyük afiş (TVmaze'de iki boy var, filmde tek) */
export const quizBigPoster = (url: string) => url.replace("/medium_portrait/", "/original_untouched/");

export type QuizCategory = { key: string; name: string; nameEn: string; icon: string; /** "r g b" */ tone: string };

export const QUIZ_CATEGORIES: Record<Exclude<QuizKind, "game">, QuizCategory[]> = {
  film: [
    { key: "yeni", name: "Yeni çıkanlar", nameEn: "New releases", icon: "mdi-new-box", tone: "74 222 128" },
    { key: "seri", name: "Üçlemeler ve seriler", nameEn: "Trilogies & sagas", icon: "mdi-filmstrip-box-multiple", tone: "251 191 36" },
    { key: "aksiyon", name: "Aksiyon", nameEn: "Action", icon: "mdi-fire", tone: "251 113 133" },
    { key: "korku", name: "Korku", nameEn: "Horror", icon: "mdi-ghost", tone: "167 139 250" },
    { key: "bilimkurgu", name: "Bilim kurgu", nameEn: "Sci-fi", icon: "mdi-rocket-launch", tone: "34 211 238" },
    { key: "suc", name: "Suç ve gerilim", nameEn: "Crime & thriller", icon: "mdi-fingerprint", tone: "148 163 184" },
    { key: "kahraman", name: "Süper kahraman", nameEn: "Superheroes", icon: "mdi-shield-star", tone: "248 113 113" },
    { key: "komedi", name: "Komedi", nameEn: "Comedy", icon: "mdi-emoticon-lol-outline", tone: "250 204 21" },
    { key: "dram", name: "Dram", nameEn: "Drama", icon: "mdi-drama-masks", tone: "96 165 250" },
    { key: "animasyon", name: "Animasyon", nameEn: "Animation", icon: "mdi-palette", tone: "52 211 153" },
  ],
  series: [
    { key: "yeni", name: "Yeni çıkanlar", nameEn: "New releases", icon: "mdi-new-box", tone: "74 222 128" },
    { key: "kore", name: "Kore dizileri", nameEn: "K-dramas", icon: "mdi-heart-multiple", tone: "251 113 133" },
    { key: "oyun", name: "Oyundan uyarlama", nameEn: "Based on games", icon: "mdi-controller-classic", tone: "129 140 248" },
    { key: "suc", name: "Suç ve gerilim", nameEn: "Crime & thriller", icon: "mdi-fingerprint", tone: "148 163 184" },
    { key: "fantastik", name: "Fantastik", nameEn: "Fantasy", icon: "mdi-castle", tone: "251 191 36" },
    { key: "bilimkurgu", name: "Bilim kurgu", nameEn: "Sci-fi", icon: "mdi-rocket-launch", tone: "34 211 238" },
    { key: "korku", name: "Korku", nameEn: "Horror", icon: "mdi-ghost", tone: "167 139 250" },
    { key: "komedi", name: "Komedi", nameEn: "Comedy", icon: "mdi-emoticon-lol-outline", tone: "52 211 153" },
    { key: "tarih", name: "Tarih ve savaş", nameEn: "History & war", icon: "mdi-sword-cross", tone: "251 146 60" },
    { key: "anime", name: "Anime", nameEn: "Anime", icon: "mdi-sword", tone: "244 114 182" },
  ],
};

/**
 * Bir türün tüm kartları: quizi hazır olan oyuncunun kendi kartı, olmayan "çok yakında".
 * Listede olmayıp kendiliğinden eklenen yeni yapımlar (quizi hazırsa) "Yeni çıkanlar"da başta.
 */
export function mediaCards(kind: Exclude<QuizKind, "game">, mine: readonly QuizGameCard[]): (QuizGameCard & { cat: string; made: boolean })[] {
  const have = new Map(mine.map((g) => [g.appId, g]));
  const fresh = mine
    .filter((g) => quizKind(g.appId) === kind && !BY_ID.has(g.appId))
    .map((g) => ({ ...g, poster: g.poster || g.header, cat: "yeni", made: true }));
  return [...fresh, ...QUIZ_MEDIA.filter((m) => quizKind(m.id) === kind).map((m) => {
    const g = have.get(m.id);
    return {
      ...(g || { appId: m.id, header: "", hours: 0, recent: false, state: "soon" as const, open: [], level: 2 as const, cleared: 0 as const, points: 0, correct: 0 }),
      name: m.name,
      poster: m.poster,
      cat: m.cat,
      made: !!g,
    };
  })];
}
