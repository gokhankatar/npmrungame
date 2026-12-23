/**
 * "Ne izlesem": film ve dizi önerisi. Ortak tanımlar (sunucu + sayfa). Metinler burada Türkçe/İngilizce çift durur,
 * sayfa dile göre seçer (sunucu da bu dosyayı kullandığı için tt yok).
 *
 * Veri TMDB'den bir kez alınıp kendi veritabanımızda (tmdb_media) tutulur; öneri hiç dışarıya gitmeden yapılır.
 * Puanlama kural tabanlıdır (makine öğrenmesi yok): ruh hali + oynadığı oyunlardan çıkan zevk + beğendikleri + kalite.
 */

export type WatchKind = "film" | "series";

/** Kendi tür anahtarlarımız: TMDB'nin film ve dizi türleri tek sözlükte birleşir */
export const WATCH_GENRES = [
  "action", "adventure", "animation", "comedy", "crime", "documentary", "drama", "family",
  "fantasy", "history", "horror", "music", "mystery", "romance", "scifi", "thriller", "war", "western",
] as const;
export type WatchGenre = (typeof WATCH_GENRES)[number];

export const GENRE_NAME: Record<WatchGenre, [string, string]> = {
  action: ["Aksiyon", "Action"],
  adventure: ["Macera", "Adventure"],
  animation: ["Animasyon", "Animation"],
  comedy: ["Komedi", "Comedy"],
  crime: ["Suç", "Crime"],
  documentary: ["Belgesel", "Documentary"],
  drama: ["Dram", "Drama"],
  family: ["Aile", "Family"],
  fantasy: ["Fantastik", "Fantasy"],
  history: ["Tarih", "History"],
  horror: ["Korku", "Horror"],
  music: ["Müzik", "Music"],
  mystery: ["Gizem", "Mystery"],
  romance: ["Romantik", "Romance"],
  scifi: ["Bilim kurgu", "Sci-fi"],
  thriller: ["Gerilim", "Thriller"],
  war: ["Savaş", "War"],
  western: ["Western", "Western"],
};

/** TMDB tür numarası → bizim anahtarlar (dizi türleri ikiye bölünür: "Aksiyon & Macera") */
export const TMDB_GENRE: Record<number, WatchGenre[]> = {
  28: ["action"], 12: ["adventure"], 16: ["animation"], 35: ["comedy"], 80: ["crime"], 99: ["documentary"],
  18: ["drama"], 10751: ["family"], 14: ["fantasy"], 36: ["history"], 27: ["horror"], 10402: ["music"],
  9648: ["mystery"], 10749: ["romance"], 878: ["scifi"], 53: ["thriller"], 10752: ["war"], 37: ["western"],
  10759: ["action", "adventure"], 10762: ["family"], 10765: ["scifi", "fantasy"], 10768: ["war"],
};

/* ------------------------------------------------------------------ anket */

/** Kategori kartının kesin süzgeci: seçilince yalnızca buna uyanlar gelir (birden çok seçilirse herhangi birine uyan) */
export type MoodOnly = {
  /** Orijinal dil (TMDB, ör. "ko") */
  lang?: string[];
  notLang?: string[];
  /** Bu türlerin hepsi olmalı */
  genres?: WatchGenre[];
  notGenres?: WatchGenre[];
  maxSeasons?: number;
  /** Film süresi / dizide bölüm süresi üst sınırı (dk) */
  maxRuntime?: number;
};

export type WatchMood = {
  key: string;
  name: string;
  nameEn: string;
  icon: string;
  genres: Partial<Record<WatchGenre, number>>;
  kw?: string[];
  /** Yalnızca bu türde (film / dizi) seçilince görünen kategori kartı; yoksa her zaman */
  kinds?: WatchKind[];
  only?: MoodOnly;
};

