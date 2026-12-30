/**
 * "Ne oynasam" — bir oyunun oyuncuya ne kadar uyacağını hesaplar. Saf: ağ ve veritabanı kullanmaz.
 *
 * 1. Beğeni (likes): oynadığı her oyuna 0..1 puan. Oynama süresi (kendi oyunları içindeki yeri ve
 *    oyunun ortalama süresine oranı) + başarımlar + bitirip bitirmediği. Erken bırakılan oyun düşer.
 * 2. Özellikler: tür, tema, kamera, anahtar kelime... her biri için beğenisinin ortalamadan farkı
 *    (az örnekli özellik ortalamaya çekilir).
 * 3. Komşular: hedefe en çok benzeyen oynanmış oyunların beğenisi.
 * 4. İkisi + genel puan + seri/stüdyo geçmişi + uzunluk uyumu → 1..10.
 */
import type { GameKind, TtbTimes } from "../games/completion";
import type { LinkClaimState, LinkGrants, LinkPlatform } from "./linkTokens";
import type { Taste } from "./playFitTaste";

/* ------------------------------------------------------------------ haklar */

/** Kazanılan rozet sayısı → 30 günlük analiz hakkı (büyükten küçüğe). Herkese 3, 10 rozetle 5 */
export const FIT_TIERS = [
  { badges: 10, analyses: 5 },
  { badges: 0, analyses: 3 },
] as const;
/** Yeni üyenin ilk dönemdeki toplam hakkı: yenilenen 3 + bir kerelik hoş geldin hakkı */
export const FIT_WELCOME_TOTAL = 5;
/** Hoş geldin hakkı bu tarihten sonra açılan hesaplara (eski üyeler zaten 3'le başlar) */
export const FIT_WELCOME_FROM = Date.UTC(2026, 11, 22);

export const fitAllowance = (badges: number) => FIT_TIERS.find((t) => badges >= t.badges)?.analyses ?? 0;
/** Kullanılan rozet hakkı bu kadar gün sonra geri gelir */
export const FIT_RENEW_DAYS = 30;
const RENEW_MS = FIT_RENEW_DAYS * 86_400_000;

/**
 * Kalan hak. Rozet hakkı (base) kullanımından 30 gün sonra geri gelir; ek hak (bonus) bir kez kullanılır.
 * Önce rozet hakkı harcanır; ek haktan giden analiz kaydında `b` işareti durur.
 */
export function fitRights(base: number, bonus: number, entries: { at: number; b?: boolean }[], now = Date.now()) {
  const recent = entries.filter((e) => now - e.at < RENEW_MS);
  const fromBase = recent.filter((e) => !e.b);
  const bonusUsed = entries.filter((e) => e.b).length + Math.max(0, fromBase.length - base);
  const baseLeft = Math.max(0, base - fromBase.length);
  const left = baseLeft + Math.max(0, bonus - bonusUsed);
  return {
    left,
    baseLeft,
    /** Bu dönemin toplam hakkı: kalan + son 30 günde kullanılan */
    allowance: Math.max(base, left + recent.length),
    /** İlk kullanılan rozet hakkının geri geleceği an */
    renewAt: base > 0 && fromBase.length >= 1 && baseLeft < base ? Math.min(...fromBase.map((e) => e.at)) + RENEW_MS : null,
  };
}

export const fitNextTier = (badges: number) => [...FIT_TIERS].reverse().find((t) => badges < t.badges) ?? null;

export type FitListItem = { igdbId: number; name: string; cover: string | null; score: number; at: number };
export type FitMe = {
  badges: number;
  allowance: number;
  /** 30 günde yenilenen kısım */
  base: number;
  /** Hesap bağlayarak kazandıkları (bir kerelik) */
  links: LinkGrants;
  /** Bağlı hesaplar ve jeton talepleri (yalnızca /api/play-fit/me doldurur) */
  accounts?: { connected: LinkPlatform[]; claims: Partial<Record<LinkPlatform, LinkClaimState>> };
  used: number;
  left: number;
  /** Sıradaki hakkın geri geleceği an (ms); hepsi duruyorsa null */
  renewAt: number | null;
  next: { badges: number; analyses: number } | null;
  list: FitListItem[];
  /** En az bir platform bağlı mı; değilse profil anketten çıkar */
  linked: boolean;
  taste: Taste | null;
  /** Site sahibi: jeton sınırı yok */
  unlimited?: boolean;
};

