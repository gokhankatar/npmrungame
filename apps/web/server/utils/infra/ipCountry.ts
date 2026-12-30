import type { H3Event } from "h3";
import ip3country from "ip3country";

let ready = false;
export const clientIp = (event: H3Event) => (getRequestIP(event, { xForwardedFor: true }) || "").replace(/^::ffff:/, "");

/** IP'nin ülkesi ("TR"). Ülke tablosu sunucunun içinde: IP hiçbir yere gönderilmez */
export function ipCountry(ip: string): string | null {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return null;
  if (!ready) {
    ip3country.init();
    ready = true;
  }
  return ip3country.lookupStr(ip) || null;
}
