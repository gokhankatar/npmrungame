import { clientIp, ipCountry } from "../../utils/infra/ipCountry";

/** Ziyaretçinin ülkesi (para birimini otomatik seçmek için). IP kaydedilmez. */
export default defineEventHandler((event) => {
  setHeader(event, "Cache-Control", "private, no-store");
  return { country: ipCountry(clientIp(event)) };
});
