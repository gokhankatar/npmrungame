/**
 * "Ne oynasam" zevk anketi: oynama verisi olmayan oyuncu için. Ortak tanımlar + saf puanlama (ağ yok).
 *
 * Puan: sevdiği kartlardan oyunda kaçı var − uzak durduğu kartlardan kaçı var + favori oyunlarına benzerlik
 * + genel puan + uzunluk, zorluk ve "kiminle oynar" uyumu. Veri az olduğu için güven en fazla "orta".
 */
import {
  type FitController,
  type FitGame,
  type FitResult,
  FIT_TIME_V,
  pickInput,
  tasteKeys,
  traitKeys,
  traitWeight,
} from "./playFit";
import type { TasteGender } from "./playFitTasteFaces";

export type TasteCard = { key: string; name: string; nameEn: string; hint: string; hintEn: string; icon: string; keys: string[] };

/** Oynanış tarzları. keys: bu kartın karşılığı olan IGDB özellikleri (biri yeter) */
export const TASTE_STYLES: TasteCard[] = [
  { key: "open", name: "Açık dünya", nameEn: "Open world", hint: "Gez, keşfet, kaybol", hintEn: "Roam and explore", icon: "mdi-map-search", keys: ["t:38"] },
  { key: "rpg", name: "Rol yapma (RPG)", nameEn: "RPG", hint: "Karakterini geliştir", hintEn: "Build your character", icon: "mdi-sword-cross", keys: ["g:12"] },
  { key: "story", name: "Hikâye odaklı", nameEn: "Story-driven", hint: "Film gibi, seçimli", hintEn: "Cinematic, with choices", icon: "mdi-book-open-variant", keys: ["k:story", "k:choices", "g:34"] },
  { key: "long", name: "Uzun soluklu", nameEn: "Long games", hint: "Haftalarca süren", hintEn: "Lasting for weeks", icon: "mdi-infinity", keys: ["k:long"] },
  { key: "shooter", name: "Nişancı", nameEn: "Shooter", hint: "Silah, refleks, tempo", hintEn: "Guns and reflexes", icon: "mdi-crosshairs", keys: ["g:5"] },
  { key: "war", name: "Savaş", nameEn: "War", hint: "Cephe, ordu, taktik", hintEn: "Battlefields and armies", icon: "mdi-tank", keys: ["t:39", "g:24"] },
  { key: "hack", name: "Yakın dövüş aksiyonu", nameEn: "Melee action", hint: "Kılıç, kombo, kaçınma", hintEn: "Blades, combos, dodges", icon: "mdi-sword", keys: ["g:25", "k:arpg"] },
  { key: "souls", name: "Zor ve souls tarzı", nameEn: "Hard & souls-like", hint: "Öl, öğren, kazan", hintEn: "Die, learn, win", icon: "mdi-skull", keys: ["k:souls", "k:hard"] },
  { key: "coop", name: "Co-op", nameEn: "Co-op", hint: "Bir arkadaşla beraber", hintEn: "Together with a friend", icon: "mdi-account-multiple", keys: ["m:3", "m:4"] },
  { key: "horror", name: "Korku", nameEn: "Horror", hint: "Karanlık ve gerilim", hintEn: "Darkness and dread", icon: "mdi-ghost", keys: ["t:19", "k:survhorror"] },
  { key: "survival", name: "Hayatta kalma", nameEn: "Survival", hint: "Topla, üret, barın", hintEn: "Gather, craft, endure", icon: "mdi-campfire", keys: ["t:21", "k:craft"] },
  { key: "life", name: "Yaşam simülasyonu", nameEn: "Life sim", hint: "The Sims gibi hayatlar", hintEn: "Everyday lives", icon: "mdi-home-heart", keys: ["k:life"] },
  { key: "fashion", name: "Giydirme ve dekorasyon", nameEn: "Dress-up & decorating", hint: "Moda, kombin, ev düzme", hintEn: "Outfits and interiors", icon: "mdi-hanger", keys: ["k:fashion"] },
  { key: "farm", name: "Çiftlik ve rahatlatıcı", nameEn: "Farming & cozy", hint: "Ek, biç, kafa dinle", hintEn: "Plant, harvest, unwind", icon: "mdi-flower", keys: ["k:cozy"] },
  { key: "build", name: "İnşa ve şehir kurma", nameEn: "Building", hint: "Kur, düzenle, büyüt", hintEn: "Plan, build, expand", icon: "mdi-home-city", keys: ["k:build", "t:33"] },
  { key: "manage", name: "İşletme ve yönetim", nameEn: "Management", hint: "Dükkân, restoran, para", hintEn: "Shops, staff, money", icon: "mdi-store", keys: ["k:manage", "t:28"] },
  { key: "sim", name: "Simülasyon", nameEn: "Simulation", hint: "Tır, uçak, meslek", hintEn: "Trucks, planes, jobs", icon: "mdi-truck", keys: ["g:13"] },
  { key: "race", name: "Yarış ve araba", nameEn: "Racing", hint: "Hız, drift, garaj", hintEn: "Speed and drifting", icon: "mdi-flag-checkered", keys: ["g:10"] },
  { key: "sport", name: "Spor", nameEn: "Sports", hint: "Futbol, basketbol", hintEn: "Football, basketball", icon: "mdi-soccer", keys: ["g:14"] },
  { key: "fight", name: "Dövüş", nameEn: "Fighting", hint: "Bire bir kapışma", hintEn: "One-on-one", icon: "mdi-boxing-glove", keys: ["g:4"] },
  { key: "strategy", name: "Strateji", nameEn: "Strategy", hint: "Plan yap, yönet, fethet", hintEn: "Plan and conquer", icon: "mdi-chess-knight", keys: ["g:15", "g:11", "g:16", "t:41"] },
  { key: "turn", name: "Sıra tabanlı", nameEn: "Turn-based", hint: "Acele yok, düşün", hintEn: "No rush, think", icon: "mdi-timer-sand", keys: ["k:turnbased", "g:16", "k:jrpg"] },
  { key: "puzzle", name: "Bulmaca", nameEn: "Puzzle", hint: "Kafa çalıştır", hintEn: "Use your brain", icon: "mdi-puzzle", keys: ["g:9"] },
  { key: "platform", name: "Platform", nameEn: "Platformer", hint: "Zıpla, koş, tırman", hintEn: "Jump, run, climb", icon: "mdi-run-fast", keys: ["g:8", "k:metroid"] },
  { key: "rogue", name: "Roguelike", nameEn: "Roguelike", hint: "Her seferinde farklı", hintEn: "Different every run", icon: "mdi-dice-multiple", keys: ["k:rogue"] },
  { key: "card", name: "Kart ve masa oyunu", nameEn: "Cards & board", hint: "Deste kur, hamle yap", hintEn: "Build decks, make plays", icon: "mdi-cards-playing-outline", keys: ["g:35", "k:deck"] },
  { key: "stealth", name: "Gizlilik", nameEn: "Stealth", hint: "Görünmeden hallet", hintEn: "Stay unseen", icon: "mdi-incognito", keys: ["t:23"] },
  { key: "detective", name: "Gizem ve dedektiflik", nameEn: "Mystery", hint: "İpucu topla, çöz", hintEn: "Find clues, solve", icon: "mdi-magnify", keys: ["t:43", "k:detective"] },
  { key: "music", name: "Müzik ve ritim", nameEn: "Music & rhythm", hint: "Tempoyu yakala", hintEn: "Feel the beat", icon: "mdi-music", keys: ["g:7"] },
  { key: "mmo", name: "Online dünyalar", nameEn: "Online worlds", hint: "MMO ve battle royale", hintEn: "MMO and battle royale", icon: "mdi-earth", keys: ["m:5", "m:6"] },
  { key: "loot", name: "Ganimet toplama", nameEn: "Loot", hint: "Topla, kuşan, güçlen", hintEn: "Collect, equip, grow", icon: "mdi-treasure-chest", keys: ["k:loot"] },
  { key: "parkour", name: "Parkur", nameEn: "Parkour", hint: "Tırman, atla, süzül", hintEn: "Climb, leap, glide", icon: "mdi-stairs", keys: ["k:parkour"] },
  { key: "party", name: "Parti oyunları", nameEn: "Party games", hint: "Arkadaşlarla kahkaha", hintEn: "Laughs with friends", icon: "mdi-party-popper", keys: ["t:40"] },
];

