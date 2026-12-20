/**
 * Oyun arkadaşı bul — eşleştirme + "Ne oynasam?" öneri algoritması.
 * Saf fonksiyonlar (Firestore / Vue bağımsız) — kolay test edilir ve ayarlanır.
 */

export type LfgPlatform = "pc" | "psn" | "xbox" | "switch" | "other";

export const LFG_PLATFORMS: Array<{
  id: LfgPlatform;
  label: string;
  icon: string;
}> = [
  { id: "pc", label: "PC / Steam", icon: "mdi-steam" },
  { id: "psn", label: "PlayStation", icon: "mdi-sony-playstation" },
  { id: "xbox", label: "Xbox", icon: "mdi-microsoft-xbox" },
  { id: "switch", label: "Switch", icon: "mdi-nintendo-switch" },
  { id: "other", label: "Diğer", icon: "mdi-controller" },
];

export function lfgPlatformMeta(id: string) {
  return (
    LFG_PLATFORMS.find((p) => p.id === id) ||
    LFG_PLATFORMS[LFG_PLATFORMS.length - 1]!
  );
}

/** İlan ömrü */
export const LFG_TTL_MS = 48 * 60 * 60 * 1000;
export const LFG_GAME_MAX = 60;
export const LFG_NOTE_MAX = 140;

export type LfgPost = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  game: string;
  platform: LfgPlatform;
  mic: boolean;
  note: string;
  createdAtMs: number;
  expiresAtMs: number;
};

/** Oyunu karşılaştırılabilir anahtara çevir: "The Witcher® 3: Wild Hunt" → "witcher3wildhunt" */
export function gameKey(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/^the\s+/, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

export function sanitizeLfgPost(raw: Record<string, any>, uid: string): LfgPost | null {
  const game = String(raw.game || "").trim().slice(0, LFG_GAME_MAX);
  if (!game) return null;
  const platform = (
    LFG_PLATFORMS.some((p) => p.id === raw.platform) ? raw.platform : "other"
  ) as LfgPlatform;
  const createdAtMs = Number(raw.createdAtMs) || 0;
  const expiresAtMs = Number(raw.expiresAtMs) || createdAtMs + LFG_TTL_MS;
  return {
    uid,
    displayName: String(raw.displayName || "Oyuncu").slice(0, 40),
    photoURL: raw.photoURL ? String(raw.photoURL) : null,
    game,
    platform,
    mic: Boolean(raw.mic),
    note: String(raw.note || "").trim().slice(0, LFG_NOTE_MAX),
    createdAtMs,
    expiresAtMs,
  };
}

export function isLfgActive(post: LfgPost, now = Date.now()): boolean {
  return post.expiresAtMs > now;
}

/* ---------- Kütüphane modeli ---------- */

export type LibraryKind = "completed" | "current" | "toPlay";

export type LibraryGame = {
  name: string;
  key: string;
  cover: string | null;
  kind: LibraryKind;
};

export type PlayerLibrary = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  games: LibraryGame[];
};

function keySet(games: LibraryGame[]): Set<string> {
  return new Set(games.map((g) => g.key).filter(Boolean));
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const k of a) if (b.has(k)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
}

/* ---------- Eş bul: ilan ↔ ben uyum puanı ---------- */

export type MatchResult = {
  /** 0–100 */
  score: number;
  /** Kısa gerekçeler (en fazla 2 gösterilir) */
  reasons: string[];
};

export type MatchContext = {
  myGames: LibraryGame[];
  /** Bağlı platformlarım: steam/psn/xbox → pc/psn/xbox */
  myPlatforms: Set<LfgPlatform>;
  /** İlan sahibinin kütüphanesi (biliniyorsa) */
  authorLibrary?: PlayerLibrary | null;
  now?: number;
};

/**
 * Puanlama (maks. 100):
 *  - İlandaki oyun kütüphanemde: 35 (bitirdim / oynuyorum), 30 (sırada)
 *  - Ortak oyun benzerliği (Jaccard): en fazla 35
 *  - Platform uyumu: 20
 *  - Tazelik: en fazla 10 (48 saatte sönümlenir)
 */
export function scoreLfgPost(post: LfgPost, ctx: MatchContext): MatchResult {
  const reasons: string[] = [];
  let score = 0;
  const now = ctx.now ?? Date.now();
  const pk = gameKey(post.game);

  const hit = ctx.myGames.find((g) => g.key === pk);
  if (hit) {
    if (hit.kind === "toPlay") {
      score += 30;
      reasons.push(tt("Bu oyun listende bekliyor"));
    } else if (hit.kind === "current") {
      score += 35;
      reasons.push(tt("Bu oyunu zaten oynuyorsun"));
    } else {
      score += 35;
      reasons.push(tt("Bu oyunu bitirmişsin"));
    }
  }

  if (ctx.authorLibrary?.games.length) {
    const mine = keySet(ctx.myGames);
    const theirs = keySet(ctx.authorLibrary.games);
    let shared = 0;
    for (const k of mine) if (theirs.has(k)) shared++;
    const sim = jaccard(mine, theirs);
    if (shared > 0) {
      // 0.25 benzerlik tam puan sayılır (kütüphaneler genelde seyrek örtüşür)
      score += Math.min(1, sim / 0.25) * 35;
      reasons.push(tt(`{0} ortak oyununuz var`, [shared]));
    }
  }

  if (ctx.myPlatforms.has(post.platform)) {
    score += 20;
    reasons.push(isEnglish()
        ? `You play on ${tt(lfgPlatformMeta(post.platform).label)}`
        : `${lfgPlatformMeta(post.platform).label} oyuncususun`);
  }

  const age = Math.max(0, now - post.createdAtMs);
  score += 10 * Math.max(0, 1 - age / LFG_TTL_MS);

  return { score: Math.round(Math.min(100, score)), reasons };
}

