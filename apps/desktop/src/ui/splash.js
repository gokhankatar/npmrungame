"use strict";
/**
 * Açılış ve güncelleme ekranı. Ana süreç window.setState ile sürer (src/splash.js).
 * Görseller kurulum dosyasında değil, IGDB'den gelir; liste sitedeki DailyBackdrop ile aynı.
 */
const ART = [
  ["ar76sb", "ELDEN RING"],
  ["ar77o1", "Path of Exile 2"],
  ["ar3mkv", "Bloodborne"],
  ["ar3se9", "God of War Ragnarök"],
  ["ar5iqy", "Lies of P"],
  ["ar76s7", "Red Dead Redemption 2"],
  ["ar3lze", "The Witcher 3"],
  ["ar4u6z", "Ghost of Tsushima"],
  ["ar770w", "Baldur's Gate 3"],
  ["ar4prh", "Hollow Knight: Silksong"],
  ["ar6arr", "Diablo IV"],
  ["ar3sed", "Horizon Forbidden West"],
];
const tr = navigator.language.toLowerCase().startsWith("tr");
document.documentElement.lang = tr ? "tr" : "en";
const TEXT = tr
  ? { boot: "Oyunların hazırlanıyor", downloading: "Yeni sürüm iniyor", installing: "Yeni sürüm kuruluyor", note: "Uygulama birazdan kapanıp yeni sürümle açılacak", version: "Sürüm" }
  : { boot: "Getting your games ready", downloading: "Downloading the new version", installing: "Installing the new version", note: "The app will close and reopen with the new version", version: "Version" };
const TIPS = tr
  ? [
      "Pencereyi kapatsan da uygulama saatin yanındaki simgede çalışmaya devam eder.",
      "Arkadaşın mesaj yazınca Windows bildirimi gelir.",
      "PlayStation hesabını bağlarken kod kopyalaman gerekmez, uygulama kendisi alır.",
      "Epic hesabın bağlıysa, oyunu kapattıktan kısa süre sonra başarımların güncellenir.",
    ]
  : [
      "Closing the window keeps the app running in the icon next to the clock.",
      "You get a Windows notification when a friend messages you.",
      "Linking PlayStation needs no code copying, the app picks it up for you.",
      "With Epic linked, your achievements update shortly after you close a game.",
    ];

const $ = (id) => document.getElementById(id);
let at = Math.floor(Math.random() * ART.length);
let tip = Math.floor(Math.random() * TIPS.length);

function nextArt() {
  const [id, name] = ART[at++ % ART.length];
  const img = new Image();
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  img.onload = () => {
    $("art").append(img);
    const old = $("art").querySelectorAll("img.on");
    requestAnimationFrame(() => img.classList.add("on"));
    $("game").textContent = name;
    setTimeout(() => old.forEach((o) => o.remove()), 1600);
  };
  img.src = `https://images.igdb.com/igdb/image/upload/t_1080p/${id}.jpg`;
}
function nextTip() {
  $("tip").style.opacity = 0;
  setTimeout(() => {
    $("tip").textContent = TIPS[tip++ % TIPS.length];
    $("tip").style.opacity = 1;
  }, 300);
}

window.setState = ({ mode, percent, version }) => {
  $("title").textContent = TEXT[mode];
  const known = mode === "downloading" && typeof percent === "number";
  $("bar").classList.toggle("wait", !known);
  $("bar").style.setProperty("--p", `${known ? percent : 0}%`);
  $("pct").textContent = known ? `%${Math.round(percent)}` : "";
  $("note").textContent = mode === "installing" ? TEXT.note : version ? `${TEXT.version} ${version}` : "";
};
window.leave = () => document.body.classList.add("gone");

window.setState({ mode: "boot" });
nextArt();
nextTip();
setInterval(nextArt, 6500);
setInterval(nextTip, 6500);
