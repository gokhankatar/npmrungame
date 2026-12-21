/**
 * Sonu olmayan oyunlar (servis, rekabetçi, sandbox, spor): kaç saat oynanırsa oynansın "bitti" sayılmaz.
 * IGDB'nin oyun modları bunların bir kısmını yakalamıyor (ör. Path of Exile 2'nin tek oyunculu modu ve
 * ana hikâye süresi var).
 *
 * key: normName biçiminde ön ek ("path of exile" → 1 ve 2). name: gösterilen ve IGDB'de aranan ad.
 * Site sahibi yönetim panelinden listeden çıkarabilir ya da ekleyebilir (sunucu: endlessConfig).
 */
import { normName } from "./completion";

export type EndlessEntry = { key: string; name: string };
export type EndlessOverrides = { removed: string[]; added: EndlessEntry[] };

const E = (key: string, name: string): EndlessEntry => ({ key, name });

export const DEFAULT_ENDLESS: EndlessEntry[] = [
  E("counter strike", "Counter-Strike 2"),
  E("dota", "Dota 2"),
  E("arc raiders", "ARC Raiders"),
  E("path of exile", "Path of Exile 2"),
  E("warframe", "Warframe"),
  E("destiny 2", "Destiny 2"),
  E("apex legends", "Apex Legends"),
  E("valorant", "Valorant"),
  E("league of legends", "League of Legends"),
  E("fortnite", "Fortnite"),
  E("rocket league", "Rocket League"),
  E("overwatch", "Overwatch 2"),
  E("pubg", "PUBG: Battlegrounds"),
  E("playerunknown s battlegrounds", "PlayerUnknown's Battlegrounds"),
  E("tom clancy s rainbow six siege", "Tom Clancy's Rainbow Six Siege"),
  E("rainbow six siege", "Rainbow Six Siege"),
  E("team fortress", "Team Fortress 2"),
  E("rust", "Rust"),
  E("dayz", "DayZ"),
  E("escape from tarkov", "Escape from Tarkov"),
  E("hunt showdown", "Hunt: Showdown 1896"),
  E("war thunder", "War Thunder"),
  E("world of tanks", "World of Tanks"),
  E("world of warships", "World of Warships"),
  E("world of warcraft", "World of Warcraft"),
  E("final fantasy xiv", "Final Fantasy XIV Online"),
  E("the elder scrolls online", "The Elder Scrolls Online"),
  E("black desert", "Black Desert"),
  E("lost ark", "Lost Ark"),
  E("guild wars 2", "Guild Wars 2"),
  E("the finals", "The Finals"),
  E("marvel rivals", "Marvel Rivals"),
  E("deadlock", "Deadlock"),
  E("helldivers 2", "Helldivers 2"),
  E("sea of thieves", "Sea of Thieves"),
  E("dead by daylight", "Dead by Daylight"),
  E("call of duty warzone", "Call of Duty: Warzone"),
  E("battlefield 2042", "Battlefield 2042"),
  E("minecraft", "Minecraft"),
  E("roblox", "Roblox"),
  E("the sims", "The Sims 4"),
  E("cities skylines", "Cities: Skylines II"),
  E("football manager", "Football Manager 2024"),
  E("ea sports fc", "EA Sports FC 25"),
  E("fifa", "FIFA 23"),
  E("efootball", "eFootball"),
  E("nba 2k", "NBA 2K25"),
  E("madden nfl", "Madden NFL 25"),
  E("euro truck simulator", "Euro Truck Simulator 2"),
  E("american truck simulator", "American Truck Simulator"),
  E("microsoft flight simulator", "Microsoft Flight Simulator 2024"),
  E("gran turismo 7", "Gran Turismo 7"),
  E("genshin impact", "Genshin Impact"),
  E("honkai star rail", "Honkai: Star Rail"),
  E("zenless zone zero", "Zenless Zone Zero"),
  E("wuthering waves", "Wuthering Waves"),
  E("brawlhalla", "Brawlhalla"),
  E("smite", "Smite 2"),
  E("splitgate", "Splitgate 2"),
  E("fall guys", "Fall Guys"),
  E("among us", "Among Us"),
  E("phasmophobia", "Phasmophobia"),
  E("lethal company", "Lethal Company"),
  E("palworld", "Palworld"),
  E("v rising", "V Rising"),
  E("once human", "Once Human"),
  E("the first descendant", "The First Descendant"),
  E("delta force", "Delta Force"),
  E("marathon", "Marathon"),
];

const matches = (n: string, key: string) => n === key || n.startsWith(`${key} `);

/** Geçerli liste: varsayılan − çıkarılanlar + eklenenler */
export function endlessEntries(o?: EndlessOverrides | null): EndlessEntry[] {
  const removed = new Set(o?.removed || []);
  const base = DEFAULT_ENDLESS.filter((e) => !removed.has(e.key));
  const seen = new Set(base.map((e) => e.key));
  return [...base, ...(o?.added || []).filter((e) => e.key && !seen.has(e.key) && !removed.has(e.key))];
}

/** Bilinen sonsuz oyun mu (ada göre). Sunucuda yönetim ayarıyla birlikte: endlessConfig.isEndless */
export function isEndlessName(name: string, o?: EndlessOverrides | null): boolean {
  const n = normName(name);
  if (!n) return false;
  return endlessEntries(o).some((e) => matches(n, e.key));
}