/** Ruh hali kartları: her biri türlere (+/−) ve birkaç TMDB anahtar kelimesine ağırlık verir */
export const WATCH_MOODS: WatchMood[] = [
  { key: "adrenaline", name: "Adrenalin", nameEn: "Adrenaline", icon: "mdi-lightning-bolt", genres: { action: 1, thriller: 0.7, adventure: 0.5, crime: 0.2 }, kw: ["heist", "car chase", "martial arts"] },
  { key: "laugh", name: "Güldürsün", nameEn: "Make me laugh", icon: "mdi-emoticon-lol-outline", genres: { comedy: 1, family: 0.2, horror: -0.6, war: -0.5 } },
  { key: "think", name: "Düşündürsün", nameEn: "Make me think", icon: "mdi-head-cog-outline", genres: { drama: 0.5, mystery: 0.6, scifi: 0.5, thriller: 0.3 }, kw: ["twist ending", "psychological thriller", "philosophy", "time travel", "dystopia"] },
  { key: "scare", name: "Korkutsun", nameEn: "Scare me", icon: "mdi-ghost", genres: { horror: 1, thriller: 0.5, mystery: 0.2, comedy: -0.4 }, kw: ["supernatural", "haunted house", "zombie"] },
  { key: "feel", name: "Duygulandırsın", nameEn: "Move me", icon: "mdi-heart-outline", genres: { drama: 1, romance: 0.6, family: 0.2 }, kw: ["coming of age", "friendship", "tragedy"] },
  { key: "light", name: "Kafa dağıtayım", nameEn: "Something light", icon: "mdi-sofa-outline", genres: { comedy: 0.7, animation: 0.5, family: 0.5, adventure: 0.4, horror: -0.8, war: -0.6, drama: -0.3 } },
  { key: "mystery", name: "Gizem çözeyim", nameEn: "Solve a mystery", icon: "mdi-magnify", genres: { mystery: 1, crime: 0.8, thriller: 0.5 }, kw: ["detective", "murder", "whodunit", "investigation"] },
  { key: "worlds", name: "Başka dünyalar", nameEn: "Other worlds", icon: "mdi-earth", genres: { fantasy: 1, scifi: 1, adventure: 0.5, animation: 0.2 }, kw: ["space", "magic", "dragon", "alien", "cyberpunk"] },
  { key: "true", name: "Gerçek hikâyeler", nameEn: "True stories", icon: "mdi-book-open-page-variant-outline", genres: { history: 0.8, documentary: 0.5, war: 0.5, drama: 0.4 }, kw: ["based on true story", "biography"] },
  // Diziye özel
  { key: "kdrama", name: "Kore dizileri", nameEn: "K-dramas", icon: "mdi-flower-tulip-outline", kinds: ["series"], genres: { drama: 0.6, romance: 0.5, comedy: 0.3, mystery: 0.3 }, only: { lang: ["ko"], notGenres: ["animation"] } },
  { key: "anime", name: "Anime", nameEn: "Anime", icon: "mdi-sword-cross", kinds: ["series", "film"], genres: { animation: 0.4, action: 0.4, fantasy: 0.4, drama: 0.3 }, only: { lang: ["ja"], genres: ["animation"] } },
  { key: "mini", name: "Tek sezonda biter", nameEn: "One-season wonders", icon: "mdi-timer-sand", kinds: ["series"], genres: { drama: 0.4, mystery: 0.4, crime: 0.4, thriller: 0.3 }, kw: ["miniseries"], only: { maxSeasons: 1 } },
  { key: "sitcom", name: "Sitcom", nameEn: "Sitcoms", icon: "mdi-television-classic", kinds: ["series"], genres: { comedy: 1, family: 0.3 }, kw: ["sitcom"], only: { genres: ["comedy"], maxRuntime: 35, notGenres: ["animation"] } },
  // Filme özel
  { key: "asia", name: "Uzak Doğu sineması", nameEn: "East Asian cinema", icon: "mdi-yin-yang", kinds: ["film"], genres: { drama: 0.5, thriller: 0.5, crime: 0.4, action: 0.4 }, only: { lang: ["ko", "ja", "zh", "cn"], notGenres: ["animation"] } },
  { key: "toon", name: "Animasyon şöleni", nameEn: "Animation feast", icon: "mdi-movie-open-star-outline", kinds: ["film"], genres: { animation: 1, family: 0.5, adventure: 0.4, comedy: 0.3 }, only: { genres: ["animation"], notLang: ["ja"] } },
];

/** Bu tür seçiliyken görünen kartlar: "Fark etmez"de yalnızca genel kartlar */
export function moodsForKind(kind: "any" | WatchKind): WatchMood[] {
  return WATCH_MOODS.filter((m) => !m.kinds || (kind !== "any" && m.kinds.includes(kind)));
}

