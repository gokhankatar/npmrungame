export type SteamAchievement = { name: string; description: string };

/** Oyunun açıklaması olan başarımları, Türkçe */
export async function steamAchievements(key: string, appId: number): Promise<SteamAchievement[]> {
  const query = new URLSearchParams({ key, format: "json", appid: String(appId), l: "turkish" });
  const r = await fetch(`https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?${query}`, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`steam ${r.status}`);
  const j = (await r.json()) as { game?: { availableGameStats?: { achievements?: { displayName?: string; description?: string }[] } } };
  return (j.game?.availableGameStats?.achievements ?? []).flatMap((a) =>
    a.displayName && a.description ? [{ name: a.displayName, description: a.description }] : []
  );
}
