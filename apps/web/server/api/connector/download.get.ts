/**
 * Connector kurulum dosyası için sabit adres.
 * Tarayıcı bu adrese gider, biz GitHub'daki en son sürüme yönlendiririz;
 * böylece indirme adresi bir yerde değişirse sadece burası güncellenir.
 */
const INSTALLER_URL =
  "https://github.com/gokhankatar/npmrungame/releases/latest/download/npmrungame-Connector-Setup.exe";

export default defineEventHandler((event) => {
  setHeader(event, "Cache-Control", "no-store");
  return sendRedirect(event, INSTALLER_URL, 302);
});