export type FitPickItem = { id: number; name: string; cover: string | null; year: number | null };

/** Yönetimde bir oyuncunun hak durumu. base: 30 günlük rozet hakkı, bonus: verilen ek hak, links: hesap bağlama jetonları, used: bugüne kadarki analiz */
export type FitAdminRow = { badges: number; base: number; allowance: number; used: number; left: number; bonus: number; links: number; unlimited?: boolean };

/* ------------------------------------------------------------------ girdiler */

export type FitGame = {
  id: number;
  name: string;
  cover: string | null;
  year: number | null;
  /** Henüz çıkmadı */
  upcoming: boolean;
  /** 0..100, yeterli oy yoksa null */
  rating: number | null;
  genres: number[];
  themes: number[];
  modes: number[];
  persp: number[];
  /** FIT_KEYWORDS içinden */
  keys: string[];
  similar: number[];
  series: number[];
  devs: number[];
  platforms: number[];
  ttb: TtbTimes | null;
  kind: GameKind;
  steamAppId: number | null;
};

export type FitPlay = {
  game: FitGame;
  minutes: number;
  /** Açılan başarım */
  got: number;
  /** Toplam başarım; bilinmiyorsa null */
  total: number | null;
  allAch: boolean;
  /** "Bitirdiklerim" listesinde */
  declared: boolean;
  /** Konsolda oynanan dakika */
  consoleMinutes: number;
  /** Platformdaki karşılığı: Steam numarası, PlayStation / Xbox'taki adı */
  refs?: { steam?: number; psn?: string; xbox?: string };
  /** Bitiş başarımı: almış / almamış. Boşsa bilinmiyor, süreye bakılır */
  finale?: boolean;
};

/* ------------------------------------------------------------------ sonuç */

export type FitTrait = {
  key: string;
  /** Bu özellikteki oyunlarının sayısı, saati ve en sevdiği */
  games: number;
  hours: number;
  top: string;
  /** Ortalamasına göre fark (standart sapma) */
  delta: number;
};
export type FitNeighbor = {
  id: number;
  name: string;
  cover: string | null;
  hours: number;
  got: number;
  total: number | null;
  /** 0..10 beğeni */
  like: number;
  /** 0..100 benzerlik */
  match: number;
  shared: string[];
};
export type FitInputReason =
  | "fps"
  | "strategy"
  | "pointclick"
  | "fighting"
  | "racing"
  | "action"
  | "platformer"
  | "thirdperson"
  | "padHabit"
  | "kbmHabit"
  | "fullPad"
  | "noPad"
  | "consoleOnly";
