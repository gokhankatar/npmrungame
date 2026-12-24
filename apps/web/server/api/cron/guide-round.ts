/**
 * Oyun rehberi — worker günde bir çağırır: oyuncuların en çok oynadığı, rehberi olmayan sıradaki oyun için taslak başlar.
 * Üretim apps/api worker'ında, bölüm bölüm ve aralıklı; taslak site sahibinin onayını bekler. Plan: docs/oyun-rehberi.md
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { quizTargets } from "../../utils/modules/quiz/quizTargets";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  const targets = (await quizTargets()).slice(0, 60);
  return apiFetch("/internal/guides/round", { method: "POST", body: { targets } });
});
