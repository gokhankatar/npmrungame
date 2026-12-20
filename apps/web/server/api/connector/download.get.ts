import { latestAppRelease } from "../../utils/modules/connector/appRelease";

/** Masaüstü uygulamasının kurulum dosyası için sabit adres: GitHub'daki en son sürüme yönlendirir */
export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "no-store");
  const url = (await latestAppRelease()).installer;
  return sendRedirect(event, url || "https://github.com/gokhankatar/npmrungame/releases/latest", 302);
});
