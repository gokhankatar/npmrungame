import type { DesktopUserRow } from "../../../../../packages/shared/src/session";
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { cached } from "../../utils/infra/cache";
import { requireUser } from "../../utils/modules/auth/session";

/** GET /api/account/desktop-app — üyenin açık bir masaüstü uygulaması oturumu var mı (navbar'daki "indir" düğmesi için) */
export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  setHeader(event, "Cache-Control", "private, no-store");
  const { data } = await cached("desktop:users:v1", 300, () => apiFetch<DesktopUserRow[]>("/internal/auth/desktop-users"));
  const row = data.find((r) => r.uid === uid);
  return { installed: !!row, version: row?.version ?? null };
});
