import { latestAppRelease } from "../../utils/modules/connector/appRelease";

/** Panel, bilgisayardaki uygulamanın sürümünü bununla karşılaştırıp "Güncelle" düğmesini gösterir */
export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "public, max-age=300");
  return { version: (await latestAppRelease()).version };
});