/** Süre hesabı değişince artar */
export const FIT_TIME_V = 3;
export type FitController = "full" | "partial" | "none" | null;
export type FitResult = {
  v: 1;
  /** Oynama verisi yok: zevk anketinden hesaplandı */
  survey?: true;
  game: {
    id: number;
    name: string;
    cover: string | null;
    year: number | null;
    upcoming: boolean;
    rating: number | null;
    kind: GameKind;
    traits: string[];
    /** IGDB platform kimlikleri (nerede oynanır) */
    platforms?: number[];
    steamAppId?: number | null;
  };
  score: number;
  /** Puanın parçaları (0..10); veri yoksa null */
  parts: { taste: number; similar: number | null; quality: number | null; length: number | null };
  confidence: "high" | "mid" | "low";
  basedOn: { games: number; hours: number; achievements: number };
  likes: FitTrait[];
  risks: FitTrait[];
  /** Hiç oynamadığı belirgin özellikler */
  fresh: string[];
  neighbors: FitNeighbor[];
  series: { name: string; hours: number; like: number } | null;
  time: {
    main: number | null;
    extra: number | null;
    full: number | null;
    count: number;
    manual: boolean;
    /** Oyuncunun kendi bitirme alışkanlığına göre */
    you: number | null;
    /** Son dönemde günde ortalama oynadığı saat; ölçülemiyorsa yok */
    daily?: number | null;
    /** Bitirme ihtimali 0..100 */
    finish: number | null;
    /** Bitirdiği oyunların ortanca ana hikâye süresi */
    usual: number | null;
  };
  input: { pad: number; pick: "pad" | "kbm" | "both"; reasons: FitInputReason[] };
  /** done: oyunu bitirmiş; `time.you` o zaman tahmin değil kendi süresidir */
  played: { hours: number; got: number; total: number | null; done?: boolean } | null;
  /** Süre hesabının sürümü: eski kayıtların süresi ilk açılışta yenilenir */
  timeV?: number;
  /** Okunamayan bağlı platformlar */
  missing: string[];
  at: number;
  /** Oyunu biz seçtiysek: kaç aday arasından ve sıradaki yakın oyunlar */
  pick?: { from: number; also: FitPickItem[] };
};

/* ------------------------------------------------------------------ sabitler */

/** Oynanışı gerçekten anlatan IGDB anahtar kelimeleri ("steam cloud", "chicken" gibi gürültü alınmaz) */
export const FIT_KEYWORDS: Record<string, string> = {
  "souls-like": "souls",
  soulslike: "souls",
  roguelike: "rogue",
  roguelite: "rogue",
  "rogue-like": "rogue",
  "rogue-lite": "rogue",
  permadeath: "rogue",
  metroidvania: "metroid",
  "deck-building": "deck",
  deckbuilding: "deck",
  "turn-based": "turnbased",
  "turn-based combat": "turnbased",
  "turn-based rpg": "turnbased",
  "story rich": "story",
  narrative: "story",
  "choices matter": "choices",
  "multiple endings": "choices",
  crafting: "craft",
  "base building": "build",
  "city builder": "build",
  "city-building": "build",
  "boss fight": "boss",
  "boss battles": "boss",
  parkour: "parkour",
  "looter shooter": "loot",
  loot: "loot",
  "action rpg": "arpg",
  "action-rpg": "arpg",
  jrpg: "jrpg",
  difficult: "hard",
  "high difficulty": "hard",
  "survival horror": "survhorror",
  "psychological horror": "survhorror",
  "post-apocalyptic": "postapo",
  cyberpunk: "cyberpunk",
  zombies: "zombie",
  samurai: "samurai",
  ninja: "samurai",
  farming: "cozy",
  relaxing: "cozy",
  cozy: "cozy",
  detective: "detective",
  "tower defense": "tower",
  // Yalnızca zevk anketi kullanır (SURVEY_ONLY)
  fashion: "fashion",
  "dress-up": "fashion",
  "dress up": "fashion",
  decorating: "fashion",
  "interior design": "fashion",
  "life simulation": "life",
  management: "manage",
  tycoon: "manage",
  "restaurant management": "manage",
  space: "space",
  medieval: "medieval",
};
/** Puanlama gerçek kütüphanelerle bu etiketler olmadan ayarlandı: oynama verisiyle yapılan analize karışmaz */
const SURVEY_ONLY = new Set(["fashion", "life", "manage", "space", "medieval"]);

/** Özellik türlerinin ağırlığı: g tür, t tema, p kamera, m mod, k anahtar kelime */
const KIND_W: Record<string, number> = { g: 1, t: 0.6, p: 0.5, m: 0.35, k: 1.15 };
/** Neredeyse her oyunda olan, hiçbir şey ayırt etmeyenler: indie, macera, aksiyon, tek oyunculu */
const DULL = new Set(["g:32", "g:31", "t:1", "m:1"]);

