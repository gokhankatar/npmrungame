import type { DesktopUserRow } from "../../../../../packages/shared/src/session";
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { docGet } from "../../utils/infra/docStore";
import { requireCap } from "../../utils/modules/auth/roles";

/** GET /api/admin/desktop-users — yönetim: masaüstü uygulamasını kullanan üyeler ve sürümleri */
export default defineEventHandler(async (event) => {
  await requireCap(event, "page.desktop");
  setHeader(event, "Cache-Control", "private, no-store");
  const rows = await apiFetch<DesktopUserRow[]>("/internal/auth/desktop-users");
  const users = await Promise.all(
    rows.map(async (r) => {
      const u = await docGet(`registered_users/${r.uid}`).catch(() => null);
      const full = [u?.firstName, u?.lastName].filter(Boolean).join(" ").trim();
      return {
        ...r,
        name: full || String(u?.displayName || u?.username || "").trim() || "Oyuncu",
        photo: String(u?.avatarUrl || u?.photoURL || "") || null,
      };
    })
  );
  return { users };
});
