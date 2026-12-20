import ip3country from "ip3country";

/**
 * Ziyaretçinin ülkesi (para birimini otomatik seçmek için).
 * Ülke tablosu sunucunun içinde: IP hiçbir yere gönderilmez, kaydedilmez.
 */
let ready = false;

export default defineEventHandler((event) => {
  setHeader(event, "Cache-Control", "private, no-store");
  const ip = (getRequestIP(event, { xForwardedFor: true }) || "").replace(/^::ffff:/, "");
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return { country: null };
  if (!ready) {
    ip3country.init();
    ready = true;
  }
  return { country: ip3country.lookupStr(ip) };
});