export function traitKeys(g: FitGame): string[] {
  return [
    ...g.genres.map((x) => `g:${x}`),
    ...g.themes.map((x) => `t:${x}`),
    ...g.persp.map((x) => `p:${x}`),
    ...g.modes.map((x) => `m:${x}`),
    ...g.keys.filter((x) => !SURVEY_ONLY.has(x)).map((x) => `k:${x}`),
  ];
}
/** Ana hikâyesi bu kadar saati geçen ya da hiç bitmeyen oyun "uzun soluklu" sayılır */
const LONG_HOURS = 40;
const isLong = (g: FitGame) => g.kind === "endless" || (!g.ttb?.modes && (g.ttb?.main || 0) >= LONG_HOURS);
export const tasteKeys = (g: FitGame) => [...new Set([...traitKeys(g), ...g.keys.map((x) => `k:${x}`), ...(isLong(g) ? ["k:long"] : [])])];
const weightOf = (k: string) => (KIND_W[k[0]!] ?? 0.5) * (DULL.has(k) ? 0.3 : 1);

export const traitWeight = weightOf;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const r1 = (x: number) => Math.round(x * 10) / 10;
const median = (a: number[]) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
/** Her değerin dizideki yeri (0..1) */
function ranks(a: number[]) {
  if (a.length < 2) return a.map(() => 0.5);
  return a.map((v) => {
    const below = a.filter((x) => x < v).length;
    const same = a.filter((x) => x === v).length;
    return (below + (same - 1) / 2) / (a.length - 1);
  });
}

const mainRatio = (p: FitPlay) =>
  p.game.kind === "story" && p.game.ttb?.main ? p.minutes / 60 / p.game.ttb.main : null;
export const isFinished = (p: FitPlay) => p.allAch || p.declared || (p.finale ?? (mainRatio(p) ?? 0) >= 1);

/** Oynadığı her oyunun beğenisi (0..1) */
export function likeScores(plays: FitPlay[]): number[] {
  const time = ranks(plays.map((p) => p.minutes));
  const withAch = plays.map((p, i) => (p.got > 0 || p.total ? i : -1)).filter((i) => i >= 0);
  const gotRank = new Map<number, number>();
  ranks(withAch.map((i) => plays[i]!.got)).forEach((r, j) => gotRank.set(withAch[j]!, r));
  return plays.map((p, i) => {
    const ratio = mainRatio(p);
    const t = p.minutes > 0 ? (ratio == null ? time[i]! : 0.5 * time[i]! + 0.5 * clamp(ratio / 1.2)) : null;
    const rank = gotRank.get(i);
    let a: number | null = null;
    if (rank != null) a = 0.5 * rank + 0.5 * (p.allAch ? 1 : p.total ? clamp(p.got / p.total) : rank);
    let like = t != null && a != null ? 0.55 * t + 0.45 * a : (t ?? a ?? 0.5);
    if (p.allAch) like += 0.15;
    else if (isFinished(p)) like += 0.1;
    // Hikâyenin %15'ine varmadan bırakılmış
    else if (ratio != null && ratio < 0.15) like *= 0.6;
    return clamp(like);
  });
}

type Vec = Map<string, number>;
const dot = (a: Vec, b: Vec) => {
  let s = 0;
  for (const [k, v] of a) s += v * (b.get(k) || 0);
  return s;
};