/** Dünyalar ve hava */
export const TASTE_WORLDS: TasteCard[] = [
  { key: "w-fantasy", name: "Fantastik", nameEn: "Fantasy", hint: "Büyü, ejderha", hintEn: "Magic and dragons", icon: "mdi-auto-fix", keys: ["t:17"] },
  { key: "w-scifi", name: "Bilim kurgu", nameEn: "Sci-fi", hint: "Gelecek, robot", hintEn: "Futures and robots", icon: "mdi-robot", keys: ["t:18"] },
  { key: "w-space", name: "Uzay", nameEn: "Space", hint: "Gemiler, gezegenler", hintEn: "Ships and planets", icon: "mdi-rocket-launch", keys: ["k:space"] },
  { key: "w-cyber", name: "Siberpunk", nameEn: "Cyberpunk", hint: "Neon ve implant", hintEn: "Neon and implants", icon: "mdi-chip", keys: ["k:cyberpunk"] },
  { key: "w-history", name: "Tarih ve Orta Çağ", nameEn: "History & medieval", hint: "Şövalye, imparatorluk", hintEn: "Knights and empires", icon: "mdi-castle", keys: ["t:22", "k:medieval"] },
  { key: "w-samurai", name: "Samuray ve ninja", nameEn: "Samurai & ninja", hint: "Uzak Doğu", hintEn: "Feudal Japan", icon: "mdi-ninja", keys: ["k:samurai"] },
  { key: "w-apoc", name: "Kıyamet sonrası", nameEn: "Post-apocalyptic", hint: "Yıkık dünyalar", hintEn: "Ruined worlds", icon: "mdi-radioactive", keys: ["k:postapo"] },
  { key: "w-zombie", name: "Zombi", nameEn: "Zombies", hint: "Sürü geliyor", hintEn: "The horde is coming", icon: "mdi-biohazard", keys: ["k:zombie"] },
  { key: "w-romance", name: "Romantik", nameEn: "Romance", hint: "Aşk ve ilişkiler", hintEn: "Love and relationships", icon: "mdi-heart", keys: ["t:44"] },
  { key: "w-drama", name: "Duygusal ve dram", nameEn: "Emotional", hint: "İçe dokunsun", hintEn: "Hits you in the heart", icon: "mdi-drama-masks", keys: ["t:31"] },
  { key: "w-comedy", name: "Komik ve eğlenceli", nameEn: "Funny", hint: "Güldürsün", hintEn: "Makes you laugh", icon: "mdi-emoticon-excited-outline", keys: ["t:27"] },
  { key: "w-thriller", name: "Gerilim", nameEn: "Thriller", hint: "Nefes kestirsin", hintEn: "Edge of your seat", icon: "mdi-eye", keys: ["t:20"] },
];
const CARDS = new Map([...TASTE_STYLES, ...TASTE_WORLDS].map((c) => [c.key, c]));

