/**
 * Otomatik eklenen liste kayıtları için SABİT belge kimliği.
 *
 * Aynı oyun için her zaman aynı kimlik üretilir; kayıt "belge yoksa yaz" koşuluyla
 * (sunucuda mustNotExist, istemcide transaction) yazılır. Böylece cron ile sayfa aynı anda
 * eklemeye çalışsa bile ikinci yazma Firestore tarafından reddedilir: çift kayıt oluşamaz.
 */

/** Listedeki oyunun anahtarı: IGDB kimliği ya da Steam'den eklenmişse steam_<appId> */
export function listItemKey(item: any): string {
  const id = String(item?.id ?? "");
  if (/^\d+$/.test(id)) return id;
  const app = Number(item?.steamAppId || 0) || Number(id.match(/^steam_(\d+)$/)?.[1] || 0);
  return app ? `steam_${app}` : "";
}

/** Anahtardan belge kimliği (boş anahtar → boş: otomatik yazma yapılmaz) */
export function autoDocId(key: string): string {
  const safe = String(key || "").replace(/[^A-Za-z0-9_]/g, "_");
  return safe ? `auto_${safe}` : "";
}
