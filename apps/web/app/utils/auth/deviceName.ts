/** Giriş yapılan cihazın adı: "Windows · Chrome", "iPhone · Safari", "Windows · npmrungame uygulaması" */
export type DeviceKind = { os: string; icon: string; browser: string; app: boolean };

export function deviceOf(userAgent: string): DeviceKind {
  const ua = userAgent || "";
  const app = /Electron|npmrungame/i.test(ua);
  const [os, icon] = /iPhone|iPod/.test(ua)
    ? ["iPhone", "mdi-cellphone"]
    : /iPad/.test(ua)
      ? ["iPad", "mdi-tablet"]
      : /Android/.test(ua)
        ? ["Android", /Mobile/.test(ua) ? "mdi-cellphone" : "mdi-tablet"]
        : /Windows/.test(ua)
          ? ["Windows", "mdi-microsoft-windows"]
          : /Macintosh|Mac OS X/.test(ua)
            ? ["Mac", "mdi-apple"]
            : /CrOS/.test(ua)
              ? ["ChromeOS", "mdi-laptop"]
              : /Linux/.test(ua)
                ? ["Linux", "mdi-linux"]
                : ["", "mdi-monitor"];
  // Sıra önemli: Edge ve Opera kendini Chrome, Chrome da Safari diye tanıtır
  const browser = app
    ? ""
    : /Edg(e|A|iOS)?\//.test(ua)
      ? "Edge"
      : /OPR\/|Opera/.test(ua)
        ? "Opera"
        : /SamsungBrowser/.test(ua)
          ? "Samsung Internet"
          : /Firefox|FxiOS/.test(ua)
            ? "Firefox"
            : /Chrome|CriOS/.test(ua)
              ? "Chrome"
              : /Safari/.test(ua)
                ? "Safari"
                : "";
  return { os, icon, browser, app };
}
