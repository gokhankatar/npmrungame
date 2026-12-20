#!/usr/bin/env node
/**
 * Yeni sürüm notu ekler → apps/web/app/utils/site/releaseNotes.ts (en üste).
 * Commit + push edince kullanıcılar panele girdiğinde tek seferlik popup görür.
 *
 *   npm run announce -- --title "Yeni güncelleme" --to /kesfet --cta "Keşfet'e bak" "Madde 1" "Madde 2"
 *   npm run announce -- --title "Yeni güncelleme" --git 6
 *
 * Bayraklar:
 *   --title   Başlık (zorunlu)
 *   --git N   Son N commit'ten "feat:" / "fix:" mesajlarını madde yap
 *   --icon    mdi ikon adı          (varsayılan mdi-rocket-launch)
 *   --accent  #rrggbb               (varsayılan #34d399)
 *   --cta     Ana buton yazısı      (varsayılan "İncele")
 *   --to      Ana buton yolu        (varsayılan /dashboard)
 *   --cta2 / --to2   İkinci buton (isteğe bağlı)
 *   Bayrak olmayan her argüman bir madde olur.
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = resolve(root, "apps/web/app/utils/site/releaseNotes.ts");

const argv = process.argv.slice(2);
const flags = {};
const items = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith("--")) {
    flags[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
  } else {
    items.push(a.trim());
  }
}

if (!flags.title) {
  console.error('Hata: --title zorunlu. Örn: npm run announce -- --title "Yeni güncelleme" "Madde 1"');
  process.exit(1);
}

if (flags.git) {
  const n = Math.max(1, Math.min(30, Number(flags.git) || 10));
  const log = execSync(`git log -n ${n} --pretty=%s`, { cwd: root, encoding: "utf8" })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const line of log) {
    const m = line.match(/^(feat|fix)(\([^)]*\))?:\s*(.+)$/i);
    if (m) {
      const text = m[3].trim();
      items.push(text.charAt(0).toUpperCase() + text.slice(1));
    }
  }
}

const clean = [...new Set(items.filter(Boolean))];
if (!clean.length) {
  console.error("Hata: madde yok. Madde yaz ya da --git N kullan.");
  process.exit(1);
}

const now = new Date();
const pad = (x) => String(x).padStart(2, "0");
const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const id = `rel-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;

const accent = /^#[0-9a-fA-F]{6}$/.test(flags.accent || "") ? flags.accent : "#34d399";
const note = {
  id,
  date,
  icon: flags.icon || "mdi-rocket-launch",
  accent,
  title: flags.title,
  items: clean,
  ctaLabel: flags.cta || "İncele",
  ctaTo: (flags.to || "/dashboard").startsWith("/") ? flags.to || "/dashboard" : `/${flags.to}`,
};
if (flags.cta2 && flags.to2) {
  note.secondaryLabel = flags.cta2;
  note.secondaryTo = flags.to2.startsWith("/") ? flags.to2 : `/${flags.to2}`;
}

const src = readFileSync(target, "utf8");
const marker = "export const RELEASE_NOTES: ReleaseNote[] = [";
const idx = src.indexOf(marker);
if (idx === -1) {
  console.error("Hata: releaseNotes.ts içinde RELEASE_NOTES dizisi bulunamadı.");
  process.exit(1);
}
if (src.includes(`"${id}"`)) {
  console.error("Hata: bu dakikada zaten bir not eklendi.");
  process.exit(1);
}

const eol = src.includes("\r\n") ? "\r\n" : "\n";
const body = JSON.stringify(note, null, 2)
  .replace(/^(\s*)"(\w+)":/gm, "$1$2:")
  .split("\n")
  .map((l) => "  " + l)
  .join(eol);
const insertAt = idx + marker.length;
const out = src.slice(0, insertAt) + eol + body + "," + src.slice(insertAt);
writeFileSync(target, out, "utf8");

console.log(`Eklendi: ${id} — ${clean.length} madde`);
clean.forEach((i) => console.log("  •", i));
console.log("\nŞimdi commit + push at; kullanıcılar panele girince popup'ı görecek.");