export const TASTE_PLATFORMS = [
  { key: "pc", name: "PC", icon: "mdi-desktop-tower-monitor", ids: [6] },
  { key: "ps", name: "PlayStation", icon: "mdi-sony-playstation", ids: [48, 167] },
  { key: "xbox", name: "Xbox", icon: "mdi-microsoft-xbox", ids: [49, 169] },
  { key: "switch", name: "Nintendo Switch", icon: "mdi-nintendo-switch", ids: [130, 508] },
  { key: "mobile", name: "Telefon", nameEn: "Phone", icon: "mdi-cellphone", ids: [34, 39] },
] as const;

export type Taste = {
  /** Yalnızca kart görselleri için; puana girmez */
  gender: TasteGender;
  love: string[];
  avoid: string[];
  worlds: string[];
  /** IGDB kimlikleri */
  favs: number[];
  play: "solo" | "friends" | "online" | "any";
  length: "short" | "mid" | "long" | "any";
  challenge: "easy" | "mid" | "hard";
  platforms: string[];
};

export const TASTE_MIN_LOVE = 3;
export const TASTE_MAX_FAVS = 5;
export const emptyTaste = (): Taste => ({ gender: "", love: [], avoid: [], worlds: [], favs: [], play: "any", length: "any", challenge: "mid", platforms: [] });

