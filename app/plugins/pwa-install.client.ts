import { initPwaInstall } from "~/composables/usePwaInstall";

/** `beforeinstallprompt` erken ateşlenir — dinleyici uygulama açılırken kurulmalı */
export default defineNuxtPlugin(() => {
  initPwaInstall();
});
