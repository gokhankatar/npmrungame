/** "Türkçesini istediğin oyun" oylaması: sayfa, yönetim ve sunucu aynı tipleri kullanır */
export type VoteGame = { id: number; name: string; cover: string | null; year: number | null };
export type VoteBoard = { total: number; games: (VoteGame & { n: number })[]; /** Bu üyenin ya da makinenin oy verdiği oyun */ mine: number | null };
export type VoteHit = VoteGame & { /** Çevirisi zaten hazır */ ready: boolean };
export type VoteRow = { gameId: number; atMs: number; uid?: string; ip?: string; country?: string | null };
export type VoteStats = { total: number; members: number; guests: number; /** Son 7 gün */ week: number; topCountry: string | null };
export type VoteAdmin = { games: VoteBoard["games"]; stats: VoteStats };
/** Bir oyuna oy verenler, sayfa sayfa */
export type VoterPage = { votes: VoteRow[]; total: number; people: Record<string, { name: string; photo: string | null }> };
export const VOTERS_PER_PAGE = 20;

/** Çevirisi yayında olan oyunlar (IGDB adresi); bunlara oy verilmez */
export const TRANSLATED_SLUGS = ["rayman-legends-retold"];
