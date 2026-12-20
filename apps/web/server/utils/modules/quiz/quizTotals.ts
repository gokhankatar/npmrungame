/** Oyuncuların quiz toplamları: rozet ve sıralama hesabı buradan okur */
import { apiFetch } from "../../integrations/api/apiClient";
import { type AdminConfig, fsGet, fsList } from "../../infra/firestoreAdmin";
import { quizOnApi } from "./quizMode";

type Totals = { uid: string } & Record<string, unknown>;

export async function quizPlayers(cfg: AdminConfig): Promise<{ id: string; data: Record<string, any> }[]> {
  if (quizOnApi()) return (await apiFetch<Totals[]>("/internal/quiz/players")).map((p) => ({ id: p.uid, data: p }));
  return fsList("quiz_players", ["points", "played", "perfect", "last"], cfg);
}

/** Hiç quiz başlatmadıysa null */
export async function quizPlayer(uid: string, cfg: AdminConfig): Promise<Record<string, any> | null> {
  if (quizOnApi()) return (await apiFetch<{ player: Totals | null }>(`/internal/quiz/players/${encodeURIComponent(uid)}`)).player;
  return fsGet(`quiz_players/${uid}`, cfg);
}
