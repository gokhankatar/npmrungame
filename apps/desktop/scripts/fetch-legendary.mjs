/**
 * Legendary (topluluk Epic istemcisi) Windows ikilisini GitHub sürümünden indirir ve
 * uygulamayla birlikte paketlenmek üzere connector/bin/legendary.exe olarak koyar.
 * Sürüm sabitlenmiştir; indirilen dosyanın SHA-256'sı aşağıdaki değerle doğrulanır.
 * Sürüm yükseltirken: VERSION'ı değiştir, `node scripts/fetch-legendary.mjs --print-hash` ile yeni özeti al.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "0.21.1";
const ASSET = "legendary_windows_x64.exe";
const SHA256 = "6be77857dc0a6dd33ea7442ce8b5291944ec6da53757f81ca95b57ce794baf5b";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "bin", "legendary.exe");

const hash = (buf) => createHash("sha256").update(buf).digest("hex");

async function existingOk() {
  try {
    const buf = await readFile(out);
    return SHA256 && hash(buf) === SHA256;
  } catch {
    return false;
  }
}

if (await existingOk()) {
  console.log("legendary.exe zaten hazır.");
  process.exit(0);
}

const url = `https://github.com/derrod/legendary/releases/download/${VERSION}/${ASSET}`;
console.log(`İndiriliyor: ${url}`);
const res = await fetch(url, { redirect: "follow" });
if (!res.ok) throw new Error(`İndirilemedi: HTTP ${res.status}`);
const buf = Buffer.from(await res.arrayBuffer());
const got = hash(buf);
if (process.argv.includes("--print-hash")) console.log(`SHA256 ${got}`);
if (SHA256 && got !== SHA256) throw new Error(`SHA-256 uyuşmuyor (beklenen ${SHA256}, gelen ${got})`);
if (!SHA256) console.warn("UYARI: SHA256 sabitlenmemiş. Özet:", got);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, buf);
console.log(`Yazıldı: ${out} (${(buf.length / 1e6).toFixed(1)} MB)`);
