/**
 * Rol yetkileri: yönetici ve üst yöneticinin neyi görüp neyi yapabileceği.
 *
 * Site sahibi (OWNER_UID) her şeyi yapar, bu tablo onu kapsamaz. Tabloyu yalnızca site sahibi değiştirir
 * (ops/role_permissions, tarayıcıya kapalı). Her yetki sunucuda denetlenir: api belge kuralları
 * (docs.rules), site sunucusu (roles.ts) ve menü aynı listeyi kullanır. Menüden gizlemek tek başına güvence değildir.
 *
 * Kayıtta olmayan yetki varsayılana döner (bkz. STAFF_DEFAULT).
 */

export const STAFF_KINDS = ["manager", "senior"] as const;
export type StaffKind = (typeof STAFF_KINDS)[number];

export const ROLE_CAPS = [
  // Sayfalar
  "page.players",
  "page.roadmap",
  "page.traffic",
  "page.desktop",
  // Üyeler: görmek ve değiştirmek ayrı
  "members.read",
  "members.write",
  "ban",
  "emails",
  "notifications",
  // Site: her kutuda okumak ve işaretlemek / silmek ayrı (okuma açıksa sayfa menüde görünür)
  "discover",
  "forum",
  "support.read",
  "support.write",
  "suggestions.read",
  "suggestions.write",
  "messages.read",
  "messages.write",
] as const;
export type RoleCap = (typeof ROLE_CAPS)[number];

export type RolePerms = Record<StaffKind, Record<RoleCap, boolean>>;

/**
 * Varsayılan: yalnızca ekranı olan işler açık (yol haritası, Keşfet moderasyonu, üst yöneticiye site trafiği).
 * Üye verisi, yasaklama, e-posta, bildirim ve gelen kutuları kapalı başlar; site sahibi rol yönetiminden açar.
 */
const STAFF_DEFAULT: Partial<Record<RoleCap, boolean>> = { "page.roadmap": true, discover: true };
const NONE = Object.fromEntries(ROLE_CAPS.map((c) => [c, false])) as Record<RoleCap, boolean>;

export const DEFAULT_ROLE_PERMS: RolePerms = {
  manager: { ...NONE, ...STAFF_DEFAULT },
  senior: { ...NONE, ...STAFF_DEFAULT, "page.traffic": true },
};

const MANAGER_ALIASES = new Set(["manager", "yonetici", "yönetici", "admin"]);
const SENIOR_ALIASES = new Set(["senior", "ust_yonetici", "üst_yönetici", "ust yonetici", "üst yönetici", "super_manager"]);

/** Profildeki rol değerinden yetki sınıfı (eski Türkçe yazımlar dahil); üye için null */
export function staffKind(role: unknown): StaffKind | null {
  const r = String(role ?? "").trim().toLowerCase();
  if (SENIOR_ALIASES.has(r)) return "senior";
  if (MANAGER_ALIASES.has(r)) return "manager";
  return null;
}

/** Kayıttaki (bozuk ya da eksik olabilir) tablo → tam tablo */
export function normalizeRolePerms(raw: unknown): RolePerms {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = {} as RolePerms;
  for (const k of STAFF_KINDS) {
    const row = (src[k] && typeof src[k] === "object" ? src[k] : {}) as Record<string, unknown>;
    out[k] = { ...DEFAULT_ROLE_PERMS[k] };
    for (const c of ROLE_CAPS) {
      // Okuma/yazma ayrılmadan önceki tek anahtar (ör. "support") ikisine de geçer
      const legacy = row[c.split(".")[0]!];
      const v = typeof row[c] === "boolean" ? row[c] : c.includes(".") && !c.startsWith("page.") && typeof legacy === "boolean" ? legacy : undefined;
      if (typeof v === "boolean") out[k][c] = v;
    }
  }
  return out;
}

/** Bir rolün açık yetkileri. Üye için boş */
export function capsFor(role: unknown, perms: RolePerms): RoleCap[] {
  const k = staffKind(role);
  return k ? ROLE_CAPS.filter((c) => perms[k][c]) : [];
}
