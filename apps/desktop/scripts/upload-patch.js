// Yama zip'ini api'ye yükler: node scripts/upload-patch.js <slug> <dosya.zip>
// API_URL ve INTERNAL_API_KEY ortamdan gelir. Tekrar yüklemek öncekinin yerine geçer.
const fs = require("fs");
const path = require("path");
const [slug, file] = process.argv.slice(2);
if (!file || !process.env.API_URL || !process.env.INTERNAL_API_KEY) throw new Error("kullanım: API_URL, INTERNAL_API_KEY; <slug> <dosya.zip>");
fetch(`${process.env.API_URL}/v1/internal/translations/${slug}/patch`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-internal-key": process.env.INTERNAL_API_KEY },
  body: JSON.stringify({ fileName: path.basename(file), data: fs.readFileSync(file).toString("base64") }),
}).then(async (r) => {
  console.log(r.status, (await r.text()).slice(0, 300));
  if (!r.ok) process.exitCode = 1;
});
