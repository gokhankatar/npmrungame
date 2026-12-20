/** Oyuncuların quiz toplamları: rozet ve sıralama hesabı buradan okur */
import { apiFetch } from "../../integrations/api/apiClient";

type Totals = { uid: string } & Record<string, unknown>;

export async function quizPlayers(): Promise<{ id: string; data: Record<string, any> }[]> {
  return (await apiFetch<Totals[]>("/internal/quiz/players")).map((p) => ({ id: p.uid, data: p }));
}

/** Hiç quiz başlatmadıysa null */
export async function quizPlayer(uid: string): Promise<Record<string, any> | null> {
  return (await apiFetch<{ player: Totals | null }>(`/internal/quiz/players/${encodeURIComponent(uid)}`)).player;
}
