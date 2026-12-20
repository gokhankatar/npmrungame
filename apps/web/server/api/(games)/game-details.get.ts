import {
  hasIgdbCredentials,
  igdbFetch,
  IGDB_DETAIL_FIELDS,
} from "../../utils/integrations/igdb/igdb";
import { mapIgdbGameToRawgShape, type IgdbGame } from "../../utils/integrations/igdb/igdbMap";
import { rawgFetch } from "../../utils/integrations/rawg/rawg";

const escapeSearch = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

async function fetchViaIgdb(id: unknown, name: unknown) {
  const detailBodyForId = (gameId: number) => `
    fields ${IGDB_DETAIL_FIELDS};
    where id = ${gameId};
    limit 1;
  `;

  let game: IgdbGame | undefined;

  const numericId = id != null && String(id).trim() !== "" ? Number(id) : NaN;

  if (!Number.isNaN(numericId)) {
    const byId = await igdbFetch<IgdbGame[]>("games", detailBodyForId(numericId));
    game = byId?.[0];
  }

  // Eski RAWG id'leri IGDB'de yanlış oyuna denk gelebilir / boş gelebilir.
  if (!game && name) {
    const q = String(name).trim();
    if (q) {
      const byName = await igdbFetch<IgdbGame[]>(
        "games",
        `
          search "${escapeSearch(q)}";
          fields ${IGDB_DETAIL_FIELDS};
          limit 5;
        `
      );

      const exact = (byName ?? []).find(
        (g) => g.name?.toLowerCase() === q.toLowerCase()
      );
      game = exact ?? byName?.[0];
    }
  }

  if (!game) return null;
  return mapIgdbGameToRawgShape(game, true);
}

async function fetchViaRawg(id: unknown, name: unknown) {
  const numericId = id != null && String(id).trim() !== "" ? Number(id) : NaN;

  if (!Number.isNaN(numericId) && numericId > 0) {
    try {
      return await rawgFetch<Record<string, unknown>>(`/games/${numericId}`, {
        timeout: 10_000,
        retry: 1,
      });
    } catch (e: any) {
      // Yanlış / IGDB id'si olabilir — isimle dene
      if (e?.statusCode !== 404 && !name) throw e;
    }
  }

  const q = String(name || "").trim();
  if (!q) return null;

  const search = await rawgFetch<{ results?: Array<{ id: number }> }>("/games", {
    params: {
      search: q,
      page_size: 5,
      search_precise: false,
    },
    timeout: 10_000,
    retry: 1,
  });

  const results = Array.isArray(search?.results) ? search.results : [];
  const firstId = results[0]?.id;
  if (!firstId) return null;

  return await rawgFetch<Record<string, unknown>>(`/games/${firstId}`, {
    timeout: 10_000,
    retry: 1,
  });
}

export default defineEventHandler(async (event) => {
  const { id, name } = getQuery(event);

  if (!id && !name) {
    throw createError({
      statusCode: 400,
      statusMessage: "Game ID or name is required",
    });
  }

  if (hasIgdbCredentials()) {
    try {
      const igdb = await fetchViaIgdb(id, name);
      if (igdb) return igdb;
    } catch (e: any) {
      console.warn(
        "[game-details] IGDB failed, falling back to RAWG:",
        e?.statusMessage || e?.message || e
      );
    }
  } else {
    console.warn(
      "[game-details] TWITCH_CLIENT_ID/SECRET boş — RAWG ile yükleniyor"
    );
  }

  const rawg = await fetchViaRawg(id, name);
  if (rawg) return rawg;

  throw createError({
    statusCode: 404,
    statusMessage: "Game not found",
    data: { message: "Oyun bulunamadı." },
  });
});