/** Yapım kategori kartının kesin süzgecine uyuyor mu */
export function matchesOnly(d: Pick<MediaDoc, "lang" | "genres" | "seasons" | "runtime" | "kind">, o: MoodOnly): boolean {
  if (o.lang && !o.lang.includes(d.lang)) return false;
  if (o.notLang && o.notLang.includes(d.lang)) return false;
  if (o.genres && !o.genres.every((g) => d.genres.includes(g))) return false;
  if (o.notGenres && o.notGenres.some((g) => d.genres.includes(g))) return false;
  if (o.maxSeasons != null && d.kind === "series" && (d.seasons ?? 99) > o.maxSeasons) return false;
  if (o.maxRuntime != null && (d.runtime ?? 999) > o.maxRuntime) return false;
  return true;
}

export type WatchTime = "any" | "short" | "evening" | "long";
export type WatchEra = "any" | "new" | "classic";

export type WatchTaste = {
  kind: "any" | WatchKind;
  moods: string[];
  time: WatchTime;
  era: WatchEra;
  /** Yalnızca Türk yapımları */
  local: boolean;
  /** Az bilinen ama iyi olanlar öne */
  gems: boolean;
  /** Oynadığı oyunlardan zevk çıkarılsın */
  games: boolean;
  /** Yalnızca bu platformlarda olanlar (TMDB sağlayıcı numarası); boşsa hepsi */
  providers: number[];
  /** Sevdiği türler (en fazla 3) */
  favGenres: WatchGenre[];
  /** Sevdiği yapımlar (katalog anahtarı, en fazla 5): benzerleri aranır */
  seeds: string[];
};
export const DEFAULT_TASTE: WatchTaste = { kind: "any", moods: [], time: "any", era: "any", local: false, gems: false, games: true, providers: [], favGenres: [], seeds: [] };
export const MAX_SEEDS = 5;
export const MAX_FAV_GENRES = 3;
/** Sahne araması metni (karakter) */
export const SCENE_MIN = 12;
export const SCENE_MAX = 400;