export function analyzeFit(
  target: FitGame,
  allPlays: FitPlay[],
  opts: { controller?: FitController; missing?: string[]; daily?: number | null; now?: number } = {}
): FitResult {
  // Oyunun kendisi profile karışmaz: "zaten oynadın" bilgisi ayrı gösterilir
  const own = allPlays.find((p) => p.game.id === target.id) || null;
  const plays = allPlays.filter((p) => p.game.id !== target.id);
  const likes = likeScores(plays);
  const n = plays.length;
  const mu = n ? likes.reduce((a, b) => a + b, 0) / n : 0.5;
  const sd = Math.max(0.12, Math.sqrt(likes.reduce((a, b) => a + (b - mu) ** 2, 0) / Math.max(1, n)));

  /* ---- özellikler ---- */
  const stat = new Map<string, { n: number; like: number; hours: number; top: string; topLike: number }>();
  plays.forEach((p, i) => {
    for (const k of traitKeys(p.game)) {
      const s = stat.get(k) || { n: 0, like: 0, hours: 0, top: "", topLike: -1 };
      s.n++;
      s.like += likes[i]!;
      s.hours += p.minutes / 60;
      if (likes[i]! > s.topLike) {
        s.topLike = likes[i]!;
        s.top = p.game.name;
      }
      stat.set(k, s);
    }
  });
  const SHRINK = 3;
  const deltaOf = (k: string) => {
    const s = stat.get(k);
    return s ? (s.like + SHRINK * mu) / (s.n + SHRINK) - mu : 0;
  };
  const idf = (k: string) => 0.25 + Math.log((n + 2) / ((stat.get(k)?.n || 0) + 1));
  const keys = traitKeys(target);

  let wSum = 0;
  let dSum = 0;
  let known = 0;
  for (const k of keys) {
    const w = weightOf(k);
    wSum += w;
    dSum += w * deltaOf(k);
    // Bir tarzı defalarca seçmiş olmak da ilgi göstergesidir
    known += w * Math.min(1, (stat.get(k)?.n || 0) / 4);
  }
  const familiarity = wSum ? known / wSum : 0;
  const tasteZ = wSum ? (dSum / wSum / sd) * 2.2 + (familiarity - 0.6) * 1.2 : 0;

  /* ---- benzer oyunları ---- */
  const vec = (g: FitGame): Vec => {
    const v: Vec = new Map(traitKeys(g).map((k) => [k, weightOf(k) * idf(k)]));
    const len = Math.sqrt(dot(v, v)) || 1;
    for (const [k, x] of v) v.set(k, x / len);
    return v;
  };
  const tv = vec(target);
  const targetKeys = new Set(keys);
  const sims = plays.map((p, i) => {
    const g = p.game;
    let s = dot(tv, vec(g));
    const series = g.series.some((x) => target.series.includes(x));
    if (series) s += 0.3;
    if (target.similar.includes(g.id) || g.similar.includes(target.id)) s += 0.15;
    if (g.devs.some((d) => target.devs.includes(d))) s += 0.12;
    return { p, i, s: clamp(s), series };
  });
  const near = [...sims]
    .sort((a, b) => b.s - a.s)
    .slice(0, 8)
    .filter((x) => x.s >= 0.25);
  const simMass = near.reduce((a, x) => a + x.s ** 2, 0);
  const simLike = (near.reduce((a, x) => a + x.s ** 2 * likes[x.i]!, 0) + 0.6 * mu) / (simMass + 0.6);
  const simZ = (simLike - mu) / sd;

  /* ---- genel puan, seri, uzunluk ---- */
  const quality = target.rating == null ? null : clamp((target.rating - 50) / 42);
  const serie = sims.filter((x) => x.series).sort((a, b) => b.p.minutes - a.p.minutes)[0] || null;
  const serieZ = serie ? clamp((likes[serie.i]! - mu) / sd, -1.5, 1.5) : 0;

  const main = target.ttb?.modes || (target.kind === "endless" && !target.ttb?.manual) ? null : target.ttb?.main || null;
  const finished = plays.filter((p) => p.game.kind === "story" && isFinished(p) && p.game.ttb?.main);
  const usual = median(finished.map((p) => p.game.ttb!.main!));

  // Bitirme ihtimali: benzer tarz ve uzunluktaki hikâyeli oyunlarını ne sıklıkta bitirmiş
  const story = sims.filter((x) => x.p.game.kind === "story" && x.p.game.ttb?.main);
  let finish: number | null = null;
  if (main && target.kind === "story" && story.length >= 5) {
    const base = story.filter((x) => isFinished(x.p)).length / story.length;
    let w = 3;
    let f = 3 * base;
    for (const x of story) {
      const gap = Math.abs(Math.log(x.p.game.ttb!.main! / main));
      const k = (0.15 + x.s) * Math.exp(-gap * 1.2);
      w += k;
      if (isFinished(x.p)) f += k;
    }
    finish = clamp(f / w, 0.05, 0.97);
  }
  // Alışkanlığının ~2 katına kadar sorun yok; sonrası yorar
  const length = main && usual ? clamp(1 - Math.max(0, Math.log(main / usual) - 0.7) * 0.6) : null;

  /* ---- toplam ---- */
  // Ağırlıklar gerçek oyuncu kütüphaneleriyle ayarlandı (oyunu profilden çıkarıp tahmin ederek)
  const simWeight = clamp(simMass / 2) * 0.35;
  const z =
    1.25 * clamp(tasteZ, -2.2, 2.2) +
    simWeight * clamp(simZ, -2, 2) +
    (quality == null ? 0 : (quality - 0.6) * 2) +
    0.45 * serieZ +
    (length == null ? 0 : (length - 1) * 1.2);
  // Az veri → puan ortalamaya yakın kalır
  const trust = n / (n + 6);
  const score = clamp(1 + 9 / (1 + Math.exp(-(0.55 + z * (0.45 + 0.55 * trust)) * 0.95)), 1, 9.9);
  const confidence =
    n >= 25 && near.length >= 5 && familiarity >= 0.5 ? "high" : n >= 10 && near.length >= 2 ? "mid" : "low";
  const z10 = (x: number) => r1(clamp(5.5 + x * 2.1, 1, 10));

  /* ---- gösterilecek ayrıntılar ---- */
  const traits: FitTrait[] = keys
    .filter((k) => stat.has(k) && !DULL.has(k))
    .map((k) => {
      const s = stat.get(k)!;
      return { key: k, games: s.n, hours: Math.round(s.hours), top: s.top, delta: r1(deltaOf(k) / sd) };
    });
  const strength = (t: FitTrait) => t.delta * weightOf(t.key) + Math.min(0.5, t.games / n);

  // Bitirdiği oyunlarda ana hikâyenin kaç katı kalıyor
  const styles = finished.map((p) => mainRatio(p)!).filter((r) => r >= 0.6 && r <= 5);
  const style = styles.length >= 3 ? median(styles)! : null;
  const full = target.ttb?.full || null;
  const typical = main ? (target.ttb?.extra ? Math.sqrt(target.ttb.extra * main) : main * 1.3) : null;
  const done = !!own && own.minutes > 0 && (!!main || target.kind !== "endless") && isFinished(own);
  const ownHours = own ? own.minutes / 60 : 0;
  const pace = main ? clamp(style ? main * style : typical!, main * 0.8, Math.max(main, full || main * 3)) : null;
  // Bitirdiyse kendi süresi; yarıdaysa tahmin, oynadığının altında kalamaz
  const you = done ? ownHours : pace == null ? null : Math.max(pace, ownHours * (own?.finale === false ? 1.1 : 1));

  return {
    v: 1,
    game: {
      id: target.id,
      name: target.name,
      cover: target.cover,
      year: target.year,
      upcoming: target.upcoming,
      rating: target.rating == null ? null : Math.round(target.rating),
      kind: target.kind,
      traits: keys
        .filter((k) => !DULL.has(k))
        .sort((a, b) => weightOf(b) - weightOf(a))
        .slice(0, 6),
      platforms: target.platforms,
      steamAppId: target.steamAppId,
    },
    score: r1(score),
    parts: {
      taste: z10(tasteZ * 0.8),
      similar: near.length ? z10(simZ) : null,
      quality: target.rating == null ? null : r1(clamp(target.rating / 10, 1, 10)),
      length: length == null ? null : r1(clamp(length * 10, 1, 10)),
    },
    confidence,
    basedOn: {
      games: n,
      hours: Math.round(plays.reduce((s, p) => s + p.minutes, 0) / 60),
      achievements: plays.reduce((s, p) => s + p.got, 0),
    },
    likes: traits
      .filter((t) => t.games >= 2 && t.delta >= 0)
      .sort((a, b) => strength(b) - strength(a))
      .slice(0, 4),
    risks: traits
      .filter((t) => t.games >= 2 && t.delta <= -0.2)
      .sort((a, b) => a.delta * weightOf(a.key) - b.delta * weightOf(b.key))
      .slice(0, 3),
    fresh: keys.filter((k) => !stat.has(k) && weightOf(k) >= 0.6).slice(0, 3),
    neighbors: near.slice(0, 4).map(({ p, i, s }) => ({
      id: p.game.id,
      name: p.game.name,
      cover: p.game.cover,
      hours: r1(p.minutes / 60),
      got: p.got,
      total: p.total,
      like: r1(likes[i]! * 10),
      match: Math.round(s * 100),
      shared: traitKeys(p.game)
        .filter((k) => targetKeys.has(k) && !DULL.has(k))
        .sort((a, b) => weightOf(b) * idf(b) - weightOf(a) * idf(a))
        .slice(0, 3),
    })),
    series: serie
      ? { name: serie.p.game.name, hours: Math.round(serie.p.minutes / 60), like: r1(likes[serie.i]! * 10) }
      : null,
    time: {
      main,
      extra: main ? target.ttb?.extra || null : null,
      full: main ? full : null,
      count: target.ttb?.count || 0,
      manual: !!target.ttb?.manual,
      you: you == null ? null : Math.max(1, Math.round(you)),
      daily: opts.daily ?? null,
      finish: done || finish == null ? null : Math.round(finish * 100),
      usual: usual == null ? null : Math.round(usual),
    },
    input: pickInput(target, plays, opts.controller ?? null),
    played: own ? { hours: r1(own.minutes / 60), got: own.got, total: own.total, done } : null,
    timeV: FIT_TIME_V,
    missing: opts.missing || [],
    at: opts.now ?? Date.now(),
  };
}

