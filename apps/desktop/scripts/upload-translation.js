// Hazır çeviri dosyasını api'ye yükler: node scripts/upload-translation.js <slug> <ad> <süreç,süreç2> <dosya.json>
// API_URL ve INTERNAL_API_KEY ortamdan gelir. Listede olmayan satır silinmez; tekrar yüklemek güvenlidir.
const fs = require("fs");
const [slug, name, process_, file] = process.argv.slice(2);
if (!file || !process.env.API_URL || !process.env.INTERNAL_API_KEY) throw new Error("kullanım: API_URL, INTERNAL_API_KEY; <slug> <ad> <süreç> <dosya>");
const lines = Object.entries(JSON.parse(fs.readFileSync(file, "utf8"))).map(([key, v]) => ({ key, en: v.en, tr: v.tr }));
fetch(`${process.env.API_URL}/v1/internal/translations/${slug}/import`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-internal-key": process.env.INTERNAL_API_KEY },
  body: JSON.stringify({ name, processes: process_.split(","), lines }),
}).then(async (r) => {
  console.log(r.status, (await r.text()).slice(0, 300), `(${lines.length} satır)`);
  if (!r.ok) process.exitCode = 1;
});