/** İstemciden gelen anketi güvenli hâle getirir */
export function cleanTaste(x: unknown): WatchTaste {
  const t = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
  const kind = pick(t.kind, ["any", "film", "series"] as const, "any");
  const allowed = new Set(moodsForKind(kind).map((m) => m.key));
  const moods = Array.isArray(t.moods) ? [...new Set(t.moods.map(String))].filter((m) => allowed.has(m)).slice(0, 4) : [];
  const providers = Array.isArray(t.providers) ? [...new Set(t.providers.map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 15) : [];
  const favGenres = Array.isArray(t.favGenres)
    ? [...new Set(t.favGenres.map(String))].filter((g): g is WatchGenre => (WATCH_GENRES as readonly string[]).includes(g)).slice(0, MAX_FAV_GENRES)
    : [];
  const seeds = Array.isArray(t.seeds) ? [...new Set(t.seeds.map(String))].filter((k) => /^[mt]\d{1,9}$/.test(k)).slice(0, MAX_SEEDS) : [];
  return {
    kind,
    moods,
    time: pick(t.time, ["any", "short", "evening", "long"] as const, "any"),
    era: pick(t.era, ["any", "new", "classic"] as const, "any"),
    local: t.local === true,
    gems: t.gems === true,
    games: t.games !== false,
    providers,
    favGenres,
    seeds,
  };
}

/* ------------------------------------------------------------------ oyun → film zevki */

type Pull = { g?: Partial<Record<WatchGenre, number>>; kw?: string[] };
/**
 * IGDB türü (g:), teması (t:) ve bizim oyun anahtar kelimelerimiz (k:) → film türleri ve TMDB anahtar kelimeleri.
 * "Aksiyon", "macera", "indie" gibi her oyunda olanlar düşük tutuldu.
 */
export const GAME_TO_WATCH: Record<string, Pull> = {
  "g:4": { g: { action: 0.5 }, kw: ["martial arts"] },
  "g:5": { g: { action: 0.7, war: 0.2, thriller: 0.2 } },
  "g:8": { g: { animation: 0.4, family: 0.3, adventure: 0.3 } },
  "g:9": { g: { mystery: 0.4 } },
  "g:10": { g: { action: 0.3 }, kw: ["car race", "racing", "street race"] },
  "g:12": { g: { fantasy: 0.7, adventure: 0.6 } },
  "g:14": { g: { drama: 0.2 }, kw: ["sports", "football", "boxing"] },
  "g:15": { g: { war: 0.4, history: 0.4 } },
  "g:11": { g: { war: 0.3, history: 0.3 } },
  "g:16": { g: { war: 0.3, history: 0.3, fantasy: 0.2 } },
  "g:24": { g: { war: 0.5, action: 0.3 } },
  "g:25": { g: { action: 0.6, fantasy: 0.3 } },
  "g:2": { g: { mystery: 0.5, comedy: 0.2, adventure: 0.3 } },
  "g:7": { g: { music: 0.8 } },
  "g:31": { g: { adventure: 0.4 } },
  "g:34": { g: { romance: 0.4, drama: 0.4, animation: 0.3 } },
  "t:1": { g: { action: 0.3 } },
  "t:17": { g: { fantasy: 1 }, kw: ["magic", "dragon"] },
  "t:18": { g: { scifi: 1 }, kw: ["space", "alien", "artificial intelligence"] },
  "t:19": { g: { horror: 1 }, kw: ["supernatural"] },
  "t:20": { g: { thriller: 1 } },
  "t:21": { g: { thriller: 0.4, drama: 0.2 }, kw: ["survival", "post-apocalyptic future", "zombie"] },
  "t:22": { g: { history: 0.8, war: 0.3 } },
  "t:23": { g: { thriller: 0.4, action: 0.2 }, kw: ["assassin", "spy", "espionage"] },
  "t:27": { g: { comedy: 1 } },
  "t:31": { g: { drama: 1 } },
  "t:35": { g: { family: 0.8, animation: 0.5 } },
  "t:38": { g: { adventure: 0.4 } },
  "t:39": { g: { war: 1, history: 0.3 } },
  "t:43": { g: { mystery: 1, crime: 0.4 }, kw: ["detective"] },
  "t:44": { g: { romance: 1 } },
  "k:story": { g: { drama: 0.4 } },
  "k:choices": { g: { drama: 0.2, mystery: 0.2 } },
  "k:souls": { g: { fantasy: 0.4 }, kw: ["dark fantasy"] },
  "k:survhorror": { g: { horror: 0.8 }, kw: ["zombie", "survival horror"] },
  "k:postapo": { g: { scifi: 0.4 }, kw: ["post-apocalyptic future", "dystopia"] },
  "k:cyberpunk": { g: { scifi: 0.6 }, kw: ["cyberpunk", "dystopia"] },
  "k:zombie": { g: { horror: 0.5 }, kw: ["zombie"] },
  "k:samurai": { g: { action: 0.3, history: 0.3 }, kw: ["samurai", "ninja", "feudal japan"] },
  "k:detective": { g: { crime: 0.6, mystery: 0.6 }, kw: ["detective"] },
  "k:cozy": { g: { family: 0.3, comedy: 0.3, animation: 0.3 } },
  "k:jrpg": { g: { animation: 0.5, fantasy: 0.4 }, kw: ["anime"] },
  "k:loot": { g: { action: 0.3, scifi: 0.3 } },
};

/* ------------------------------------------------------------------ katalog ve kartlar */

/** tmdb_media belgesi (yalnızca sunucu) */
export type MediaDoc = {
  v: number;
  kind: WatchKind;
  tmdb: number;
  title: string;
  titleEn: string;
  orig: string;
  year: number | null;
  genres: WatchGenre[];
  /** TMDB anahtar kelimeleri (İngilizce, küçük harf) */
  kw: string[];
  /** Film süresi / dizide bölüm süresi (dk) */
  runtime: number | null;
  seasons: number | null;
  episodes: number | null;
  rating: number;
  votes: number;
  pop: number;
  poster: string | null;
  backdrop: string | null;
  country: string[];
  lang: string;
  /** Film serisi (koleksiyon) numarası */
  coll: number | null;
  /** Türkiye'de abonelikle / ücretsiz izlenebildiği platformlar */
  prov: number[];
  ovTr: string;
  ovEn: string;
  /** Türkçe konu yoksa İngilizcesinin yapay zekâ çevirisi */
  ovTrAi?: string;
  /** Liste dışı (az oy, afişsiz, yetişkin…): bir daha sorulmaz */
  skip?: boolean;
  fetchedAt: number;
};

export type WatchReason =
  | { k: "mood"; mood: string; genre: WatchGenre }
  | { k: "game"; game: string; genre: WatchGenre | null; kw: string | null }
  | { k: "adapt"; game: string }
  | { k: "liked"; title: string }
  /** Bu yapımı sevenler önerileni de sevdi */
  | { k: "crowd"; title: string }
  /** Sahne araması: hikâyede neyin uyduğu (Gemini yazar, Türkçe) */
  | { k: "scene"; text: string }
  | { k: "rating"; rating: number; votes: number }
  | { k: "provider"; id: number }
  | { k: "time"; minutes: number }
  | { k: "gem" };

export type WatchCard = {
  key: string;
  kind: WatchKind;
  title: string;
  titleEn: string;
  orig: string;
  year: number | null;
  genres: WatchGenre[];
  rating: number;
  votes: number;
  runtime: number | null;
  seasons: number | null;
  poster: string | null;
  backdrop: string | null;
  overview: string;
  overviewEn: string;
  providers: number[];
  /** Uyum (%) */
  match: number;
  reasons: WatchReason[];
  mark: WatchMark | null;
};

export type WatchMark = "seen" | "like" | "dislike" | "list" | "skip";
export const WATCH_MARKS: WatchMark[] = ["seen", "like", "dislike", "list", "skip"];

export type WatchProvider = { id: number; name: string; logo: string };

export type WatchMe = {
  /** Katalogdaki film / dizi sayısı; 0 ise özellik henüz hazır değil */
  catalog: { films: number; series: number };
  taste: WatchTaste | null;
  list: WatchCard[];
  counts: { seen: number; like: number; dislike: number; list: number };
  providers: WatchProvider[];
  /** Ruh hali kartlarının arka plan görseli (TMDB backdrop yolu) */
  moodArt: Record<string, string>;
  /** Öneri hakkı: son jetondan kalan tur, kalan jeton (Ne oynasam ile ortak), sıradaki jetonun geleceği an */
  quota: { rounds: number; perToken: number; tokens: number; renewAt: number | null };
  /** "Ne izleyelim?" kartlarının görseli: any / film / series */
  kindArt: Record<string, string>;
  /** Kayıtlı "sevdiklerin" yapımları (adıyla, küçük afişle) */
  seedHits: WatchSearchHit[];
};

/** Başlık araması sonucu ("Sevdiklerin" adımı) */
export type WatchSearchHit = { key: string; kind: WatchKind; title: string; year: number | null; poster: string | null };

/** Detay sayfası (GET /api/watch-fit/title/{key}) */
export type MediaPerson = { name: string; /** oyuncuda karakter adı; ekipte director | writer | creator */ role: string; photo: string | null };
export type WatchTitle = {
  card: WatchCard;
  /** Yapım ülkeleri (ISO kodu) */
  country: string[];
  tagline: string;
  status: string;
  cast: MediaPerson[];
  crew: MediaPerson[];
  trailer: { key: string; name: string; lang: string } | null;
  similar: WatchCard[];
  /** Sayfadaki yapımların platformları (logo için) */
  providers: WatchProvider[];
};

export type WatchResult = {
  items: WatchCard[];
  /** Az bilinen ama çok iyi olanlar (tozlu raflardan), ana listeden ayrı */
  gems?: WatchCard[];
  /** Zevk özeti: en güçlü türler ve nereden geldikleri */
  profile: { genre: WatchGenre; w: number; from: "mood" | "game" | "liked"; game?: string }[];
  /** Oyunlarından kaç tanesi hesaba katıldı */
  games: number;
  /** Bu jetondan kalan öneri turu ve kalan jeton */
  rounds?: number;
  tokens?: number;
};

export const TMDB_IMG = "https://image.tmdb.org/t/p/";
export const posterUrl = (p: string | null, size = "w342") => (p ? `${TMDB_IMG}${size}${p}` : null);
export const mediaKey = (kind: WatchKind, id: number) => `${kind === "film" ? "m" : "t"}${id}`;
