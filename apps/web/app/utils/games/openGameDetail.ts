import store from "~/store/store";
import { slugify } from "~/composables/core/basicFunc";

const SEED_KEY = "npmrungame.gameDetailSeed";

export type GameDetailSeed = {
  id?: number | string | null;
  name?: string | null;
  cover_image?: string | null;
  background_image?: string | null;
  released?: string | null;
  metacritic?: number | null;
  genres?: any[];
  platforms?: any[];
  parent_platforms?: any[];
  playtime?: number | null;
  steamAppId?: number | null;
};

/** Liste kartından detaya gidecek id (RAWG/IGDB sayısal) */
export function resolveGameDetailId(game: any): number | string | null {
  if (!game) return null;
  if (typeof game.rawgId === "number" && game.rawgId > 0) return game.rawgId;
  if (typeof game.id === "number" && game.id > 0) return game.id;
  const asStr = String(game.id ?? "").trim();
  if (/^\d+$/.test(asStr)) return Number(asStr);
  return null;
}

export function stashGameDetailSeed(game: any) {
  if (!import.meta.client || !game) return;
  try {
    const seed: GameDetailSeed = {
      id: resolveGameDetailId(game),
      name: game.name || null,
      cover_image: game.cover_image || game.background_image || null,
      background_image: game.background_image || game.cover_image || null,
      released: game.released || game.releaseDate || null,
      metacritic: game.metacritic ?? null,
      genres: game.genres || [],
      platforms: game.platforms || game.parent_platforms || [],
      parent_platforms: game.parent_platforms || [],
      playtime: game.playtime ?? null,
      steamAppId: game.steamAppId ?? null,
    };
    sessionStorage.setItem(SEED_KEY, JSON.stringify(seed));
  } catch {
    /* ignore */
  }
}

export function readGameDetailSeed(): GameDetailSeed | null {
  if (!import.meta.client) return null;
  try {
    const raw = sessionStorage.getItem(SEED_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as GameDetailSeed;
  } catch {
    return null;
  }
}

export function clearGameDetailSeed() {
  if (!import.meta.client) return;
  try {
    sessionStorage.removeItem(SEED_KEY);
  } catch {
    /* ignore */
  }
}

/** Panel listelerinden cinematic oyun detay sayfasına git */
export async function openGameDetail(game: any) {
  const name = String(game?.name || "").trim() || tt("Oyun");
  const id = resolveGameDetailId(game);
  const _store = store();

  stashGameDetailSeed(game);
  _store.setActiveDetailedGame(id ?? name, name);

  const pathId = id != null ? String(id) : slugify(name) || tt("oyun");
  return navigateTo(`/game-detail/${pathId}`);
}