/* ---------- Ne oynasam? ---------- */

export type Recommendation = {
  key: string;
  name: string;
  cover: string | null;
  score: number;
  /** Bu oyunu bitiren / oynayan oyuncular (en uyumludan) */
  players: Array<{ uid: string; displayName: string; photoURL: string | null }>;
  completedBy: number;
  playingBy: number;
  /** Kendi "sırada" listendeyse */
  inMyQueue: boolean;
  reason: string;
};

/**
 * İşbirlikçi filtreleme (hafif sürüm):
 *  1. Her oyuncuyla kütüphane benzerliği (Jaccard) hesapla.
 *  2. Onların bitirdiği (1.0) / oynadığı (0.8) ve bende OLMAYAN oyunlara,
 *     benzerlikle ağırlıklı puan ver.
 *  3. Popülerlik için log(1+oyuncu sayısı) ekle; kendi "sırada" listemde
 *     bekleyip başkalarının bitirdiği oyunlara ek puan ver.
 * Kütüphanem boşsa (soğuk başlangıç) benzerlik yerine sabit taban kullanılır →
 * topluluğun en çok bitirdikleri çıkar.
 */
export function recommendGames(
  myGames: LibraryGame[],
  pool: PlayerLibrary[],
  limit = 6
): Recommendation[] {
  const mine = keySet(myGames);
  const owned = new Set(
    myGames.filter((g) => g.kind !== "toPlay").map((g) => g.key)
  );
  const queue = new Map(
    myGames.filter((g) => g.kind === "toPlay").map((g) => [g.key, g])
  );
  const cold = mine.size === 0;

  type Acc = {
    name: string;
    cover: string | null;
    score: number;
    completedBy: number;
    playingBy: number;
    players: Map<string, { sim: number; p: PlayerLibrary }>;
  };
  const acc = new Map<string, Acc>();

  for (const p of pool) {
    if (!p.games.length) continue;
    const sim = cold ? 0.08 : jaccard(mine, keySet(p.games));
    // Hiç ortak oyunu olmayan, benzerliği 0 olan oyuncuları düşük ağırlıkla say
    const weight = 0.15 + sim * 2.2;
    for (const g of p.games) {
      if (!g.key || owned.has(g.key)) continue;
      if (g.kind === "toPlay") continue;
      const w = g.kind === "completed" ? 1 : 0.8;
      let row = acc.get(g.key);
      if (!row) {
        row = {
          name: g.name,
          cover: g.cover,
          score: 0,
          completedBy: 0,
          playingBy: 0,
          players: new Map(),
        };
        acc.set(g.key, row);
      }
      row.score += weight * w;
      if (!row.cover && g.cover) row.cover = g.cover;
      if (g.kind === "completed") row.completedBy++;
      else row.playingBy++;
      if (!row.players.has(p.uid)) row.players.set(p.uid, { sim, p });
    }
  }

  const out: Recommendation[] = [];
  for (const [key, row] of acc) {
    const count = row.completedBy + row.playingBy;
    let score = row.score + Math.log(1 + count) * 0.35;
    const inQueue = queue.has(key);
    if (inQueue) score += 0.8;
    const players = [...row.players.values()]
      .sort((a, b) => b.sim - a.sim)
      .slice(0, 3)
      .map(({ p }) => ({
        uid: p.uid,
        displayName: p.displayName,
        photoURL: p.photoURL,
      }));
    let reason: string;
    if (inQueue) {
      reason = tt("Sırada bekliyor — başlamak için iyi zaman");
    } else if (row.completedBy && row.playingBy) {
      reason = tt(`{0} kişi bitirdi, {1} kişi oynuyor`, [row.completedBy, row.playingBy]);
    } else if (row.completedBy) {
      reason = tt(`{0} oyuncu bitirdi`, [row.completedBy]);
    } else {
      reason = tt(`{0} oyuncu şu an oynuyor`, [row.playingBy]);
    }
    out.push({
      key,
      name: row.name,
      cover: row.cover,
      score,
      players,
      completedBy: row.completedBy,
      playingBy: row.playingBy,
      inMyQueue: inQueue,
      reason,
    });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
