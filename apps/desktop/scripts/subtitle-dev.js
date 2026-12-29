// Geliştirme denemesi: npx electron scripts/subtitle-dev.js --process <oyun> [--region x,y,w,h] | --demo
// Çeviriyi kökteki .env anahtarıyla doğrudan modele sorar. Yayınlanan uygulamada anahtar yok; çeviri sunucudan gelecek.
const { app } = require("electron");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { Memory } = require("../src/subtitle/memory");
const { startSubtitles } = require("../src/subtitle/session");

process.loadEnvFile(path.join(__dirname, "../../../.env"));
const opt = (n, d = "") => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : d);
const demo = process.argv.includes("--demo");
const core = path.join(__dirname, "../translator-core/bin/Release/net10.0-windows10.0.22621.0/translator-core.exe");
const out = opt("out", path.join(__dirname, "../translator-core/out"));
const game = opt("game", demo ? "demo" : opt("process"));

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const RULES =
  "Bir video oyununun altyazılarını İngilizceden Türkçeye yerelleştiriyorsun. Doğal, akıcı konuşma Türkçesi kullan; anlamı ve tonu koru. " +
  "Kişi ve yaratık adlarını çevirme. Altyazıya sığacak kadar kısa tut. Metin ekrandan okundu: bariz harf hatasını düzelterek anla. Yalnız son repliği çevir.";
const schema = { type: "object", properties: { tr: { type: "string" } }, required: ["tr"] };

async function ask(model, text, recent) {
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "x-goog-api-key": process.env.GEMINI_API_KEY, "Api-Revision": "2026-05-20", "Content-Type": "application/json" },
    body: JSON.stringify({
      model, store: false, input: `${RULES}\nOyun: ${game}\nÖnceki replikler: ${JSON.stringify(recent)}\nÇevrilecek: ${JSON.stringify(text)}`,
      generation_config: { thinking_level: "low" }, response_format: { type: "text", mime_type: "application/json", schema },
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!r.ok) throw new Error(`model ${r.status}`);
  const j = await r.json();
  const s = (j.steps || []).filter((x) => x.type === "model_output").flatMap((x) => x.content || []).map((c) => c.text || "").join("");
  const tr = String(JSON.parse(s).tr || "").trim();
  if (!tr) throw new Error("model bos yanit");
  return tr;
}
// --known: metni önceden çevrilmiş oyunda yalnız hafızadakiler gösterilir; tanınmayan yazı (menü, sayaç) kayda düşer
const known = process.argv.includes("--known");
const translate = (text, recent) => known ? Promise.reject(new Error("hafizada yok")) : ask(MODELS[0], text, recent).catch(() => ask(MODELS[1], text, recent));

app.on("window-all-closed", () => {});
app.whenReady().then(() => {
  fs.mkdirSync(out, { recursive: true });
  const log = (e) => {
    const line = JSON.stringify({ at: new Date().toISOString(), ...e });
    console.log(line);
    fs.appendFileSync(path.join(out, `${game}.log`), `${line}\n`);
    if (demo && e.t === "line") setTimeout(async () => !s.win.isDestroyed() && fs.writeFileSync(path.join(out, "katman.png"), (await s.win.webContents.capturePage()).toPNG()), 400);
  };
  const args = demo ? ["--title", "npmrungame demo", "--always"] : ["--process", opt("process"), "--region", opt("region", "0.1,0.76,0.8,0.22"), ...(process.argv.includes("--screen") ? ["--screen"] : [])];
  if (demo) spawn(core, ["demo"], { stdio: "ignore" });
  const s = startSubtitles({ core, args, memory: new Memory(path.join(out, `${game}.json`)), translate, log, onEnd: () => app.quit() });
});
