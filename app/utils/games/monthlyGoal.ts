export const DEFAULT_MONTHLY_GAME_GOAL = 4;
export const MIN_MONTHLY_GAME_GOAL = 1;
export const MAX_MONTHLY_GAME_GOAL = 60;

export const clampMonthlyGameGoal = (value: unknown) => {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_MONTHLY_GAME_GOAL;
  return Math.min(MAX_MONTHLY_GAME_GOAL, Math.max(MIN_MONTHLY_GAME_GOAL, n));
};

export const resolveMonthlyGameGoal = (raw: unknown) => {
  if (raw == null || raw === "") return DEFAULT_MONTHLY_GAME_GOAL;
  return clampMonthlyGameGoal(raw);
};