/** Dışarıdan gelen cevabı süzer; yetersizse null */
export function parseTaste(raw: any): Taste | null {
  if (!raw || typeof raw !== "object") return null;
  const pick = (v: unknown, ok: (s: string) => boolean) => (Array.isArray(v) ? [...new Set(v.map(String))].filter(ok) : []);
  const one = <T extends string>(v: unknown, all: readonly T[], d: T) => (all.includes(v as T) ? (v as T) : d);
  const isStyle = (s: string) => TASTE_STYLES.some((c) => c.key === s);
  const love = pick(raw.love, isStyle);
  if (love.length < TASTE_MIN_LOVE) return null;
  return {
    gender: one(raw.gender, ["f", "m", ""], ""),
    love,
    avoid: pick(raw.avoid, (s) => isStyle(s) && !love.includes(s)),
    worlds: pick(raw.worlds, (s) => TASTE_WORLDS.some((c) => c.key === s)),
    favs: pick(raw.favs, (s) => /^[1-9]\d{0,8}$/.test(s)).map(Number).slice(0, TASTE_MAX_FAVS),
    play: one(raw.play, ["solo", "friends", "online", "any"], "any"),
    length: one(raw.length, ["short", "mid", "long", "any"], "any"),
    challenge: one(raw.challenge, ["easy", "mid", "hard"], "mid"),
    platforms: pick(raw.platforms, (s) => TASTE_PLATFORMS.some((p) => p.key === s)),
  };
}
/** Seçilen cihazların IGDB platformları */
export const tastePlatformIds = (t: Taste) => new Set<number>(TASTE_PLATFORMS.filter((p) => t.platforms.includes(p.key)).flatMap((p) => [...p.ids]));

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const r1 = (x: number) => Math.round(x * 10) / 10;
const cardWeight = (c: TasteCard) => Math.max(...c.keys.map(traitWeight));

