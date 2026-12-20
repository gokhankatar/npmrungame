import { initPwaInstall } from "~/composables/ui/usePwaInstall";

/** `beforeinstallprompt` erken ateşlenir — dinleyici uygulama açılırken kurulmalı */
export default defineNuxtPlugin(() => {
  initPwaInstall();
});
