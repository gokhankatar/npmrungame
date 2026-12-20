/** npmrungame kanal hesabı — sitenin herkese açık listeleri onun */
export const CHANNEL_OWNER_UID = "SKbks0jF2lfrh6GHBka5bi7j48f1";

export type UserGameListKey =
  | "current_games"
  | "completed_games"
  | "upcoming_games"
  | "to_play_games"
  | "target_2026_games";

export function isChannelOwner(uid: string | null | undefined): boolean {
  return !!uid && uid === CHANNEL_OWNER_UID;
}