/** IGDB platformları: 6 Windows, 14 Mac, 3 Linux */
const PC = [6, 14, 3];

/** Gamepad mi klavye+fare mi: oyunun yapısı + Steam'deki kol desteği + oyuncunun alışkanlığı */
export function pickInput(g: FitGame, plays: FitPlay[], controller: FitController): FitResult["input"] {
  if (g.platforms.length && !g.platforms.some((p) => PC.includes(p))) {
    return { pad: 100, pick: "pad", reasons: ["consoleOnly"] };
  }
  const has = (...ids: number[]) => g.genres.some((x) => ids.includes(x));
  const why: [FitInputReason, number][] = [];
  if (has(5) && g.persp.includes(1)) why.push(["fps", -2.2]);
  if (has(11, 36)) why.push(["strategy", -4]);
  else if (has(15, 16, 24) && !has(25, 4)) why.push(["strategy", -2]);
  if (has(2)) why.push(["pointclick", -2.5]);
  if (has(4)) why.push(["fighting", 3]);
  if (has(10, 14)) why.push(["racing", 3]);
  if (has(25) || g.keys.includes("souls")) why.push(["action", 2.4]);
  if (has(8) || g.keys.includes("metroid")) why.push(["platformer", 2]);
  if (g.persp.includes(2) && !has(11, 36, 15)) why.push(["thirdperson", has(5) ? 0.6 : 1.4]);
  if (controller === "full") why.push(["fullPad", 0.5]);
  if (controller === "none") why.push(["noPad", -2.5]);
  const total = plays.reduce((s, p) => s + p.minutes, 0);
  if (total > 600) {
    const share = plays.reduce((s, p) => s + p.consoleMinutes, 0) / total;
    if (share >= 0.45) why.push(["padHabit", 0.6 + share]);
    else if (share <= 0.12) why.push(["kbmHabit", -0.7]);
  }
  const sum = why.reduce((s, [, w]) => s + w, 0);
  const pad = Math.round(100 / (1 + Math.exp(-sum * 0.55)));
  const pick = pad >= 58 ? "pad" : pad <= 42 ? "kbm" : "both";
  return {
    pad,
    pick,
    reasons: why
      .filter(([, w]) => pick === "both" || (pick === "pad" ? w > 0 : w < 0))
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .slice(0, 3)
      .map(([r]) => r),
  };
}
