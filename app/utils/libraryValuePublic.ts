import { doc, updateDoc, type Firestore } from "firebase/firestore";

/** Keşfet "En Zengin Kütüphane" için profilde saklanan tahmini değer (TRY kuruş) */
export type LibraryValueParts = {
  steam?: number;
  psn?: number;
  xbox?: number;
  epic?: number;
};

const lastWritten = new Map<string, string>();

function clean(parts: LibraryValueParts): LibraryValueParts {
  const out: LibraryValueParts = {};
  for (const k of ["steam", "psn", "xbox", "epic"] as const) {
    const v = Math.round(Number(parts[k]));
    if (Number.isFinite(v) && v > 0) out[k] = v;
  }
  return out;
}

/**
 * Bağlı platformların tahmini kütüphane değerini (Steam TR fiyatı eşleşmesi)
 * profile yazar. Aynı değer bu oturumda tekrar yazılmaz.
 */
export async function persistLibraryValue(
  firestore: Firestore,
  uid: string,
  parts: LibraryValueParts
) {
  const id = String(uid || "").trim();
  if (!id || !firestore) return;
  const p = clean(parts);
  const total = Object.values(p).reduce((a, b) => a + (b || 0), 0);
  if (total <= 0) return;
  const key = JSON.stringify(p);
  if (lastWritten.get(id) === key) return;
  try {
    await updateDoc(doc(firestore, "registered_users", id), {
      libraryValueTryCents: total,
      libraryValueParts: p,
      libraryValueUpdatedAtMs: Date.now(),
    });
    lastWritten.set(id, key);
  } catch (e) {
    console.warn("[libraryValue] persist failed", e);
  }
}

/** registered_users belgesinden kütüphane değerini oku */
export function libraryValueFromDoc(data: Record<string, any>): {
  total: number | null;
  parts: LibraryValueParts;
} {
  const raw = Number(data?.libraryValueTryCents);
  const total = Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  const parts = clean((data?.libraryValueParts || {}) as LibraryValueParts);
  return { total, parts };
}