export function analyzeTaste(
  target: FitGame,
  taste: Taste,
  favGames: FitGame[],
  opts: { controller?: FitController; now?: number } = {}
): FitResult {
  const keys = new Set(tasteKeys(target));
  const hit = (list: string[]) =>
    list.flatMap((k) => {
      const c = CARDS.get(k);
      const via = c?.keys.filter((x) => keys.has(x)) || [];
      return c && via.length ? [{ key: via[0]!, w: cardWeight(c) }] : [];
    });
  const loved = [...hit(taste.love), ...hit(taste.worlds)];
  const avoided = hit(taste.avoid);
  const sum = (a: { w: number }[]) => a.reduce((s, x) => s + x.w, 0);
  const tasteZ = 2.6 * (1 - Math.exp(-0.75 * sum(loved))) - 1 - 2.4 * (1 - Math.exp(-sum(avoided)));

  /* ---- favorilerine benzerlik ---- */
  const tk = new Set(traitKeys(target));
  const len = (ks: Iterable<string>) => Math.sqrt([...ks].reduce((s, k) => s + traitWeight(k) ** 2, 0)) || 1;
  const near = favGames
    .filter((g) => g.id !== target.id)
    .map((g) => {
      const gk = traitKeys(g);
      const shared = gk.filter((k) => tk.has(k));
      let s = shared.reduce((a, k) => a + traitWeight(k) ** 2, 0) / (len(tk) * len(gk));
      if (g.series.some((x) => target.series.includes(x))) s += 0.3;
      if (target.similar.includes(g.id) || g.similar.includes(target.id)) s += 0.15;
      if (g.devs.some((d) => target.devs.includes(d))) s += 0.12;
      return { g, s: clamp(s), shared: shared.sort((a, b) => traitWeight(b) - traitWeight(a)) };
    })
    .sort((a, b) => b.s - a.s);
  const simZ = near.length ? (near[0]!.s * 0.7 + (near[1] ?? near[0]!).s * 0.3 - 0.4) * 3 : null;

  /* ---- genel puan ve alışkanlıklar ---- */
  const quality = target.rating == null ? null : clamp((target.rating - 50) / 42);
  const main = target.ttb?.modes || (target.kind === "endless" && !target.ttb?.manual) ? null : target.ttb?.main || null;
  const [lo, hi] = { short: [0, 12], mid: [8, 35], long: [25, 999], any: [0, 999] }[taste.length] as [number, number];
  const length = main && taste.length !== "any" ? clamp(1 - Math.abs(Math.log(clamp(main, lo || 1, hi) / main)) * 0.7) : null;
  const tough = target.keys.some((k) => k === "souls" || k === "hard" || k === "rogue");
  const challengeZ = tough ? { easy: -1.4, mid: 0, hard: 0.5 }[taste.challenge] : 0;
  const has = (...m: number[]) => m.some((x) => target.modes.includes(x));
  const playZ = !target.modes.length
    ? 0
    : taste.play === "friends"
      ? has(3, 4) ? 0.5 : has(2) ? 0.2 : -1.1
      : taste.play === "online"
        ? has(2, 5, 6) ? 0.4 : -1
        : taste.play === "solo"
          ? has(1) ? 0.1 : -1.5
          : 0;

  const z = 1.15 * tasteZ + (simZ == null ? 0 : 0.8 * simZ) + (quality == null ? -0.2 : (quality - 0.6) * 2) + (length == null ? 0 : (length - 1) * 1.1) + challengeZ + playZ;
  const score = clamp(1 + 9 / (1 + Math.exp(-(0.45 + z * 0.7) * 0.95)), 1, 9.5);
  const z10 = (x: number) => r1(clamp(5.5 + x * 2.1, 1, 10));

  const trait = (key: string) => ({ key, games: 0, hours: 0, top: near.find((n) => n.shared.includes(key))?.g.name || "", delta: 0 });
  const uniq = (a: { key: string; w: number }[]) => [...new Map(a.sort((x, y) => y.w - x.w).map((x) => [x.key, x])).keys()];
  const full = target.ttb?.full || null;
  const typical = main ? (target.ttb?.extra ? Math.sqrt(target.ttb.extra * main) : main * 1.3) : null;

  return {
    v: 1,
    survey: true,
    game: {
      id: target.id,
      name: target.name,
      cover: target.cover,
      year: target.year,
      upcoming: target.upcoming,
      rating: target.rating == null ? null : Math.round(target.rating),
      kind: target.kind,
      traits: traitKeys(target).filter((k) => traitWeight(k) >= 0.3).sort((a, b) => traitWeight(b) - traitWeight(a)).slice(0, 6),
      platforms: target.platforms,
      steamAppId: target.steamAppId,
    },
    score: r1(score),
    parts: {
      taste: z10(tasteZ * 1.3),
      similar: simZ == null ? null : z10(simZ * 1.3),
      quality: target.rating == null ? null : r1(clamp(target.rating / 10, 1, 10)),
      length: length == null ? null : r1(clamp(length * 10, 1, 10)),
    },
    confidence: taste.favs.length >= 3 && loved.length >= 2 ? "mid" : "low",
    basedOn: { games: 0, hours: 0, achievements: 0 },
    likes: uniq(loved).slice(0, 4).map(trait),
    risks: uniq(avoided).slice(0, 3).map(trait),
    fresh: [],
    neighbors: near
      .filter((x) => x.s >= 0.25)
      .slice(0, 4)
      .map(({ g, s, shared }) => ({ id: g.id, name: g.name, cover: g.cover, hours: 0, got: 0, total: null, like: 9, match: Math.round(s * 100), shared: shared.filter((k) => traitWeight(k) >= 0.3).slice(0, 3) })),
    series: null,
    time: {
      main,
      extra: main ? target.ttb?.extra || null : null,
      full: main ? full : null,
      count: target.ttb?.count || 0,
      manual: !!target.ttb?.manual,
      you: typical == null ? null : Math.max(1, Math.round(clamp(typical, main!, Math.max(main!, full || main! * 3)))),
      finish: null,
      usual: null,
    },
    input: pickInput(target, [], opts.controller ?? null),
    played: null,
    timeV: FIT_TIME_V,
    missing: [],
    at: opts.now ?? Date.now(),
  };
}
