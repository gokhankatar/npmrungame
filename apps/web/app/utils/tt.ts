/**
 * Panel dışındaki sayfaların dili. Anahtar Türkçe metnin kendisidir: tt("Keşfet"), tt("{0} gün önce", [3]).
 * Çevirisi olmayan metin Türkçe kalır. İngilizce sözlük yalnızca İngilizce seçilince iner (plugins/0.locale.ts).
 * Dikkat: modül düzeyindeki sabitlerde çağırma; metni olduğu gibi yaz, gösterirken tt(x.label) de.
 */
export const LOCALE_STATE = "app-locale";

let en: Record<string, string> | null = null;

export async function loadEnglish() {
  en ??= (await import("./i18n/en")).EN;
}

export function isEnglish() {
  // Önce durum okunur: sözlük inmeden çizilen metin de dil değişince yenilensin
  return tryUseNuxtApp()?.payload.state[`$s${LOCALE_STATE}`] === "en" && en !== null;
}

export function tt(text: string, params?: readonly unknown[]): string {
  let s = text;
  if (isEnglish()) {
    const key = text.trim();
    s = en![text] ?? (en![key] ? text.replace(key, () => en![key]!) : text);
  }
  return params ? s.replace(/\{(\d+)\}/g, (_, i) => String(params[Number(i)] ?? "")) : s;
}

/** Sunucudan gelen Türkçe mesaj: "Yeni kod için 45 sn bekle." → tt("Yeni kod için {0} sn bekle.", ["45"]) */
export function ttServer(text: string) {
  const nums: string[] = [];
  return tt(text.replace(/\d+/g, (n) => `{${nums.push(n) - 1}}`), nums);
}

/** Sayı ve tarih biçimi: toLocaleString(dateLocale()) */
export function dateLocale() {
  return isEnglish() ? "en-US" : "tr-TR";
}

/**
 * <head> metinleri: sunucu bunları sayfa çizildikten SONRA okur, o anda dil bilinmez ve tt Türkçe kalır.
 * Sunucuda hemen hesaplanır, tarayıcıda dil değişince yenilenir.
 */
export function headText<T>(fn: () => T): () => T {
  if (!import.meta.server) return fn;
  const now = fn();
  return () => now;
}

/** Yüzde: Türkçede %45, İngilizcede 45% */
export function pctText(n: unknown) {
  return isEnglish() ? `${n}%` : `%${n}`;
}
