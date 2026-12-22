/** Hesap silme talebi: hazır nedenler ve kayıt biçimi (site ve sunucu ortak; tt yok, metinler [tr, en]) */

export const DELETE_REASONS = {
  not_using: ["Artık kullanmıyorum", "I don't use it anymore"],
  another_account: ["Başka bir hesap açtım", "I made another account"],
  privacy: ["Gizlilik kaygılarım var", "Privacy concerns"],
  too_many_mails: ["Çok fazla bildirim / mail geliyor", "Too many notifications or emails"],
  missing_features: ["Aradığım özellikler yok", "Missing features I need"],
  bugs: ["Hatalar / sorunlar yaşıyorum", "Bugs or problems"],
  other: ["Diğer", "Other"],
} as const satisfies Record<string, readonly [string, string]>;
export type DeleteReason = keyof typeof DELETE_REASONS;
export const DELETE_REASON_KEYS = Object.keys(DELETE_REASONS) as DeleteReason[];
/** "Diğer" seçilince açıklamanın en az uzunluğu */
export const DELETE_OTHER_MIN = 25;
export const DELETE_OTHER_MAX = 1000;

export type DeletionStatus = "pending" | "approved" | "rejected";
export type DeletionRequest = {
  uid: string;
  name: string;
  photo: string | null;
  reasons: DeleteReason[];
  other: string;
  at: number;
  status: DeletionStatus;
  decidedAt?: number;
  /** Onayda veda maili gidebildi mi */
  mailed?: boolean;
};

/** Talep doğrulama: hata kodu ya da null */
export function checkDeletionInput(reasons: unknown, other: unknown): { reasons: DeleteReason[]; other: string } | string {
  const list = Array.isArray(reasons) ? [...new Set(reasons.map(String))].filter((r): r is DeleteReason => r in DELETE_REASONS) : [];
  if (!list.length) return "no_reason";
  const text = String(other ?? "").trim().slice(0, DELETE_OTHER_MAX);
  if (list.includes("other") && text.length < DELETE_OTHER_MIN) return "other_too_short";
  return { reasons: list, other: list.includes("other") ? text : "" };
}
