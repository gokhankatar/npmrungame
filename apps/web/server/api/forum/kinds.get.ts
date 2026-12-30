/** GET /api/forum/kinds → her türde kaç konu var (herkese açık) */
import type { ForumKind } from "~/utils/forum/forum";
import { apiFetch } from "../../utils/integrations/api/apiClient";

export default defineEventHandler(() => apiFetch<Partial<Record<ForumKind, number>>>("/internal/forum/kinds"));
